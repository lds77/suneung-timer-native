// 「이 설치에서 OS 알림 허용 창을 띄운 적이 있는가」 표시 (2026-12-16 사용자 실기기)
// expo는 「물었음」을 SharedPreferences(expo.modules.permissions.asked)에 남기는데, 그 파일이 안드로이드 자동 백업으로
// 재설치·새 폰에 되살아난다. 그러면 한 번도 안 물은 설치가 canAskAgain:false(두 번 거절한 것과 같은 모양)로 보여
// 첫 타이머에서 묻지 않았다 — 새 폰으로 옮긴 사람은 알림을 영영 못 받는다.
// 캐시 폴더는 자동 백업·기기 간 이전에서 빠지므로 여기 표시가 있으면 「이 설치에서 물었다」.
// 캐시가 지워지면 한 번 더 묻는다(OS가 막는 상태면 설명 창 뒤 바로 끝난다) — 묻지 못하는 것보다 낫다
import * as FileSystem from 'expo-file-system/legacy';

const markerUri = () => (FileSystem.cacheDirectory ? `${FileSystem.cacheDirectory}notif-asked-here` : null);

// true | false | null(읽지 못함 — 부르는 쪽은 「물었다」로 본다)
export const askedHereAsync = async () => {
  const uri = markerUri();
  if (!uri) return null;
  try { return (await FileSystem.getInfoAsync(uri)).exists === true; } catch { return null; }
};

export const markAskedHereAsync = async () => {
  const uri = markerUri();
  if (!uri) return;
  try { await FileSystem.writeAsStringAsync(uri, String(Date.now())); } catch {}
};
