// planner/helpers.js — PlannerScreen 순수 배치/시간 로직 (코드 무변경 이동, 테스트 대상)
// 미루기/자동배치 버그가 나왔던 영역이라 회귀 안전망 목적.
import { toDateStr, getWeekStartStr } from '../../utils/format';
import { dayOfWeekIndex, weekOrder } from '../../utils/week';
import { I } from '../../i18n/runtime';

export const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const START_HOUR = 6;      // 06:00 부터
export const END_HOUR = 24;       // 24:00 (자정)

export const parseTimeToMin = (t) => {
  if (!t) return 0;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

export const minToStr = (min) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

// 임시배치(tempAssignments) 키: 절대 주차(weekStart='YYYY-MM-DD') + 계획 id
// 같은 매주반복 계획을 서로 다른 주에 독립적으로 배치할 수 있도록 복합키 사용
// (과거: planId만 키로 써서 여러 주 배치가 서로 덮어쓰여 랜덤하게 풀리는 버그)
export const TKEY_SEP = '@@';
export const makeTKey = (weekStart, planId) => `${weekStart}${TKEY_SEP}${planId}`;
export const tkeyWeek = (k) => k.slice(0, k.indexOf(TKEY_SEP));
export const tkeyPlan = (k) => k.slice(k.indexOf(TKEY_SEP) + TKEY_SEP.length);

// 임의 날짜('YYYY-MM-DD')가 속한 주의 시작 문자열 — 한국어는 일요일
export const weekStartOf = (dateStr) => {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() - dayOfWeekIndex(d));
  return toDateStr(d);
};
// 과거 이름 호환 (PlannerScreen에 동일 구현이 두 이름으로 존재했음)
export const weekStartOfDateStr = weekStartOf;

// 저장된 주의 열쇠 → 지금 첫날로 센 주의 열쇠. 말이나 폰의 지역을 바꿔 첫날이 달라지면 그대로 견줄 수 없다 —
// 이번 주에 넣은 계획이 안 보이고, 정리할 때 지난 주 것으로 읽혀 지워진다.
// ★ 그 계획이 놓인 요일(dayKey)까지 봐야 한다. 열쇠의 요일이 「적을 때의 첫날」이라 둘을 더하면 실제 날짜가 나온다.
//   일요일부터인 주와 월요일부터인 주는 엿새가 겹치고 일요일만 다른 주에 들어, 요일을 모르면 일요일 계획이 한 주 어긋난다 (2026-12-26)
export const weekKeyNow = (key, dayKey) => {
  const d = new Date(key + 'T00:00:00');
  if (isNaN(d) || dayOfWeekIndex(d) === 0) return key;
  d.setDate(d.getDate() + (DAY_KEYS.indexOf(dayKey) - d.getDay() + 7) % 7);
  return weekStartOf(toDateStr(d));
};

// 쉬기로 한 주들. 전에 복원한 손상된 백업에는 목록이 아닌 것이 들어 있을 수 있다 (utils/backupCheck의 cleanBackupSchedule)
export const skipWeeksOf = (p) => (Array.isArray(p.skipWeeks) ? p.skipWeeks : []);

// '이번 주만'(onlyWeek) 계획이 해당 주에 표시돼야 하는지 + 반복 계획의 '이번 주만 삭제'(skipWeeks) 반영. dayKey는 그 계획이 놓인 요일
export const isPlanInWeek = (p, weekStartStr, dayKey) =>
  (!p.onlyWeek || weekKeyNow(p.onlyWeek, dayKey) === weekStartStr) && !skipWeeksOf(p).some(w => weekKeyNow(w, dayKey) === weekStartStr);

// 전날이 든 주의 시작 — 주의 첫날의 전날은 '이전 주'다. 자정을 넘긴 전날 일정이 이어지는지는 그 주로 가린다
export const weekOfPrevDay = (dayKey, weekStartStr) => {
  if (dayKey !== weekOrder(DAY_KEYS)[0]) return weekStartStr;
  const d = new Date(weekStartStr + 'T00:00:00');
  d.setDate(d.getDate() - 7);
  return toDateStr(d);
};

// 같은 공부인가 — 둘 다 과목을 골랐으면 과목으로, 아니면 이름으로 가린다
const sameStudy = (a, b) => (a.subjectId && b.subjectId
  ? a.subjectId === b.subjectId
  : (a.label || '').trim() === (b.label || '').trim());

