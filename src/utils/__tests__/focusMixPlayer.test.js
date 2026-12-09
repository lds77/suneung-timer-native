import { createFocusMixPlayer } from '../focusMixPlayer';

function setup() {
  const players = [];
  const onPlaying = jest.fn();
  const onError = jest.fn();
  const prepare = jest.fn().mockResolvedValue();
  const engine = createFocusMixPlayer({
    onPlaying, onError, prepare,
    open(source) {
      // ★실제 expo-audio처럼: remove()는 목록에서 빼기만 하고 소리를 멈추지 않는다. 들리는지는 audible로 따로 본다
      //   (playing은 status 갱신이라 늦게 따라올 수 있다). 예전 가짜는 remove()가 멈춰 줘서 실제 버그가 통과했다
      const player = {
        source, playing: false, audible: false, removed: false, released: false,
        play() { this.playing = true; this.audible = true; },
        pause() { this.playing = false; this.audible = false; },
        remove() { this.removed = true; },
        release() { this.released = true; this.playing = false; this.audible = false; },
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

// ★2026-12-09 사용자 신고: 소리를 바꿔도 겹쳐 나고, 앱을 닫아도 2~3분 계속 났다 — remove()만 부르고 손을 떼서
test('switching stops the outgoing player even when its playing status has not caught up', async () => {
  const { engine, players } = setup();
  engine.play(rain); await settle();
  players[0].playing = false;                      // status 갱신 전 — 실제로는 들리는 중
  engine.play(tea); await settle();
  expect(players[0].audible).toBe(false);
  expect(players[0]).toMatchObject({ removed: true, released: true });
  expect(players[1].audible).toBe(true);
});
test('dispose (app closing) silences and releases the playing player at once', async () => {
  const { engine, players } = setup();
  engine.play(rain); await settle();
  engine.dispose();
  expect(players[0].audible).toBe(false);
  expect(players[0].released).toBe(true);
});
test('a native failure releases the failing player without leaving it audible', async () => {
  const { engine, players, onError } = setup();
  engine.play(rain); await settle();
  players[0].status({ error: 'boom' });
  expect(onError).toHaveBeenCalled();
  expect(players[0].audible).toBe(false);
});
