// src/utils/manualSession.js
// 공부 시간 직접 입력 (타이머 없이 공부한 시간을 나중에 넣는 기록) — 순수 로직, 테스트 대상.
// 2026-12-15 사용자 결정: 메이트는 남과 겨루기보다 자기 시간을 있는 그대로 남기는 앱이라
// 타이머 없이 공부한 시간도 넣을 수 있게 한다. 대신 ★어디서 보이든 「직접 입력」 표시가 붙어야 한다★.
//
// 반영 범위:
//  - 들어간다: 하루·과목 합계, 목표 달성률, 잔디, 목표 페이스 한 줄
//  - 빠진다: 집중밀도 평균(calcAverageDensity), 역대 최장 세션, 열공라운지 공부 시간(todayStudySec),
//    울트라 스트릭, 함께한 시간(loungeTogetherSec)
// 레코드 표식은 manual:true 하나뿐이다 — focusDensity/tier는 null(점수 없음)로 둔다.

import { toDateStr, generateId } from './format';
import { isStudying, recordStartedAt, restartsFresh, sessionSpans, sessionSpanEnd } from './timerCore';

export const MANUAL_MIN_SEC = 60;          // 1분
export const MANUAL_MAX_SEC = 5 * 3600;    // 한 번에 5시간까지 (결과 창 '시간 수정' 상한과 같은 값)
export const MANUAL_LABEL = '직접 입력';

export const isManualSession = (s) => !!(s && s.manual === true);

// 'HH:MM' → 그날 0시부터의 분. 종료 칸은 '24:00'(하루 끝)을 허용한다.
const hmToMin = (hm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || ''));
  if (!m) return NaN;
  const h = Number(m[1]); const mm = Number(m[2]);
  if (h > 24 || mm > 59 || (h === 24 && mm !== 0)) return NaN;
  return h * 60 + mm;
};

// date('YYYY-MM-DD') + 'HH:MM' → 그 날 로컬 시각의 ms
// 0시에 서머타임이 시작하는 나라는 그날 0시가 없다 — 0시를 만든 뒤 분을 더하면 한 시간 늦어진다
const atLocal = (date, min) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d, 0, min).getTime(); };
// 서머타임이 시작하는 밤에는 없는 시각이 있다(뉴욕 02:15) — Date가 있는 시각(03:15)으로 옮겨 놓으므로, 만든 것이 적은 그대로인지 본다.
// 24:00은 그날의 끝이라 보지 않는다 — 다음 날에 0시가 없는 나라에서도 그 순간은 맞다
const isRealTime = (ms, date, min) => { const d = new Date(ms); return min === 24 * 60 || (toDateStr(d) === date && d.getHours() * 60 + d.getMinutes() === min); };

/**
 * 입력 검사 — 저장 전에 반드시 통과해야 한다.
 * @returns {{ok:true,startedAt,endedAt,durationSec} | {ok:false,reason}}
 */
