import { roomSeatPair, seatAppearance } from '../roomSeatAppearance';
import { themeOf, WARM_MS } from '../studyRoomCore';

const end = 1800000000000;
const theme = themeOf('library');
const T = { loungeModeColors: { fire: '#D99030', book: '#448855', ultra: '#CC2233' }, accent: '#445566', border: '#888888', sub: '#777777', surface2: '#EEEEEE' };
const member = character => ({ character, joinedAt: end - 60000 });
const studying = { state: 'studying', startedAt: end - 10000, updatedAt: end, mode: 'fire' };
const stopped = { state: 'idle', endedAt: end, updatedAt: end, mode: 'fire' };
const room = (me, other) => ({
  uid: 'me', layout: { members: { me: member('toru'), peer: member('taco') } }, status: { me, peer: other },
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
