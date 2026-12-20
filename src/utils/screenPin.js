// src/utils/screenPin.js
// 안드로이드 화면 고정(App Pinning) 래퍼 — iOS/Expo Go에서는 모든 함수가 no-op.
// 울트라집중 '시험' 강도에서 홈/최근앱 버튼을 OS 차원에서 차단해 무의식적 이탈을 막는다.
// 해제: 사용자가 뒤로+최근앱 버튼을 동시에 길게 누르거나, 세션 종료 시 unpinScreen().

import { Platform } from 'react-native';
import { isScreenOffState, screenOffAwayMs, offHappenedAround } from './focusAway';

let mod = null;
if (Platform.OS === 'android') {
  try { mod = require('../../modules/screen-pin').default; } catch { mod = null; }
}

// 구빌드에서는 JS 실행 중 마지막 최초 URL만 기억한다. 실행 중 새 탭 이벤트에는 적용하지 않는다.
let lastInitialWidgetUrl = null;
export const consumeInitialWidgetIntent = url => {
  if (Platform.OS !== 'android') return true;
  let fresh;
  try { fresh = mod?.consumeInitialWidgetIntent?.(url); } catch {}
  const accept = fresh ?? (url !== lastInitialWidgetUrl);
  lastInitialWidgetUrl = url;
  return accept;
};

// 고정 요청 디바운스 — 시작 직후 activateScreenOnMode와 잠금화면 점등(setScreenLocked)이
// 연달아 pin을 호출할 수 있는데, OS 확인 다이얼로그가 떠 있는 동안 isPinned()는 false라
// 중복 요청을 못 거른다 → 짧은 간격의 재요청은 무시
let lastPinRequestAt = 0;

export const pinScreen = async () => {
  if (!mod) return false;
  const now = Date.now();
  if (now - lastPinRequestAt < 2000) return false;
  lastPinRequestAt = now;
  try { return await mod.pin(); } catch { return false; }
};

export const unpinScreen = async () => {
  if (!mod) return false;
  try { return await mod.unpin(); } catch { return false; }
};

export const isScreenPinned = () => {
  if (!mod) return false;
  try { return mod.isPinned(); } catch { return false; }
};

// ─── 화면 켜짐/꺼짐 (🔥모드 이탈 판정용) ─────────────────────────────────
// 안드로이드는 화면만 꺼도 앱이 background로 내려간다. 화면 끄기는 다른 앱을 쓰는 게
// 아니므로 이탈이 아니다 (화면 고정 중과 같은 취급). 구버전 네이티브에는 screenState가
// 없으므로 null → 기존 동작(이탈 처리) 유지.
const screenState = () => {
  if (!mod || typeof mod.screenState !== 'function') return null;
  try { return mod.screenState(); } catch { return null; }
};

// 이 빌드의 네이티브가 화면 상태를 알려줄 수 있는가.
// 없으면 화면 끄기가 여전히 '이탈'로 잡히므로, 잠금화면 무동작 자동 꺼짐을 켜면 안 된다
// (1분마다 스스로 이탈을 만들어내게 된다 — vc70 미만 구빌드 OTA 안전장치).
export const screenStateSupported = () => !!(mod && typeof mod.screenState === 'function');

// 지금 화면이 꺼져 있는가 (백그라운드 전환 원인이 '화면 끄기'인지 판별)
export const isScreenOff = () => {
  if (Platform.OS !== 'android') return false;
  return isScreenOffState(screenState(), Date.now());
};

// 백그라운드 진입이 사실은 화면 끄기였는지 복귀 시점에 재확인
// (SCREEN_OFF 브로드캐스트/isInteractive 갱신이 AppState 이벤트보다 늦는 기기 대비)
export const screenWentOffAround = (bgAt) => {
  if (Platform.OS !== 'android') return false;
  const st = screenState();
  if (!st) return false;
  return offHappenedAround(bgAt, st.lastOffAt);
};

