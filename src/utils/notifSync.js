// src/utils/notifSync.js
// 목록이 통째로 바뀌는 알림(플래너 알림 · 공부 리마인더)을 「지금 걸려 있어야 할 것」과 맞춘다 (테스트 有).
// 무엇을 몇 시에 울릴지는 utils/plannerNotif · utils/studyReminderNotif, 언제 다시 맞추는지는 hooks/useNotifResync.
//
// 규칙 (2026-12-23 — 12/22 구현을 두 번 검토해 나온 것들)
// - 묶음마다 한 줄이다. 뒤에 온 부탁이 있으면 앞의 것은 하던 자리에서 그만둔다 — 뒤의 것이 지금 상태로 처음부터 맞춘다.
//   화면이 다시 만들어져도(프로세스는 그대로) 줄은 하나여야 해서, 만들어 둔 것 하나를 모듈에 두고 같이 쓴다.
// - ★먼저 지우고, 그다음에 건다★ — 새로 거는 동안 지운 계획·끝낸 계획의 알림이 먼저 울리지 않고, 아이폰의 상한(앱 하나에
//   64개)도 잠깐이라도 넘지 않는다. 내용이 바뀐 것은 지우지 않고 같은 id로 덮어 건다 — 거는 데 실패해도 먼저 것이 남는다.
// - 이미 그대로 걸려 있으면 만지지 않는다. 정각 직전에 다시 걸면 안드로이드는 「지난 시각」이라며 걸려 있던 것까지 지우고,
//   앱을 나갈 때 시키는 일이 적을수록 다 끝난다.
// - 방금 시각이 된 것은 새 목록에 없어도 지우지 않는다. 안드로이드는 절전 중에 몇 분 늦게 울린다. 바로 그 시각으로 걸어 둔 것만
//   그렇다 — 시간을 앞당긴 계획의 옛 알림은 치운다.
// - 기기가 15초 안에 답하지 않으면 실패로 치고 넘어간다 (휴대폰을 막 켰을 때 안드로이드는 오래 미루기도 한다). 순서는 어긋나지
//   않는다 — 기기는 먼저 시킨 것부터 한다. 하나라도 실패했으면 false로 끝나고, 부른 쪽이 나중에 다시 부른다.

const ANSWER_MS = 15 * 1000;
const DUE_MS = 15 * 60 * 1000;

// 기기에 시키는 일 하나 — 되면 { value }, 실패하거나 제때 답이 없으면 null
const step = (work) => new Promise((resolve) => {
  const timer = setTimeout(() => resolve(null), ANSWER_MS);
  Promise.resolve().then(work).then(value => ({ value }), () => null)
    .then((answer) => { clearTimeout(timer); resolve(answer); });
});

/**
 * @param api expo-notifications (테스트는 대역을 넣는다)
 * @param os  Platform.OS
 * @returns (묶음 이름, job) => Promise<boolean> — 다 맞췄거나 뒤의 부탁에 넘겼으면 true
 *
 * job = {
 *   mine:  (id) => boolean        이 묶음이 건 알림인가. 남은 예약을 찾아 지울 때 본다
 *   specs: (now) => [{ id, atMs, title, body }]   now에 걸려 있어야 할 것. 꺼져 있으면 빈 목록. 부를 때마다 지금 상태로 센다
 *   ready: () => Promise          이것이 끝난 뒤에 시작한다 (전체 알림을 끌 때의 「모두 지우기」)
 * }
 */
export const createNotifSync = (api, os) => {
  const groups = new Map();
  const android = os === 'android' ? { channelId: 'timer-complete' } : null;

  const syncOnce = async (g, turn) => {
    const { mine, specs, ready } = g.job;
    const replaced = () => g.asked !== turn;
    if (replaced()) return true;
    let ok = !!await step(ready);
    if (replaced()) return true;
    // 기기에 물어본 목록이 정본이다 — 앞 실행이 건 것까지 찾는다. 못 읽었으면 이번 실행에서 건 것만이라도 본다
    const listed = await step(() => api.getAllScheduledNotificationsAsync());
    if (!listed) ok = false;
    const there = new Set(listed ? listed.value.map(r => r.identifier).filter(mine) : g.set.keys());

    const now = Date.now(); // 답을 다 들은 뒤에 센다 — 기다리는 사이에 끄거나 고친 것까지 본다
    const wanted = specs(now);
    const due = specs(now - DUE_MS).filter(s => s.atMs <= now && g.set.get(s.id)?.atMs === s.atMs);
    const keep = new Set([...wanted, ...due].map(s => s.id));

    for (const id of there) {
      if (keep.has(id)) continue;
      if (replaced()) return true;
      if (await step(() => api.cancelScheduledNotificationAsync(id))) g.set.delete(id);
      else ok = false;
    }
    for (const spec of wanted) {
      const { id, atMs, title, body } = spec;
      if (replaced()) return true;
      const had = listed && there.has(id) && g.set.get(id);
      if (had && had.atMs === atMs && had.title === title && had.body === body) continue;
      if (atMs <= Date.now()) continue; // 거는 사이에 지났다
      g.set.set(id, null); // 되었다고 듣기 전에는 무엇이 걸렸는지 모른다
      if (await step(() => api.scheduleNotificationAsync({
        identifier: id,
        content: { title, body, sound: 'default', ...android },
        trigger: { type: api.SchedulableTriggerInputTypes.DATE, date: new Date(atMs), ...android },
      }))) g.set.set(id, spec);
      else ok = false;
    }
    return ok;
  };

  return (name, job) => {
    if (!groups.has(name)) groups.set(name, { asked: 0, set: new Map(), chain: Promise.resolve(true) }); // set: 이번 실행에서 건 것
    const g = groups.get(name);
    g.job = job;
    const turn = ++g.asked;
    // 목록을 세다 오류가 나면(깨진 데이터) 아무것도 바꾸지 않고 실패로 끝난다 — 줄은 이어진다
    g.chain = g.chain.then(() => syncOnce(g, turn)).catch(() => false);
    return g.chain;
  };
};
