// 알림 맞추기 — 기기(OS 예약 저장소)만 대역이고 줄 세우기·지우기·걸기는 진짜다 (2026-12-23).
// 12/22 구현을 두 번 검토해 나온 것들: 지운 계획이 먼저 울림 · 끈 알림이 되살아남 · 실패하면 멀쩡한 것까지 지움 · 앞당긴 계획의
// 옛 알림이 남음 · 정각 직전에 다시 걸다 사라짐 · 아이폰 64개
import { createNotifSync } from '../notifSync';

const MIN = 60 * 1000;
const flush = async () => { for (let i = 0; i < 60; i++) await jest.advanceTimersByTimeAsync(0); };

// 예약 저장소 대역. holding에 넣은 종류는 답을 붙잡았다가 answer()로 하나씩 푼다 — 늦게 답한 일은 답하는 순간 먹힌다.
// fail에 넣은 종류(또는 「종류 id」)는 실패한다
function phone(os = 'android') {
  const store = new Map();
  const calls = [];
  const held = [];
  const holding = new Set();
  const fail = new Set();
  let most = 0;
  const act = (kind, id, effect) => {
    calls.push(id ? `${kind} ${id}` : kind);
    if (fail.has(kind) || fail.has(`${kind} ${id}`)) return Promise.reject(new Error(kind));
    const done = () => { const v = effect(); most = Math.max(most, store.size); return v; };
    if (!holding.has(kind)) return Promise.resolve().then(done);
    return new Promise(resolve => held.push(() => resolve(done())));
  };
  const api = {
    SchedulableTriggerInputTypes: { DATE: 'date' },
    getAllScheduledNotificationsAsync: () => act('list', null, () => [...store.keys()].map(identifier => ({ identifier }))),
    cancelScheduledNotificationAsync: id => act('cancel', id, () => { store.delete(id); }),
    scheduleNotificationAsync: r => act('schedule', r.identifier, () => { store.set(r.identifier, r); return r.identifier; }),
  };
  return {
    sync: createNotifSync(api, os), store, calls, holding, fail, held,
    ids: () => [...store.keys()].sort(),
    answer: async () => { held.shift()(); await flush(); },
    most: () => most,
    did: kind => calls.filter(c => c.startsWith(kind)),
  };
}

// 지금 걸려 있어야 할 것 — list를 바꾸면 다음에 셀 때 바뀐다
const spec = (id, minutes = 60) => ({ id, atMs: Date.now() + minutes * MIN, title: `${id} 제목`, body: `${id} 내용` });
const jobOf = (list, over = {}) => ({
  mine: id => id.startsWith('p-'),
  ready: () => Promise.resolve(),
  specs: now => list.filter(s => s.atMs > now),
  ...over,
});

beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(new Date(2026, 11, 23, 9)); });
afterEach(() => jest.useRealTimers());

test('필요 없는 것을 다 지운 다음에 건다 — 그대로 둘 것은 지우지 않고 덮어 건다', async () => {
  const p = phone();
  await p.sync('p', jobOf([spec('p-a'), spec('p-old'), spec('p-old2')]));
  p.calls.length = 0;
  expect(await p.sync('p', jobOf([spec('p-a', 90), spec('p-new')]))).toBe(true);
  expect(p.calls).toEqual(['list', 'cancel p-old', 'cancel p-old2', 'schedule p-a', 'schedule p-new']);
  expect(p.ids()).toEqual(['p-a', 'p-new']);
  expect(p.store.get('p-a').trigger.date.getTime()).toBe(Date.now() + 90 * MIN);
});

test('이미 그대로 걸려 있는 것은 만지지 않는다 — 시각이나 문구가 바뀐 것만 다시 건다', async () => {
  const p = phone();
  const [a, b, c] = [spec('p-a'), spec('p-b'), spec('p-c')];
  await p.sync('p', jobOf([a, b, c]));
  p.calls.length = 0;
  expect(await p.sync('p', jobOf([{ ...a }, { ...b }, { ...c }]))).toBe(true);
  expect(p.calls).toEqual(['list']);
  await p.sync('p', jobOf([{ ...a, atMs: a.atMs + MIN }, { ...b, body: '7일 연속' }, { ...c, title: '새 제목' }]));
  expect(p.did('schedule')).toEqual(['schedule p-a', 'schedule p-b', 'schedule p-c']);
  expect([p.store.get('p-a').trigger.date.getTime(), p.store.get('p-b').content.body, p.store.get('p-c').content.title])
    .toEqual([a.atMs + MIN, '7일 연속', '새 제목']);
});

