import { toDateStr } from './format';
import { isRealDateStr } from './backupCheck';

const previousDay = date => {
  const d = new Date(date + 'T12:00:00');
  d.setDate(d.getDate() - 1);
  return toDateStr(d);
};

export const streakCount = count => Number.isSafeInteger(count) && count > 0 ? count : 0;

// 표시와 알림에서만 만료를 판단한다. 저장된 날짜와 최장 기록은 건드리지 않는다.
export const currentStreak = (count, date, today) =>
  isRealDateStr(today) && (date === today || date === previousDay(today)) ? streakCount(count) : 0;

export function streakAfterSession(prev, added, today) {
  const date = added?.date;
  if (!isRealDateStr(date) || date > today || !Number.isFinite(added.durationSec) || added.durationSec <= 0) return prev;

  const advances = last => !isRealDateStr(last) || last < date;
  const yesterday = previousDay(date);
  let next = prev;
  if (advances(prev.lastStudyDate)) {
    const streak = prev.lastStudyDate === yesterday ? streakCount(prev.streak) + 1 : 1;
    next = { ...prev, lastStudyDate: date, streak };
  }
  if (added.focusMode === 'screen_on' && added.ultraFocusLevel === 'exam' && advances(prev.ultraStreakDate)) {
    const ultraStreak = prev.ultraStreakDate === yesterday ? streakCount(prev.ultraStreak) + 1 : 1;
    next = { ...next, ultraStreakDate: date, ultraStreak,
      ultraStreakBest: Math.max(streakCount(prev.ultraStreakBest), ultraStreak) };
  }
  return next;
}

// 주·월 합계와 비교 기간, 공부한 날 수는 날짜별 공부 시간으로 정해진다.
export function reportDayKey(sessions) {
  const totals = new Map();
  for (const s of sessions) totals.set(s.date, (totals.get(s.date) || 0) + (s.durationSec || 0));
  return JSON.stringify([...totals]);
}
