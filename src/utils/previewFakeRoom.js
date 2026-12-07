// 미리보기 빌드에서만 — 라운지 층을 기기에서 보려고 화면 안에만 가짜 회원을 덧붙인다 (2026-12-06).
//
// 층은 STUDY2 회원이 31명을 넘어야 보이는데 실제 라운지는 그보다 적고, 서버 규칙상 남의 회원 행은 쓸 수 없다.
// 그런데 확인할 것(층을 바꾸거나 상태가 바뀔 때 안드로이드 좌석 뷰가 제대로 다시 그려지는가)은 기기에서만 보인다.
// ★ 서버에는 아무것도 쓰지 않는다. 스터디룸 화면의 members 계산 입력에만 덧붙이고, roomData 상태·presence·
//   함께한 시간·미니 좌석·위젯에는 닿지 않는다. 가짜 회원을 누르면 서버로 가는 동작 대신 안내만 한다.
// OTA에서는 expoConfig가 다운로드한 매니페스트에서 오므로, 내장 실행일 때만 현재 플랫폼의 ID를 확인한다.
import { roomCapacity, MAIN_LOUNGE_CODE } from './studyRoomCore';

export const FAKE_PREFIX = 'fake:';
// constants/characters의 CHARACTER_LIST와 같은 넷 — 그 파일은 그림을 require해 순수 테스트에서 못 불러온다
const FAKE_CHARACTERS = ['toru', 'paengi', 'taco', 'totoru'];
export const FAKE_TARGET = 95; // 91명을 넘겨 4층까지 열리게
export const FAKE_PHASE_MS = 30 * 1000;

const PREVIEW_APP_ID = 'com.yeolgong.timer.preview';
export function isPreviewBuild(isEmbeddedLaunch, platform, config) {
  if (isEmbeddedLaunch !== true) return false;
  if (platform === 'android') return config?.android?.package === PREVIEW_APP_ID;
  if (platform === 'ios') return config?.ios?.bundleIdentifier === PREVIEW_APP_ID;
  return false;
}
export const isFakeUid = uid => typeof uid === 'string' && uid.startsWith(FAKE_PREFIX);

// 사람마다 어긋난 30초 단위 순환 — 공부(일반) → 공부(집중) → 휴식 → 온기(점선) → 끔 → …
//   실선 ↔ 점선 ↔ 끔이 층마다 계속 바뀌어야 어제 같은 그리기 버그가 드러난다.
export const FAKE_PHASES = ['book', 'fire', 'rest', 'warm', 'off'];
export const fakePhase = (seat, now) =>
  FAKE_PHASES[Math.floor((now + seat * 7919) / FAKE_PHASE_MS) % FAKE_PHASES.length];

// 열 몇 명은 숨긴 사람으로 — 숨긴 자리의 뷰 key도 층 전환에서 본다.
export const isFakeHidden = seat => seat % 17 === 0;

export function fakePresence(seat, now, today) {
  const phase = fakePhase(seat, now);
  const base = { date: today, todaySec: (seat % 12) * 900 };
  if (phase === 'off') return { ...base, endedAt: now - 2 * 60 * 60 * 1000 };
  if (phase === 'warm') return { ...base, mode: 'book', endedAt: now - (seat % 25) * 60 * 1000 };
  return {
    ...base,
    state: 'studying',
    startedAt: now - 20 * 60 * 1000,
    updatedAt: now - 60 * 1000,
    mode: phase === 'fire' ? 'fire' : 'book',
    subjectLabel: phase === 'rest' ? '휴식 중' : '',
  };
}

/**
 * 방 데이터에 가짜 회원을 덧붙인 사본. 라운지(STUDY2)가 아니거나 방이 없으면 그대로 돌려준다.
 * 실제 회원이 저장한 자리를 피해 가장 낮은 빈 번호부터 채우고, 가입 시각은 실제 회원보다 늦게 둔다
 * (같은 번호를 두고 다투면 먼저 들어온 쪽이 이기므로 실제 회원 자리가 밀리지 않는다).
 */
export function withPreviewFakes(data, { code, since, now, today, target = FAKE_TARGET }) {
  if (code !== MAIN_LOUNGE_CODE || !data?.room) return data;
  const capacity = roomCapacity(code);
  const members = { ...(data.room.members || {}) };
  const status = { ...(data.status || {}) };
  const taken = new Set(Object.values(members).map(m => m?.seat).filter(Number.isInteger));
  let need = Math.max(0, Math.min(target, capacity) - Object.keys(members).length);
  for (let seat = 1; need > 0 && seat <= capacity; seat++) {
    if (taken.has(seat)) continue;
    const uid = `${FAKE_PREFIX}${seat}`;
    members[uid] = {
      nickname: `가짜 ${seat}`,
      character: FAKE_CHARACTERS[seat % FAKE_CHARACTERS.length],
      joinedAt: since + seat,
      seat,
    };
    status[uid] = fakePresence(seat, now, today);
    need--;
  }
  return { ...data, room: { ...data.room, members }, status };
}

/** 숨긴 사람 목록에 가짜 숨김을 더한다(앱의 숨김 설정은 건드리지 않는다). */
export const withFakeHidden = (blockedUids, data) => [
  ...blockedUids,
  ...Object.entries(data?.room?.members || {})
    .filter(([uid, m]) => isFakeUid(uid) && isFakeHidden(m.seat))
    .map(([uid]) => uid),
];