test('기기에서 사라진 것은 다시 건다 — 전체 알림을 껐다 켜면 모두 지워져 있다', async () => {
  const p = phone();
  const list = [spec('p-a')];
  await p.sync('p', jobOf(list));
  p.store.clear();
  await p.sync('p', jobOf(list));
  expect(p.ids()).toEqual(['p-a']);
});

test('다른 알림은 건드리지 않고, 앞 실행이나 앞 화면이 걸어 둔 제 것은 찾아 지운다', async () => {
  const p = phone();
  ['complete-tmr_1', 'reminder-daily', 'p-from-before'].forEach(id => p.store.set(id, {}));
  await p.sync('p', jobOf([spec('p-a')]));
  expect(p.ids()).toEqual(['complete-tmr_1', 'p-a', 'reminder-daily']);
});

test('알림 모양 — 안드로이드만 채널을 붙인다', async () => {
  for (const os of ['android', 'ios']) {
    const p = phone(os);
    const s = spec('p-a');
    await p.sync('p', jobOf([s]));
    const channel = os === 'android' ? { channelId: 'timer-complete' } : {};
    expect(p.store.get('p-a')).toEqual({
      identifier: 'p-a',
      content: { title: 'p-a 제목', body: 'p-a 내용', sound: 'default', ...channel },
      trigger: { type: 'date', date: new Date(s.atMs), ...channel },
    });
  }
});

describe('실패해도 멀쩡한 알림을 잃지 않는다', () => {
  test('거는 데 실패하면 먼저 걸린 것이 남고, 실패했다고 알린다', async () => {
    const p = phone();
    await p.sync('p', jobOf([spec('p-a'), spec('p-old')]));
    p.fail.add('schedule');
    expect(await p.sync('p', jobOf([spec('p-a', 90), spec('p-new')]))).toBe(false);
    expect(p.ids()).toEqual(['p-a']);
    p.fail.clear();
    expect(await p.sync('p', jobOf([spec('p-a', 90), spec('p-new')]))).toBe(true);
    expect(p.ids()).toEqual(['p-a', 'p-new']);
  });
  test('하나가 실패해도 나머지는 마저 한다', async () => {
    const p = phone();
    ['p-old', 'p-old2'].forEach(id => p.store.set(id, {}));
    p.fail.add('cancel p-old').add('schedule p-a');
    expect(await p.sync('p', jobOf([spec('p-a'), spec('p-b')]))).toBe(false);
    expect(p.ids()).toEqual(['p-b', 'p-old']);
  });
  test('지우지 못한 것만 있어도 실패다 — 끈 알림이 남아 있으니 다시 해야 한다', async () => {
    const p = phone();
    p.store.set('p-old', {});
    p.fail.add('cancel');
    expect(await p.sync('p', jobOf([]))).toBe(false);
  });
  test('예약 목록을 못 읽어도 이번 실행에서 건 것은 지우고, 남길 것은 걸려 있는지 모르니 다시 건다', async () => {
    const p = phone();
    const a = spec('p-a');
    await p.sync('p', jobOf([a, spec('p-old')]));
    p.fail.add('list');
    p.calls.length = 0;
    expect(await p.sync('p', jobOf([a]))).toBe(false);
    expect(p.calls).toEqual(['list', 'cancel p-old', 'schedule p-a']);
    expect(p.ids()).toEqual(['p-a']);
  });
  test('목록을 세다 오류가 나면(깨진 데이터) 아무것도 바꾸지 않고, 다음 부탁은 제대로 한다', async () => {
    const p = phone();
    await p.sync('p', jobOf([spec('p-a')]));
    const broken = jobOf([], { specs: () => { throw new Error('깨진 시간표'); } });
    expect(await p.sync('p', broken)).toBe(false);
    expect(p.ids()).toEqual(['p-a']);
    expect(await p.sync('p', jobOf([spec('p-b')]))).toBe(true);
    expect(p.ids()).toEqual(['p-b']);
  });
});

