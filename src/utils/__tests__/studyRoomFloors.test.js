import {
  floorForSeat, zonesForFloor, roomFloorPlan, roomCapacity, themeOf, loungeStudyUntil, firstFreeSeat,
  displayStatus, sortMembers, todayStack, cheerView,
} from '../studyRoomCore';
import { roomSeatPair } from '../roomSeatAppearance';
import { createLoungeLedger, loungePeers, workKey } from '../loungeOverlap';

const rows = n => Array.from({ length: n }, (_, i) => ({
  uid: String(i + 1), joinedAt: i + 1, seat: i + 1,
}));
const plan = (members, selected) => roomFloorPlan('STUDY2', members, '31', selected);

test('30명 이하면 층 표시 없이 기존 도면과 30석 표기를 쓴다', () => {
  for (const n of [0, 1, 23, 30]) {
    const p = plan(rows(n));
    expect(p.floors).toHaveLength(1);
    expect(p.displayCapacity).toBe(30);
    expect(zonesForFloor(themeOf('cafe'), p.floor)).toBe(themeOf('cafe').zones);
  }
});

test('31명이면 두 층이고 처음에는 내 자리가 있는 2층이다', () => {
  const members = rows(31);
  members[0].studyingNow = members[1].studyingNow = members[30].studyingNow = true;
  members[1].hidden = true;
  expect(plan(members)).toMatchObject({
    floor: 2, displayCapacity: 120, floors: [{ number: 1, studying: 1 }, { number: 2, studying: 1 }],
  });
  expect(plan(members, 1).floor).toBe(1);
  expect(plan(members, 4).floor).toBe(2);
});

test('닫힌 층의 저장 좌석과 중복 번호도 1층의 실제 빈자리에 보인다', () => {
  const members = rows(30);
  members[0].seat = 120;
  members[1].seat = 3;
  const p = plan(members, 4);
  expect(p.floor).toBe(1);
  expect(p.bySeat[1]).toBe(members[0]);
  expect(new Set(Object.values(p.bySeat)).size).toBe(30);
  expect(members[0].seat).toBe(120);
});

test.each([['STUDY2', 120], ['STUDY3', 30], ['STUDY5', 30], ['ABCDEF', 30]])(
  '%s 정원과 최대 층 수', (code, capacity) => {
    expect(roomCapacity(code)).toBe(capacity);
    const p = roomFloorPlan(code, rows(capacity), String(capacity));
    expect(p.floor).toBe(capacity / 30);
    expect(p.floors).toHaveLength(capacity / 30);
  });

test('1~120번과 층별 도면이 서로 대응하고 통로는 0이다', () => {
  const theme = themeOf('cafe');
  for (const seat of [0, -1, 121, 1.5, NaN, '31']) expect(floorForSeat(seat)).toBeNull();
  for (const floor of [1, 2, 3, 4]) {
    const ns = zonesForFloor(theme, floor).flatMap(z => z.rows.flat());
    expect(ns.filter(Boolean)).toEqual(Array.from({ length: 30 }, (_, i) => (floor - 1) * 30 + i + 1));
    expect(ns.filter(Boolean).every(n => floorForSeat(n) === floor)).toBe(true);
    expect(ns.filter(n => n === 0)).toHaveLength(12);
  }
});

test('공부 중 인원에서 휴식 페이즈·종료된 공부 구간·시작 전 상태를 뺀다', () => {
  const state = { state: 'studying', startedAt: 100, updatedAt: 100 };
  expect(loungeStudyUntil(state, { studying: true }, 150)).toBeGreaterThan(150);
  expect(loungeStudyUntil({ ...state, subjectLabel: '휴식 중' }, { studying: true }, 150)).toBe(0);
  expect(loungeStudyUntil({ ...state, workWindow: { timer: 100, until: 149 } }, { studying: true }, 150)).toBe(0);
  expect(loungeStudyUntil(state, { studying: false }, 150)).toBe(0);
  expect(loungeStudyUntil(state, { studying: true }, 99)).toBe(0);
});

test('새 회원은 기존 자동석과 중복 선호석의 실제 점유를 모두 존중한다', () => {
  const members = Object.fromEntries(rows(32).map(m => [m.uid, m]));
  delete members['1'].seat;
  members['2'].seat = 3;
  delete members['7'];
  expect(firstFreeSeat('STUDY2', members)).toBe(7);
  expect(firstFreeSeat('ABCDEF', members)).toBeNull();
});

test('1층에서 4층 동료의 응원·책·온기와 함께한 시간을 같은 방 데이터로 읽는다', () => {
  const now = 1800000000000;
  const members = rows(120).map(m => ({ ...m, character: m.uid, joinedAt: now - 1000 }));
  const layout = { members: Object.fromEntries(members.map(m => [m.uid, m])) };
  const timer = { id: 't', type: 'free', startedAt: now, resumedAt: now, status: 'running' };
  const active = { state: 'studying', startedAt: now, updatedAt: now };
  const status = { 1: active, 120: active, 91: { state: 'idle', endedAt: now, date: 'today', todaySec: 7200 } };
  const snapshot = { uid: '1', layout, status };
  const floorMembers = members.map(m => {
    const view = displayStatus(status[m.uid], { nowMs: now, today: 'today' });
    return { ...m, ...view, studyingNow: !!loungeStudyUntil(status[m.uid], view, now) };
  });
  const p = roomFloorPlan('STUDY2', floorMembers, '1');
  const upper = roomFloorPlan('STUDY2', floorMembers, '1', 4);
  expect(p.floor).toBe(1);
  expect(upper.floor).toBe(4);
  expect(p.bySeat).toEqual(upper.bySeat);
  expect(p.floors.map(f => f.studying)).toEqual([1, 0, 0, 1]);
  expect(p.bySeat[91].warm).toBe(1);
  expect(todayStack(p.bySeat[91].todaySec)).toBe(2);
  const cheers = { 120: { 1: { at: now } } };
  expect(cheerView(cheers[upper.bySeat[120].uid], now).count).toBe(1);
  const roster = sortMembers(Object.entries(p.bySeat).map(([no, m]) => ({ ...m, seatNo: Number(no) })));
  expect(roster).toHaveLength(120);
  expect(roster.slice(0, 3).map(m => m.seatNo)).toEqual([1, 120, 91]);
  expect(roomSeatPair(snapshot, [], now).neighbor.character).toBe('120');
  const peers = loungePeers(status, '1', now);
  expect([...peers.active.keys()]).toEqual(['120']);
  const ledger = createLoungeLedger();
  for (const time of [now, now + 15000]) ledger.sample('STUDY2', peers.active, [timer], time, status, '1');
  expect(ledger.seconds(workKey(timer), 60, now + 15000)).toBe(15);
});
