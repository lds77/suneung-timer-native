import { createFocusMixPlayer } from '../focusMixPlayer';

function setup() {
  const players = [];
  const onPlaying = jest.fn();
  const onError = jest.fn();
  const onSession = jest.fn();
  const prepare = jest.fn().mockResolvedValue();
  const engine = createFocusMixPlayer({
    onPlaying, onError, onSession, prepare,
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
  return { engine, onPlaying, onError, onSession, players, prepare };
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

// ★2026-12-09 사용자 신고(TestFlight 1.0.46): 아이폰에서 재생 중에 다른 소리를 고르면 안 넘어가고, 완료 뒤 재생을 다시 눌러야 났다.
//   expo-audio 56 iOS의 pause()는 0.1초 뒤 「재생 중인 플레이어가 없으면 앱 오디오 세션을 끈다」를 예약한다
//   (AudioModule.swift deactivateSession — isPlaying은 timeControlStatus == .playing). 새 소리는 그때 아직 불러오는 중이라
//   「재생 중」이 아니어서 세션이 꺼지고 소리가 안 난다. iOS의 release()는 teardownPlayer에서 AVPlayer를 직접 멈추고 세션은 안 건드린다.
function setupIos({ pauseOnRelease }) {
  const players = [];
  const session = { active: false };
  const live = () => players.filter(p => !p.removed && !p.released);
  const deactivateSoon = () => setTimeout(() => {
    if (live().some(p => p.playing)) return;
    session.active = false;
    for (const p of players) { if (p.waiting) { p.waiting = false; p.audible = false; } }
  }, 100);
  const engine = createFocusMixPlayer({
    onPlaying: jest.fn(), onError: jest.fn(), prepare: jest.fn().mockResolvedValue(), pauseOnRelease,
    open(source) {
      const player = {
        source, playing: false, audible: false, waiting: false, removed: false, released: false,
        // 불러오는 동안(200ms)은 「재생 중」이 아니다. 그 사이 세션이 꺼지면 소리가 안 난다
        play() {
          session.active = true; this.waiting = true;
          setTimeout(() => { if (this.waiting && session.active) { this.waiting = false; this.playing = true; this.audible = true; } }, 200);
        },
        pause() { this.playing = false; this.audible = false; this.waiting = false; deactivateSoon(); },
        remove() { this.removed = true; },
        release() { this.released = true; this.playing = false; this.audible = false; this.waiting = false; },
        addListener(_, handle) { this.status = handle; return { remove: jest.fn() }; },
      };
      players.push(player);
      return player;
    },
  });
  return { engine, players, session };
}
test('iOS: switching while playing starts the new sound at once (no session shutdown from pausing the outgoing one)', async () => {
  const { engine, players, session } = setupIos({ pauseOnRelease: false });
  engine.play(rain); await settle();
  expect(players[0].audible).toBe(true);
  engine.play(tea); await settle();
  expect(players[0]).toMatchObject({ audible: false, released: true });
  expect(session.active).toBe(true);
  expect(players[1].audible).toBe(true);
});
test('iOS: switching twice in a row still ends on the last sound', async () => {
  const { engine, players } = setupIos({ pauseOnRelease: false });
  engine.play(rain); await settle();
  engine.play(tea); await settle();
  engine.play(sea); await settle();
  expect(players.map(p => p.audible)).toEqual([false, false, true]);
});
test('iOS: a user pause still pauses (and lets the session go)', async () => {
  const { engine, players, session } = setupIos({ pauseOnRelease: false });
  engine.play(rain); await settle();
  engine.pause(); await settle();
  expect(players[0].audible).toBe(false);
  expect(session.active).toBe(false);
});
test('wiring: the app gives pauseOnRelease false on iOS and true on Android', () => {
  const fs = require('fs');
  const path = require('path');
  const parser = require('@babel/parser');
  const source = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8');
  const ast = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] });
  const provider = ast.program.body.find(n => n.declaration?.id?.name === 'AppProvider').declaration;
  const decl = provider.body.body.flatMap(n => n.declarations || []).find(n => n.id.name === 'soundPlayer');
  const call = decl.init.arguments[0].body;
  expect(call.callee.name).toBe('createFocusMixPlayer');
  const prop = call.arguments[0].properties.find(p => p.key?.name === 'pauseOnRelease');
  expect(prop).toBeDefined();
  const value = os => new Function('Platform', `return (${source.slice(prop.value.start, prop.value.end)});`)({ OS: os });
  expect(value('ios')).toBe(false);
  expect(value('android')).toBe(true);
});

