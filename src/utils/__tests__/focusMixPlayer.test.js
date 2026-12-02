import { createFocusMixPlayer } from '../focusMixPlayer';

function setup() {
  const players = [];
  const onPlaying = jest.fn();
  const onError = jest.fn();
  const prepare = jest.fn().mockResolvedValue();
  const engine = createFocusMixPlayer({
    onPlaying, onError, prepare,
    open(source) {
      const player = {
        source, playing: false, removed: false,
        play() { this.playing = true; },
        pause() { this.playing = false; },
        remove() { this.removed = true; this.playing = false; },
        addListener(_, handle) { this.status = handle; return { remove: jest.fn() }; },
      };
      players.push(player);
      return player;
    },
  });
  return { engine, onPlaying, onError, players, prepare };
}
const rain = { id: 'rainy-study', source: 10 };
const tea = { id: 'tea-room', source: 20 };
const sea = { id: 'misty-shore', source: 30 };
const settle = () => jest.advanceTimersByTimeAsync(450);
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('pause keeps the playback position and changing volume does not replace the player', async () => {
  const { engine, players } = setup();
  engine.play(rain); await settle();
  engine.pause(); engine.setVolume(35);
  expect(players[0].playing).toBe(false);
  engine.play(rain); await settle();
  expect(players).toHaveLength(1);
  expect(players[0]).toMatchObject({ playing: true, volume: 0.35, loop: true });
});
test('only the latest selection starts, after the outgoing player has faded and been released', async () => {
  const { engine, players } = setup();
  engine.play(rain); await settle();
  engine.play(tea); await jest.advanceTimersByTimeAsync(50);
  expect(players[0].volume).toBeLessThan(0.7);
  engine.play(sea); await settle();
  expect(players.map(p => p.source)).toEqual([10, 30]);
  expect(players[0].removed).toBe(true);
  expect(players[1].playing).toBe(true);
});
test('voice memo suspension cancels pending starts and respects a user pause', async () => {
  const { engine, players } = setup();
  engine.play(rain); engine.suspend(); await settle();
  expect(players).toHaveLength(0);
  engine.resume(); await settle(); expect(players[0].playing).toBe(true);
  engine.suspend(); engine.pause(); engine.resume(); await settle();
  expect(players[0].playing).toBe(false);
});
test('release prevents an in-flight start, native failure can be retried', async () => {
  const { engine, players, onError, onPlaying } = setup();
  engine.play(rain); engine.dispose(); await settle(); expect(players).toHaveLength(0);
  engine.play(tea); await settle(); players[0].status({ error: 'decode failed' });
  expect(onError).toHaveBeenCalledTimes(1); expect(onPlaying).toHaveBeenLastCalledWith(false);
  engine.play(tea); await settle(); expect(players[1].playing).toBe(true);
});
