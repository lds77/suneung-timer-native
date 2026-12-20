// src/utils/timerCore.js — 타이머 핵심 계산 (순수 함수, 부수효과 없음)
//
// useAppState.js에서 분리한 데이터 정확성의 핵심부. CLAUDE.md '타이머·세션 불변식'의
// 1(벽시계 기준 경과), 2(페이즈 전환 시각은 resumedAt 기반), 3(dedupeKey 규칙)이 여기 구현되어 있다.
// 이 파일은 React/RN에 의존하지 않으므로 Jest로 직접 검증한다 (__tests__/timerCore.test.js).
//
// 부수효과(세션 기록, 진동, 알림, 모달)는 호출부(useAppState)가 반환값을 해석해서 수행한다.

import { pomoBreakMinOf, pomoPhaseTargetSec } from './pomo';
import { calculateDensity } from './density';
import { getTier } from '../constants/presets';
import { toDateStr, generateId } from './format';
import { isRestItem } from './seqFav';

// 벽시계 기준 실제 경과 초 (정수, 틱과 동일 규칙).
// elapsedSec 필드는 표시용 캐시일 뿐 — 경과는 항상 이 함수로 계산해야 백그라운드에서 안 어긋난다.
// ★누적(elapsedSecAtResume)은 소수일 수 있다 — 일시정지가 초 미만을 남긴다. 누적과 이번 구간을 더한 뒤 한 번만 내린다.
//   구간마다 내리면 149.8초 + 150.8초가 299초가 되어 5분 기준을 넘긴 공부가 기록되지 않았다 (점검 1-6).
//   누적이 정수(옛 스냅샷·리셋)면 예전 값과 같다
//   ★합은 정수 밀리초로 한다 — 소수 초를 그대로 더하면 1.005+8.040+20.955가 29.999999999999996이 되어
//   정확히 30초인 할 일 공부가 빠졌다 (점검 묶음 2 아스트라 P2-1)
const carryMs = (t) => Math.round((Number(t.elapsedSecAtResume) || 0) * 1000);
export const wallElapsedSec = (t, nowMs = Date.now()) =>
  t.resumedAt
    ? Math.floor((carryMs(t) + Math.round(nowMs - t.resumedAt)) / 1000)
    : t.elapsedSec;

// 지금 시각까지의 정확한 경과(초, 소수 포함). 멈춘 타이머는 남겨 둔 누적을 쓰되, 표시 값과 어긋나면(다른 곳이
// elapsedSec만 바꾼 경우) 표시 값을 믿는다 (점검 1-6)
// ★달리는지는 status로 본다 — 멈춘 타이머가 옛 resumedAt을 들고 있는 경우가 있다(옛 스냅샷·다른 경로)
export const preciseElapsedSec = (t, nowMs = Date.now()) => {
  if (t.status === 'running' && t.resumedAt) return (carryMs(t) + Math.round(nowMs - t.resumedAt)) / 1000;
  const carry = carryMs(t) / 1000;
  return Number.isFinite(Number(t.elapsedSecAtResume)) && Math.floor(carry) === t.elapsedSec ? carry : (t.elapsedSec || 0);
};

// 카운트업(자유/랩) 상한 — 도달 시 카운트다운 완료와 동일하게 자동 종료.
// 잊힌 타이머 방어: 방치된 카운트업이 수백 시간짜리 세션으로 기록되면 통계가 오염된다
// (2026-07 아이패드 311시간 방치 사례). 일시정지 시간은 경과에 포함되지 않으므로
// 실공부 중 밥/화장실 일시정지 사용자는 상한에 실질적으로 닿지 않는다.
export const COUNTUP_MAX_SEC = 5 * 60 * 60;

// 실제 남은 초 정밀 계산 (소수점 포함 — 알림 예약용).
// countdown은 전체 목표, pomodoro는 현재 페이즈 목표, 자유/랩은 상한(COUNTUP_MAX_SEC) 기준.
// sequence는 0 (페이즈 알림은 buildPhaseNotifSpecs가 별도 계산).
export const realRemainingSec = (t, nowMs = Date.now()) => {
  const realElapsedSec = t.resumedAt
    ? (t.elapsedSecAtResume || 0) + (nowMs - t.resumedAt) / 1000
    : t.elapsedSec;
  if (t.type === 'countdown') return Math.max(0, t.totalSec - realElapsedSec);
  if (t.type === 'pomodoro') return Math.max(0, pomoPhaseTargetSec(t) - realElapsedSec);
  if (t.type === 'free' || t.type === 'lap') return Math.max(0, COUNTUP_MAX_SEC - realElapsedSec);
  return 0;
};

// 종료·삭제·포기·일시정지 직전에 지금 시각까지 경과를 확정한다 — 마지막 틱(최대 1초 전)의 값을 쓰면 안내는
// 「기록했어요」인데 기록은 기준(30초·5분)에 모자라 빠질 수 있었다. 페이즈 목표는 넘기지 않는다(넘긴 것은 틱이
// 완료로 처리한다) (점검 1-6)
const settleTargetSec = (t) => (t.type === 'countdown' ? t.totalSec
  : t.type === 'pomodoro' ? pomoPhaseTargetSec(t)
  : t.type === 'sequence' ? (t.seqPhase === 'work' ? t.totalSec : t.seqBreakSec)
  : COUNTUP_MAX_SEC);
