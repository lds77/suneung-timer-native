import { createLoungeLedger, loungePeers, workKey } from '../loungeOverlap';
const at = 1700000000000;
const t = { id: 't', startedAt: at, resumedAt: at, status: 'running', type: 'countdown', totalSec: 120 };
const room = 'STUDY2', key = workKey(t);
const peers = new Map([['a', at + 120000], ['b', at + 120000]]);
test('two peers count once, pause and private rooms count zero', () => {
  const l = createLoungeLedger();
  l.sample(room, peers, [t], at);
  l.sample(room, peers, [{ ...t, status: 'paused' }], at + 10000);
  l.sample(room, peers, [t], at + 20000);
  l.sample('ABCDEF', peers, [t], at + 30000);
  expect(l.seconds(key, 120, at + 40000)).toBe(20);
});
test('scheduled ending, peer stop and blind intervals', () => {
  const l = createLoungeLedger();
  l.sample(room, new Map([['a', at + 7000]]), [t], at);
  l.sample(room, peers, [t], at + 10000, { a: { endedAt: at + 5000 } });
  expect(l.seconds(key, 120, at + 10000)).toBe(5);
  l.sample(room, peers, [t], at + 80000);
  expect(l.seconds(key, 120, at + 80000)).toBe(5);
  const r = createLoungeLedger(); r.restore(l.snapshot());
  expect(r.seconds(key, 120, at + 100000)).toBe(5);
});
test('local planned end is exact and clock rollback cannot add negative seconds', () => {
  const l = createLoungeLedger(); l.sample(room, peers, [{ ...t, totalSec: 3 }], at);
  expect(l.seconds(key, 120, at + 5000)).toBe(3);
  expect(l.seconds(key, 120, at - 5000)).toBe(0);
});
test('phase ids match persisted records and exclude both kinds of sequence breaks', () => {
  expect(workKey({ ...t, type: 'pomodoro', pomoPhase: 'work', pomoSet: 2 })).toBe(['pomo', 't', at, 2].join('|'));
  expect(workKey({ ...t, type: 'sequence', seqPhase: 'work', seqIndex: 2 })).toBe(['seq', 't', 2, at].join('|'));
  for (const fields of [{type:'lap'}, {type:'pomodoro',pomoPhase:'break'}, {type:'sequence',seqPhase:'break'},
    {type:'sequence',seqPhase:'work',seqIndex:0,seqItems:[{isBreak:true}]}]) expect(workKey({...t,...fields})).toBeNull();
});
test('self, breaks and expired sessions never occupy the next desk', () => {
  const active = { state: 'studying', startedAt: at, updatedAt: at };
  const result = loungePeers({ me: active, a: active, b: { ...active, subjectLabel:'휴식 중' },
    c: { ...active, plannedEndAt: at + 100 }, d: { state:'idle', endedAt: at } }, 'me', at+500);
  expect([...result.active.keys()]).toEqual(['a']); expect(result.warm).toBeGreaterThan(0);
});

test('after suspension union only confirmed work in the current room', () => {
  const confirmed = (a,b) => ({ workWindow: { from: at+a*1000, until: at+b*1000, closed: true } });
  const states = { a: confirmed(10,40), b: confirmed(20,50), me: confirmed(0,80) };
  for (const [roomId, fresh, expected] of [[room,true,40],[room,false,0],["STUDY3",true,0]]) {
    const ledger = createLoungeLedger();
    ledger.sample(room, peers, [t], at, {}, 'me');
    ledger.sample(roomId, peers, [t], at+80000, states, 'me', fresh);
    expect(ledger.seconds(key, 120, at+80000)).toBe(expected);
  }
});

test('a late snapshot can confirm a missed interval once after the app wakes', () => {
  const ledger = createLoungeLedger();
  ledger.sample(room, peers, [t], at, {}, 'me');
  ledger.sample(room, new Map(), [t], at+80000, {}, 'me', false);
  const status = { a: { workWindow: { from: at+5000, until: at+45000, closed: true } } };
  ledger.sample(room, new Map(), [t], at+81000, status, 'me');
  ledger.sample(room, new Map(), [t], at+82000, status, 'me');
  expect(ledger.seconds(key, 120, at+82000)).toBe(40);
});

describe('review 2026-12-02', () => {
  const { loungePeers: peersOf } = require('../loungeOverlap');
  const MIN = 60000, T0 = 1800000000000;
  const free = { id: 'f', type: 'free', startedAt: T0, resumedAt: T0, status: 'running', elapsedSecAtResume: 0 };
  const peerAt = (from, to, now, withWindow) => {
    if (now < T0 + from * MIN) return { state: 'idle', updatedAt: T0 };
    const closed = now >= T0 + to * MIN;
    const base = closed ? { state: 'idle', endedAt: T0 + to * MIN, updatedAt: T0 + to * MIN, subjectLabel: '' }
      : { state: 'studying', startedAt: T0 + from * MIN, updatedAt: now, mode: 'book', subjectLabel: '수학' };
    return withWindow ? { ...base, workWindow: { timer: T0 + from * MIN, from: T0 + from * MIN, until: closed ? T0 + to * MIN : T0 + from * MIN + 5 * 3600000, closed } } : base;
  };
  const together = (minutes, withWindow) => {
    const l = createLoungeLedger();
    for (const m of minutes) {
      const now = T0 + m * MIN;
      const status = { me: { state: 'studying' }, a: peerAt(0, 10, now, withWindow), b: peerAt(5, 15, now, withWindow) };
      l.sample('STUDY2', peersOf(status, 'me', now).active, [free], now, status, 'me', true);
    }
    return l.seconds(workKey(free), 20 * 60, T0 + 20 * MIN);
  };
  test('me 20 min, A 0-10 and B 5-15 overlap 15 min — sampled every 15 s, or across a lock with peers\' work windows', () => {
    expect(together(Array.from({ length: 81 }, (_, i) => i / 4), false)).toBe(15 * 60);
    expect(together([0, 20], true)).toBe(15 * 60);
    // Known limit: a locked phone cannot see peers that publish no work window (older app or unpublished rules)
    expect(together([0, 20], false)).toBe(0);
  });
});

