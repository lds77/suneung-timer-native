import { displayStatus, visibleMemberEntries } from './studyRoomCore';

export const alphaHex = a => Math.round(Math.min(1, Math.max(0, a)) * 255).toString(16).padStart(2, '0');
export const WARM_FILL_ALPHA = 0.06;
export const WARM_BORDER_ALPHA = 0.30;
export const warmOutline = {
  borderStyle: 'dashed', borderWidth: 1, borderTopWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderLeftWidth: 1,
};

export function seatAppearance(view, T, theme, mine) {
  const warm = view.studying ? 0 : view.warm || 0;
  const modeColor = T.loungeModeColors[view.mode] || T.accent;
  const warmColor = T.loungeModeColors[view.warmMode] || T.loungeModeColors.book;
  const frame = {
    borderStyle: 'solid', borderWidth: mine ? 2 : 1,
    backgroundColor: view.studying ? modeColor + alphaHex(0.16) : T.surface2,
    borderColor: view.studying ? modeColor : theme.partition ? T.sub + '55' : T.border,
    opacity: view.maybeAway ? 0.55 : 1,
  };
  if (warm > 0) Object.assign(frame, warmOutline, {
    backgroundColor: warmColor + alphaHex(WARM_FILL_ALPHA * warm),
    borderColor: warmColor + alphaHex(WARM_BORDER_ALPHA * warm),
  });
  return {
    frame, modeColor,
    desk: {
      avatarOpacity: view.studying ? 1 : 0.5 + 0.4 * warm,
      deskColor: view.studying || warm > 0 ? theme.desk : T.border,
      deskOpacity: warm > 0 ? 0.35 + 0.5 * warm : 1,
    },
  };
}

// Two thumbnail seats. Prefer a studying neighbor, then one on a timer break, then the most recently warm seat.
// When everyone is resting, prefer the most recently active visible member.
// ★A member on a pomodoro/sequence break is still drawn, like the room draws them (mode frame and '휴식 중').
//   Skipping them showed an empty seat while the room had a person in it (2026-12-02 review). They rank below
//   a studying neighbor, and `resting` lets the status line avoid saying they are studying together.
export function roomSeatPair(snapshot, hidden, now) {
  if (!snapshot || !hidden) return null;
  const { layout, status, uid } = snapshot;
  const myself = layout?.members?.[uid];
  if (!myself) return null;
  const mine = { character: myself.character, ...displayStatus(status?.[uid], { nowMs: now }) };
  let neighbor = null;
  let best = null;
  for (const [id, member] of visibleMemberEntries(layout.members, status, now)) {
    if (id === uid || hidden.includes(id)) continue;
    const view = displayStatus(status?.[id], { nowMs: now });
    const resting = view.studying && status[id].subjectLabel === '휴식 중';
    const rank = view.studying ? (resting ? 2 : 3) : 1;
    const lastStudy = status?.[id]?.endedAt || status?.[id]?.updatedAt || 0;
    if (!best || rank > best.rank || (rank === best.rank && (view.warm > best.warm || (view.warm === best.warm && lastStudy > best.lastStudy)))) {
      best = { rank, warm: view.warm, lastStudy };
      neighbor = { character: member.character, ...view, resting };
      if (rank === 3) break;
    }
  }
  return { mine, neighbor };
}