/**
 * 기록·타이머에 적힌 planId가 이 계획의 것인가. '이번 주만' 고친 계획은 새 id를 받으므로 고치기 전 계획(fromPlan)의 것도
 * 제 것으로 본다 — 안 그러면 이미 공부한 시간이 사라진다 (점검 2-3). 다른 공부로 바꿨으면 아니다: 수학 20분이 영어의 진행으로 보인다
 */
export const planOwns = (plan, planId) => !!planId && (planId === plan.id
  || (planId === plan.fromPlan?.id && sameStudy(plan, plan.fromPlan)));

/**
 * 그날 이 계획으로 공부한 초. 매주 계획은 주마다 id가 같으므로 날짜를 꼭 함께 본다 —
 * 빠뜨리면 지난주·다음 주 상세에 오늘 공부한 시간이 나온다 (점검 2-4)
 */
export const planDoneSec = (plan, sessions, date) => (sessions || [])
  .filter(s => s.date === date && planOwns(plan, s.planId))
  .reduce((sum, s) => sum + (s.durationSec || 0), 0);

/**
 * 그 날짜들('YYYY-MM-DD'[])의 계획량·실행량(초)과 달성률(%). 실행은 계획마다 목표까지만 센다 —
 * 수학을 두 배로 해도 안 한 영어가 채워지지 않는다. 주간 플래너와 통계가 같은 값을 쓴다 (점검 2-5)
 */
export function planTotals(dates, weeklySchedule, sessions) {
  const linked = (sessions || []).filter(s => s.planId && dates.includes(s.date));
  let targetSec = 0, doneSec = 0;
  dates.forEach(date => {
    const dayKey = DAY_KEYS[new Date(date + 'T00:00:00').getDay()];
    (weeklySchedule?.[dayKey]?.plans || []).filter(p => isPlanInWeek(p, weekStartOf(date), dayKey)).forEach(p => {
      const target = (p.targetMin || 0) * 60;
      const done = planDoneSec(p, linked, date);
      targetSec += target;
      doneSec += target > 0 ? Math.min(done, target) : done;
    });
  });
  return { targetSec, doneSec, pct: targetSec > 0 ? Math.min(100, Math.round(doneSec / targetSec * 100)) : 0 };
}

/**
 * 저장된 시간표에서 쓸모없어진 것을 덜어낸다 — 덜어낼 것이 없으면 받은 것을 그대로 돌려준다.
 *  · 지난 주의 '이번 주만'(onlyWeek) 블록
 *  · 지지난 주까지의 '이번 주만 휴무'(skipWeeks) 표. 지난주 것은 남긴다 — 일요일의 어제(토)는 지난주라, 지우면 쉬기로 한 일정이 되살아난다
 *  · 빈 칸(깨진 백업). 남아 있으면 b.onlyWeek를 읽다가 앱이 열리지 않는다
 */
export const tidyWeeklySchedule = (ws, thisWeek, lastWeek) => {
  const tidied = {};
  for (const k of DAY_KEYS) {
    const day = ws[k];
    if (!day) continue;
    const tidy = (list) => {
      if (!Array.isArray(list)) return list ? [] : list;
      const kept = list.filter(b => b && !(b.onlyWeek && weekKeyNow(b.onlyWeek, k) < thisWeek))
        .map(b => Array.isArray(b.skipWeeks) && b.skipWeeks.some(w => weekKeyNow(w, k) < lastWeek) ? { ...b, skipWeeks: b.skipWeeks.filter(w => weekKeyNow(w, k) >= lastWeek) } : b);
      return kept.length === list.length && kept.every((b, i) => b === list[i]) ? list : kept;
    };
    const plans = tidy(day.plans);
    const fixed = tidy(day.fixed);
    if (plans !== day.plans || fixed !== day.fixed) tidied[k] = { ...day, plans, fixed };
  }
  return Object.keys(tidied).length ? { ...ws, ...tidied } : ws;
};

// 한 주의 첫날이 바뀔 수 있는 사람인가 — 한국어 화면은 늘 일요일부터라, 한국어로만 써 온 사람(nameLang이 없다)에게는 그럴 일이 없다
const weekMayMove = (nameLang) => !I.ko || !!nameLang;

/**
 * 앱을 켤 때·백업을 되돌린 뒤의 정리. nameLang은 저장된 설정의 그 칸.
 * 첫날이 바뀌면 「이번 주」가 하루 어긋난다. 이번 주보다 앞선 것을 바로 지웠더니, 월요일부터인 말로 바꾼 사람의 일요일 계획이 지워져 말을 되돌려도 달성률이 돌아오지 않았다.
 * 그래서 어느 첫날로 세어도 이번 주이거나 지난주인 것은 남긴다 — 일요일에 보면 월요일부터 센 지난주가 열사흘 전까지라 두 주를 더 둔다 (2026-12-29)
 */