export const validateManualEntry = ({ date, start, end, sessions = [], liveSpans = [], now = Date.now() }) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return { ok: false, reason: '날짜를 확인해 주세요' };
  // 없는 날짜(2026-02-30·2026-13-01)는 Date가 다음 달로 넘기거나 NaN을 낸다 — 그 날 0시를 다시 날짜로 바꿔 같은지 본다
  const dayStart = atLocal(date, 0);
  if (!Number.isFinite(dayStart) || toDateStr(new Date(dayStart)) !== date) return { ok: false, reason: '날짜를 확인해 주세요' };
  const sMin = hmToMin(start); const eMin = hmToMin(end);
  if (!Number.isFinite(sMin) || !Number.isFinite(eMin) || sMin >= 24 * 60) return { ok: false, reason: '시각을 확인해 주세요' };
  if (eMin <= sMin) return { ok: false, reason: '끝 시각이 시작 시각보다 늦어야 해요' };
  const startedAt = atLocal(date, sMin);
  const endedAt = atLocal(date, eMin);
  const durationSec = Math.round((endedAt - startedAt) / 1000);
  if (!Number.isFinite(durationSec) || !isRealTime(startedAt, date, sMin) || !isRealTime(endedAt, date, eMin)) return { ok: false, reason: '시각을 확인해 주세요' };
  if (endedAt > now) return { ok: false, reason: '아직 오지 않은 시각은 넣을 수 없어요' };
  if (durationSec < MANUAL_MIN_SEC) return { ok: false, reason: '1분 이상부터 넣을 수 있어요' };
  if (durationSec > MANUAL_MAX_SEC) return { ok: false, reason: '한 번에 5시간까지 넣을 수 있어요' };
  // 다른 기록(타이머·직접 입력 모두)과 시간이 겹치면 막는다 — 같은 시간을 두 번 세지 않게
  // 멈췄다 끝낸 기록은 마지막 연속 구간(재개~끝)도 본다 — 시작 + 공부한 초로만 보면 멈춘 뒤 다시 공부한 구간에
  // 직접 입력이 들어가 같은 시간을 두 번 셌다 (아스트라 P1-2)
  const clash = (sessions || []).find(s => sessionSpans(s).some(([a, b]) => a < endedAt && startedAt < b));
  if (clash) return { ok: false, reason: '이미 있는 기록과 시간이 겹쳐요', clashId: clash.id };
  // 아직 기록되지 않은 타이머 구간(돌고 있거나 멈춘 타이머·뽀모도로 보류 세트)과도 겹치면 막는다 —
  // 타이머가 끝나면 그 시간이 기록되어 같은 시간을 두 번 세게 된다 (2026-12-16 아스트라 검토 P1-2)
  const live = (liveSpans || []).find(sp => sp && Number.isFinite(sp.startedAt) && Number.isFinite(sp.endedAt)
    && sp.startedAt < endedAt && startedAt < sp.endedAt);
  if (live) return { ok: false, reason: '지금 돌고 있는 타이머와 시간이 겹쳐요' };
  return { ok: true, startedAt, endedAt, durationSec };
};

/**
 * 아직 기록되지 않은 공부 구간 — 직접 입력 겹침 검사용.
 * 돌고 있거나 멈춘 공부 타이머는 「기록될 시작 시각부터 지금까지」를 통째로 본다.
 * 멈춘 동안을 빼지 않는 이유: 기록은 시작 시각 + 공부한 초로만 남아 멈춘 구간을 보존하지 않으므로
 * 나중에 기록이 그 구간의 어디에 걸릴지 미리 알 수 없다. 넉넉히 막는 편이 두 번 세는 것보다 낫다.
 * 휴식 중인 뽀모도로·연속모드의 지금 페이즈와 랩 타이머는 공부가 아니라 뺀다(isStudying).
 * 뽀모도로가 모아 둔 세트(heldSets — 답하면 기록된다)는 휴식 중이어도 구간에 넣는다.
 * 리셋해서 0초로 멈춘 타이머는 뺀다(다시 시작하면 시작 시각을 새로 찍는다).
 * @returns {{startedAt:number, endedAt:number}[]}
 */
export const liveStudySpans = (timers, nowMs = Date.now()) => {
  const spans = [];
  for (const t of timers || []) {
    if (!t || (t.status !== 'running' && t.status !== 'paused')) continue;
    for (const h of t.heldSets || []) {
      for (const [a, b] of sessionSpans(h)) spans.push({ startedAt: a, endedAt: b });
    }
    if (!isStudying(t)) continue;
    // 0초로 멈춘 타이머는 다시 시작할 때 기록될 시작 시각을 새로 찍는다(timerCore.freshStartPatch) — 지난 시간이 기록될 일이 없으니 막지 않는다
    // (2026-12-16 아스트라 재검토 P3: 리셋한 타이머가 그 전 시간 전체를 직접 입력 불가로 만들었다 /
    //  재검토 2 P1: 뽀모도로 2세트 시작에 멈춘 것은 재개가 기록 시각을 안 바꿔 두 번 셌다 — 재개와 같은 판단을 쓴다)
    if (restartsFresh(t)) continue;
    const st = recordStartedAt(t);
    // ★멈춰 있는 타이머도 지금까지 막는다 — 디스크에는 아직 「달리는」 스냅샷이 남아 있을 수 있어, 멈춘 동안 넣은
    //   직접 입력과 앱이 다시 켜지며 되살린 타이머 기록이 같은 시간을 두 번 셌다 (점검 묶음 2 재검토 4 P1-2).
    //   타이머를 끝낸 뒤에는 기록이 멈춘 때까지만 막는다(useAppState 종료 경로의 studyEndAt)
    if (Number.isFinite(st) && st < nowMs) spans.push({ startedAt: st, endedAt: nowMs });
  }
  return spans;
};

