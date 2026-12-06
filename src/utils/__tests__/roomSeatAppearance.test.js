import fs from 'fs';
import path from 'path';
import { roomSeatPair, seatAppearance, seatViewKey, roomSeatViewKey } from '../roomSeatAppearance';
import { seatBorderWidths, themeOf, WARM_MS } from '../studyRoomCore';

const end = 1800000000000;
const theme = themeOf('library');
const T = { loungeModeColors: { fire: '#D99030', book: '#448855', ultra: '#CC2233' }, accent: '#445566', border: '#888888', sub: '#777777', surface2: '#EEEEEE' };
const member = character => ({ character, joinedAt: end - 60000 });
const studying = { state: 'studying', startedAt: end - 10000, updatedAt: end, mode: 'fire' };
const stopped = { state: 'idle', endedAt: end, updatedAt: end, mode: 'fire' };
const room = (me, other) => ({
  uid: 'me', layout: { members: { me: member('toru'), peer: member('taco') } }, status: { me, peer: other },
});

function expectWidths(frame, width, top, right, bottom, left) {
  expect(frame).toMatchObject({
    borderWidth: width, borderTopWidth: top, borderRightWidth: right,
    borderBottomWidth: bottom, borderLeftWidth: left,
  });
}

test('seatBorderWidths는 일반석과 칸막이의 다섯 폭을 채운다', () => {
  expectWidths(seatBorderWidths(), 1, 1, 1, 1, 1);
  expectWidths(seatBorderWidths(2), 2, 2, 2, 2, 2);
  expectWidths(seatBorderWidths(1, true), 1, 4, 3, 1, 3);
  expectWidths(seatBorderWidths(2, true), 2, 4, 3, 2, 3);
});

test('seatBorderWidths는 유한한 숫자가 아닌 폭을 기본값 1로 바꾼다', () => {
  for (const width of [NaN, Infinity, -Infinity, null, '2']) {
    expectWidths(seatBorderWidths(width), 1, 1, 1, 1, 1);
  }
});

test.each([
  ['30분 만료', stopped, end + WARM_MS],
  ['울트라 재개 후 bg', { state: 'bg', mode: 'ultra', startedAt: end + 500, updatedAt: end + 1000 }, end + 1000],
])('온기 → %s 전환에서 좌석의 네 변 폭이 유지된다', (_, next, now) => {
  const cafe = themeOf('cafe');
  const snapshot = room(studying, stopped);
  const frameAt = time => seatAppearance(roomSeatPair(snapshot, [], time).neighbor, T, cafe, false).frame;
  const warm = frameAt(end);
  expect(warm.borderStyle).toBe('dashed');
  expectWidths(warm, 1, 1, 1, 1, 1);

  snapshot.status.peer = next;
  const after = frameAt(now);
  expect(after.borderStyle).toBe('solid');
  expect(after.backgroundColor).toBe(next.state === 'bg' ? T.loungeModeColors.ultra + '29' : T.surface2);
  expectWidths(after, 1, 1, 1, 1, 1);
});

test('독서실 내 자리는 온기 뒤 칸막이와 내 자리 굵기를 되찾는다', () => {
  const snapshot = room(stopped, stopped);
  const frameAt = time => seatAppearance(roomSeatPair(snapshot, [], time).mine, T, theme, true, theme.partition).frame;
  const warm = frameAt(end);
  expect(warm.borderStyle).toBe('dashed');
  expectWidths(warm, 1, 1, 1, 1, 1);
  const solid = frameAt(end + WARM_MS);
  expect(solid.borderStyle).toBe('solid');
  expectWidths(solid, 2, 4, 3, 2, 3);
});

test('라운지 미니 좌석은 독서실에서도 칸막이 없이 내 자리 굵기를 유지한다', () => {
  const pair = roomSeatPair(room(studying, studying), [], end);
  expectWidths(seatAppearance(pair.mine, T, theme, true).frame, 2, 2, 2, 2, 2);
  expectWidths(seatAppearance(pair.neighbor, T, theme, false).frame, 1, 1, 1, 1, 1);
});

