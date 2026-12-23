// 공부 리마인더 목록 — 오늘과 내일, 무엇을 몇 시에 (2026-12-23)
import { buildStudyReminderSpecs, isStudyReminderId } from '../studyReminderNotif';

const at = (h, m = 0, day = 23) => new Date(2026, 11, day, h, m).getTime();
const ON = { notifEnabled: true, dailyReminderEnabled: true, dailyReminderHour: 18, dailyReminderMin: 30,
  streakReminderEnabled: true, streak: 7, lastStudyDate: '2026-12-22' };
const studied = (...days) => days.map(d => ({ id: d, date: `2026-12-${d}`, durationSec: 600 }));
// [id, 'MM-DD HH:MM', 문구 첫 낱말]
const list = (over, sessions = [], now = at(9)) => buildStudyReminderSpecs({ settings: { ...ON, ...over }, sessions, now })
  .map(s => [s.id, new Date(s.atMs).toLocaleString('sv').slice(5, 16)]);
const DAILY = d => [`reminder-daily-2026-12-${d}`, `12-${d} 18:30`];
const STREAK = d => [`reminder-streak-2026-12-${d}`, `12-${d} 21:30`];

test('아직 공부하지 않았으면 오늘 것과 내일 것 — 연속 알림은 이어 온 오늘만', () => {
  expect(list()).toEqual([DAILY(23), STREAK(23), DAILY(24)]);
});
test('오늘 공부했으면 오늘 것은 없고, 이어진 연속을 내일 알린다', () => {
  expect(list({ streak: 8, lastStudyDate: '2026-12-23' }, studied(23))).toEqual([DAILY(24), STREAK(24)]);
});
test('시각이 지났으면 그 알림은 빠지고 내일 것은 남는다', () => {
  expect(list({}, [], at(19))).toEqual([STREAK(23), DAILY(24)]);
  expect(list({}, [], at(18, 30))).toEqual([STREAK(23), DAILY(24)]); // 정각이면 이미 지난 것이다
  expect(list({}, [], at(22))).toEqual([DAILY(24)]);
});
test('문구 — 이어 온 연속이 있을 때만 며칠째인지 말한다', () => {
  const bodies = (over, sessions, now = at(9)) => buildStudyReminderSpecs({ settings: { ...ON, ...over }, sessions, now }).map(s => s.body);
  expect(bodies({}, [])).toEqual(['7일 연속 공부 중! 오늘도 이어가자!', '7일 연속이 오늘 끊겨요! 잠깐이라도 공부하자!', '잠깐이라도 좋으니 시작해봐!']);
  expect(bodies({ streak: 8, lastStudyDate: '2026-12-23' }, studied(23)))
    .toEqual(['8일 연속 공부 중! 오늘도 이어가자!', '8일 연속이 오늘 끊겨요! 잠깐이라도 공부하자!']);
});
test('이미 끊긴 연속은 말하지 않는다 — settings.streak은 다음 공부 때까지 옛 값이다', () => {
  const specs = buildStudyReminderSpecs({ settings: { ...ON, lastStudyDate: '2026-12-21' }, sessions: [], now: at(9) });
  expect(specs.map(s => s.id)).toEqual(['reminder-daily-2026-12-23', 'reminder-daily-2026-12-24']);
  expect(new Set(specs.map(s => s.body))).toEqual(new Set(['잠깐이라도 좋으니 시작해봐!']));
  // 한 번도 공부한 적 없는 사람
  expect(list({ streak: 0, lastStudyDate: '' })).toEqual([DAILY(23), DAILY(24)]);
});
test('오늘 몫까지 이미 세어진 연속은 「오늘 끊겨요」라고 하지 않는다 — 자정을 넘겨 끝낸 공부 · 오늘 기록을 지운 뒤', () => {
  const counted = { streak: 6, lastStudyDate: '2026-12-23' };
  expect(list(counted, studied(22))).toEqual([DAILY(23), DAILY(24), STREAK(24)]); // 기록은 시작한 날(어제) 것이다
  expect(list(counted, [])).toEqual([DAILY(23), DAILY(24), STREAK(24)]);
});
test('연속 알림은 5일부터', () => {
  expect(list({ streak: 4 })).toEqual([DAILY(23), DAILY(24)]);
  expect(list({ streak: 5 })).toEqual([DAILY(23), STREAK(23), DAILY(24)]);
});
test('꺼 둔 것은 걸지 않는다', () => {
  expect(list({ dailyReminderEnabled: false })).toEqual([STREAK(23)]);
  expect(list({ streakReminderEnabled: false })).toEqual([DAILY(23), DAILY(24)]);
  expect(list({ dailyReminderEnabled: false, streakReminderEnabled: false })).toEqual([]);
  expect(list({ notifEnabled: false })).toEqual([]);
});
test('달과 해가 바뀌어도 내일이다', () => {
  expect(list({ streakReminderEnabled: false }, [], at(9, 0, 31))).toEqual([
    ['reminder-daily-2026-12-31', '12-31 18:30'], ['reminder-daily-2027-01-01', '01-01 18:30']]);
});
test('제 것만 알아본다 — 날짜를 안 붙이던 옛 id도 제 것이다', () => {
  expect(['reminder-daily-2026-12-23', 'reminder-daily', 'reminder-streak'].every(isStudyReminderId)).toBe(true);
  expect(['planner-pre-p1', 'report-weekly', 'complete-tmr_1', undefined].some(isStudyReminderId)).toBe(false);
});
