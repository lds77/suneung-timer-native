// 앱을 켤 때 언어를 한 번 정한다 (2026-12-24)
//
// 규칙
//   1) 폰의 첫 언어가 한국어면 **한국어** — 설정에서 다른 언어를 직접 고른 사람만 그 언어로 연다. 작은 파일 하나만 보고 바로 켠다(지금과 같은 순서).
//      파일이 없거나 못 읽거나 모르는 글이면 한국어다
//   2) 다른 언어의 폰이면, 지난번에 정한 것(작은 파일)을 읽어 바로 켠다
//   3) 정한 적이 없으면 저장소를 한 번 확인한다 — 이미 이 앱을 쓰던 사람이면 한국어를 그대로 두고,
//      처음 쓰는 사람이면 폰의 언어로 연다. 이 확인은 설치하고 처음 한 번뿐이다
//   4) 한국어 폰은 켤 때 저장소를 안 보므로, 새로 깐 사람인지 쓰던 사람인지는 화면이 열린 뒤에 본다(settleChoice)
// 읽기에 실패하면 한 번 더 읽고, 그래도 안 되면 한국어로 열되 적어 두지는 않는다(다음에 다시 확인한다) — 쓰던 사람의 화면이 읽지 못하는 말로 바뀌면 안 된다.
// 작은 파일에 모르는 글이 들어 있으면 믿지 않고 저장소를 다시 본다. 저장소의 값도 같은 잣대로 본다.
// 둘이 다르면 작은 파일이 나중에 고른 것이다 — 고를 때 파일부터 쓰고, 못 쓰면 옛 파일을 남기지 않는다(saveChoice)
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
const writeMirror = (v) => { try { const f = mirrorFile(); if (!f.exists) f.create(); f.writeSync(v); return true; } catch { return false; } };
const dropMirror = () => { try { const f = mirrorFile(); if (f.exists) f.delete(); return true; } catch { return false; } };
const known = (v) => v === 'auto' || isReady(v);

// 고른 것과 폰의 언어 → 쓸 언어. 모르는 값이면 폰의 언어
export const resolveChoice = (choice, tag) => (choice === 'ko' || isReady(choice) ? choice : matchLanguage(tag));

// 처음 켠 다른 언어 폰 — 쓰던 사람인지 본다. 읽지 못하면 null(적어 두지 않는다)
export const firstChoice = async (storage) => {
  try {
    const saved = await storage.getItem(CHOICE_KEY);
    if (known(saved)) return saved;
    const raw = await storage.getItem(SETTINGS_KEY);
    return raw && JSON.parse(raw)?.onboardingDone ? 'ko' : 'auto';
  } catch { return null; }
};

export const saveChoice = async (picked) => {
  const before = readMirror(), korean = isKoreanTag(phoneTag());
  // 작은 파일을 못 쓰면 옛것을 지운다 — 남겨 두면 다시 열어도 전의 말이다. 지우면 켤 때 저장소를 본다.
  // 한국어 폰은 켤 때 이 파일만 보므로, 다른 말을 고른 것은 지워도 안 된다. 그때와 지우지도 못한 때는 못 바꿨다고 알린다
  if (!writeMirror(picked) && ((korean && resolveChoice(picked, 'ko') !== 'ko') || !dropMirror())) throw new Error('ui-language');
  try { await require('@react-native-async-storage/async-storage').default.setItem(CHOICE_KEY, picked); } catch (e) {
    // 화면은 「저장하지 못했어요」라고 한다 — 다음에 켰을 때 바뀌어 있으면 안 된다.
    // 사본이 처음이면 지우지 않고 둔다: 처음 켠 다른 나라 사람의 것을 지우면, 다음에 켤 때 「쓰던 사람」으로 보고 한국어로 연다
    if (before) writeMirror(before);
    else if (korean) dropMirror(); // 한국어 폰은 사본이 없는 것이 처음 상태다
    throw e;
  }
  choice = picked; // 다시 열지 못한 채 남으면 목록의 표가 저장된 것과 달라, 전의 말을 다시 눌러도 되돌아가지 않았다 (2026-12-28)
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
  if (known(saved)) { apply(saved, tag); return null; }
  const storage = require('@react-native-async-storage/async-storage').default;
  return firstChoice(storage).then(first => first || firstChoice(storage)).then(async (picked) => {
    apply(picked || 'ko', tag);
    if (!picked) return null;
    // 고른 적이 없는데 'ko'면 한국어만 있던 때부터 쓰던 사람이다. 홈 화면의 이름은 운영체제가 폰의 말로 고르므로 이 판부터 해외 이름이 된다.
    // 여기서는 적어 두기만 한다 — 위젯이 앱보다 먼저 이 길을 지나갈 수 있다. 알리는 것은 화면이 열린 뒤(links.js showRenamedNotice)
    try { if (picked === 'ko' && !(await storage.getItem(CHOICE_KEY))) await storage.setItem(NOTICE_KEY, 'due'); } catch { /* 안내만 빠진다 */ }
    return saveChoice(picked).catch(() => {});
  });
};

// 화면이 열린 뒤 한 번(App.js). 작은 파일이 없는 폰의 주인이 누구인지 본다 — 대개 한국어 폰이다 (2026-12-29 외부 검토)
//   새로 깐 사람: 「자동」을 적는다. 안 적으면 첫 안내를 마친 뒤 폰의 언어를 바꿨을 때 쓰던 사람으로 보여, 「폰 언어 따라가기」인데 한국어에 묶였다
//   쓰던 사람: 목록의 표만 한국어로 둔다(폰의 언어를 바꿔도 한국어로 열리므로). 적지는 않는다 — 고른 적이 없어야 그날 홈 화면의 이름이 바뀐 것을 알린다
//   저장소에만 남은 말: 작은 파일을 다시 만든다. 다음에 켤 때부터 그 말이다
export const settleChoice = async () => {
  if (known(readMirror())) return;
  const picked = await firstChoice(require('@react-native-async-storage/async-storage').default);
  if (picked === 'ko') choice = picked;
  else if (picked) await saveChoice(picked).catch(() => {});
};