test('both seats use the same study color and the same thirty-minute cooling curve', () => {
  let pair = roomSeatPair(room(studying, studying), [], end);
  for (const seat of [pair.mine, pair.neighbor]) {
    const { frame, desk } = seatAppearance(seat, T, theme, seat === pair.mine);
    expect(frame).toMatchObject({ borderStyle: 'solid', borderColor: T.loungeModeColors.fire });
    expect(desk.avatarOpacity).toBe(1);
  }
  for (const [elapsed, warmth] of [[0, 1], [WARM_MS / 2, 0.5], [WARM_MS, 0]]) {
    pair = roomSeatPair(room(stopped, stopped), [], end + elapsed);
    for (const seat of [pair.mine, pair.neighbor]) {
      expect(seat.warm).toBe(warmth);
      const { frame, desk } = seatAppearance(seat, T, theme, seat === pair.mine);
      expect(frame.borderStyle).toBe(warmth ? 'dashed' : 'solid');
      expect(desk.avatarOpacity).toBeCloseTo(0.5 + 0.4 * warmth);
      if (warmth) expect(frame.borderColor).toBe(T.loungeModeColors.fire + (warmth === 1 ? '4d' : '26'));
    }
    expect(pair.neighbor.character).toBe('taco');
  }
});
test('active neighbors take priority, then the warmest visible seat, without counting the owner', () => {
  const data = room(studying, { ...stopped, endedAt: end - 10000 });
  data.layout.members.newer = member('paengi');
  data.status.newer = stopped;
  expect(roomSeatPair(data, [], end).neighbor.character).toBe('paengi');
  data.status.peer = studying;
  expect(roomSeatPair(data, [], end).neighbor.character).toBe('taco');
  expect(roomSeatPair(data, ['peer'], end).neighbor.character).toBe('paengi');
  delete data.layout.members.newer;
  expect(roomSeatPair(data, ['peer'], end).neighbor).toBeNull();
  expect(roomSeatPair(data, null, end)).toBeNull();
  expect(roomSeatPair(null, [], end)).toBeNull();
});
test('a different mode on either seat uses its own last study color, including after reopening', () => {
  const pair = roomSeatPair(room(stopped, { ...stopped, mode: 'ultra' }), [], end + 600000);
  expect(seatAppearance(pair.mine, T, theme, true).frame.borderColor.slice(0,7)).toBe(T.loungeModeColors.fire);
  expect(seatAppearance(pair.neighbor, T, theme, false).frame.borderColor.slice(0,7)).toBe(T.loungeModeColors.ultra);
});
test('a member on a timer break is drawn like the room draws them, below a studying neighbor and above a warm seat', () => {
  const resting = { ...studying, subjectLabel: '휴식 중' };
  const alone = roomSeatPair(room(studying, resting), [], end);
  expect(alone.neighbor).toMatchObject({ character: 'taco', studying: true, resting: true });
  const data = room(studying, resting);
  data.layout.members.warm = member('paengi');
  data.status.warm = stopped;
  expect(roomSeatPair(data, [], end).neighbor.character).toBe('taco');
  data.layout.members.active = member('ddong');
  data.status.active = studying;
  expect(roomSeatPair(data, [], end).neighbor).toMatchObject({ character: 'ddong', resting: false });
});

/*
 * ★ 2026-12-05 실기기: 온기(점선) 자리가 다시 공부를 시작하면 Android가 같은 뷰를 실선으로 고쳐 칠하다
 *   캐릭터·이름·책상·테두리를 못 그리고 바탕색만 남겼다. 방을 다시 열면(뷰를 새로 만들면) 정상이었다.
 *   그래서 점선 ↔ 실선 경계를 넘거나 앉은 사람이 바뀌면 key가 바뀌어 뷰를 새로 만든다.
 */
describe('seatViewKey — 점선과 실선 사이를 오가면 좌석 뷰를 새로 만든다', () => {
  const at = (time) => roomSeatPair(snapshot, [], time).neighbor;
  let snapshot;
  beforeEach(() => { snapshot = room(studying, stopped); });

  test('온기 → 다시 공부, 온기 → 30분 만료 모두 key가 바뀐다', () => {
    const warm = at(end);
    expect(warm.warm).toBeGreaterThan(0);
    snapshot.status.peer = { ...studying, mode: 'ultra', startedAt: end + 500, updatedAt: end + 1000 };
    expect(seatViewKey(at(end + 1000))).not.toBe(seatViewKey(warm));
    snapshot.status.peer = stopped;
    expect(seatViewKey(at(end + WARM_MS + 1))).not.toBe(seatViewKey(warm));
  });

  test('같은 상태 안의 변화(온기가 옅어짐, 공부 모드 색)는 같은 뷰로 둔다', () => {
    expect(seatViewKey(at(end + 1000))).toBe(seatViewKey(at(end + WARM_MS / 2)));
    snapshot.status.peer = { ...studying, updatedAt: end };
    const fire = seatViewKey(at(end));
    snapshot.status.peer = { ...studying, mode: 'ultra', updatedAt: end };
    expect(seatViewKey(at(end))).toBe(fire);
  });

  test('앉은 사람이 바뀌거나 빈자리가 되면 key가 바뀐다', () => {
    const peer = seatViewKey(at(end));
    expect(peer).toContain('peer');
    expect(seatViewKey({ uid: 'other', studying: false, warm: 0.9 })).not.toBe(peer);
    expect(seatViewKey(null)).toBe('vacant');
    expect(roomSeatPair(snapshot, [], end).mine.uid).toBe('me');
  });

  test('스터디룸 자리와 미니 좌석이 실제로 이 key를 쓴다', () => {
    const read = (p) => fs.readFileSync(path.join(__dirname, p), 'utf8');
    const room = read('../../screens/StudyRoomScreen.js');
    expect(room).toContain('const seatKey = roomSeatViewKey(no, m)');
    expect(room).toContain('<SeatCont key={seatKey}');
    expect(room.match(/<TouchableOpacity key=\{seatKey\}/g)).toHaveLength(2);
    const mini = read('../../components/LoungeSeats.js');
    expect(mini).toContain('<MiniSeat key={`mine:${seatViewKey(pair.mine)}`}');
    expect(mini).toContain('<MiniSeat key={`neighbor:${seatViewKey(pair.neighbor)}`}');
  });

  test('숨긴 두 사람이 같은 자리를 이어 쓰면 뷰를 새로 만들고 숨긴 상태 변화는 가린다', () => {
    const hidden = { uid: 'a', hidden: true, warm: 0.5 };
    expect(roomSeatViewKey(31, hidden)).not.toBe(roomSeatViewKey(31, { ...hidden, uid: 'b' }));
    expect(roomSeatViewKey(31, hidden)).toBe(roomSeatViewKey(31, { ...hidden, studying: true }));
    expect(roomSeatViewKey(31, hidden)).not.toBe(roomSeatViewKey(31, { ...hidden, hidden: false }));
  });
});
