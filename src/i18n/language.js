// 설정의 「언어」 — 폰의 언어와 상관없이 늘 보인다. 전에는 폰이 한국어가 아닐 때만 보여서, 앱을 켜 둔 채 폰의 언어를 바꾼 사람이
// 고를 자리를 못 찾았다 (2026-12-27)
import * as Updates from 'expo-updates';
import { reloadAppAsync } from 'expo';
import { LANGUAGES, isReady } from './languages';
import { currentLanguage, isKorean } from './runtime';
import { saveChoice, currentChoice } from './boot';

export { currentLanguage, currentChoice, isKorean };
export const languageChoices = () => LANGUAGES.filter(l => isReady(l.id));

// 적어 두고 앱을 다시 연다 — 켜진 채로는 미리 만들어 둔 글이 안 바뀐다. 다시 열지 못하면 false
// ★ 업데이트 도구는 제 저장소에서 지금 판을 못 찾은 채 켜지면(비상 시작) 다시 열기를 거절한다 — 그때는 같은 묶음으로 앱만 다시 연다.
//   앱은 멀쩡히 돌아가는데 언어만 안 바뀌고 「완전히 닫았다가」 창이 떴다 (2026-12-28, 시험판 1.0.47 위에 1.0.48을 깐 폰)
export const changeLanguage = async (choice) => {
  await saveChoice(choice);
  try { await Updates.reloadAsync(); return true; } catch { /* 아래로 */ }
  try { await reloadAppAsync('language'); return true; } catch { return false; }
};