// 전화 같은 끼어들기: 네이티브가 멈췄다가 통화가 끝나면 스스로 다시 튼다 — 버튼만 꺼진 채 남지 않아야 한다
test('a player the system resumes after an interruption is shown as playing again', async () => {
  const { engine, players, onPlaying } = setup();
  engine.play(rain); await settle();
  const player = players[0];
  player.status({ playing: true });
  player.playing = false; player.status({ playing: false, timeControlStatus: 'paused' });
  expect(onPlaying).toHaveBeenLastCalledWith(false);
  player.play(); player.status({ playing: true, timeControlStatus: 'playing' });
  expect(onPlaying).toHaveBeenLastCalledWith(true);
  engine.pause();
  expect(player.playing).toBe(false);
  expect(onPlaying).toHaveBeenLastCalledWith(false);
});
test('a user pause is not undone by a late playing status', async () => {
  const { engine, players, onPlaying } = setup();
  engine.play(rain); await settle();
  players[0].status({ playing: true });
  engine.pause();
  players[0].status({ playing: true, timeControlStatus: 'playing' });
  expect(onPlaying).toHaveBeenLastCalledWith(false);
});

// ★안드로이드 17은 서비스 없이 뒤에서 나는 소리를 말없이 끈다 (2026-12-30)★ — 소리를 트는 동안 서비스가 있어야 하고, 멈추면 없어야 한다
describe('소리를 트는 동안의 서비스', () => {
  const last = fn => fn.mock.calls.at(-1);
  test('틀면 켜고, 소리를 바꾸면 새 이름으로, 멈추면 끈다', async () => {
    const { engine, onSession } = setup();
    engine.play(rain);
    expect(onSession.mock.calls).toEqual([[rain]]); // 소리가 나기 전에 — 앱이 보이는 동안에만 켤 수 있다
    await settle(); engine.play(tea); await settle();
    expect(last(onSession)).toEqual([tea]);
    engine.pause();
    expect(last(onSession)).toEqual([null]);
  });
  test('전화가 끼어들면 「잠깐 멈춤」으로 남기고, 끝나면 다시 「재생 중」', async () => {
    const { engine, onSession, players } = setup();
    engine.play(rain); await settle();
    const player = players[0];
    player.status({ playing: true });
    onSession.mockClear();
    player.playing = false; player.status({ playing: false, timeControlStatus: 'paused' });
    expect(onSession.mock.calls).toEqual([[rain, true]]); // null(끝)이 한 번이라도 끼면 서비스가 꺼지고, 뒤에서는 다시 못 켠다
    player.play(); player.status({ playing: true, timeControlStatus: 'playing' });
    expect(last(onSession)).toEqual([rain]);
  });
  // expo-audio는 전화에 멈춘 플레이어를 기억했다가 통화가 끝나면 다시 튼다 — 자바스크립트의 pause()는 그 기억을 못 지운다
  test('전화가 끼어든 동안 알림의 「멈추기」를 누르면, 통화가 끝나도 되살아나지 않는다', async () => {
    const { engine, onSession, onPlaying, players } = setup();
    engine.play(rain); await settle();
    const player = players[0];
    player.status({ playing: true });
    player.playing = false; player.status({ playing: false, timeControlStatus: 'paused' });
    engine.pause();
    expect(player).toMatchObject({ removed: true, released: true }); // 놓아야 다시 틀 것이 없다
    expect(last(onSession)).toEqual([null]);
    player.status({ playing: true, timeControlStatus: 'playing' }); // 늦게 온 소식에도 그대로
    expect(last(onSession)).toEqual([null]); expect(onPlaying).toHaveBeenLastCalledWith(false);
    engine.play(rain); await settle(); // 다시 누르면 새로 튼다
    expect(players).toHaveLength(2); expect(players[1].audible).toBe(true);
  });
  test('소리가 고장 나거나 앱이 닫히면 끈다', async () => {
    const a = setup();
    a.engine.play(rain); await settle(); a.players[0].status({ error: 'boom' });
    expect(last(a.onSession)).toEqual([null]);
    const b = setup();
    b.engine.play(rain); await settle(); b.engine.dispose();
    expect(last(b.onSession)).toEqual([null]);
  });
  test('앱으로 돌아왔을 때 트는 중이면 다시 켜고, 멈춰 있으면 가만히 있는다', async () => {
    const { engine, onSession } = setup();
    engine.play(rain); await settle(); onSession.mockClear();
    engine.renew();
    expect(onSession.mock.calls).toEqual([[rain]]);
    engine.pause(); onSession.mockClear();
    engine.renew();
    expect(onSession).not.toHaveBeenCalled();
  });
  test('녹음하느라 잠깐 재운 동안에는 끄지 않는다', async () => {
    const { engine, onSession } = setup();
    engine.play(rain); await settle(); onSession.mockClear();
    engine.suspend(); await settle(); engine.resume(); await settle();
    expect(onSession.mock.calls.filter(c => c[0] === null)).toEqual([]);
  });
});
