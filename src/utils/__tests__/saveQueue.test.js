// 기록 쓰기 ↔ 타이머 스냅샷 쓰기 순서 (점검 3-3 · 아스트라 재검토 P1-1 · P2-1)
// 실제 storage 모듈에 쓰기 실패를 넣어 본다 — 디스크(mockStore)에 무엇이 남는지가 기준이다.

const mockPlatform = { OS: 'android' };
jest.mock('react-native', () => ({ Platform: mockPlatform }));
let mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn((k) => Promise.resolve(mockStore[k] ?? null)),
    setItem: jest.fn((k, v) => { mockStore[k] = v; return Promise.resolve(); }),
    removeItem: jest.fn((k) => { delete mockStore[k]; return Promise.resolve(); }),
    multiRemove: jest.fn((keys) => { keys.forEach(k => delete mockStore[k]); return Promise.resolve(); }),
  },
}));

const SNAP = '@yeolgong/timerSnapshot';
let S;
let queue;
let storage;
const disk = () => (mockStore[SNAP] ? JSON.parse(mockStore[SNAP]) : null);
// 다음 「기록」 쓰기 한 번만 실패시킨다 (스냅샷 쓰기는 그대로)
const failNextSessionWrite = () => {
  const real = storage.setItem.getMockImplementation();
  let used = false;
  storage.setItem.mockImplementation((k, v) => {
    if (!used && k === '@yeolgong/sessions') { used = true; return Promise.reject(new Error('disk full')); }
    return real(k, v);
  });
};

const running = { savedAt: 1, timers: [{ id: 'f', type: 'free', status: 'running', startedAt: 0, resumedAt: 0, elapsedSecAtResume: 0, elapsedSec: 600 }] };
const paused = { savedAt: 2, timers: [{ ...running.timers[0], status: 'paused', resumedAt: null, elapsedSecAtResume: 600 }] };

beforeEach(async () => {
  jest.resetModules();
  mockStore = {};
  storage = require('@react-native-async-storage/async-storage').default;
  S = require('../storage');
  const { createSaveQueue } = require('../saveQueue');
  queue = createSaveQueue({ saveSessions: S.saveSessions, saveTimerSnapshot: S.saveTimerSnapshot, clearTimerSnapshot: S.clearTimerSnapshot });
  expect(await queue.persistSessions([{ id: 'old', durationSec: 60 }])).toBe(true);
  expect(await queue.requestSnapshot({ snapshot: running })).toBe(true);
});

test('기록 쓰기가 실패한 동안의 일시정지는, 다시 쓰기에 성공하는 순간 디스크에 남는다 (P1-1)', async () => {
  const list = [{ id: 'old', durationSec: 60 }, { id: 'new', durationSec: 30 }];
  failNextSessionWrite();
  expect(await queue.persistSessions(list)).toBe(false);
  expect(await queue.requestSnapshot({ snapshot: paused })).toBe(false); // 막혔다
  expect(disk()).toEqual(running);
  // 2초 뒤 재시도가 성공한다 — 틱이 없어도 일시정지가 디스크에 간다
  expect(await queue.persistSessions(list)).toBe(true);
  expect(disk()).toEqual(paused);
  expect(queue.peek().pending).toBeNull();
});

test('재시도를 다 써도, 복귀·백그라운드에서 다시 맡겨 일시정지를 남긴다 (P1-1)', async () => {
  const list = [{ id: 'old', durationSec: 60 }, { id: 'new', durationSec: 30 }];
  failNextSessionWrite();
  await queue.persistSessions(list);
  await queue.requestSnapshot({ snapshot: paused });
  expect(queue.peek().dirty).toBe(true);
  expect(queue.persistIfBehind(list)).toBe(true); // 같은 목록이어도 실패가 남았으면 다시 맡긴다
  await queue.flush();
  for (let i = 0; i < 20 && disk()?.savedAt !== 2; i++) await Promise.resolve();
  expect(disk()).toEqual(paused);
  expect(queue.persistIfBehind(list)).toBe(false); // 이제 밀린 것이 없다
});