export const tidySavedSchedule = (ws, nameLang) => (weekMayMove(nameLang)
  ? tidyWeeklySchedule(ws, getWeekStartStr(-2), getWeekStartStr(-2))
  : tidyWeeklySchedule(ws, getWeekStartStr(0), getWeekStartStr(-1)));

/** 주를 가리지 않고 통째로 보여 주거나 세는 곳(요일별 편집·초기화 안내)에 쓸 시간표 — 위에서 더 남겨 둔 지난 '이번 주만'은 뺀다 */
export const shownSchedule = (ws, nameLang) => (ws && weekMayMove(nameLang) ? tidyWeeklySchedule(ws, getWeekStartStr(0), '') : ws);

// 자정 넘는 일정 여부 (end <= start)
export const isMidnightCrossing = (start, end) => parseTimeToMin(end) <= parseTimeToMin(start);

// 일정의 실제 지속시간(분) — 자정을 넘으면 하루를 돌아서 계산 (23:00~07:00 = 480분).
// 같은 공식이 useAppState의 가용시간 계산과 블록 저장 두 곳에 흩어져 있던 것을 모은 것
export const spanMinutes = (start, end) => {
  const s = parseTimeToMin(start);
  const e = parseTimeToMin(end);
  return e > s ? e - s : (24 * 60 - s) + e;
};

// 특정 날짜(요일+주시작)에 이미 점유된 시간대(분 단위 구간) 목록
// excludeId: 옮기는 계획 자신은 점유에서 제외 (같은 요일 다른 주로 옮길 때 자기충돌 방지)
export const occupiedIntervalsForDay = (ws, dayKey, weekStartStr, excludeId) => {
  const dd = ws[dayKey] || { fixed: [], plans: [] };
  const prevKey = DAY_KEYS[(DAY_KEYS.indexOf(dayKey) - 1 + 7) % 7];
  const prevDd = ws[prevKey] || { fixed: [], plans: [] };
  const toIv = (it) => ({ start: parseTimeToMin(it.start), end: isMidnightCrossing(it.start, it.end) ? 24 * 60 : parseTimeToMin(it.end) });
  // 전날 자정 넘어온 일정 → 이 날 오전 점유
  const carryWeekStart = weekOfPrevDay(dayKey, weekStartStr);
  const carry = [...(prevDd.fixed || []), ...(prevDd.plans || [])]
    .filter(it => it.start && it.end && isMidnightCrossing(it.start, it.end) && isPlanInWeek(it, carryWeekStart, prevKey))
    .map(it => ({ start: 0, end: parseTimeToMin(it.end) }));
  return [
    ...carry,
    ...(dd.fixed || []).filter(f => f.start && f.end && isPlanInWeek(f, weekStartStr, dayKey)).map(toIv),
    ...(dd.plans || []).filter(p => p.start && p.end && p.id !== excludeId && isPlanInWeek(p, weekStartStr, dayKey)).map(toIv),
  ];
};

// 구간 [s,e)가 점유 구간들과 겹치는지
export const intervalsOverlap = (s, e, intervals) => intervals.some(it => s < it.end && e > it.start);

// durationMin 길이가 들어갈 빈 시간의 시작(분)을 preferStart에 가장 가깝게 찾기. 없으면 null
export const findFreeStartMin = (durationMin, intervals, preferStart) => {
  const dayStart = START_HOUR * 60, dayEnd = END_HOUR * 60;
  const merged = [];
  [...intervals].sort((a, b) => a.start - b.start).forEach(it => {
    const s = Math.max(it.start, dayStart), e = Math.min(it.end, dayEnd);
    if (e <= s) return;
    const lastIv = merged[merged.length - 1];
    if (lastIv && s <= lastIv.end) lastIv.end = Math.max(lastIv.end, e);
    else merged.push({ start: s, end: e });
  });
  const gaps = [];
  let cur = dayStart;
  for (const it of merged) {
    if (it.start - cur >= durationMin) gaps.push({ start: cur, end: it.start });
    cur = Math.max(cur, it.end);
  }
  if (dayEnd - cur >= durationMin) gaps.push({ start: cur, end: dayEnd });
  if (!gaps.length) return null;
  let best = null, bestDist = Infinity;
  for (const g of gaps) {
    const cand = Math.min(Math.max(preferStart, g.start), g.end - durationMin);
    const dist = Math.abs(cand - preferStart);
    if (dist < bestDist) { bestDist = dist; best = cand; }
  }
  return best;
};