// 목표가 있는 페이즈인가 — 연속모드 0초 휴식(집중 화면의 연속 실행)도 목표 0으로 본다 (재검토 P2-3)
const hasTarget = (target) => Number.isFinite(target) && target >= 0;
export const settleElapsed = (t, nowMs = Date.now()) => {
  if (!t || t.status !== 'running' || !t.resumedAt) return t;
  const target = settleTargetSec(t);
  const e = Math.max(t.elapsedSec || 0, Math.min(wallElapsedSec(t, nowMs), hasTarget(target) ? target : Infinity));
  return e === t.elapsedSec ? t : { ...t, elapsedSec: e };
};
// 일시정지에 남길 누적 — 확정한 경과에서 초 미만까지. 목표에 닿았거나 확정값과 어긋나면 확정값 그대로
// (목표를 소수만큼 넘긴 누적을 남기면 재개 뒤 완료가 1초 늦고 결과가 목표를 넘었다 — 아스트라 P2-4)
export const pauseCarrySec = (t, nowMs = Date.now()) => {
  const settled = settleElapsed(t, nowMs);
  const e = settled?.elapsedSec ?? 0;
  const exact = preciseElapsedSec(t, nowMs);
  const target = settleTargetSec(t);
  if ((hasTarget(target) && exact >= target) || Math.floor(exact) !== e) return e;
  return exact;
};

// 복귀 때 지난 페이즈를 모두 처리한 뒤 남은 페이즈만 실제 이탈 시각에 멈춘다.
export const pauseForUltra = (t, at) => t.status !== 'running' ? t : {
  ...t, status: 'paused', pausedByUltra: true, pausedAt: at, pauseCount: (t.pauseCount || 0) + 1,
  elapsedSecAtResume: pauseCarrySec(t, at), resumedAt: null,
};
// 달리는 타이머가 지금 페이즈 목표에 닿았는가 — 그 순간의 일시정지는 멈추지 않고 틱이 완료·전환을 처리하게 둔다
export const reachedPhaseTarget = (t, nowMs = Date.now()) => {
  if (!t || t.status !== 'running' || !t.resumedAt) return false;
  const target = settleTargetSec(t);
  return hasTarget(target) && wallElapsedSec(t, nowMs) >= target;
};

// 기록의 실제 끝 시각 칸 — 멈춘 시간이 끼어 있으면 시작 + 공부한 초보다 늦다.
// ★직접 입력은 [시작, 실제 끝]을 통째로 막는다. 멈춘 구간까지 막지만, 여러 번 멈췄거나 멈춘 채 끝냈거나 앱이 다시
//   켜지며 기준점이 바뀌어도 공부한 시간은 반드시 그 안에 있다 — 두 번 세는 것보다 넉넉히 막는 편이 낫다
//   (liveStudySpans와 같은 판단. 재검토 2 P1-1·P1-2: 마지막 구간만 따로 막던 방식은 그 사이 공부를 놓쳤다)
export const spanEndFields = (endMs) => (Number.isFinite(endMs) ? { spanEndAt: endMs } : {});
// 공부가 실제로 끝난 때 — 멈춘 타이머는 멈춘 때(pausedAt), 그 밖은 지금. 멈춰 둔 채 몇 시간 뒤 끝내도
// 그 사이 따로 공부한 시간을 직접 입력할 수 있게 (재검토 3 P2-1). 멈춘 때를 모르면(옛 스냅샷) 지금
export const studyEndAt = (t, nowMs = Date.now()) =>
  (t && t.status === 'paused' && Number.isFinite(t.pausedAt) && t.pausedAt <= nowMs ? t.pausedAt : nowMs);
// 모아 둔 세트 중 아직 기록되지 않은 것 — 뒤처진 스냅샷을 전진하면 이미 저장한 세트가 섞여 들어온다.
// 묻는 수·기록한 수는 이것으로 센다 (재검토 2 P2-3 · 재검토 3 P1-1: 모으는 것 자체는 막지 않는다 — 막으면 뒤 세트가 확인 없이 기록됐다)
export const freshHeldSets = (t, sessions = []) =>
  (t?.heldSets || []).filter(w => !(sessions || []).some(s => s && s.dedupeKey === w.dedupeKey));
// 모아 둔 세트가 전부 이미 기록된 뽀모도로 — 정상 경로에서는 기록한 세트를 남기지 않으므로(resolveHeldSets)
// 뒤처진 스냅샷에서 되살아난 실행이다. 그사이 직접 넣은 공부 시간과 겹칠 수 있어, 지금 세트를 기록하기 전에 묻는다.
// 물을 초(기록될 공부 시간)를 돌려준다 — 0이면 묻지 않는다 (점검 묶음 2 재검토 6 P1-1)
export const staleHeldStop = (t, sessions = [], nowMs = Date.now()) => {
  if (!t || t.type !== 'pomodoro' || !t.heldSets?.length || t.status === 'completed') return 0;
  if (freshHeldSets(t, sessions).length > 0) return 0;
  const s = settleElapsed(t, nowMs);
  if (inStudyBreak(s)) return 0;
  const minRec = (s.planId || s.todoId) ? 30 : 300; // stopTimer와 같은 기록 문턱 (불변식 7)
  return s.elapsedSec >= minRec ? s.elapsedSec : 0;
};

// 현재 페이즈의 정확한 종료 시각(ms) — Date.now()가 아니라 resumedAt 기반.
// 틱은 페이즈 목표를 지나친 뒤(오버슈트) 실행되므로, Date.now()를 쓰면 매 전환마다
// 오버슈트가 다음 페이즈 시작점에 누적된다. 종료 시각을 역산하면 누적이 없다.
export const phaseEndAtMs = (t, targetSec, nowMs = Date.now()) =>
  (t.resumedAt || nowMs) + (targetSec - (t.elapsedSecAtResume || 0)) * 1000;

