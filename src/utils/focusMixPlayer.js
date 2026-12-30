// One native player at a time. A newer request invalidates pending fades and audio setup.
// pauseOnRelease: 버릴 플레이어를 release() 전에 pause()로도 멈출지. ★iOS는 false로 줄 것 (useAppState) —
//   expo-audio 56 iOS의 pause()는 0.1초 뒤 「재생 중인 플레이어가 없으면 앱 오디오 세션을 끈다」를 예약하는데, 소리를 바꾸는 순간
//   새 소리는 아직 불러오는 중이라 「재생 중」이 아니어서 세션이 꺼지고 새 소리가 안 났다(2026-12-09 TestFlight 1.0.46 신고:
//   다른 소리를 골라도 안 넘어가고 재생을 다시 눌러야 났다). iOS의 release()는 sharedObjectWillRelease → teardownPlayer에서
//   AVPlayer를 직접 멈추고 세션은 건드리지 않는다. 안드로이드는 pause()가 세션을 안 끄고 지금 잘 되므로 그대로 멈춘다
// dropOnStop: 멈출 때 플레이어까지 놓을지. ★안드로이드는 true★ — expo-audio는 전화 같은 끼어들기로 제가 멈춘 것을 기억했다가 끝나면 다시
//   트는데, pause()로는 그 기억이 안 지워진다. 남겨 두면 껐는데 소리가 되살아나고 단추는 꺼져 있다(2026-12-30). ★iOS는 false★ — 멈춘 지
//   0.1초 안에 다시 틀면 새 플레이어가 위의 「세션 끄기」에 걸려 소리가 안 난다
// onSession(mix, held): 소리를 트는 동안의 안드로이드 서비스에 알린다(soundKeep). mix가 null이면 끝, held면 전화 같은 끼어들기로
//   잠깐 멈춘 것이다. ★끼어들기를 「끝」으로 알리지 말 것★ — 서비스는 앱이 안 보일 때 새로 켤 수 없어서, 통화가 끝나 소리가
//   이어져도 안드로이드가 그 소리를 끈다(soundKeep의 설명)
export function createFocusMixPlayer({ open, prepare, onPlaying, onError, onSession = () => {}, pauseOnRelease = true, dropOnStop = false }) {
  let current = null;
  let wanted = null;
  let suspended = false;
  let revision = 0;
  let volume = 0.7;
  let envelope = 0;
  let unseen = false; // 앱이 화면에 없다
  let hurry = null;   // 기다리는 중인 페이드를 바로 끝내는 함수

  function setLevel(level) {
    envelope = level;
    if (current) current.player.volume = volume * level;
  }

  // ★remove()는 소리를 멈추지 않는다 (expo-audio 56 — 안드로이드·iOS 모두 모듈 목록에서 빼기만 한다).
  //   참조를 놓기 전에 직접 멈추고 release()로 네이티브 플레이어를 바로 푼다. 안 그러면 자바스크립트 GC가 그 객체를
  //   거둘 때까지 주인 없는 소리가 계속 나고, 앱은 그 소리를 멈추거나 줄일 방법이 없다 (2026-12-09 사용자 신고:
  //   다른 소리로 바꿔도 겹쳐 나고, 앱을 스와이프로 닫아도 2~3분 계속 났다). 페이드는 status의 playing이
  //   늦게 따라와 건너뛸 수 있으므로 멈춤을 페이드에 맡기지 않는다
  function release() {
    if (!current) return;
    const { player, subscription } = current;
    current = null;
    subscription?.remove();
    try { player.volume = 0; } catch {}
    if (pauseOnRelease) { try { player.pause(); } catch {} }
    try { player.remove(); } catch {}
    try { player.release?.(); } catch {}
  }

  // bySystem: 폰이 이미 멈춘 것을 표시에 옮길 때. ★안드로이드에서는 pause()를 다시 부르지 않는다★ — expo-audio 58의 pause()는
  //   「통화가 끝나면 다시 튼다」는 기억을 지우고 소리 자리까지 내놓아서, 통화 뒤에 소리가 안 돌아온다(56은 불러도 그대로였다)
  function halt(bySystem = false) {
    revision++;
    wanted = null;
    if (current) {
      current.interrupted = false;
      current.heard = false;
      if (!(bySystem && dropOnStop)) current.player.pause();
    }
    onPlaying(false);
  }

  // 폰이 멈췄다 — 통화·다른 앱이 끼어들었거나 이어폰을 뺐다. 끝나면 폰이 다시 틀 수 있으니 플레이어도 서비스도 남긴다
  function hold(entry) {
    halt(true);
    entry.interrupted = true; // 사용자가 누른 정지와 구분한다
    onSession(entry.mix, true);
  }

  // 폰이 소리 자리를 안 줘서 틀지도 못했다 — 안드로이드의 expo-audio 58은 통화 중이면 오류도 소식도 없이 안 튼다. 두면 소리 없이 단추만
  // 켜져 있다. 자리가 나면 스스로 튼다. 앞의 것이 늦게 온 소식일 수 있어, 지금도 안 나는지는 플레이어에 다시 묻는다
  const refused = entry => dropOnStop && !entry.heard && entry.player.isLoaded && !entry.player.playing;

  function pause() {
    const held = current?.interrupted;
    halt();
    // 끼어든 동안 멈췄으면 iOS에서도 놓는다 — 안 그러면 끼어든 것이 끝날 때 되살아난다
    if (held || dropOnStop) release();
    onSession(null);
  }

  function fail() {
    revision++;
    wanted = null;
    release();
    onPlaying(false);
    onSession(null);
    onError();
  }

  // ★안드로이드는 앱이 화면을 떠나면 자바스크립트의 타이머를 멈춘다★ — 재생하자마자 나가면 음량이 0에서, 소리를 바꾸자마자 나가면
  // 앞 소리에서 멎은 채 돌아올 때까지 그대로였다. 화면을 떠나면 남은 단계를 한 번에 끝낸다(settle)
  async function fade(to, ticket) {
    const from = envelope;
    for (let step = 1; step <= 6; step++) {
      if (!unseen) await new Promise(resolve => { hurry = resolve; setTimeout(resolve, 25); });
      if (ticket !== revision) return;
      setLevel(from + (to - from) * step / 6);
    }
  }

  async function start(mix) {
    const ticket = ++revision;
    try {
      if (current && current.id !== mix.id) {
        if (current.player.playing) await fade(0, ticket);
        if (ticket !== revision) return;
        release();
      }
      await prepare();
      if (ticket !== revision) return;
      if (current) current.interrupted = false;
      if (!current) {
        const player = open(mix.source);
        const entry = { id: mix.id, mix, player, heard: false, interrupted: false };
        current = entry;
        player.loop = true;
        entry.subscription = player.addListener('playbackStatusUpdate', status => {
          if (current !== entry || suspended) return;
          // 전화 등으로 네이티브가 멈췄다가 통화가 끝나면 스스로 다시 튼다(expo-audio의 끼어들기 처리).
          // 그대로 두면 소리는 나는데 버튼은 꺼져 있다 — 표시를 소리에 맞춘다
          if (!wanted && entry.interrupted && status.playing) {
            entry.interrupted = false;
            entry.heard = true;
            wanted = entry.mix;
            setLevel(1);
            onPlaying(true);
            onSession(entry.mix);
            return;
          }
          if (wanted?.id !== entry.id) return;
          if (status.error || status.playbackState === 'failed') return fail();
          if (status.playing) entry.heard = true;
          else if (status.timeControlStatus === 'paused' && !status.isBuffering && !status.didJustFinish
            && (entry.heard || refused(entry))) hold(entry);
        });
      }
      const alreadyPlaying = current.player.playing;
      if (!alreadyPlaying) {
        setLevel(0);
        current.player.play();
      }
      await fade(1, ticket);
      if (ticket === revision && current && refused(current)) hold(current);
    } catch {
      if (ticket === revision) fail();
    }
  }

  return {
    play(mix) {
      if (wanted?.id === mix.id) return;
      wanted = mix;
      onPlaying(true);
      if (suspended) return; // resume이 튼다
      onSession(mix);
      start(mix);
    },
    pause,
    // 앱이 화면을 떠났다
    settle() {
      unseen = true;
      hurry?.();
    },
    // 앱으로 돌아왔다 — 뒤에 있는 동안 서비스를 못 켰거나 잃었으면 지금 다시 켠다
    renew() {
      unseen = false;
      if (wanted && !suspended) onSession(wanted);
    },
    setVolume(percent) {
      volume = percent / 100;
      setLevel(envelope);
    },
    // 목소리를 녹음하는 동안 비켜 준다. 앱이 보이는 동안의 일이라 서비스(「재생 중」 알림)도 내렸다가 resume에서 다시 켠다
    suspend() {
      suspended = true;
      revision++;
      if (current) {
        current.interrupted = false;
        current.heard = false;
        current.player.pause();
      }
      if (dropOnStop) release();
      onSession(null);
    },
    resume() {
      if (!suspended) return;
      suspended = false;
      if (!wanted) return;
      onSession(wanted);
      start(wanted);
    },
    dispose() {
      revision++;
      wanted = null;
      suspended = false;
      release();
      onSession(null);
    },
  };
}
