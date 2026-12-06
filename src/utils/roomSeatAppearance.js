import { displayStatus, isLoungeCode, loungeStudyUntil, seatBorderWidths, visibleMemberEntries } from './studyRoomCore';

export const alphaHex = a => Math.round(Math.min(1, Math.max(0, a)) * 255).toString(16).padStart(2, '0');
export const WARM_FILL_ALPHA = 0.06;
export const WARM_BORDER_ALPHA = 0.30;
export const warmOutline = {
  borderStyle: 'dashed', ...seatBorderWidths(),
};

export function seatAppearance(view, T, theme, mine, partition = false) {
  const warm = view.studying ? 0 : view.warm || 0;
  const modeColor = T.loungeModeColors[view.mode] || T.accent;
  const warmColor = T.loungeModeColors[view.warmMode] || T.loungeModeColors.book;
  const frame = {
    borderStyle: 'solid', ...seatBorderWidths(mine ? 2 : 1, partition),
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
  const mine = { uid, character: myself.character, ...displayStatus(status?.[uid], { nowMs: now }) };
  let neighbor = null;
  let best = null;
  for (const [id, member] of visibleMemberEntries(layout.members, status, now)) {
    if (id === uid || hidden.includes(id)) continue;
    const presence = status?.[id];
    const view = displayStatus(presence, { nowMs: now });
    const resting = view.studying && (isLoungeCode(snapshot.roomId)
      ? !loungeStudyUntil(presence, view, now)
      : presence.subjectLabel === '휴식 중');
    const rank = view.studying ? (resting ? 2 : 3) : 1;
    const lastStudy = status?.[id]?.endedAt || status?.[id]?.updatedAt || 0;
    if (!best || rank > best.rank || (rank === best.rank && (view.warm > best.warm || (view.warm === best.warm && lastStudy > best.lastStudy)))) {
      best = { rank, warm: view.warm, lastStudy };
      neighbor = { uid: id, character: member.character, ...view, resting };
      if (rank === 3) break;
    }
  }
  return { mine, neighbor };
}


// ★Android는 같은 좌석 뷰를 점선(온기·빈자리) ↔ 실선으로 고쳐 칠하면 테두리와 안쪽(캐릭터·이름·책상)을 못 그리고
//   바탕색만 남긴다 (2026-12-05 실기기: 온기 뒤 다시 공부를 시작한 자리. 방을 닫았다 열면 정상 — 바뀌는 순간에만 깨진다).
//   네 변 폭을 늘 채워도(94891e9) 그대로였다. 그래서 그 경계를 넘거나 앉은 사람이 바뀌면 뷰를 새로 만든다.
//   같은 상태 안의 색 변화(온기가 옅어짐, 모드 색)는 같은 뷰로 둔다 — 그쪽은 깨지지 않는다.
export function seatViewKey(view) {
  if (!view) return "vacant";
  if (view.hidden) return `${view.uid}:hidden`;
  const warm = !view.studying && (view.warm || 0) > 0;
  return `${view.uid || ""}:${warm ? "warm" : "solid"}`;
}

// 같은 행·열이라도 층을 건너면 다른 네이티브 뷰를 쓴다. 빈자리와 숨긴 자리도 포함한다.
export const roomSeatViewKey = (seat, member) => `${seat}:${seatViewKey(member)}`;