// 지금이 휴식 페이즈면 그 종료 시각(ms), 아니면 null.
// 이탈 판정이 '휴식이 끝난 뒤부터'만 세기 위해 쓴다(focusAway.awayMsAfterBreak).
// 세션 기록은 이미 inBreakPhase로 휴식을 빼고 있는데(불변식 5) 이탈 카운트에는 그 가드가
// 없어서, 뽀모 5분 휴식에 폰을 보면 exitCount가 올라 다음 세션의 밀도가 깎였다 —
// 쉬라고 준 시간에 벌점을 주는 셈이었다(2026-08-03 버그헌트).
export const breakEndsAtMs = (t, nowMs = Date.now()) => {
  if (!t) return null;
  if (t.type === 'pomodoro' && t.pomoPhase && t.pomoPhase !== 'work') {
    return phaseEndAtMs(t, pomoBreakMinOf(t) * 60, nowMs);
  }
  if (t.type === 'sequence' && t.seqPhase && t.seqPhase !== 'work') {
    return phaseEndAtMs(t, t.seqBreakSec || 0, nowMs);
  }
  // 휴식 항목(isBreak)은 페이즈가 work다 — 여기서 빠지면 쉬는 동안 나간 것이 이탈로 잡힌다
  if (t.type === 'sequence' && t.seqItems?.[t.seqIndex]?.isBreak) {
    return phaseEndAtMs(t, t.totalSec, nowMs);
  }
  return null;
};

// 뽀모도로 페이즈 전환 — 순수 계산부.
// 반환: {
//   endedPhase: 'work' | 'break'   (방금 끝난 페이즈 — 진동 패턴 선택용)
//   workSession: 세션 스펙 | null   (work 종료 시 기록할 세션 — focusMode/exitCount는 호출부가 채움)
//   next: 다음 타이머 상태
// }
export const pomoFlipCore = (t, nowMs = Date.now()) => {
  if (t.pomoPhase === 'work') {
    const workPhaseEndAt = phaseEndAtMs(t, t.pomoWorkMin * 60, nowMs);
    const workSession = {
      subjectId: t.subjectId, label: t.label,
      // ★세트가 실제로 시작한 시각 — 중도 종료·삭제와 같은 recordStartedAt. 종료 시각에서 길이를 빼면 일시정지한
      //   만큼 밀려, 23:50에 시작해 자정을 넘겨 멈췄다 끝낸 세트가 다음 날 00:10으로 기록됐다 (점검 1-4)
      startedAt: recordStartedAt(t),
      // 실제로 끝난 시각 — 멈춘 시간이 있으면 시작 + 길이보다 늦다. 장시간 보류 판단과 직접 입력 겹침 검사가 쓴다
      spanEndAt: workPhaseEndAt,
      durationSec: t.pomoWorkMin * 60, mode: 'pomodoro',
      pauseCount: t.pauseCount, timerType: 'pomodoro',
      pomoSets: t.pomoSet + 1,
      dedupeKey: `pomo|${t.id}|${t.startedAt}|${t.pomoSet}`,
    };
    return {
      endedPhase: 'work',
      workSession,
      next: {
        ...t, elapsedSec: 0,
        pomoPhase: (t.pomoSet + 1) % 4 === 0 ? 'longbreak' : 'break',
        pomoSet: t.pomoSet + 1, pauseCount: 0,
        resumedAt: workPhaseEndAt, elapsedSecAtResume: 0,
      },
    };
  }
  // 휴식(break/longbreak) 끝 → 다음 work. 긴 휴식 길이는 pomoBreakMinOf가 처리(4세트마다 15분)
  const breakPhaseEndAt = phaseEndAtMs(t, pomoBreakMinOf(t) * 60, nowMs);
  return {
    endedPhase: 'break',
    workSession: null,
    next: {
      ...t, elapsedSec: 0, pomoPhase: 'work', pauseCount: 0,
      resumedAt: breakPhaseEndAt, elapsedSecAtResume: 0, setStartedAt: breakPhaseEndAt,
    },
  };
};

// 앱을 보지 않은 동안 끝난 지 이만큼 지난 뽀모도로 세트는 바로 기록하지 않고 물어본다(2026-12-14).
// 뽀모도로는 끝이 없어서, 켜 둔 채 앱이 꺼졌다가 13시간 뒤에 열면 10시간까지 공부로 남았다.
// 화면을 끄고 책으로 공부하는 것이 보통이라 기준은 넉넉히 둔다
export const POMO_ASK_AFTER_MS = 3 * 60 * 60 * 1000;
// 한 번 모으기 시작하면 답하기 전까지의 세트는 모두 모은다
export const shouldHoldPomoSet = (t, workSession, nowMs = Date.now()) =>
  !!t.heldSets?.length || nowMs - sessionSpanEnd(workSession) > POMO_ASK_AFTER_MS;

// 기록이 실제로 끝난 시각(ms) — 멈췄다 끝낸 기록은 시작 + 공부한 초보다 늦게 끝났다.
// 실제 끝은 초로 내리고, 시작 + 공부한 초보다 1초 이상 늦을 때만 쓴다 — 멈춘 적 없이 밀리초 늦게 끝낸 기록이
// 다음 분의 직접 입력을 막지 않게 (재검토 P2-1). 숫자가 아닌 값(손상된 백업)은 무시한다 (재검토 2 P2-4)
const asNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
export const sessionSpanEnd = (s) => {
  const start = asNum(s?.startedAt);
  const end = (Number.isFinite(start) ? start : 0) + (asNum(s?.durationSec) || 0) * 1000;
  const span = Math.floor(asNum(s?.spanEndAt) / 1000) * 1000;
  return Number.isFinite(span) && span - end >= 1000 ? span : end;
};
// 기록이 차지한 구간 — [시작, 실제 끝]. 직접 입력 겹침 검사가 쓴다 (아스트라 P1-2)
export const sessionSpans = (s) => {
  const start = asNum(s?.startedAt);
  return Number.isFinite(start) ? [[start, sessionSpanEnd(s)]] : [];
};
// 모은 세트를 지금 물어도 되는가 — 지난 페이즈를 다 따라잡기 전에 물으면 세트 수가 모자라게 나온다
export const heldSetsReady = (t, nowMs = Date.now()) =>
  !!t?.heldSets?.length && (t.status !== 'running' || wallElapsedSec(t, nowMs) < pomoPhaseTargetSec(t));