describe('시각이 된 알림', () => {
  // 안드로이드는 절전 중에 몇 분 늦게 울린다 — 그사이 다시 맞춰도 그 알림이 사라지면 안 된다
  const at = async (minutes, next) => {
    const p = phone();
    const list = [spec('p-a', 10), spec('p-b', 120)];
    await p.sync('p', jobOf(list));
    jest.setSystemTime(Date.now() + minutes * MIN);
    await p.sync('p', next?.(list) ?? jobOf(list));
    return p.ids();
  };
  test('방금 지난 것은 아직 안 울렸으면 그대로 둔다 — 15분이 지나면 치운다', async () => {
    expect(await at(12)).toEqual(['p-a', 'p-b']);
    expect(await at(24)).toEqual(['p-a', 'p-b']);
    expect(await at(26)).toEqual(['p-b']);
  });
  test('시간을 앞당겨 이미 지난 시각이 되었으면 옛 시각의 알림을 치운다', async () => {
    const p = phone();
    const [a, b] = [spec('p-a', 120), spec('p-b')];
    await p.sync('p', jobOf([a, b]));
    await p.sync('p', jobOf([{ ...a, atMs: Date.now() - 5 * MIN }, b]));
    expect(p.ids()).toEqual(['p-b']);
  });
  test('그사이 그 계획을 지웠거나 알림을 껐으면 치운다', async () => {
    expect(await at(12, list => jobOf(list.slice(1)))).toEqual(['p-b']);
    expect(await at(12, () => jobOf([]))).toEqual([]);
  });
  test('거는 사이에 시각이 지난 것은 걸지 않는다 — 지난 시각으로 걸면 안드로이드는 걸려 있던 것까지 지운다', async () => {
    const p = phone();
    const list = [spec('p-a', 1), spec('p-soon', 2), spec('p-z', 60)];
    await p.sync('p', jobOf(list));
    p.calls.length = 0;
    p.holding.add('schedule');
    const done = p.sync('p', jobOf(list.map(s => ({ ...s, body: '바뀐 문구' }))));
    await flush();
    jest.setSystemTime(Date.now() + 3 * MIN); // p-a의 답을 기다리는 사이에 p-soon의 시각이 지났다
    p.holding.clear();
    await p.answer();
    await done;
    expect(p.did('schedule')).toEqual(['schedule p-a', 'schedule p-z']);
    expect(p.ids()).toEqual(['p-a', 'p-soon', 'p-z']);
  });
});