// 2026-12-02 아스트라 검증 — 휴식 전환을 못 알린 상대의 뽀모도로 휴식이 함께한 시간에 들어가던 것
test("a peer's published work end stops the shared time even when the break was never announced", () => {
  const MIN = 60000, T0 = 1800000000000;
  const mine = { id: 'm', type: 'free', startedAt: T0, resumedAt: T0, status: 'running', elapsedSecAtResume: 0 };
  // 상대: 뽀모도로 25분 세트 — workWindow.until = 25분, 그 뒤 상태 전송이 없다(잠금)
  const peer = { state: 'studying', startedAt: T0, updatedAt: T0, mode: 'book', subjectLabel: '영어',
    workWindow: { timer: T0, from: T0, until: T0 + 25 * MIN, closed: false } };
  const l = createLoungeLedger();
  for (let i = 0; i <= 30 * 4; i++) {
    const now = T0 + i * 15000;
    const status = { me: { state: 'studying' }, p: peer };
    l.sample('STUDY2', loungePeers(status, 'me', now).active, [mine], now, status, 'me', false);
  }
  expect(l.seconds(workKey(mine), 30 * 60, T0 + 30 * MIN)).toBe(25 * 60);
});

// 2026-12-02 아스트라 검증 P2-1 — 잠금 복귀 순서에 따라 함께한 시간이 0초로 남던 것
describe('late confirmation after waking', () => {
  const MIN = 60000, T0 = 1800000000000;
  const mine = { id: 'w', type: 'countdown', totalSec: 20 * 60, startedAt: T0, resumedAt: T0, status: 'running', elapsedSecAtResume: 0 };
  const k = workKey(mine);
  const open = updated => ({ state: 'studying', startedAt: T0, updatedAt: updated, mode: 'book', subjectLabel: '국어',
    workWindow: { timer: T0, from: T0, until: T0 + 5 * 3600000, closed: false } });
  const closed = { state: 'idle', endedAt: T0 + 10 * MIN, updatedAt: T0 + 10 * MIN, subjectLabel: '',
    workWindow: { timer: T0, from: T0, until: T0 + 10 * MIN, closed: true } };
  const lockedThenDone = () => {
    const l = createLoungeLedger();
    l.sample('STUDY2', new Map([['p', T0 + 3600000]]), [mine], T0, { p: open(T0) }, 'me');
    // 20분 뒤 깨어남 — 타이머가 먼저 완료(실행 중 아님), 방 상태는 아직 안 옴
    l.sample('STUDY2', new Map(), [{ ...mine, status: 'completed' }], T0 + 20 * MIN, undefined, 'me', false);
    return l;
  };
  test('a session recorded before the room snapshot is credited when the snapshot confirms it', () => {
    const l = lockedThenDone();
    expect(l.seconds(k, 20 * 60, T0 + 20 * MIN)).toBe(0);           // 기록 시점에는 0초
    l.hold(k, T0 + 50 * MIN);
    l.prune(new Set(), T0 + 20 * MIN);                                  // 완료돼 실행 중인 키에서 빠져도 남는다
    const credited = l.sample('STUDY2', new Map(), [], T0 + 20 * MIN + 2000, { p: closed }, 'me', true);
    expect([...credited]).toEqual([k]);
    expect(l.seconds(k, 20 * 60, T0 + 21 * MIN)).toBe(10 * 60);
  });
  test('without a hold the completed key is dropped, as before', () => {
    const l = lockedThenDone();
    l.prune(new Set(), T0 + 20 * MIN);
    l.sample('STUDY2', new Map(), [], T0 + 20 * MIN + 2000, { p: closed }, 'me', true);
    expect(l.seconds(k, 20 * 60, T0 + 21 * MIN)).toBe(0);
  });
  test('a stale cached snapshot first, then the current one, adds only the difference', () => {
    const l = lockedThenDone();
    l.hold(k, T0 + 50 * MIN);
    l.prune(new Set(), T0 + 20 * MIN);
    l.sample('STUDY2', new Map(), [], T0 + 20 * MIN + 1000, { p: open(T0 + 2 * MIN) }, 'me', true);   // 옛 캐시 — 2분까지만 보임
    expect(l.seconds(k, 20 * 60, T0 + 21 * MIN)).toBe(2 * 60);
    l.sample('STUDY2', new Map(), [], T0 + 20 * MIN + 2000, { p: closed }, 'me', true);
    l.sample('STUDY2', new Map(), [], T0 + 20 * MIN + 3000, { p: closed }, 'me', true);           // 같은 상태를 또 받아도 그대로
    expect(l.seconds(k, 20 * 60, T0 + 21 * MIN)).toBe(10 * 60);
  });
});