test('기록 effect보다 먼저 온 백그라운드 저장은 그 기록이 실패하면 앞으로 가지 않는다 (P2-1)', async () => {
  const withSet = [{ id: 'old', durationSec: 60 }, { id: 'set1', durationSec: 1500, dedupeKey: 'pomo|p|0|0' }];
  failNextSessionWrite();
  // 화면은 세트를 기록했지만 기록 effect는 아직 — 백그라운드가 먼저 기록부터 맡긴다
  expect(queue.persistIfBehind(withSet)).toBe(true);
  expect(await queue.requestSnapshot({ snapshot: paused })).toBe(false);
  expect(disk()).toEqual(running);
  // 재시도가 성공하면 대기하던 정지 상태를 쓰고 예약된 재시도 타이머도 정리한다.
  expect(await queue.persistSessions(withSet)).toBe(true);
  expect(disk()).toEqual(paused);
});

test('로딩 전(한 번도 맡긴 적 없음)에는 백그라운드가 기록을 쓰지 않는다', () => {
  const { createSaveQueue } = require('../saveQueue');
  const fresh = createSaveQueue({ saveSessions: jest.fn(), saveTimerSnapshot: jest.fn(), clearTimerSnapshot: jest.fn() });
  expect(fresh.persistIfBehind([{ id: 'x' }])).toBe(false);
});

test('막힌 동안의 정리 요청도 기록 쓰기가 성공하면 스냅샷을 지운다', async () => {
  const list = [{ id: 'old', durationSec: 60 }, { id: 'done', durationSec: 600, dedupeKey: 'complete|f|0' }];
  failNextSessionWrite();
  expect(await queue.persistSessions(list)).toBe(false);
  expect(await queue.requestSnapshot({ clear: true })).toBe(false);
  expect(disk()).toEqual(running);
  expect(await queue.persistSessions(list)).toBe(true);
  expect(disk()).toBeNull();
});

test('막힌 동안 여러 번 요청하면 가장 마지막 것만 쓴다', async () => {
  const list = [{ id: 'old', durationSec: 60 }, { id: 'n', durationSec: 5 }];
  failNextSessionWrite();
  await queue.persistSessions(list);
  await queue.requestSnapshot({ snapshot: paused });
  const later = { ...running, savedAt: 3 };
  await queue.requestSnapshot({ snapshot: later });
  expect(await queue.persistSessions(list)).toBe(true);
  expect(disk()).toEqual(later);
});

// 재검토 2 P1-B — 기록은 성공했는데 스냅샷 쓰기 자체가 실패하면, 들고 있던 요청이 다시 쓰이지 않았다
describe('스냅샷 쓰기 자체의 실패', () => {
  const failNextSnapshotWrite = () => {
    const real = storage.setItem.getMockImplementation();
    let used = false;
    storage.setItem.mockImplementation((k, v) => {
      if (!used && k === SNAP) { used = true; return Promise.reject(new Error('io')); }
      return real(k, v);
    });
  };

  test('실패한 일시정지는 정해 둔 시각에 다시 써서 디스크에 남긴다', async () => {
    const { createSaveQueue } = require('../saveQueue');
    const timers = [];
    const q = createSaveQueue({ saveSessions: S.saveSessions, saveTimerSnapshot: S.saveTimerSnapshot,
      clearTimerSnapshot: S.clearTimerSnapshot, schedule: (fn, ms) => { timers.push({ fn, ms }); return timers.length; } });
    await q.persistSessions([{ id: 'old', durationSec: 60 }]);
    failNextSnapshotWrite();
    expect(await q.requestSnapshot({ snapshot: paused })).toBe(false);
    expect(disk()).toEqual(running);
    expect(timers.map(t => t.ms)).toEqual([2000]);
    await timers[0].fn();
    for (let i = 0; i < 20 && disk()?.savedAt !== 2; i++) await Promise.resolve();
    expect(disk()).toEqual(paused);
  });

  test('실패한 정리 요청도 복귀·백그라운드에서 다시 쓴다 (기록이 밀리지 않았어도)', async () => {
    const list = [{ id: 'old', durationSec: 60 }];
    await queue.persistSessions(list);
    const real = storage.removeItem.getMockImplementation();
    storage.removeItem.mockImplementationOnce(() => Promise.reject(new Error('io')));
    expect(await queue.requestSnapshot({ clear: true })).toBe(false);
    expect(disk()).toEqual(running);
    expect(queue.persistIfBehind(list)).toBe(false); // 기록은 밀리지 않았다 — 그래도 스냅샷은 다시 쓴다
    for (let i = 0; i < 20 && disk() !== null; i++) await Promise.resolve();
    expect(disk()).toBeNull();
    storage.removeItem.mockImplementation(real);
  });
});

