import { displayStatus, STALE_MS, isLoungeCode } from './studyRoomCore';

export function workKey(t) {
  if (!t || t.type === 'lap' || !t.startedAt) return null;
  if (t.type === 'pomodoro') return t.pomoPhase === 'work' ? ['pomo', t.id, t.startedAt, t.pomoSet || 0].join('|') : null;
  if (t.type === 'sequence') return t.seqPhase === 'work' && !t.seqItems?.[t.seqIndex]?.isBreak
    ? ['seq', t.id, t.seqIndex || 0, t.startedAt].join('|') : null;
  return ['complete', t.id, t.startedAt].join('|');
}

export function workUntil(t) {
  const limit = t.type === 'pomodoro' ? t.pomoWorkMin * 60
    : t.type === 'free' ? 5 * 3600 : t.totalSec;
  return limit > 0 ? (t.resumedAt || t.startedAt) + Math.max(0, limit - (t.elapsedSecAtResume || 0)) * 1000 : Infinity;
}

export function loungePeers(status, me, now) {
  const active = new Map();
  let warm = 0;
  for (const [uid, st] of Object.entries(status || {})) {
    if (!me || uid === me || !st) continue;
    const view = displayStatus(st, { nowMs: now });
    let until = st.plannedEndAt || (st.updatedAt || 0) + STALE_MS;
    // ★상대가 올린 공부 끝 시각(뽀모도로 세트 끝 등)을 넘겨 세지 않는다 (2026-12-02 아스트라 검증).
    //   휴식 전환을 못 알린 폰(잠금 등)은 휴식 중에도 '공부 중'으로 남아, 25분 세트 + 5분 휴식이 함께 30분으로 셌다
    const w = st.workWindow;
    if (w && !w.closed && w.timer === st.startedAt && Number.isFinite(w.until)) until = Math.min(until, w.until);
    if (view.studying && st.subjectLabel !== '휴식 중' && until > now && st.startedAt <= now) active.set(uid, until);
    else if (view.warm > 0) warm++;
  }
  return { active, warm };
}

// Only the most recent uninterrupted work interval is shared with room members.
export function workWindow(previous, timer, now, joinedAt) {
  if (workKey(timer) && timer.status === 'running') {
    const from = Math.max(timer.resumedAt || timer.startedAt, joinedAt);
    const until = workUntil(timer);
    return Number.isFinite(until) && until > from ? { from, until, timer: timer.startedAt, closed: false } : null;
  }
  if (!previous || previous.closed) return previous;
  return { ...previous, until: Math.max(previous.from, Math.min(now, previous.until)), closed: true };
}

function verifiedMs(status, me, start, end) {
  const parts = [];
  for (const [uid, state] of Object.entries(status || {})) {
    const w = state?.workWindow;
    if (uid === me || !w || !Number.isFinite(w.from) || !Number.isFinite(w.until)) continue;
    if (!w.closed && (state.startedAt !== w.timer || !['studying', 'bg'].includes(state.state) || state.subjectLabel === '휴식 중')) continue;
    const stop = w.closed ? w.until : Math.min(w.until, state.updatedAt || 0);
    const a = Math.max(start, w.from), b = Math.min(end, stop);
    if (b > a) parts.push([a,b]);
  }
  let cursor = start, sum = 0;
  for (const [a,b] of parts.sort((x,y) => x[0] - y[0])) {
    sum += Math.max(0, b - Math.max(cursor, a)); cursor = Math.max(cursor, b);
  }
  return sum;
}

