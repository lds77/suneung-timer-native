import { getToday, toDateStr } from './format';

const isUltra = s => s.focusMode === 'screen_on' && s.ultraFocusLevel === 'exam';

const daysBefore = (date, n = 1) => {
  const d = new Date(date + 'T12:00:00');
  d.setDate(d.getDate() - n);
  return toDateStr(d);
};

// 오늘 또는 어제까지 이어진 것만 현재 기록이다. 자정과 일광 절약 시간은 로컬 달력으로 처리한다.
export const currentStreak = (count, date, today) =>
  date === today || date === daysBefore(today) ? count || 0 : 0;

function streakThroughLatest(sessions, added, lastDate, count, ultra, today) {
  const days = new Set();
  const suspect = new Set();
  // 삭제 전에 인정한 연속 구간은 유지한다. 범위 밖의 기록은 시작일만 알면 된다.
  const first = lastDate && lastDate <= today && Number.isSafeInteger(count) && count > 0
    ? daysBefore(lastDate, count - 1) : null;
  const credited = date => first && date >= first && date <= lastDate;
  const firstMs = first ? new Date(first + 'T00:00:00').getTime() : Infinity;
  if (added?.date && added.date <= today && added.durationSec > 0
    && (!added.manual || (!ultra && added.date === today)) && (!ultra || isUltra(added))) days.add(added.date);
  for (const s of sessions) {
    if (!s?.date || s.date > today || (ultra && !isUltra(s))) continue;
    if (!(s.durationSec > 0)) { suspect.add(s.date); continue; }
    // 과거 직접 입력은 기존에 인정된 날을 유지할 때만 쓴다.
    if (s.manual) {
      if (!ultra && credited(s.date)) days.add(s.date);
      continue;
    }
    days.add(s.date);
    // 구버전이 자정을 넘긴 한 건을 종료일로 인정했다. 실제 시작 기록이 없는 종료일은 이어 붙이지 않는다.
    const end = s.spanEndAt ?? s.endedAt ?? (s.startedAt + s.durationSec * 1000);
    if (Number.isFinite(end) && end >= firstMs && s.date < lastDate) {
      const endDate = toDateStr(new Date(end));
      if (endDate > s.date) suspect.add(endDate);
    }
  }

  // 실제 시작 기록이 있으면 같은 날짜의 0초·자정 넘김 기록과 무관하게 하루를 인정한다.
  const studied = date => days.has(date) || (credited(date) && !suspect.has(date));
  let latest = lastDate;
  while (credited(latest) && !studied(latest)) latest = daysBefore(latest);
  if (!credited(latest)) latest = '';
  for (const date of days) if (date > latest) latest = date;
  let length = 0;
  for (let day = latest; studied(day); day = daysBefore(day)) length++;
  return { date: latest, count: length };
}

export function streakAfterSession(prev, sessions, added, today = getToday()) {
  const normal = streakThroughLatest(sessions, added, prev.lastStudyDate, prev.streak, false, today);
  const ultra = streakThroughLatest(sessions, added, prev.ultraStreakDate, prev.ultraStreak, true, today);
  return { ...prev, lastStudyDate: normal.date, streak: currentStreak(normal.count, normal.date, today),
    ultraStreakDate: ultra.date, ultraStreak: currentStreak(ultra.count, ultra.date, today),
    ultraStreakBest: Math.max(prev.ultraStreakBest || 0, ultra.count) };
}

// 주·월 합계와 비교 기간, 공부한 날 수는 날짜별 공부 시간으로 정해진다.
export function reportDayKey(sessions) {
  const totals = new Map();
  for (const s of sessions) totals.set(s.date, (totals.get(s.date) || 0) + (s.durationSec || 0));
  return JSON.stringify([...totals]);
}
