// 설정의 「언어」 — 폰이나 화면이 한국어가 아닐 때만 보인다(한국 사용자의 설정 화면은 그대로다)
import * as Updates from 'expo-updates';
import { isKoreanTag, LANGUAGES, isReady } from './languages';
import { currentLanguage, isKorean } from './runtime';
import { phoneTag, saveChoice, currentChoice } from './boot';

export { currentLanguage, currentChoice, isKorean };
export const showLanguageSetting = () => !isKorean() || !isKoreanTag(phoneTag() || 'ko');
export const languageChoices = () => LANGUAGES.filter(l => isReady(l.id));

// 적어 두고 앱을 다시 연다 — 켜진 채로는 미리 만들어 둔 글이 안 바뀐다. 다시 열지 못하면 false
export const changeLanguage = async (choice) => {
  await saveChoice(choice);
  try { await Updates.reloadAsync(); return true; } catch { return false; }
};
