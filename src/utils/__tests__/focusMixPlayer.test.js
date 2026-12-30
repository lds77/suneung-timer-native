import { createFocusMixPlayer } from '../focusMixPlayer';

function setup(options = {}) {
  const players = [];
  const onPlaying = jest.fn();
  const onError = jest.fn();
  const onSession = jest.fn();
  const prepare = jest.fn().mockResolvedValue();
  const engine = createFocusMixPlayer({
    onPlaying, onError, onSession, prepare, ...options,
    open(source) {
      // ★실제 expo-audio처럼: remove()는 목록에서 빼기만 하고 소리를 멈추지 않는다. 들리는지는 audible로 따로 본다
      //   (playing은 status 갱신이라 늦게 따라올 수 있다). 예전 가짜는 remove()가 멈춰 줘서 실제 버그가 통과했다
      const player = {
        source, playing: false, audible: false, removed: false, released: false, isLoaded: true,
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
test.each(['pauseOnRelease', 'dropOnStop'])('wiring: the app gives %s false on iOS and true on Android', (option) => {
  const fs = require('fs');
  const path = require('path');
  const parser = require('@babel/parser');
  const source = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8');
  const ast = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] });
  const provider = ast.program.body.find(n => n.declaration?.id?.name === 'AppProvider').declaration;
  const decl = provider.body.body.flatMap(n => n.declarations || []).find(n => n.id.name === 'soundPlayer');
  const call = decl.init.arguments[0].body;
  expect(call.callee.name).toBe('createFocusMixPlayer');
  const prop = call.arguments[0].properties.find(p => p.key?.name === option);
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
  test('목소리를 녹음하는 동안에는 「재생 중」 알림도 내리고, 끝나면 다시 켠다', async () => {
    const { engine, onSession } = setup();
    engine.play(rain); await settle(); onSession.mockClear();
    engine.suspend(); await settle(); engine.renew(); engine.play(tea);
    expect(onSession.mock.calls).toEqual([[null]]); // 녹음하는 사이에 앱으로 돌아오거나 소리를 골라도 아직이다
    engine.resume(); await settle();
    expect(onSession.mock.calls).toEqual([[null], [tea]]);
    engine.pause(); onSession.mockClear();
    engine.suspend(); engine.resume(); await settle();
    expect(onSession.mock.calls.filter(c => c[0])).toEqual([]); // 안 틀고 있었으면 녹음이 끝나도 안 켠다
  });
});

// ★expo-audio(안드로이드)는 전화 같은 끼어들기로 제가 멈춘 플레이어에 표를 해 두었다가, 끝나면 표가 있는 것을 다시 튼다★ (AudioModule.kt).
//   자바스크립트의 pause()는 그 표를 못 지운다. 목록에서 빠진 플레이어(remove)만 다시 틀지 않는다
describe('안드로이드: 껐으면 어떤 순서로도 되살아나지 않는다', () => {
  const android = () => {
    const t = setup({ dropOnStop: true });
    return { ...t,
      ring() { for (const p of t.players) if (!p.removed && p.playing) { p.held = true; p.pause(); } },
      hangUp() { for (const p of t.players) if (!p.removed && p.held) { p.held = false; p.play(); p.status({ playing: true, timeControlStatus: 'playing' }); } },
      heard: () => t.players.filter(p => p.audible) };
  };
  const paused = { playing: false, timeControlStatus: 'paused' };

  test('전화가 끼어든 소식이 오기 전에 「멈추기」를 눌렀을 때', async () => {
    const t = android();
    t.engine.play(rain); await settle(); t.players[0].status({ playing: true });
    t.ring(); t.engine.pause(); t.players[0].status(paused);
    t.hangUp(); await settle();
    expect(t.heard()).toEqual([]);
    expect(t.onPlaying).toHaveBeenLastCalledWith(false); expect(t.onSession).toHaveBeenLastCalledWith(null);
  });
  test('끼어든 동안 목소리를 녹음했을 때 — 녹음에도 섞이지 않는다', async () => {
    const t = android();
    t.engine.play(rain); await settle(); t.players[0].status({ playing: true });
    t.ring(); t.players[0].status(paused);
    t.engine.suspend(); t.hangUp(); await settle();
    expect(t.heard()).toEqual([]);
    t.engine.resume(); await settle();
    expect(t.heard()).toEqual([]); expect(t.onPlaying).toHaveBeenLastCalledWith(false); expect(t.onSession).toHaveBeenLastCalledWith(null);
  });
  test('그냥 끼어든 것이면 끝난 뒤에 이어서 난다', async () => {
    const t = android();
    t.engine.play(rain); await settle(); t.players[0].status({ playing: true });
    t.ring(); t.players[0].status(paused); t.hangUp();
    expect(t.heard()).toHaveLength(1); expect(t.onPlaying).toHaveBeenLastCalledWith(true); expect(t.onSession).toHaveBeenLastCalledWith(rain);
  });
  test('껐다가 다시 누르면 고른 음량으로 다시 난다', async () => {
    const t = android();
    t.engine.play(rain); await settle(); t.engine.pause(); t.engine.setVolume(35); t.engine.play(rain); await settle();
    expect(t.heard()).toHaveLength(1); expect(t.heard()[0]).toMatchObject({ volume: 0.35, loop: true });
    t.engine.suspend(); expect(t.heard()).toEqual([]);
    t.engine.resume(); await settle(); expect(t.heard()).toHaveLength(1);
  });
});

// ★안드로이드는 앱이 화면을 떠나면 자바스크립트의 타이머를 멈춘다★ — 시험에서도 시간을 흘리지 않는다
describe('소리를 켜거나 바꾸자마자 앱을 나갔을 때', () => {
  const flush = () => jest.advanceTimersByTimeAsync(0);
  test('켜자마자 나가도 고른 음량으로 난다', async () => {
    const { engine, players } = setup({ dropOnStop: true });
    engine.play(rain); await flush();
    expect(players[0].volume).toBe(0);
    engine.settle(); await flush();
    expect(players[0]).toMatchObject({ audible: true, volume: 0.7 });
  });
  test('바꾸자마자 나가도 앞 소리는 끝나고 새 소리가 난다', async () => {
    const { engine, players } = setup({ dropOnStop: true });
    engine.play(rain); await settle();
    engine.play(tea); await flush();
    expect(players).toHaveLength(1);
    engine.settle(); await flush();
    expect(players[0]).toMatchObject({ audible: false, released: true });
    expect(players[1]).toMatchObject({ source: 20, audible: true, volume: 0.7 });
  });
  test('돌아오면 다시 천천히 커진다', async () => {
    const { engine, players } = setup({ dropOnStop: true });
    engine.settle(); engine.renew();
    engine.play(rain); await flush();
    expect(players[0].volume).toBe(0);
    await settle(); expect(players[0].volume).toBe(0.7);
  });
});

// ★expo-audio 58(안드로이드)은 셋이 다르다★ (AudioModule.kt) — 자바스크립트가 pause()를 부르면 「통화가 끝나면 다시 튼다」는 표를 지우고 소리
//   자리도 내놓는다 · 폰이 소리 자리를 안 주면 play()가 오류도 소식도 없이 아무것도 안 한다 · 이어폰을 빼면 스스로 멈춘다
describe('안드로이드: 소리 라이브러리를 58로 올려도', () => {
  const android58 = () => {
    const phone = { calling: false }, t = setup({ dropOnStop: true });
    const say = (p, playing) => p.status({ playing, timeControlStatus: playing ? 'playing' : 'paused', isLoaded: true });
    const rig = (p) => {
      if (p.rigged) return p;
      Object.assign(p, { rigged: true, held: false,
        play() { if (phone.calling) { this.held = true; return; } this.playing = true; this.audible = true; },
        pause() { this.held = false; this.playing = false; this.audible = false; } });
      return p;
    };
    // open()이 돌려준 뒤 바로 play()가 불리므로, 만들어지는 순간에 바꿔 끼운다
    const push = t.players.push.bind(t.players); t.players.push = p => push(rig(p));
    return { ...t, phone,
      ring() { phone.calling = true; for (const p of t.players) if (!p.removed && p.playing) { p.held = true; p.playing = false; p.audible = false; say(p, false); } },
      hangUp() { phone.calling = false; for (const p of t.players) if (!p.removed && p.held) { p.held = false; p.play(); say(p, true); } },
      unplug() { for (const p of t.players) if (!p.removed && p.playing) { p.playing = false; p.audible = false; say(p, false); } },
      started() { t.players.filter(p => p.playing).forEach(p => say(p, true)); },
      heard: () => t.players.filter(p => p.audible) };
  };
  test('통화가 끝나면 이어서 난다', async () => {
    const t = android58();
    t.engine.play(rain); await settle(); t.started();
    t.ring(); await settle();
    expect(t.heard()).toEqual([]); expect(t.onPlaying).toHaveBeenLastCalledWith(false); expect(t.onSession).toHaveBeenLastCalledWith(rain, true);
    t.hangUp(); await settle();
    expect(t.heard()).toHaveLength(1); expect(t.onPlaying).toHaveBeenLastCalledWith(true); expect(t.onSession).toHaveBeenLastCalledWith(rain);
  });
  test('통화 중에 틀면 「잠깐 멈춤」으로 있다가, 통화가 끝나면 난다', async () => {
    const t = android58();
    t.phone.calling = true;
    t.engine.play(rain); await settle();
    expect(t.onPlaying).toHaveBeenLastCalledWith(false); expect(t.onSession).toHaveBeenLastCalledWith(rain, true);
    t.engine.play(rain); await settle(); // 다시 눌러도 단추만 켜져 있지 않는다
    expect(t.onPlaying).toHaveBeenLastCalledWith(false);
    t.hangUp(); await settle();
    expect(t.heard()).toHaveLength(1); expect(t.onPlaying).toHaveBeenLastCalledWith(true);
  });
  test('이어폰을 빼면 멈추고, 다시 누르면 난다', async () => {
    const t = android58();
    t.engine.play(rain); await settle(); t.started();
    t.unplug(); await settle();
    expect(t.onPlaying).toHaveBeenLastCalledWith(false);
    t.engine.play(rain); await settle(); t.started();
    expect(t.heard()).toHaveLength(1); expect(t.onPlaying).toHaveBeenLastCalledWith(true); expect(t.onSession).toHaveBeenLastCalledWith(rain);
  });
  test('끼어든 동안 「멈추기」를 누르면 통화가 끝나도 안 난다', async () => {
    const t = android58();
    t.engine.play(rain); await settle(); t.started();
    t.ring(); t.engine.pause(); t.hangUp(); await settle();
    expect(t.heard()).toEqual([]); expect(t.onPlaying).toHaveBeenLastCalledWith(false); expect(t.onSession).toHaveBeenLastCalledWith(null);
  });
  // 앞에서 난 소식이 늦게 와도 — 지금 나고 있으면 멈춘 것으로 여기지 않는다
  test('트는 순간에 늦게 온 「멈춰 있음」 소식에는 그대로 있는다', async () => {
    const t = android58();
    t.engine.play(rain); await jest.advanceTimersByTimeAsync(30);
    t.players[0].status({ playing: false, timeControlStatus: 'paused', isLoaded: true });
    await settle();
    expect(t.heard()).toHaveLength(1); expect(t.onPlaying).toHaveBeenLastCalledWith(true); expect(t.onSession).toHaveBeenLastCalledWith(rain);
  });
});
test('iOS: 폰이 멈춘 것에도 pause()를 부른다 — 소리 자리를 다른 앱에 돌려준다(전과 같다)', async () => {
  const { engine, players } = setup({ pauseOnRelease: false });
  engine.play(rain); await settle(); players[0].status({ playing: true });
  const pause = jest.spyOn(players[0], 'pause');
  players[0].playing = false; players[0].status({ playing: false, timeControlStatus: 'paused' });
  expect(pause).toHaveBeenCalledTimes(1);
});