describe('겹친 부탁', () => {
  test('뒤에 온 부탁이 있으면 앞의 것은 하던 자리에서 그만둔다 — 결과는 뒤의 것이다', async () => {
    const p = phone();
    p.holding.add('schedule');
    const first = p.sync('p', jobOf([spec('p-a'), spec('p-b'), spec('p-c')]));
    await flush();
    const second = p.sync('p', jobOf([spec('p-z')]));
    p.holding.clear();
    await p.answer();
    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(p.did('schedule')).toEqual(['schedule p-a', 'schedule p-z']);
    expect(p.ids()).toEqual(['p-z']);
  });
  test('지우는 도중이면 남은 것은 지우지 않는다 — 뒤의 부탁에 다시 필요한 것일 수 있다', async () => {
    const p = phone();
    const list = [spec('p-a'), spec('p-b')];
    await p.sync('p', jobOf(list));
    p.holding.add('cancel');
    p.sync('p', jobOf([]));
    await flush();
    const back = p.sync('p', jobOf(list));
    p.holding.clear();
    await p.answer();
    expect(await back).toBe(true);
    expect(p.did('cancel')).toEqual(['cancel p-a']);
    expect(p.ids()).toEqual(['p-a', 'p-b']);
  });
  test('거는 도중에 껐으면 하나도 남지 않는다', async () => {
    const p = phone();
    p.holding.add('schedule');
    p.sync('p', jobOf([spec('p-a'), spec('p-b')]));
    await flush();
    const off = p.sync('p', jobOf([]));
    p.holding.clear();
    await p.answer();
    await off;
    expect(p.ids()).toEqual([]);
  });
  test('목록의 답을 기다리는 사이에 껐으면 걸지 않는다 — 다시 맞추라는 부탁은 1~2초 뒤에야 온다', async () => {
    const p = phone();
    const list = [spec('p-a')];
    p.holding.add('list');
    const done = p.sync('p', jobOf(list));
    await flush();
    list.length = 0;
    await p.answer();
    await done;
    expect(p.calls).toEqual(['list']);
  });
  test('묶음끼리는 기다리지 않는다', async () => {
    const p = phone();
    p.holding.add('schedule');
    p.sync('p', jobOf([spec('p-a')]));
    await flush();
    p.holding.clear();
    expect(await p.sync('q', jobOf([spec('q-a')], { mine: id => id.startsWith('q-') }))).toBe(true);
    expect(p.ids()).toEqual(['q-a']);
  });
  test('전체 알림을 끌 때의 「모두 지우기」가 끝난 뒤에 시작한다 — 그것이 실패해도 멈추지는 않는다', async () => {
    const p = phone();
    let cleared;
    const done = p.sync('p', jobOf([spec('p-a')], { ready: () => new Promise(r => { cleared = r; }) }));
    await flush();
    expect(p.calls).toEqual([]);
    cleared();
    expect(await done).toBe(true);
    expect(p.ids()).toEqual(['p-a']);
    expect(await p.sync('p', jobOf([spec('p-b')], { ready: () => Promise.reject(new Error('x')) }))).toBe(false);
    expect(p.ids()).toEqual(['p-b']);
  });
});

describe('15초 안에 답이 없다 — 휴대폰을 막 켰을 때 안드로이드는 오래 미루기도 한다', () => {
  const ANSWER = 15000;
  test('넘어가서 나머지를 하고, 실패했다고 알린다', async () => {
    const p = phone();
    p.holding.add('list');
    const done = p.sync('p', jobOf([spec('p-a')]));
    await jest.advanceTimersByTimeAsync(ANSWER);
    expect(await done).toBe(false);
    expect(p.ids()).toEqual(['p-a']);
  });
  test('미뤄 둔 일이 뒤늦게 순서대로 되어도 끈 알림이 남지 않는다', async () => {
    const p = phone();
    ['list', 'schedule', 'cancel'].forEach(kind => p.holding.add(kind));
    p.sync('p', jobOf([spec('p-a')]));
    await jest.advanceTimersByTimeAsync(2 * ANSWER);
    const off = p.sync('p', jobOf([])); // 껐다. 건 것이 되었는지도 모르는 채로
    await jest.advanceTimersByTimeAsync(2 * ANSWER);
    expect(await off).toBe(false);
    while (p.held.length) await p.answer();
    expect(p.calls).toEqual(['list', 'schedule p-a', 'list', 'cancel p-a']);
    expect(p.ids()).toEqual([]);
  });
  test('되었다고 듣지 못한 것은 다음에 다시 건다', async () => {
    const p = phone();
    const list = [spec('p-a')];
    p.holding.add('schedule');
    p.sync('p', jobOf(list));
    await jest.advanceTimersByTimeAsync(ANSWER);
    await p.answer(); // 뒤늦게 되었지만 이쪽은 모른다
    p.holding.clear();
    expect(await p.sync('p', jobOf(list))).toBe(true);
    expect(p.did('schedule')).toHaveLength(2);
  });
});

test('아이폰 64개 — 계획을 통째로 바꿔도 잠깐이라도 넘지 않는다', async () => {
  const p = phone('ios');
  for (let i = 0; i < 42; i++) p.store.set(`other-${i}`, {}); // 연속모드 31 · 이탈 5 · 공부 리마인더 4 · 리포트 2
  const day = name => Array.from({ length: 20 }, (_, i) => spec(`p-${name}${i}`, 60 + i));
  await p.sync('p', jobOf(day('a')));
  await p.sync('p', jobOf(day('b')));
  expect(p.store.size).toBe(62);
  expect(p.most()).toBeLessThanOrEqual(64);
});
