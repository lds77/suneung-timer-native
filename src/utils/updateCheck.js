// 켤 때 새 업데이트가 있는지 묻는 일 — 한국어 화면에서만 한다 (2026-12-26)
//
// 물을 때마다 설치마다 만든 번호와 IP가 Expo 서버로 간다. 해외 화면에는 스터디룸도 없어서, 앱이 스스로 밖으로 보내는 것이
// 이것 하나뿐이었다. 묻지 않으면 해외 화면은 아무것도 내보내지 않는다 — 나라마다 붙는 개인정보 신고와 대리인 일이 사라진다.
// 그래서 네이티브의 자동 확인을 끄고(app.config.js의 checkAutomatically: 'ON_ERROR_RECOVERY') 한국어일 때만 여기서 묻는다.
// 받아 둔 것은 전처럼 다음에 켤 때 적용된다. 시작하다 오류로 꺼진 뒤에는 어느 말이든 네이티브가 한 번 묻는다(고장 난 채 갇히지 않게).
// ★그래서 해외 화면의 고침은 스토어 판으로만 나간다★
import { isKorean } from '../i18n/runtime';

export const checkForUpdate = async () => {
  if (!isKorean()) return false;
  try {
    const Updates = require('expo-updates');
    if (!Updates.isEnabled) return false;
    const found = await Updates.checkForUpdateAsync();
    if (!found.isAvailable && !found.isRollBackToEmbedded) return false;
    await Updates.fetchUpdateAsync();
    return true;
  } catch { return false; } // 인터넷이 없거나 서버가 답하지 않는다 — 다음에 켤 때 다시 묻는다
};
