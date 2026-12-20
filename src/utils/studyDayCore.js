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

// 구버전은 종료일로 연속일을 올렸다. 자정을 넘겼거나 원래 종료일을 잃은 구간은
// 삭제와 잘못된 날짜를 구분할 수 없으므로 실제 시작일만 쓴다. 종료일 자체를 더하지 않는다.
function ambiguousLegacySession(s) {
  if (s.edited) return true;
  const end = s.spanEndAt ?? s.endedAt ?? (s.startedAt + s.durationSec * 1000);
  return Number.isFinite(end) && toDateStr(new Date(end)) > s.date;
}

function streakThroughLatest(sessions, added, lastDate, count, ultra, today, byStart) {
  const days = new Set();
  const zero = new Set();
  const first = lastDate && lastDate <= today && Number.isSafeInteger(count) && count > 0
    ? daysBefore(lastDate, count - 1) : null;
  const credited = date => first && date >= first && date <= lastDate;
  const beforeFirst = first && daysBefore(first);
  let keepDeleted = true;
  const collect = s => {
    if (!s?.date || s.date > today || (ultra && !isUltra(s))) return;
    if (!(s.durationSec > 0)) { zero.add(s.date); return; }
    if (s.manual) {
      // 당일에 인정한 직접 입력만 유지한다. 과거 날짜 입력으로 빈 날을 채우지 않는다.
      if (!ultra && (s.date === today || credited(s.date))) days.add(s.date);
    } else {
      if (!byStart && beforeFirst && s.date >= beforeFirst && s.date < lastDate && ambiguousLegacySession(s)) {
        keepDeleted = false;
      }
      days.add(s.date);
    }
  };
  sessions.forEach(collect);
  collect(added);
  // 구버전은 목표가 어제 끝나도 복귀한 오늘을 인정할 수 있었다. 저장 구간 직전까지
  // 실제 기록이 이어지면, 빈 날짜까지 채워 그 둘을 잇지 않고 확인된 공부일만 센다.
  if (!byStart && days.has(beforeFirst)) keepDeleted = false;
  // 이미 인정한 공부일은 기록을 지워도 유지한다. 0초만 남은 날은 제외한다.
  const kept = date => keepDeleted && credited(date) && !zero.has(date);
  let latest = kept(lastDate) ? lastDate : '';
  for (const date of days) if (date > latest) latest = date;
  let length = 0;
  for (let d = latest; days.has(d) || kept(d); d = daysBefore(d)) length++;
  return { date: latest, count: length };
}

export function streakAfterSession(prev, sessions, added, today = getToday()) {
  const normal = streakThroughLatest(sessions, added, prev.lastStudyDate, prev.streak, false, today, prev.streakByStart);
  const ultra = streakThroughLatest(sessions, added, prev.ultraStreakDate, prev.ultraStreak, true, today, prev.streakByStart);
  // 복원으로 어제 기록이 뒤늦게 들어올 수 있다. 만료 여부는 화면과 알림에서만 판단한다.
  return { ...prev, streakByStart: true, lastStudyDate: normal.date, streak: normal.count,
    ultraStreakDate: ultra.date, ultraStreak: ultra.count,
    ultraStreakBest: Math.max(prev.ultraStreakBest || 0, ultra.count) };
}

// 주·월 합계와 비교 기간, 공부한 날 수는 날짜별 공부 시간으로 정해진다.
export function reportDayKey(sessions) {
  const totals = new Map();
  for (const s of sessions) totals.set(s.date, (totals.get(s.date) || 0) + (s.durationSec || 0));
  return JSON.stringify([...totals]);
}