// 타이머 완료/종료 시 결과(밀도·티어·인증) 계산 — 순수 계산부.
// focusMode/exitCount/ultraFocusLevel 게이팅(screen_on일 때만 반영)은 호출부 책임.
// 연속모드는 전체 항목 합산 + countdown 기준으로 계산 (불변식 6).
export const calcTimerResult = (t, dur, { focusMode = 'screen_off', exitCount = 0, schoolLevel = 'high', ultraFocusLevel = 'normal', seqPartial = false } = {}) => {
  let timerType = t.type;
  let totalSec = dur;
  let completionRatio = t.type === 'countdown' ? Math.min(1, dur / Math.max(1, t.totalSec)) : 1;
  if (t.type === 'sequence') {
    timerType = 'countdown';
    if (seqPartial) {
      // 중도 종료 — 대상은 '진행 중이던 항목 하나'다. 아래 완주 기준(전 항목 합계 + 항목 진척도)을
      // 쓰면 90분 항목을 7분 하고 끝냈을 때 결과 모달에 '1시간 50분'이 뜨고(시간 수정 기본값까지
      // 오염돼 그대로 저장하면 통계가 부풀려진다) 밀도도 실제 기록된 세션과 어긋난다.
      // 세션 기록(cancelSequence/stopTimer)의 completionRatio와 같은 식이어야 한다 (2026-08-04)
      completionRatio = Math.min(1, dur / Math.max(1, t.totalSec));
    } else {
      totalSec = (t.seqItems || []).reduce((s, it) => s + (it.isBreak ? 0 : it.totalSec || 0), 0); // 휴식 항목은 공부가 아니다
      completionRatio = Math.min(1, ((t.seqIndex || 0) + 1) / Math.max(1, t.seqTotal || 1));
    }
  }
  const densityInputs = {
    pausedCount: t.pauseCount, totalSec,
    timerType, completionRatio,
    pomoSets: t.pomoSet || 0, focusMode,
    exitCount, schoolLevel, ultraFocusLevel,
  };
  const d = calculateDensity(densityInputs);
  return {
    density: d, tier: getTier(d), focusMode, exitCount,
    verified: focusMode === 'screen_on' && exitCount === 0,
    durationSec: totalSec,
    densityInputs, // 결과 모달 점수 상세(getDensityBreakdown)용 — selfRating은 표시 시점에 합성
  };
};

// 세션 레코드 생성 — 순수 계산부 (id 생성 제외하면 결정적).
// 불변식 4: date는 '시작한 날' 기준 (자정 걸친 세션은 시작일 귀속).
// endedAt = startedAt + durationSec (Date.now()면 일시정지/백그라운드 때문에 집중시간과 어긋남).
export const buildSessionRecord = (spec, ctx = {}) => {
  const {
    subjectId = null, label = '', startedAt = null, durationSec, mode = 'free',
    pauseCount = 0, memo = '', exitCount = 0, focusMode: fm = 'screen_off',
    timerType = 'free', completionRatio = 1, pomoSets = 0, selfRating = null,
    planId = null, todoId = null, densityOverride = null, dedupeKey = null, spanEndAt = null,
  } = spec;
  const { schoolLevel = 'high', ultraFocusLevel = 'normal', nowMs = Date.now() } = ctx;
  const density = densityOverride ?? calculateDensity({
    pausedCount: pauseCount, totalSec: durationSec, timerType, completionRatio, pomoSets,
    focusMode: fm, exitCount, selfRating,
    schoolLevel,
    ultraFocusLevel: fm === 'screen_on' ? ultraFocusLevel : 'normal',
  });
  const sessStart = startedAt ?? nowMs - durationSec * 1000;
  return {
    id: generateId('sess_'), date: toDateStr(new Date(sessStart)), subjectId, label: label.trim(),
    startedAt: sessStart, endedAt: sessStart + durationSec * 1000,
    // 멈춘 시간이 끼어 실제 끝이 시작 + 공부한 초보다 1초 이상 늦을 때만 남긴다 — endedAt의 뜻은 그대로 (sessionSpanEnd)
    ...(sessionSpanEnd({ startedAt: sessStart, durationSec, spanEndAt }) > sessStart + durationSec * 1000 ? { spanEndAt } : {}),
    durationSec, mode, focusDensity: density, tier: getTier(density).id,
    pausedCount: pauseCount, exitCount, focusMode: fm,
    verified: fm === 'screen_on' && exitCount === 0,
    selfRating, memo: memo.trim(), planId: planId || null, todoId: todoId || null,
    schoolLevel,
    ultraFocusLevel: fm === 'screen_on' ? ultraFocusLevel : null,
    timerType, completionRatio, pomoSets,
    // 레코드에 보존 — 인메모리 dedupe 맵은 앱 재시작에 유실되므로,
    // 스냅샷 복원 캐치업이 같은 세트/항목을 재기록하는 걸 영속 키로 막는다
    dedupeKey,
  };
};

