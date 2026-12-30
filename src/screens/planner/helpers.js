// planner/helpers.js — PlannerScreen 순수 배치/시간 로직 (코드 무변경 이동, 테스트 대상)
// 미루기/자동배치 버그가 나왔던 영역이라 회귀 안전망 목적.
import { getWeekStartStr, toDateStr } from '../../utils/format';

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

// 임의 날짜('YYYY-MM-DD')가 속한 주의 시작(일요일) 문자열
export const weekStartOf = (dateStr) => {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() - d.getDay());
  return toDateStr(d);
};
// 과거 이름 호환 (PlannerScreen에 동일 구현이 두 이름으로 존재했음)
export const weekStartOfDateStr = weekStartOf;

// '이번 주만'(onlyWeek) 계획이 해당 주에 표시돼야 하는지 + 반복 계획의 '이번 주만 삭제'(skipWeeks) 반영
export const isPlanInWeek = (p, weekStartStr) =>
  (!p.onlyWeek || p.onlyWeek === weekStartStr) && !(p.skipWeeks && p.skipWeeks.includes(weekStartStr));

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
    const day = weeklySchedule?.[DAY_KEYS[new Date(date + 'T00:00:00').getDay()]];
    (day?.plans || []).filter(p => isPlanInWeek(p, weekStartOf(date))).forEach(p => {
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
      const kept = list.filter(b => b && !(b.onlyWeek && b.onlyWeek < thisWeek))
        .map(b => Array.isArray(b.skipWeeks) && b.skipWeeks.some(w => w < lastWeek) ? { ...b, skipWeeks: b.skipWeeks.filter(w => w >= lastWeek) } : b);
      return kept.length === list.length && kept.every((b, i) => b === list[i]) ? list : kept;
    };
    const plans = tidy(day.plans);
    const fixed = tidy(day.fixed);
    if (plans !== day.plans || fixed !== day.fixed) tidied[k] = { ...day, plans, fixed };
  }
  return Object.keys(tidied).length ? { ...ws, ...tidied } : ws;
};

/**
 * 앱을 켤 때·백업을 되돌린 뒤의 정리. 지난주의 '이번 주만'도 한 주 더 남긴다 (2026-12-29).
 * 일요일에 앱을 열면 지난주의 '이번 주만' 계획이 지워져, 통계와 플래너의 지난주 달성률이 떨어지고(50%가 0%로)
 * 토요일 밤에 시작해 자정을 넘긴 '이번 주만' 계획은 일요일 새벽에 사라졌다.
 */
export const tidySavedSchedule = (ws) => tidyWeeklySchedule(ws, getWeekStartStr(-1), getWeekStartStr(-1));

/** 주를 가리지 않고 통째로 보여 주거나 세는 곳(요일별 편집·초기화 안내)에 쓸 시간표 — 위에서 더 남겨 둔 지난주의 '이번 주만'은 뺀다 */
export const shownSchedule = (ws) => (ws ? tidyWeeklySchedule(ws, getWeekStartStr(0), '') : ws);

// 자정 넘는 일정 여부 (end <= start)
export const isMidnightCrossing = (start, end) => parseTimeToMin(end) <= parseTimeToMin(start);

// 일정의 실제 지속시간(분) — 자정을 넘으면 하루를 돌아서 계산 (23:00~07:00 = 480분).
// 같은 공식이 useAppState의 가용시간 계산과 블록 저장 두 곳에 흩어져 있던 것을 모은 것
export const spanMinutes = (start, end) => {
  const s = parseTimeToMin(start);
  const e = parseTimeToMin(end);
  return e > s ? e - s : (24 * 60 - s) + e;
};

// 그날 새벽으로 넘어온 전날 일정이 든 주. 일요일의 전날(토)은 지난주다 — '이번 주만'과 '이번 주만 휴무'를 그 주로 본다.
// 새 주로 보면 쉬기로 한 토요일 밤 일정이 일요일 새벽에 되살아나고, 그 주만 고친 취침은 사라졌다
export const carryWeekOf = (dayKey, weekStartStr) => {
  if (dayKey !== 'sun') return weekStartStr;
  const d = new Date(weekStartStr + 'T00:00:00');
  d.setDate(d.getDate() - 7);
  return toDateStr(d);
};

// 특정 날짜(요일+주시작)에 이미 점유된 시간대(분 단위 구간) 목록
export const occupiedIntervalsForDay = (ws, dayKey, weekStartStr) => {
  const dd = ws[dayKey] || { fixed: [], plans: [] };
  const prevKey = DAY_KEYS[(DAY_KEYS.indexOf(dayKey) - 1 + 7) % 7];
  const prevDd = ws[prevKey] || { fixed: [], plans: [] };
  const toIv = (it) => ({ start: parseTimeToMin(it.start), end: isMidnightCrossing(it.start, it.end) ? 24 * 60 : parseTimeToMin(it.end) });
  // 전날 자정 넘어온 일정 → 이 날 오전 점유
  const carryWeekStart = carryWeekOf(dayKey, weekStartStr);
  const carry = [...(prevDd.fixed || []), ...(prevDd.plans || [])]
    .filter(it => it.start && it.end && isMidnightCrossing(it.start, it.end) && isPlanInWeek(it, carryWeekStart))
    .map(it => ({ start: 0, end: parseTimeToMin(it.end) }));
  return [
    ...carry,
    ...(dd.fixed || []).filter(f => f.start && f.end && isPlanInWeek(f, weekStartStr)).map(toIv),
    ...(dd.plans || []).filter(p => p.start && p.end && isPlanInWeek(p, weekStartStr)).map(toIv),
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
