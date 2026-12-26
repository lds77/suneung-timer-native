// 언어마다 번역표. 고른 언어의 표만 읽는다(require를 함수 안에 둔다) — 한국어는 읽는 표가 없다.
const TABLES = {
  en: () => require('./locales/en.json'),
  ja: () => require('./locales/ja.json'),
  'zh-Hant': () => require('./locales/zh-Hant.json'),
  th: () => require('./locales/th.json'),
  vi: () => require('./locales/vi.json'),
  id: () => require('./locales/id.json'),
  tr: () => require('./locales/tr.json'),
  es: () => require('./locales/es.json'),
  pt: () => require('./locales/pt.json'),
  'pt-BR': () => require('./locales/pt-BR.json'),
  de: () => require('./locales/de.json'),
  fr: () => require('./locales/fr.json'),
  it: () => require('./locales/it.json'),
  ru: () => require('./locales/ru.json'),
  pl: () => require('./locales/pl.json'),
  nl: () => require('./locales/nl.json'),
  'zh-Hans': () => require('./locales/zh-Hans.json'),
  ms: () => require('./locales/ms.json'),
  hi: () => require('./locales/hi.json'),
  ar: () => require('./locales/ar.json'),
};

export const tablesFor = (id) => {
  if (id === 'ko' || !TABLES[id]) return {};
  return { dict: TABLES[id](), fallback: id === 'en' ? null : TABLES.en() };
};
