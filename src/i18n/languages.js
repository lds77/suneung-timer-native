// 앱이 쓰는 언어 목록과, 폰의 언어 표시를 우리 언어로 바꾸는 규칙 (2026-12-24)
// 순수 계산만 — 네이티브를 부르지 않는다(시험에서 그대로 쓴다).

// 해외에서 쓰는 앱 이름 — 번역문의 %APP% 자리에 들어간다. 한국어 화면은 늘 「열공메이트」다
export const APP_NAME = 'Amiguma';

// name은 그 나라 사람이 읽는 이름. clock: 시각을 읽는 방식(12 = AM/PM, 24)
// hm: 「2h 5m」의 h·m 자리(없으면 h·m)
// dday: 시험까지 남은 날 「D-24」의 D와, 그날을 부르는 말(없으면 D·D-Day). 프랑스 사람은 「J-24」·「Jour J」로, 독일 사람은 「T-24」·「Tag X」로 적는다 — 독일에서 「D-Day」는 노르망디 상륙이다 (2026-12-26)
// ready: false는 번역은 있어도 아직 고를 수 없는 언어다(폰에서 화면 방향을 확인한 뒤 연다)
export const LANGUAGES = [
  { id: 'ko', name: '한국어', clock: 12 },
  { id: 'en', name: 'English', clock: 12 },
  { id: 'ja', name: '日本語', clock: 24 },
  { id: 'zh-Hant', name: '繁體中文', clock: 12 },
  { id: 'th', name: 'ไทย', clock: 24 },
  { id: 'vi', name: 'Tiếng Việt', clock: 24, hm: ['h', 'p'] },
  { id: 'id', name: 'Bahasa Indonesia', clock: 24, hm: ['j', 'm'] },
  { id: 'tr', name: 'Türkçe', clock: 24, hm: ['sa', 'dk'] },
  { id: 'es', name: 'Español', clock: 24, dday: ['D', 'Día D'] },
  { id: 'pt', name: 'Português (Portugal)', clock: 24, dday: ['D', 'Dia D'] },
  { id: 'pt-BR', name: 'Português (Brasil)', clock: 24, dday: ['D', 'Dia D'] },
  { id: 'de', name: 'Deutsch', clock: 24, dday: ['T', 'Tag X'] },
  { id: 'fr', name: 'Français', clock: 24, dday: ['J', 'Jour J'] },
  { id: 'it', name: 'Italiano', clock: 24 },
  { id: 'ru', name: 'Русский', clock: 24, hm: ['ч', 'м'] },
  { id: 'pl', name: 'Polski', clock: 24, dday: ['D', 'Dzień D'] },
  { id: 'nl', name: 'Nederlands', clock: 24, hm: ['u', 'm'] },
  { id: 'zh-Hans', name: '简体中文', clock: 24 },
  { id: 'ms', name: 'Bahasa Melayu', clock: 12, hm: ['j', 'm'] },
  { id: 'hi', name: 'हिन्दी', clock: 12, hm: ['घं', 'मि'] },
  // 아랍어는 글이 오른쪽에서 왼쪽으로 가고 화면도 뒤집힌다. 폰에서 못 봤으므로 잠가 둔다
  { id: 'ar', name: 'العربية', clock: 12, hm: ['س', 'د'], rtl: true, ready: false },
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

// 폰의 첫 언어가 한국어인가 — 한국어 폰은 언제나 지금과 같은 한국어 화면이다
export const isKoreanTag = tag => /^ko([-_]|$)/i.test(String(tag || ''));