// 재검토 2 P2-A — 앱을 켜고 첫 기록 쓰기 전에 백그라운드 저장이 오면, 스냅샷만 앞으로 갔다
test('첫 기록 쓰기 전에는 스냅샷을 들고만 있다가 첫 쓰기가 성공하면 쓴다', async () => {
  const { createSaveQueue } = require('../saveQueue');
  const q = createSaveQueue({ saveSessions: S.saveSessions, saveTimerSnapshot: S.saveTimerSnapshot, clearTimerSnapshot: S.clearTimerSnapshot });
  expect(q.persistIfBehind([{ id: 'set1', durationSec: 1500 }])).toBe(false);
  expect(await q.requestSnapshot({ snapshot: paused })).toBe(false);
  expect(disk()).toEqual(running); // 앞으로 가지 않았다
  failNextSessionWrite();
  expect(await q.persistSessions([{ id: 'set1', durationSec: 1500 }])).toBe(false);
  expect(disk()).toEqual(running); // 첫 기록이 실패하면 여전히 그대로
  expect(await q.persistSessions([{ id: 'set1', durationSec: 1500 }])).toBe(true);
  expect(disk()).toEqual(paused);
});

test('같은 목록을 쓰는 중에 또 맡기면 한 번만 쓴다', async () => {
  const list = [{ id: 'old', durationSec: 60 }, { id: 'x', durationSec: 1 }];
  storage.setItem.mockClear();
  const a = queue.persistSessions(list);
  const b = queue.persistSessions(list);
  expect(b).toBe(a);
  await a;
  expect(storage.setItem.mock.calls.filter(c => c[0] === '@yeolgong/sessions')).toHaveLength(1);
});

// 재검토 3 P2-1 — 옛 요청의 15초 재시도 예약이 남아, 새 요청이 실패해도 2초 재시도를 못 걸었다
test('새 요청은 옛 재시도 예약을 걷고 제 재시도를 2초부터 건다', async () => {
  const { createSaveQueue } = require('../saveQueue');
  const scheduled = [];
  const cancelled = [];
  const q = createSaveQueue({
    saveSessions: async () => true,
    saveTimerSnapshot: async () => false,
    clearTimerSnapshot: async () => false,
    schedule: (fn, ms) => { scheduled.push({ fn, ms }); return scheduled.length; },
    cancelSchedule: (h) => cancelled.push(h),
  });
  await q.persistSessions([]);
  await q.requestSnapshot({ snapshot: paused });
  await scheduled[0].fn(); // 2초 재시도 실패 → 5초
  await scheduled[1].fn(); // 5초 재시도 실패 → 15초
  expect(scheduled.map(s => s.ms)).toEqual([2000, 5000, 15000]);
  await q.requestSnapshot({ clear: true }); // 새 요청도 실패
  expect(cancelled).toEqual([3]); // 15초 예약을 걷었다
  expect(scheduled[3].ms).toBe(2000);
});

// 위젯으로 시작한 타이머는 디스크에 남은 뒤에야 「시작했다」고 본다 (재검토 6 P2)
describe('저장된 순간을 알린다', () => {
  const { createSaveQueue } = require('../saveQueue');
  const make = (over = {}) => {
    const saved = jest.fn();
    const io = { saveSessions: jest.fn(async () => true), saveTimerSnapshot: jest.fn(async () => true), clearTimerSnapshot: jest.fn(async () => true), ...over };
    return { saved, io, q: createSaveQueue({ ...io, onSnapshotSaved: saved, schedule: () => 0, cancelSchedule: () => {} }) };
  };
  test('기록 쓰기를 기다리던 스냅샷이 실제로 저장된 때 한 번', async () => {
    const { saved, q } = make();
    const snapshot = { timers: [{ id: 't' }] };
    await q.requestSnapshot({ snapshot });
    expect(saved).not.toHaveBeenCalled(); // 첫 기록 쓰기 전이라 들고만 있다
    await q.persistSessions([]);
    expect(saved.mock.calls).toEqual([[snapshot]]);
  });
  test('실패했을 때와 정리할 때는 부르지 않는다', async () => {
    const { saved, q } = make({ saveTimerSnapshot: async () => false });
    await q.persistSessions([]);
    await q.requestSnapshot({ snapshot: { timers: [] } });
    await q.requestSnapshot({ clear: true });
    expect(saved).not.toHaveBeenCalled();
  });
});
