// One native player at a time. A newer request invalidates pending fades and audio setup.
export function createFocusMixPlayer({ open, prepare, onPlaying, onError }) {
  let current = null;
  let wanted = null;
  let suspended = false;
  let revision = 0;
  let volume = 0.7;
  let envelope = 0;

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
    try { player.pause(); } catch {}
    try { player.remove(); } catch {}
    try { player.release?.(); } catch {}
  }

  function pause() {
    revision++;
    wanted = null;
    if (current) {
      current.heard = false;
      current.player.pause();
    }
    onPlaying(false);
  }

  function fail() {
    revision++;
    wanted = null;
    release();
    onPlaying(false);
    onError();
  }

  async function fade(to, ticket) {
    const from = envelope;
    for (let step = 1; step <= 6; step++) {
      await new Promise(resolve => setTimeout(resolve, 25));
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
      if (!current) {
        const player = open(mix.source);
        const entry = { id: mix.id, player, heard: false };
        current = entry;
        player.loop = true;
        entry.subscription = player.addListener('playbackStatusUpdate', status => {
          if (current !== entry || wanted?.id !== entry.id || suspended) return;
          if (status.error || status.playbackState === 'failed') return fail();
          if (status.playing) entry.heard = true;
          else if (entry.heard && status.timeControlStatus === 'paused' && !status.isBuffering && !status.didJustFinish) pause();
        });
      }
      const alreadyPlaying = current.player.playing;
      if (!alreadyPlaying) {
        setLevel(0);
        current.player.play();
      }
      await fade(1, ticket);
    } catch {
      if (ticket === revision) fail();
    }
  }

  return {
    play(mix) {
      if (wanted?.id === mix.id) return;
      wanted = mix;
      onPlaying(true);
      if (!suspended) start(mix);
    },
    pause,
    setVolume(percent) {
      volume = percent / 100;
      setLevel(envelope);
    },
    suspend() {
      suspended = true;
      revision++;
      if (current) {
        current.heard = false;
        current.player.pause();
      }
    },
    resume() {
      if (!suspended) return;
      suspended = false;
      if (wanted) start(wanted);
    },
    dispose() {
      revision++;
      wanted = null;
      suspended = false;
      release();
    },
  };
}