// 화면 끄기로 백그라운드에 갔다가 돌아왔을 때 이탈로 볼 시간(ms).
// 잠금이 아직 안 풀렸으면 이탈 0 — 잠금화면에서 곧장 다른 앱을 열고 놀다 돌아온 경우만 걸러낸다.
// (구빌드는 keyguardLocked/deviceSecure가 없어 화면 켬 기준으로 폴백)
export const awayMsSinceScreenOn = (bgAt, now = Date.now()) => {
  if (Platform.OS !== 'android') return 0;
  const st = screenState();
  if (!st) return 0;
  return screenOffAwayMs(bgAt, st.lastOnAt, now, st);
};

// 지금 통화 중인가 (벨 울림·통화·보이스톡 등 인터넷 통화 포함).
// 전화를 받는 건 이탈이 아니므로 화면 고정 중과 같이 이탈 판정을 통째로 건너뛴다.
// 권한 없이 오디오 모드로 판별한다 — 구빌드/iOS는 false (기존 동작 유지)
export const isInCall = () => {
  if (Platform.OS !== 'android' || !mod || typeof mod.inCall !== 'function') return false;
  try { return !!mod.inCall(); } catch { return false; }
};

// 마지막으로 통화를 관측한 이후 경과(ms), 기록이 없으면 -1.
// 배경에 있는 동안 JS는 통화를 볼 수 없다(타이머가 멈춘다) — 그 구간은 네이티브 AwayWatch
// 폴링이 관측해 두므로, 복귀 시 이 값으로 '통화 직후였는지'를 되짚는다
export const msSinceCall = () => {
  if (Platform.OS !== 'android' || !mod || typeof mod.msSinceCall !== 'function') return -1;
  try { return mod.msSinceCall(); } catch { return -1; }
};

// ─── 이탈 알림 감시 (화면 끄기로 배경에 내려간 구간 전용) ───────────────────
// 이 구간에서는 앱이 'active'를 한 번도 못 받고 JS 타이머도 멈추므로(focusAway.js 하단 주석),
// '화면 켜짐 + 잠금 해제가 10초 이어지면 이탈'이라는 판단을 네이티브가 대신한다.
// 판단만 네이티브로 옮긴 것이고, 이탈 카운트는 기존대로 복귀 시점에 JS가 확정한다.
export const awayWatchSupported = () => !!(mod && typeof mod.armAwayWatch === 'function');

// steps: [{ sec, title, body }] — 첫 항목은 이탈 확정 즉시, 나머지는 확정 시각 기준 sec 뒤
export const armAwayWatch = async (graceMs, limitAtMs, steps) => {
  if (!awayWatchSupported()) return false;
  try { return await mod.armAwayWatch(graceMs, limitAtMs || 0, steps); } catch { return false; }
};

export const disarmAwayWatch = async () => {
  if (!awayWatchSupported()) return false;
  try { return await mod.disarmAwayWatch(); } catch { return false; }
};

// 고정 중에는 OS가 알림 소리/진동을 차단하므로, 완료/페이즈 시각에 네이티브 알람으로
// 직접 진동+알림음을 울린다. 리시버가 고정 중일 때만 울리므로(자체 게이트) 중복 걱정 없음.
export const scheduleLockAlarm = async (id, atMs) => {
  if (!mod) return false;
  try { return await mod.scheduleAlarm(id, atMs); } catch { return false; }
};

export const cancelLockAlarm = async (id) => {
  if (!mod) return false;
  try { return await mod.cancelAlarm(id); } catch { return false; }
};

// 타이머 종료 시각에 홈 위젯 강제 갱신 알람 — 앱이 죽어 있어도 위젯의 '집중 중' 표시와
// 오늘 합계가 종료 순간 갱신된다 (AlarmReceiver가 APPWIDGET_UPDATE 브로드캐스트 →
// react-native-android-widget 헤드리스 렌더 → widgetData.js 좀비 가드/잠정 가산 반영).
// 같은 id로 재예약하면 기존 알람을 대체한다.
export const scheduleWidgetRefresh = async (id, atMs) => {
  if (!mod) return false;
  try { return await mod.scheduleWidgetRefresh(id, atMs); } catch { return false; }
};

export const cancelWidgetRefresh = async (id) => {
  if (!mod) return false;
  try { return await mod.cancelWidgetRefresh(id); } catch { return false; }
};
