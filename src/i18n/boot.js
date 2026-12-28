// 앱을 켤 때 언어를 한 번 정한다 (2026-12-24)
//
// 규칙
//   1) 폰의 첫 언어가 한국어면 **한국어** — 설정에서 다른 언어를 직접 고른 사람만 그 언어로 연다. 작은 파일 하나만 보고 바로 켠다(지금과 같은 순서).
//      파일이 없거나 못 읽거나 모르는 글이면 한국어다
//   2) 다른 언어의 폰이면, 지난번에 정한 것(작은 파일)을 읽어 바로 켠다
//   3) 정한 적이 없으면 저장소를 한 번 확인한다 — 이미 이 앱을 쓰던 사람이면 한국어를 그대로 두고,
//      처음 쓰는 사람이면 폰의 언어로 연다. 이 확인은 설치하고 처음 한 번뿐이다
// 읽기에 실패하면 한 번 더 읽고, 그래도 안 되면 폰의 언어로 열되 적어 두지는 않는다(다음에 다시 확인한다).
// 작은 파일에 모르는 글이 들어 있으면 믿지 않고 저장소를 다시 본다.
import { matchLanguage, isKoreanTag, isReady, regionOf, weekStartFor } from './languages';
import { setLanguage } from './runtime';
import { tablesFor } from './tables';
import { englishFor } from './english';

export const NOTICE_KEY = '@yeolgong/nameNotice'; // 홈 화면의 이름이 바뀐 것을 아직 안 알렸다('due')
const MIRROR = 'ui-language.txt';               // 켜지는 순간 기다리지 않고 읽는 사본
export const CHOICE_KEY = '@yeolgong/uiLanguage'; // 'auto' 또는 언어 이름
const SETTINGS_KEY = '@yeolgong/settings';

// 폰의 첫 언어 — 안드로이드 'ko_KR', iOS 'ko-KR'. iOS에서 첫 언어의 번역이 없으면 다음 언어를 본다(카탈루냐어, 스페인어 → 스페인어) —
// 권한 창의 글은 아이폰이 그렇게 고르므로 앱만 영어로 열리면 두 말이 섞인다
export const phoneTag = () => {
  try {
    const { Platform, I18nManager, Settings } = require('react-native');
    if (Platform.OS === 'ios') {
      const list = [].concat(Settings.get('AppleLanguages') || []);
      return list.find(t => isKoreanTag(t) || matchLanguage(t) !== 'en' || /^en/i.test(t)) || list[0] || '';
    }
    return I18nManager.getConstants().localeIdentifier || '';
  } catch { return ''; }
};

// 폰의 지역과 사람이 고른 첫 요일. 아이폰은 언어와 지역을 따로 고른다 — 「영국 영어 + 나이지리아」면 언어 이름만 봐서는 영국이다.
// 'en_NG' · 'zh-Hant_HK' · 'en_GB@rg=ngzzzz' → NG · HK · NG. 첫 요일(iOS 16부터)은 1이 일요일, 2가 월요일
const iosSetting = (key) => { try { const { Platform, Settings } = require('react-native'); return Platform.OS === 'ios' ? Settings.get(key) : null; } catch { return null; } };
export const phoneRegion = () => {
  const locale = String(iosSetting('AppleLocale') || '');
  const picked = /[@;]rg=([a-z]{2})/i.exec(locale);
  return picked ? picked[1].toUpperCase() : regionOf(locale.split('@')[0]) || regionOf(phoneTag());
};
// 달력의 이름으로 적힌다({ gregorian: 2 }). 태국처럼 불기 달력을 쓰는 폰은 { buddhist: 2 }라 이름을 가리지 않는다
const phoneFirstDay = () => {
  const by = iosSetting('AppleFirstWeekday') || {};
  return ['', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][Number(by.gregorian ?? Object.values(by)[0]) || 0] || '';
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

export const saveChoice = async (picked) => {
  const before = readMirror();
  const ok = writeMirror(picked);
  try { await require('@react-native-async-storage/async-storage').default.setItem(CHOICE_KEY, picked); } catch (e) {
    // 화면은 「저장하지 못했어요」라고 한다 — 다음에 켰을 때 바뀌어 있으면 안 된다.
    // 사본이 처음이면 지우지 않고 둔다: 처음 켠 다른 나라 사람의 것을 지우면, 다음에 켤 때 「쓰던 사람」으로 보고 한국어로 연다
    if (before) writeMirror(before);
    else if (isKoreanTag(phoneTag())) { try { mirrorFile().delete(); } catch { /* 다음에 켤 때 다시 본다 */ } } // 한국어 폰은 사본이 없는 것이 처음 상태다
    throw e;
  }
  choice = picked; // 다시 열지 못한 채 남으면 목록의 표가 저장된 것과 달라, 전의 말을 다시 눌러도 되돌아가지 않았다 (2026-12-28)
  return ok;
};

let choice = 'auto';
export const currentChoice = () => choice;

const apply = (picked, tag) => {
  choice = picked || 'auto';
  const id = resolveChoice(choice, tag);
  const tables = tablesFor(id);
  if (id === 'en') tables.dict = englishFor(tables.dict, phoneRegion()); // 23 Dec · Maths — 영국·인도·호주 같은 나라
  setLanguage(id, tables, weekStartFor(tag, id, phoneRegion(), phoneFirstDay()));
  // 번역이 왼쪽→오른쪽 글인데 폰이 아랍어·히브리어면 화면만 뒤집힌다 — 막는다(다음 실행부터)
  if (/^(ar|he|iw|fa|ur)/i.test(tag)) { try { require('react-native').I18nManager.allowRTL(id === 'ar'); } catch { /* 옛 폰 */ } }
};

// → null이면 이미 정했다. Promise면 끝난 뒤에 화면을 연다
export const chooseLanguage = () => {
  const tag = phoneTag();
  if (!tag) return null; // 모르면 지금처럼 한국어
  const saved = readMirror();
  if (isKoreanTag(tag)) {
    if (saved === 'ko') choice = saved; else if (saved !== 'auto' && isReady(saved)) apply(saved, tag);
    return null;
  }
  if (saved === 'auto' || isReady(saved)) { apply(saved, tag); return null; }
  const storage = require('@react-native-async-storage/async-storage').default;
  return firstChoice(storage).then(first => first || firstChoice(storage)).then(async (picked) => {
    apply(picked, tag);
    if (!picked) return null;
    // 고른 적이 없는데 'ko'면 한국어만 있던 때부터 쓰던 사람이다. 홈 화면의 이름은 운영체제가 폰의 말로 고르므로 이 판부터 해외 이름이 된다.
    // 여기서는 적어 두기만 한다 — 위젯이 앱보다 먼저 이 길을 지나갈 수 있다. 알리는 것은 화면이 열린 뒤(links.js showRenamedNotice)
    try { if (picked === 'ko' && !(await storage.getItem(CHOICE_KEY))) await storage.setItem(NOTICE_KEY, 'due'); } catch { /* 안내만 빠진다 */ }
    return saveChoice(picked).catch(() => {});
  });
};
