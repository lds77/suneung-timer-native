// src/utils/studyReminderNotif.js
// 공부 리마인더 — 「오늘과 내일, 무엇을 몇 시에 울릴까」 계산 (순수, 테스트 有). 거는 것은 utils/notifSync.
//  · 매일 공부 리마인더 — 정한 시각. 그날 이미 공부했으면 없다
//  · 연속 끊김 위기 알림 — 밤 9시 30분. 5일 넘게 이어 온 사람이 그날 아직 공부하지 않았을 때만. 자정을 넘겨 끝낸 공부는 기록은
//    어제 날짜여도 연속은 오늘 몫까지 세어져 있다(updateStreak) — 그런 날은 끊기지 않으므로 말하지 않는다
// ★내일 것까지만 건다★ — 하루 앱을 안 열어도 오고, 오래 안 쓰는 사람에게 계속 가지는 않는다 (사용자 결정 2026-12-23,
// 플래너 알림과 같다). 전에는 한 번 울린 뒤 앱을 안 열면 「매일」 리마인더가 멈췄다
import { toDateStr } from './format';

const ID = 'reminder-'; // 두 알림 id의 앞머리. 날짜를 안 붙이던 옛 id(reminder-daily · reminder-streak)도 이것으로 찾아 지운다
export const isStudyReminderId = (id) => typeof id === 'string' && id.startsWith(ID);

const STREAK_MIN = 5;
const STREAK_AT = [21, 30];

export const buildStudyReminderSpecs = ({ settings: s, sessions, now = Date.now() }) => {
  if (!s.notifEnabled) return [];
  const dayAt = (plus, h = 0, m = 0) => {
    const d = new Date(now);
    d.setDate(d.getDate() + plus);
    d.setHours(h, m, 0, 0);
    return d;
  };
  return [0, 1].flatMap((plus) => {
    const date = toDateStr(dayAt(plus));
    if ((sessions || []).some(x => x.date === date)) return [];
    // settings.streak은 끊겨도 다음 공부 때까지 옛 값이다. 그 전날까지 이어진 연속만 말한다 — 안 그러면 이미 끊긴 연속을
    // 「오늘 끊겨요」라고 알린다. 내일 것은 오늘 공부한 사람에게만 연속을 말한다
    const streak = s.lastStudyDate >= toDateStr(dayAt(plus - 1)) ? s.streak || 0 : 0;
    const specs = [];
    if (s.dailyReminderEnabled) specs.push({
      id: `${ID}daily-${date}`, atMs: dayAt(plus, s.dailyReminderHour, s.dailyReminderMin).getTime(),
      title: '오늘 공부 시작해볼까?',
      body: streak > 0 ? `${streak}일 연속 공부 중! 오늘도 이어가자!` : '잠깐이라도 좋으니 시작해봐!',
    });
    if (s.streakReminderEnabled && streak >= STREAK_MIN && s.lastStudyDate < date) specs.push({
      id: `${ID}streak-${date}`, atMs: dayAt(plus, ...STREAK_AT).getTime(),
      title: '연속 공부 끊길 위기!', body: `${streak}일 연속이 오늘 끊겨요! 잠깐이라도 공부하자!`,
    });
    return specs;
  }).filter(x => x.atMs > now);
};