// 실행 중 뽀모/연속 타이머의 남은 페이즈 전환 알림 스펙 목록 — 순수 계산부.
// 반환: [{ absMs: 발송 절대시각, title, body }] (nowMs 이후 것만, 뽀모는 최대 16개)
// 기준 시각은 resumedAt(페이즈 실제 시작) — Date.now() 기준이면 오버슈트만큼 알림이 밀린다 (불변식 2).
export const buildPhaseNotifSpecs = (timer, nowMs = Date.now()) => {
  const baseTime = timer.resumedAt || nowMs;
  const specs = [];
  if (timer.type === 'pomodoro') {
    const firstTarget = pomoPhaseTargetSec(timer);
    let absMs = baseTime + (firstTarget - (timer.elapsedSecAtResume || 0)) * 1000;
    let phase = timer.pomoPhase;
    let set = timer.pomoSet;
    // ★첫 종료가 이미 지났어도(틱이 전환하기 전에 백그라운드로 들어간 경우) 지난 페이즈를 건너뛰고 앞으로 올 것을
    //   건다 — 예전에는 하나도 안 걸어 이후 알림이 전부 사라졌다 (점검 묶음 2 재검토 P2-2)
    let count = 0; let guard = 0;
    while (count < 16 && guard++ < 400) {
      const future = absMs > nowMs;
      if (phase === 'work') {
        // 휴식 길이: 4세트마다 긴 휴식(15분) — 틱/표시/LA와 동일하게 pomoBreakMinOf 사용
        phase = (set + 1) % 4 === 0 ? 'longbreak' : 'break';
        set++;
        if (future) { specs.push({ absMs, title: `${timer.label} 집중 완료!`, body: phase === 'longbreak' ? '긴 휴식이에요, 푹 쉬자!' : '기지개 한 번 펴자!' }); count++; }
        absMs += pomoBreakMinOf({ pomoPhase: phase, pomoBreakMin: timer.pomoBreakMin }) * 60 * 1000;
      } else {
        if (future) { specs.push({ absMs, title: `${timer.label} 휴식 끝!`, body: '다시 달려보자!' }); count++; }
        phase = 'work';
        absMs += timer.pomoWorkMin * 60 * 1000;
      }
    }
  } else if (timer.type === 'sequence') {
    const firstTarget = timer.seqPhase === 'work' ? timer.totalSec : timer.seqBreakSec;
    let absMs = baseTime + (firstTarget - (timer.elapsedSecAtResume || 0)) * 1000;
    let idx = timer.seqIndex;
    let phase = timer.seqPhase;
    // 지난 페이즈(0초 휴식 포함)는 건너뛰고 앞으로 올 것만 건다 (재검토 P2-2 · P2-3). 항목마다 공부·휴식 두 번
    let guard = 0;
    const maxSteps = (Number(timer.seqTotal) || 0) * 2 + 8;
    while (guard++ < maxSteps) {
      const future = absMs > nowMs;
      if (phase === 'work') {
        const nextIdx = idx + 1;
        if (nextIdx >= timer.seqTotal) {
          if (future) specs.push({ absMs, title: '연속 실행 완료!', body: '모든 과목을 끝냈어!' });
          break;
        }
        if (timer.seqBreakSec > 0 && future) {
          specs.push({ absMs, title: `${timer.seqItems[idx].label} 완료!`, body: `물 한 잔 마시고 와요 (${Math.round(timer.seqBreakSec / 60)}분)` });
        }
        phase = 'break';
        absMs += (timer.seqBreakSec || 0) * 1000;
      } else {
        idx++;
        if (idx >= timer.seqTotal) break;
        const ni = timer.seqItems[idx];
        if (!ni) break;
        const niSec = ni.totalSec || ((ni.min || 0) * 60);
        if (future) specs.push({ absMs, title: `▶ ${ni.label} 시작!`, body: ni.isBreak ? '잠깐 쉬어요' : '다음 과목 시작! 집중!' });
        phase = 'work';
        absMs += niSec * 1000;
      }
    }
  }
  return specs;
};

// 연속모드 페이즈 전환 — 순수 계산부.
// 반환: {
//   kind: 'completed' | 'toBreak' | 'toWork' | 'nextItem' (사이 휴식 0초)
//   endedPhase: 'work' | 'break'    (completed일 때 result 계산 기준: work 완주=totalSec, break 안전장치=0)
//   session: 세션 스펙 | null        (work 종료 시 기록 — focusMode/exitCount/densityOverride는 호출부가 채움)
//   notif: { title, body } | null   (즉시 발송할 알림 — 발송 여부/조건은 호출부 담당)
//   next: 다음 타이머 상태            (completed의 result/seqSessionIds는 호출부가 채움)
// }
// 지금 휴식 중인가 — 뽀모·연속의 휴식 페이즈, 그리고 사용자가 넣은 「쉬는시간」 항목(isBreak, 페이즈는 work).
// 종료 경로마다 따로 적던 판정이 isBreak를 빠뜨려, 쉬는시간 항목을 중간에 끝내면 공부로 기록됐다(2026-12-02 아스트라 검증)
export const inStudyBreak = (t) => !!t && (
  (t.type === 'pomodoro' && t.pomoPhase !== 'work') ||
  (t.type === 'sequence' && (t.seqPhase !== 'work' || !!t.seqItems?.[t.seqIndex]?.isBreak))
);
// 화면의 「오늘 공부」에 더할 수 있는 타이머 — 휴식 중이거나 타임어택(랩)이면 공부가 아니다
export const isStudying = (t) => !!t && t.type !== 'lap' && !inStudyBreak(t);
// 중간에 끝낸 판의 기록에 남길 시작 시각. 뽀모도로의 startedAt은 첫 세트의 것이고 중복 저장을 막는 열쇠라
// 바꾸지 않는다 — 2세트부터는 휴식이 끝난 시각(setStartedAt)이 그 세트의 시작이다
// setStartedAt이 없는 것은 업데이트 전에 시작해 복원한 타이머다 — 지금 페이즈의 재개 시각에서 역산한다
export const recordStartedAt = (t) => {
  if (t.type !== 'pomodoro' || !(t.pomoSet > 0)) return t.startedAt;
  if (t.setStartedAt) return t.setStartedAt;
  return t.resumedAt ? t.resumedAt - (t.elapsedSecAtResume || 0) * 1000 : t.startedAt;
};
// 0초로 멈춘 타이머(리셋했거나 페이즈가 바뀐 그 순간 멈춘 것) — 다시 시작하면 기록될 시작 시각을 새로 찍는다.
// 직접 입력 겹침 검사(liveStudySpans)도 같은 판단으로 이 타이머를 뺀다 — 둘이 갈리면 같은 시간을 두 번 센다
// ★0초로 보여도 1초 미만을 남기고 멈춘 것은 새 시작이 아니다 — 0.8초에 멈췄다 재개한 타이머가 새로 시작한 것으로
//   분류되어 누적이 사라지고 299초로 5분을 놓쳤다 (아스트라 P1-1)
export const restartsFresh = (t) => {
  if (!t || t.status !== 'paused' || t.resumedAt != null || t.elapsedSec) return false;
  const carry = Number(t.elapsedSecAtResume);
  return !(carry > 0 && carry < 1);
};
// 그때 새로 찍을 칸 — recordStartedAt이 읽는 칸이어야 한다. 뽀모도로 2세트부터는 startedAt이 첫 세트의 중복 열쇠라
// 그대로 두고 그 세트의 시작(setStartedAt)을 찍는다 (2026-12-16 아스트라 재검토 2 P1: 재개는 startedAt만 바꾸고
// 기록은 setStartedAt을 써서, 2세트 시작에 멈췄다 재개한 판이 멈춘 동안의 시각으로 기록됐다)
export const freshStartPatch = (t, nowMs) =>
  (t && t.type === 'pomodoro' && t.pomoSet > 0) ? { setStartedAt: nowMs } : { startedAt: nowMs };
