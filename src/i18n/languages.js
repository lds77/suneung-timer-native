// 앱이 쓰는 언어 목록과, 폰의 언어 표시를 우리 언어로 바꾸는 규칙 (2026-12-24)
// 순수 계산만 — 네이티브를 부르지 않는다(시험에서 그대로 쓴다).

// 해외에서 쓰는 앱 이름 — 번역문의 %APP% 자리에 들어간다. 한국어 화면은 늘 「열공메이트」다
export const APP_NAME = 'Amiguma';

// name은 그 나라 사람이 읽는 이름. clock: 시각을 읽는 방식(12 = AM/PM, 24)
// hm: 「2h 5m」의 h·m 자리(없으면 h·m). min: 분만 적을 때는 번역표의 「50 min」 — 「50m」는 50미터로 읽힌다(스페인어 화면 검토, 12/27)
// ★번역표에 시간을 적을 때도 이 모양이다★ — 「3h 20min」. 표에 「3 h 20 min」이라 적으면 한 화면에 두 모양이 섞인다(locales.test.js가 본다)
// ready: false는 번역은 있어도 아직 고를 수 없는 언어다(폰에서 화면 방향을 확인한 뒤 연다)
export const LANGUAGES = [
  { id: 'ko', name: '한국어', clock: 12 },
  { id: 'en', name: 'English', clock: 12, min: true },
  { id: 'ja', name: '日本語', clock: 24, min: true },
  { id: 'zh-Hant', name: '繁體中文', clock: 12, min: true },
  { id: 'th', name: 'ไทย', clock: 24, min: true },
  { id: 'vi', name: 'Tiếng Việt', clock: 24, hm: ['h', 'p'] },
  { id: 'id', name: 'Bahasa Indonesia', clock: 24, hm: ['j', 'm'], min: true },
  { id: 'tr', name: 'Türkçe', clock: 24, hm: ['sa', 'dk'], min: true },
  { id: 'es', name: 'Español', clock: 24, hm: ['h', 'min'], min: true },
  { id: 'pt', name: 'Português (Portugal)', clock: 24, hm: ['h', 'min'], min: true },
  { id: 'pt-BR', name: 'Português (Brasil)', clock: 24, hm: ['h', 'min'], min: true },
  { id: 'de', name: 'Deutsch', clock: 24, hm: ['h', 'min'], min: true },
  { id: 'fr', name: 'Français', clock: 24, hm: [' h', '', 'min'], min: true },
  { id: 'it', name: 'Italiano', clock: 24, hm: ['h', 'min'], min: true },
  { id: 'ru', name: 'Русский', clock: 24, hm: ['ч', 'м'], min: true },
  { id: 'pl', name: 'Polski', clock: 24, hm: ['h', 'min'], min: true },
  { id: 'nl', name: 'Nederlands', clock: 24, hm: ['u', 'min'], min: true },
  { id: 'zh-Hans', name: '简体中文', clock: 24, min: true },
  { id: 'ms', name: 'Bahasa Melayu', clock: 12, hm: ['j', 'm'], min: true },
  { id: 'hi', name: 'हिन्दी', clock: 12, hm: [' घं', ' मि'] },
  // 아랍어는 글이 오른쪽에서 왼쪽으로 가고 화면도 뒤집힌다. 폰에서 못 봤으므로 잠가 둔다
  { id: 'ar', name: 'العربية', clock: 12, hm: ['س', 'د'], min: true, rtl: true, ready: false },
];

export const languageOf = id => LANGUAGES.find(l => l.id === id) || null;
export const isReady = id => { const l = languageOf(id); return !!l && l.ready !== false; };

// 'ko_KR' · 'zh_TW_#Hant' · 'in_ID' · 'pt-BR' → 우리 언어. 없는 언어는 영어
export const matchLanguage = (tag) => {
  const parts = String(tag || '').replace(/#/g, '').split(/[-_]/).filter(Boolean);
  const base = (parts[0] || '').toLowerCase();
  const rest = parts.slice(1).map(p => p.toLowerCase());
  if (base === 'zh' || base === 'yue') {
    if (rest.includes('hant')) return 'zh-Hant';
    if (rest.includes('hans')) return 'zh-Hans';
    return base === 'yue' || rest.some(r => ['tw', 'hk', 'mo'].includes(r)) ? 'zh-Hant' : 'zh-Hans';
  }
  if (base === 'pt') return rest.includes('br') ? 'pt-BR' : 'pt'; // 휴대폰이 브라질은 celular, 포르투갈은 telemóvel — 한쪽 말로는 다른 쪽이 어색하다
  const id = base === 'in' ? 'id' : base; // 안드로이드의 옛 인도네시아어 표시
  return isReady(id) ? id : 'en';
};

// 한 주가 무슨 요일부터인가 (0 일요일 · 1 월요일). 폰에서 사람이 고른 값(안드로이드 14의 지역 설정) → 폰의 지역 → 언어 순서로 본다.
// 아래는 일요일부터인 지역 — 유니코드 CLDR 47의 주간 자료에서 뽑았다. 토요일부터인 중동과 몰디브는 일요일로 둔다.
// 중남미 스페인어(419)는 나라마다 다르지만 멕시코·콜롬비아·페루가 일요일이라 일요일로 본다
const SUNDAY_FIRST = new Set(('AE AF AG AS BD BH BR BS BT BW BZ CA CO DJ DM DO DZ EG ET GT GU HK HN ID IL IN IQ IR JM JO JP KE KH KR KW LA LY MH MM MO MT MV MX MZ '
  + 'NI NP OM PA PE PH PK PR PT PY QA SA SD SG SV SY TH TT TW UM US VE VI WS YE ZA ZW 419').split(' '));
const MONDAY_LANGUAGES = ['vi', 'tr', 'es', 'de', 'fr', 'it', 'ru', 'pl', 'nl', 'ms', 'zh-Hans'];
// 'en_IN' · 'zh-Hant-HK' · 'en_US_#u-fw-mon' → IN · HK · US. 지역이 없으면 ''
export const regionOf = (tag) => {
  const parts = String(tag || '').replace(/#/g, '').split(/[-_]u[-_]/i)[0].split(/[-_]/).slice(1);
  return (parts.find(p => /^([a-z]{2}|\d{3})$/i.test(p)) || '').toUpperCase();
};
// region: 언어와 따로 고른 지역(아이폰), firstDay: 사람이 고른 첫 요일('mon'·'sun'…). 없으면 언어 이름에 붙은 것을 본다
export const weekStartFor = (tag, id, region = regionOf(tag), firstDay = '') => {
  if (id === 'ko') return 0;
  const picked = firstDay || (/[-_]fw[-_]([a-z]{3})/i.exec(String(tag || '').replace(/#/g, '')) || [])[1];
  if (picked) return picked.toLowerCase() === 'mon' ? 1 : 0;
  return region ? (SUNDAY_FIRST.has(region) ? 0 : 1) : (MONDAY_LANGUAGES.includes(id) ? 1 : 0);
};

// 폰의 첫 언어가 한국어인가 — 한국어 폰은 언제나 지금과 같은 한국어 화면이다
export const isKoreanTag = tag => /^ko([-_]|$)/i.test(String(tag || ''));
