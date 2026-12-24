// 앱을 켤 때 언어를 한 번 정한다 (2026-12-24)
//
// 규칙
//   1) 폰의 첫 언어가 한국어면 **언제나 한국어** — 파일도 읽지 않고 바로 켠다(지금과 같은 순서)
//   2) 다른 언어의 폰이면, 지난번에 정한 것(작은 파일)을 읽어 바로 켠다
//   3) 정한 적이 없으면 저장소를 한 번 확인한다 — 이미 이 앱을 쓰던 사람이면 한국어를 그대로 두고,
//      처음 쓰는 사람이면 폰의 언어로 연다. 이 확인은 설치하고 처음 한 번뿐이다
// 읽기에 실패하면 폰의 언어로 열되 적어 두지는 않는다(다음에 다시 확인한다).
import { matchLanguage, isKoreanTag, isReady } from './languages';
import { setLanguage } from './runtime';
import { tablesFor } from './tables';

const MIRROR = 'ui-language.txt';               // 켜지는 순간 기다리지 않고 읽는 사본
export const CHOICE_KEY = '@yeolgong/uiLanguage'; // 'auto' 또는 언어 이름
const SETTINGS_KEY = '@yeolgong/settings';

// 폰의 첫 언어 — 안드로이드 'ko_KR', iOS 'ko-KR'
export const phoneTag = () => {
  try {
    const { Platform, I18nManager, Settings } = require('react-native');
    if (Platform.OS === 'ios') {
      const list = Settings.get('AppleLanguages');
      return (Array.isArray(list) ? list[0] : list) || '';
    }
    return I18nManager.getConstants().localeIdentifier || '';
  } catch { return ''; }
};

const mirrorFile = () => { const { File, Paths } = require('expo-file-system'); return new File(Paths.document, MIRROR); };
const readMirror = () => { try { const f = mirrorFile(); return f.exists ? f.textSync().trim() : null; } catch { return null; } };
const writeMirror = (v) => { try { const f = mirrorFile(); if (!f.exists) f.create(); f.write(v); return true; } catch { return false; } };

// 고른 것과 폰의 언어 → 쓸 언어. 모르는 값이면 폰의 언어
export const resolveChoice = (choice, tag) => (choice === 'ko' || isReady(choice) ? choice : matchLanguage(tag));

// 처음 켠 다른 언어 폰 — 쓰던 사람인지 본다. 읽지 못하면 null(적어 두지 않는다)
export const firstChoice = async (storage) => {
  try {
    const saved = await storage.getItem(CHOICE_KEY);
    if (saved) return saved;
    const raw = await storage.getItem(SETTINGS_KEY);
    return raw && JSON.parse(raw)?.onboardingDone ? 'ko' : 'auto';
  } catch { return null; }
};

export const saveChoice = async (choice) => {
  const ok = writeMirror(choice);
  await require('@react-native-async-storage/async-storage').default.setItem(CHOICE_KEY, choice);
  return ok;
};

let choice = 'auto';
export const currentChoice = () => choice;

const apply = (picked, tag) => {
  choice = picked || 'auto';
  const id = resolveChoice(choice, tag);
  setLanguage(id, tablesFor(id));
  // 번역이 왼쪽→오른쪽 글인데 폰이 아랍어·히브리어면 화면만 뒤집힌다 — 막는다(다음 실행부터)
  if (/^(ar|he|iw|fa|ur)/i.test(tag)) { try { require('react-native').I18nManager.allowRTL(id === 'ar'); } catch { /* 옛 폰 */ } }
};

// → null이면 이미 정했다. Promise면 끝난 뒤에 화면을 연다
export const chooseLanguage = () => {
  const tag = phoneTag();
  if (!tag || isKoreanTag(tag)) return null; // 모르면 지금처럼 한국어
  const saved = readMirror();
  if (saved) { apply(saved, tag); return null; }
  return firstChoice(require('@react-native-async-storage/async-storage').default).then((picked) => {
    apply(picked, tag);
    if (picked) return saveChoice(picked).catch(() => {});
    return null;
  });
};