// 세션은 5분(300초) 이상 + 쉬는시간 항목(isBreak)이 아닐 때만 (불변식 5·7).
// 연속모드 세션은 timerType 'countdown'으로 기록 (불변식 6).
export const seqFlipCore = (t, nowMs = Date.now()) => {
  if (t.seqPhase === 'work') {
    const currentItem = (t.seqItems || [])[t.seqIndex];
    const isLastItem = t.seqIndex + 1 >= t.seqTotal;
    const session = (t.elapsedSec >= 300 && !currentItem?.isBreak) ? {
      subjectId: t.subjectId, label: t.label, startedAt: t.startedAt,
      durationSec: t.totalSec, mode: 'countdown', pauseCount: t.pauseCount,
      timerType: 'countdown', completionRatio: 1,
      dedupeKey: `seq|${t.id}|${t.seqIndex}|${t.startedAt}`,
      ...spanEndFields(phaseEndAtMs(t, t.totalSec, nowMs)), // 실제로 끝난 시각 (직접 입력 겹침 검사용)
    } : null;
    if (isLastItem) {
      return {
        kind: 'completed', endedPhase: 'work', session, notif: null,
        next: { ...t, elapsedSec: 0, status: 'completed' },
      };
    }
    const nextItem = t.seqItems[t.seqIndex + 1];
    const transition = {
      kind: 'toBreak', endedPhase: 'work', session,
      notif: nextItem ? {
        title: `${t.label} 완료!`,
        body: `다음: ${nextItem.isBreak ? `${Math.round((nextItem.totalSec || 60) / 60)}분 휴식` : nextItem.label}`,
      } : null,
      next: {
        ...t, elapsedSec: 0, seqPhase: 'break', pauseCount: 0,
        resumedAt: phaseEndAtMs(t, t.totalSec, nowMs), elapsedSecAtResume: 0,
      },
    };
    // 0초짜리 사이 휴식만 같은 틱에 통과한다. isBreak 항목도 일반 항목처럼 자기 시간을 갖는다.
    if (t.seqBreakSec === 0 && nextItem) {
      return { ...transition, kind: 'nextItem', next: seqFlipCore(transition.next, nowMs).next };
    }
    return transition;
  }
  // 쉬는시간 끝 → 다음 항목 시작
  const nextItem = (t.seqItems || [])[t.seqIndex + 1];
  if (!nextItem) {
    // 안전장치 (정상 흐름에선 도달하지 않음)
    return {
      kind: 'completed', endedPhase: 'break', session: null, notif: null,
      next: { ...t, status: 'completed' },
    };
  }
  const breakPhaseEndAt = phaseEndAtMs(t, t.seqBreakSec, nowMs);
  return {
    kind: 'toWork', endedPhase: 'break', session: null,
    // seqBreakSec > 0인 실제 쉬는시간 종료 시만 알림 (0이면 work→break에서 이미 발송)
    notif: t.seqBreakSec > 0 ? { title: `${nextItem.label} 시작!`, body: '집중!' } : null,
    next: {
      ...t, elapsedSec: 0, seqPhase: 'work', seqIndex: t.seqIndex + 1,
      label: nextItem.label, color: nextItem.color, totalSec: nextItem.totalSec,
      subjectId: nextItem.subjectId || null, startedAt: breakPhaseEndAt, pauseCount: 0,
      resumedAt: breakPhaseEndAt, elapsedSecAtResume: 0,
    },
  };
};

// 화면을 끈 뒤 실제 이탈까지 지난 경계만 따라간다. 기록은 복귀 정산이 한 번만 한다.
const phaseAt = (timer, at) => {
  if (timer.status !== 'running') return null;
  let t = timer;
  while (reachedPhaseTarget(t, at)) {
    if (t.type === 'pomodoro') t = pomoFlipCore(t, at).next;
    else if (t.type === 'sequence') t = seqFlipCore(t, at).next;
    else return null;
    if (t.status === 'completed') return null;
  }
  return t;
};

export const runningAt = (timer, at) => !!phaseAt(timer, at);

// 사이 휴식과 명시적 휴식 항목이 붙어 있을 수도 있다.
export const breakEndAt = (timer, at) => {
  if (!timer) return null;
  let phase = phaseAt(timer, at);
  let end = breakEndsAtMs(phase, at);
  while (end && phase.type === 'sequence') {
    phase = seqFlipCore(phase, end).next;
    if (phase.status === 'completed') break;
    const nextEnd = breakEndsAtMs(phase, end);
    if (!nextEnd) break;
    end = nextEnd;
  }
  return end;
};

