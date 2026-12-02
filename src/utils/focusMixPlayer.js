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

  function release() {
    if (!current) return;
    const { player, subscription } = current;
    current = null;
    subscription?.remove();
    try { player.remove(); } catch {}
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