// Accumulate one wall-clock interval per work phase, regardless of peer count.
// A suspended JS thread cannot witness joins or pauses. Do not fill unobserved gaps.
const MAX_GAP = 35000;
// How long a recorded session keeps waiting for peers' evidence about the time it could not see.
export const LATE_CREDIT_MS = 30 * 60 * 1000;
export function createLoungeLedger() {
  let previous = null;
  let totals = {};
  // Keep unobserved local intervals so later room snapshots can confirm them.
  // ★Each range keeps what it has been credited and only the increase is added (2026-12-02 Astra verification):
  //   clearing a range after the first snapshot lost the time when that snapshot was a stale cache (get() right
  //   after reconnecting) or came before the peer closed its window. Re-checking can only add, never count twice.
  const pending = new Map();
  // Keys whose session is already recorded — kept for LATE_CREDIT_MS so their ranges can still be confirmed.
  // On iOS the timer usually completes on wake before the room snapshot arrives, so the record saw 0.
  const holds = new Map();
  let pendingRoom;
  function remember(key, from, until) {
    if (until <= from) return;
    const ranges = pending.get(key) || [];
    const last = ranges[ranges.length - 1];
    if (last && last.until === from) last.until = until;
    else ranges.push({ from, until, credited: 0 });
    pending.set(key, ranges);
  }
  function intervalEnd(now, nextStatus) {
    if (!previous || now < previous.at || now - previous.at > MAX_GAP) return 0;
    let end = 0;
    for (const [uid, expiry] of previous.peers) {
      const endedAt = nextStatus?.[uid]?.endedAt;
      end = Math.max(end, Math.min(expiry, now, endedAt > 0 ? endedAt : Infinity));
    }
    return end;
  }
  function delta(key, now, status) {
    const until = previous?.work.get(key);
    return until ? Math.max(0, Math.min(until, intervalEnd(now, status)) - previous.at) : 0;
  }
  return {
    sample(room, peers, timers, now, status, me, fresh = true) {
      if (room !== pendingRoom) { pending.clear(); pendingRoom = room; }
      if (previous && now < previous.at) now = previous.at;
      if (previous) {
        for (const key of previous.work.keys()) {
          const same = room === previous.room;
          const blind = same && (now - previous.at > MAX_GAP || !previous.online);
          if (blind) {
            remember(key, previous.at, Math.min(now, previous.work.get(key)));
          } else {
            const elapsed = delta(key, now, same ? status : null);
            if (elapsed) totals[key] = (totals[key] || 0) + elapsed;
          }
        }
      }
      const credited = new Set();
      if (fresh && status && me) {
        for (const [key, ranges] of pending) {
          for (const range of ranges) {
            const confirmed = verifiedMs(status, me, range.from, range.until);
            if (confirmed > range.credited) {
              totals[key] = (totals[key] || 0) + confirmed - range.credited;
              range.credited = confirmed;
              credited.add(key);
            }
          }
        }
      }
      const work = new Map();
      if (isLoungeCode(room)) {
        for (const t of timers) {
          const key = workKey(t);
          if (key && t.status === 'running' && workUntil(t) > now) {
            work.set(key, workUntil(t));
            if (status && !Object.prototype.hasOwnProperty.call(totals, key)) totals[key] = 0;
          }
        }
      }
      previous = work.size ? { room, at: now, peers, work, online: !!status || peers.size > 0 } : null;
      return credited;
    },
    participated: key => Object.prototype.hasOwnProperty.call(totals, key),
    seconds(key, durationSec, now) {
      return Math.min(durationSec, Math.floor(((totals[key] || 0) + delta(key, now)) / 1000));
    },
    // A session for this key was recorded — keep its ranges and total until `until` for late confirmation.
    hold(key, until) {
      if (key) holds.set(key, until);
    },
    prune(keys, now = Date.now()) {
      for (const [key, until] of holds) if (until <= now) holds.delete(key);
      const keep = key => keys.has(key) || holds.has(key);
      for (const key of pending.keys()) if (!keep(key)) pending.delete(key);
      for (const key of Object.keys(totals)) if (!keep(key)) delete totals[key];
    },
    snapshot: () => ({ ...totals }),
    restore(data) {
      pending.clear();
      holds.clear();
      previous = null;
      totals = Object.fromEntries(Object.entries(data || {}).filter(([key, ms]) =>
        /^(complete|pomo|seq)\|/.test(key) && Number.isFinite(ms) && ms >= 0));
    },
  };
}
