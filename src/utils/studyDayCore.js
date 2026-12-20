import { toDateStr } from './format';

const isUltra = s => s.focusMode === 'screen_on' && s.ultraFocusLevel === 'exam';

function streakThroughLatest(sessions, added, lastDate, count, ultra) {
  // added는 타이머 세션 또는 오늘 직접 입력한 공부다.
  const days = new Set([added.date]);
  let latest = lastDate > added.date ? lastDate : added.date;
  for (const s of sessions) {
    // 지난 날짜에 직접 넣은 공부는 연속일에 소급하지 않는다.
    if (!s.date || s.manual || (ultra && !isUltra(s))) continue;
    days.add(s.date);
    if (s.date > latest) latest = s.date;
  }

  // 삭제 때 이미 인정했던 연속일은 유지한다. 늦게 도착한 날짜가 빈칸을 메우면 더 길어질 수 있다.
  let length = 0;
  const cursor = new Date(latest + 'T00:00:00');
  while (Number.isFinite(cursor.getTime())) {
    const day = toDateStr(cursor);
    // 기존 연속 구간(당일 직접 입력 포함)을 한 번에 지나 그 앞에 이어진 날짜도 확인한다.
    const step = day === lastDate && count > 0 ? Number(count) : days.has(day) ? 1 : 0;
    if (!step) break;
    length += step;
    cursor.setDate(cursor.getDate() - step);
  }
  return { date: latest, count: length };
}

export function streakAfterSession(prev, sessions, added) {
  const normal = streakThroughLatest(sessions, added, prev.lastStudyDate, prev.streak, false);
  const next = { ...prev, lastStudyDate: normal.date, streak: normal.count };
  if (!isUltra(added)) return next;
  const ultra = streakThroughLatest(sessions, added, prev.ultraStreakDate, prev.ultraStreak, true);
  return { ...next, ultraStreakDate: ultra.date, ultraStreak: ultra.count,
    ultraStreakBest: Math.max(prev.ultraStreakBest || 0, ultra.count) };
}

// 주·월 합계와 비교 기간, 공부한 날 수는 날짜별 공부 시간으로 정해진다.
export function reportDayKey(sessions) {
  const totals = new Map();
  for (const s of sessions) totals.set(s.date, (totals.get(s.date) || 0) + (s.durationSec || 0));
  return JSON.stringify([...totals]);
}