/**
 * 결과 창 「시간 수정」으로 기록을 늘릴 때, 늘어나는 구간이 직접 입력 기록과 겹치는가 (2026-12-16 아스트라 재검토 P1).
 * 뽀모도로는 끝낼 때까지 자기평가를 미뤄, 휴식 중에 직접 입력을 먼저 넣고 나중에 앞 세트를 늘리는 순서가 된다 —
 * 그러면 같은 시간을 두 번 셌다. 줄이는 수정과 타이머 기록끼리의 겹침은 보지 않는다(줄이기는 「잊은 타이머」 정정이 본래 용도).
 * @returns 겹치는 직접 입력 기록 | null
 */
export const durationEditClash = (target, newSec, sessions = []) => {
  if (!target || !Number.isFinite(target.startedAt) || !Number.isFinite(newSec)) return null;
  const oldSec = target.durationSec || 0;
  if (newSec <= oldSec) return null;
  // 늘어나는 구간은 실제 끝(멈췄다 끝낸 기록은 spanEndAt) 뒤로 본다 — 시작 + 공부한 초 뒤로 보면 멈춘 동안을
  // 검사해, 휴식 중에 넣은 직접 입력과 같은 시간을 두 번 셌다 (점검 묶음 2 재검토 5 P1-2)
  const from = sessionSpanEnd(target);
  const to = from + (newSec - oldSec) * 1000;
  return (sessions || []).find(s => s && s.id !== target.id && isManualSession(s) && Number.isFinite(s.startedAt)
    && s.startedAt < to && from < s.startedAt + (s.durationSec || 0) * 1000) || null;
};

/**
 * 겹칠 때 결과 창에 띄울 말 — 늘릴 수 있는 데까지를 알려 준다 (2026-12-16 아스트라 재검토 2 P3).
 * 전에는 「그 기록을 먼저 지우면 늘릴 수 있어요」였는데, 직접 입력은 통계 화면에서만 지울 수 있고
 * 결과 창을 닫으면 같은 기록의 시간 수정으로 돌아올 수 없어 따를 수 없는 안내였다.
 * @returns {string|null} 겹치지 않으면 null
 */
export const durationEditMessage = (target, newSec, sessions = []) => {
  if (!durationEditClash(target, newSec, sessions)) return null;
  const oldEnd = sessionSpanEnd(target); // 실제 끝 (durationEditClash와 같은 기준)
  let limitAt = null; // 지금 끝 뒤로 처음 만나는 직접 입력의 시작
  for (const s of sessions || []) {
    if (!s || s.id === target.id || !isManualSession(s) || !Number.isFinite(s.startedAt)) continue;
    const at = s.startedAt >= oldEnd ? s.startedAt
      : (s.startedAt + (s.durationSec || 0) * 1000 > oldEnd ? oldEnd : null); // 이미 끝에 걸쳐 있으면 더 못 늘린다
    if (at != null && (limitAt == null || at < limitAt)) limitAt = at;
  }
  const maxMin = limitAt == null ? 0 : Math.floor(((target.durationSec || 0) * 1000 + (limitAt - oldEnd)) / 60000);
  if (maxMin <= Math.floor((target.durationSec || 0) / 60)) return '직접 입력한 기록과 시간이 겹쳐서 더 늘릴 수 없어요';
  const h = Math.floor(maxMin / 60);
  const m = maxMin % 60;
  const label = h ? (m ? `${h}시간 ${m}분` : `${h}시간`) : `${m}분`;
  return `직접 입력한 기록과 시간이 겹쳐요. ${label}까지 늘릴 수 있어요`;
};

/** 직접 입력 세션 레코드 — 타이머 세션과 같은 모양에 manual:true, 점수 없음 */
export const buildManualSession = ({ startedAt, endedAt, durationSec, subjectId = null, label = '', schoolLevel = 'high', id }) => ({
  id: id || generateId('m_'),
  date: toDateStr(new Date(startedAt)),   // 불변식 4와 같이 시작일 기준
  subjectId, label,
  startedAt, endedAt, durationSec,
  mode: 'manual', timerType: 'manual', focusMode: 'manual',
  manual: true,
  focusDensity: null, tier: null, verified: false,
  pausedCount: 0, exitCount: 0,
  schoolLevel, ultraFocusLevel: null,
});

/** 목록·이미지에 붙일 '직접 입력 N분 포함' 합계 */
export const manualSecOf = (sessions) =>
  (sessions || []).reduce((sum, s) => sum + (isManualSession(s) ? (s.durationSec || 0) : 0), 0);
