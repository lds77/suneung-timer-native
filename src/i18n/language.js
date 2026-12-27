// 설정의 「언어」 — 폰의 언어와 상관없이 늘 보인다. 전에는 폰이 한국어가 아닐 때만 보여서, 앱을 켜 둔 채 폰의 언어를 바꾼 사람이
// 고를 자리를 못 찾았다 (2026-12-27)
import * as Updates from 'expo-updates';
import { LANGUAGES, isReady } from './languages';
import { currentLanguage, isKorean } from './runtime';
import { saveChoice, currentChoice } from './boot';

export { currentLanguage, currentChoice, isKorean };
export const languageChoices = () => LANGUAGES.filter(l => isReady(l.id));

// 적어 두고 앱을 다시 연다 — 켜진 채로는 미리 만들어 둔 글이 안 바뀐다. 다시 열지 못하면 false
export const changeLanguage = async (choice) => {
  await saveChoice(choice);
  try { await Updates.reloadAsync(); return true; } catch { return false; }
};