// 기록 쓰기가 막혀도 이전 페이즈(재기록 근거)에 정산 상한만 덧붙일 수 있다.
// 연속모드는 항목마다 startedAt이 바뀌므로 이탈 시점까지 따라간 뒤 같은 실행인지 확인한다.
export const withUltraStops = (previous, paused) => {
  if (!Array.isArray(previous?.timers)) return null;
  let changed = false;
  const timers = previous.timers.map(t => {
    if (t?.status !== 'running' || !t.resumedAt || t.ultraStopAt != null) return t;
    const stop = paused.find(p => p.id === t.id && p.type === t.type && p.pausedAt >= t.resumedAt);
    if (!stop) return t;
    const phase = phaseAt(t, stop.pausedAt);
    if (!phase || phase.startedAt !== stop.startedAt || phase.seqIndex !== stop.seqIndex
      || phase.pomoSet !== stop.pomoSet) return t;
    changed = true;
    return { ...t, ultraStopAt: stop.pausedAt };
  });
  return changed ? { ...previous, timers } : null;
};

// ─── 콜드스타트 스냅샷 복원 (불변식 8·9의 복원 경로) ───
// 강제종료 후 재실행 시 스냅샷 타이머 하나를 어떻게 살릴지 결정하는 순수 함수.
// 부수효과 없음 — 호출부(useAppState)가 kind에 따라 세션 기록/토스트/페이즈 전진을 수행한다.
//   gapSec: 스냅샷 저장 시각 ~ 지금 사이의 경과 초 (running만 가산)
// 반환 kind:
//   'complete'    죽어 있는 동안 목표/상한 도달 → 타이머 제거. record면 세션 기록
//                 (durationSec/timerType 포함, dedupe는 호출부가 complete|id|startedAt).
//                 capped=true는 카운트업 5시간 상한 (토스트 문구 구분용)
//   'fastforward' running 뽀모/연속 — timer.elapsedSec에 벽시계 경과를 넣었으니
//                 호출부가 fastForwardPhases(중간 세션 기록 포함)로 페이즈를 전진시킬 것
//   'resume'      running 유지 — resumedAt을 지금으로 재앵커한 timer 반환
//   'pause'       paused 유지 — resumedAt null로 정리한 timer 반환
export const restoreTimerCore = (timer, gapSec, nowMs = Date.now()) => {
  // 이탈 전에 끝난 세트는 원래 실행에서 재생하고 마지막 페이즈만 멈춘다.
  if (timer.status === 'running' && Number.isFinite(timer.ultraStopAt) && timer.ultraStopAt >= timer.resumedAt) {
    const { ultraStopAt, ...original } = timer;
    const plan = restoreTimerCore(original, gapSec, ultraStopAt);
    if (plan.kind === 'fastforward') return { ...plan, pauseAt: ultraStopAt };
    if (plan.kind === 'resume') return { kind: 'pause', timer: pauseForUltra(plan.timer, ultraStopAt) };
    return plan;
  }
  // 업데이트 전에 시작한 연속모드는 앱이 만든 휴식 항목에 표시가 없다 — 그대로 전진시키면 휴식이 공부로 남는다
  let t = timer.type === 'sequence' && timer.seqItems?.some(it => !it.isBreak && isRestItem(it))
    ? { ...timer, seqItems: timer.seqItems.map(it => isRestItem(it) ? { ...it, isBreak: true } : it) }
    : timer;
  // 업데이트 전에 시작한 뽀모도로의 세트 시작은 지금 한 번 적어 둔다 — 다시 일시정지해도 밀리지 않게
  if (t.type === 'pomodoro' && t.pomoSet > 0 && !t.setStartedAt && t.resumedAt) {
    t = { ...t, setStartedAt: recordStartedAt(t) };
  }
  const addedSec = t.status === 'running' ? gapSec : 0;
  // ★달리던 타이머는 resumedAt(epoch)으로 정확히 다시 잰다 — 정수 경과에 정수 공백을 더하면 초 미만이 두 번 버려진다.
  //   멈춘 타이머는 남겨 둔 누적(소수)을 그대로 이어 준다 (점검 1-6)
  const exact = t.status === 'running' && t.resumedAt ? preciseElapsedSec(t, nowMs) : null;
  const newElapsed = exact !== null ? Math.floor(exact) : t.elapsedSec + addedSec;
  const carry = exact !== null ? exact : (t.status === 'running' ? newElapsed : preciseElapsedSec(t, nowMs));
  if (t.type === 'countdown') {
    const e = Math.min(newElapsed, t.totalSec);
    if (e >= t.totalSec) {
      // 불변식 7: 5분(계획·할일 연결 시 30초) 미만은 미기록
      const record = t.totalSec >= 300 || (!!(t.planId || t.todoId) && t.totalSec >= 30);
      return { kind: 'complete', record, durationSec: t.totalSec, timerType: 'countdown', capped: false };
    }
    if (t.status === 'running') return { kind: 'resume', timer: { ...t, elapsedSec: e, status: 'running', resumedAt: nowMs, elapsedSecAtResume: Math.min(carry, t.totalSec) } };
    return { kind: 'pause', timer: { ...t, elapsedSec: e, status: 'paused', resumedAt: null, elapsedSecAtResume: Math.min(carry, t.totalSec) } };
  }
  // 불변식 9: 카운트업 상한 — 자유는 기록 후 제거, 랩은 조용히 제거. paused는 상한 미적용(경과 정지 상태)
  if ((t.type === 'free' || t.type === 'lap') && t.status === 'running' && newElapsed >= COUNTUP_MAX_SEC) {
    return { kind: 'complete', record: t.type === 'free', durationSec: COUNTUP_MAX_SEC, timerType: 'free', capped: true };
  }
  if (t.status === 'running') {
    // 뽀모/연속: stale 페이즈로 재앵커하면 페이즈 알림 스펙이 0개가 되고 틱 캐치업이 페이즈마다
    // 진동을 울린다 → 벽시계 경과(resumedAt은 epoch라 프로세스가 죽어도 유효)로 전진 대상 표시
    if ((t.type === 'pomodoro' || t.type === 'sequence') && t.resumedAt) {
      return { kind: 'fastforward', timer: { ...t, elapsedSec: wallElapsedSec(t, nowMs) } };
    }
    return { kind: 'resume', timer: { ...t, elapsedSec: newElapsed, status: 'running', resumedAt: nowMs, elapsedSecAtResume: carry } };
  }
  return { kind: 'pause', timer: { ...t, elapsedSec: newElapsed, status: 'paused', resumedAt: null, elapsedSecAtResume: carry } };
};

// ── 강제종료 대비 스냅샷 ──
// 한 번의 실행(타이머 id + 시작 시각)이 끝나며 남기는 기록의 열쇠. 수동 종료·카운트다운 완주·5시간 상한이 같은 열쇠를 쓴다.
export const runEndKey = (t) => `complete|${t.id}|${t.startedAt}`;

// 이 실행(또는 같은 타이머의 더 나중 실행)이 이미 끝나 기록됐는가 — 스냅샷이 그보다 뒤처져 있으면
// 복원·위젯이 같은 공부를 한 번 더 센다 (점검 3-2·4-1).
// ★「더 나중」까지 보는 이유: 연속모드는 항목마다 시작 시각이 바뀐다. A 항목 때의 스냅샷이 남은 채
//   B 항목에서 끝냈으면 끝난 열쇠는 B의 시작 시각을 단다 — A의 시각만 찾으면 못 알아보고 B를 다시 기록한다.
//   다시 시작한 타이머는 시작 시각이 새로 찍히므로, 옛 실행의 종료가 새 실행을 지우지는 않는다
//   그 밖의 타이머는 실행 하나의 시작 시각이 바뀌지 않으므로 열쇠가 똑같을 때만 — 시계를 뒤로 돌린 기기에서
//   다시 시작한 실행을 옛 종료로 착각하지 않게 (재검토 2 4-2)
export const runAlreadyEnded = (t, sessions) => {
  if (!t || t.id == null || !Array.isArray(sessions)) return false;
  // 리셋해 0초로 멈춘 타이머는 다시 시작하면 새 시각을 찍는다 — 옛 실행의 기록이 남아 있어도 끝난 실행이 아니다.
  // ★단 뽀모도로 2세트부터는 다시 시작해도 세트 시작(setStartedAt)만 바뀌고 실행 열쇠(startedAt)는 그대로라
  //   검사를 건너뛰면 되살린 타이머의 새 공부가 이미 끝낸 기록의 열쇠에 흡수됐다 (재검토 3 P1-2)
  // 울트라 이탈로 새 항목 0초에서 멈춘 것은 리셋이 아니다. 재개하면서 startedAt을
  // 새로 찍으므로 같은 항목의 더 늦은 완주도 아래의 종료 검사에 포함한다.
  const fresh = restartsFresh(t);
  const ultraItem = fresh && t.type === 'sequence' && t.seqPhase === 'work'
    && t.pausedByUltra && Number.isFinite(t.pausedAt);
  if (fresh && !ultraItem && !(t.type === 'pomodoro' && t.pomoSet > 0)) return false;
  // ★지금 공부 페이즈(뽀모도로 세트·연속모드 항목)가 이미 기록됐으면 스냅샷이 뒤처진 것이다 — 이어서 종료하면
  //   같은 세트를 complete 열쇠로 한 번 더 남긴다 (아스트라 P1-3)
  //   ★멈춘 스냅샷만 — 달리던 스냅샷은 전진(fastForwardPhases)하며 이미 기록한 페이즈는 열쇠로 건너뛰고 그 뒤 페이즈를
  //   기록한다. 달리던 것까지 끝난 것으로 보면 앱이 꺼진 동안 이어진 다음 세트·항목이 사라졌다 (재검토 P1-1)
  const phaseKey = t.status !== 'paused' ? null
    : t.type === 'pomodoro' && t.pomoPhase === 'work' ? `pomo|${t.id}|${t.startedAt}|${t.pomoSet || 0}`
    : t.type === 'sequence' && t.seqPhase === 'work' ? `seq|${t.id}|${t.seqIndex || 0}|${t.startedAt}` : null;
  if (phaseKey && sessions.some(s => s && s.dedupeKey === phaseKey)) return true;
  if (t.type !== 'sequence') {
    const key = runEndKey(t);
    return sessions.some(s => s && s.dedupeKey === key);
  }
  const from = Number(t.startedAt);
  const recordedSinceStart = prefix => sessions.some(s => {
    const key = s && s.dedupeKey;
    if (typeof key !== 'string' || !key.startsWith(prefix)) return false;
    const at = Number(key.slice(prefix.length));
    return Number.isFinite(at) && (!Number.isFinite(from) || at >= from);
  });
  return recordedSinceStart(`complete|${t.id}|`)
    || (ultraItem && recordedSinceStart(`seq|${t.id}|${t.seqIndex || 0}|`));
};

// 스냅샷을 바로 저장해야 하는 변화인가를 가르는 모양. 달리는 타이머의 elapsedSec(1초 틱)만 빼고 본다 —
// 일시정지·재개·리셋·완료·삭제·페이즈·항목·평가 대기·모아 둔 세트가 바뀌면 모양이 달라진다 (점검 3-1).
// 틱만 바뀐 것은 5초에 한 번이면 된다 — 복원은 벽시계(resumedAt)로 다시 셈한다
export const snapshotShape = (timers) => JSON.stringify((timers || []).map(t =>
  t && t.status === 'running' ? { ...t, elapsedSec: undefined } : t));
