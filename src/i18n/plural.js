// 수에 따라 바뀌는 말의 개수와 고르는 규칙. 번역문에는 {0|session|sessions}처럼 차례대로 적는다.
// Hermes에는 Intl.PluralRules가 없어 직접 적는다(Unicode CLDR 48의 정수 규칙).
const one = n => (n === 1 ? 0 : 1);           // 1 / 그 밖
const zeroOne = n => (n === 0 || n === 1 ? 0 : 1); // 0·1 / 그 밖
const slavic = (n) => {                       // 1·21 / 2~4·22 / 그 밖
  const a = n % 10, b = n % 100;
  if (a === 1 && b !== 11) return 0;
  return a >= 2 && a <= 4 && !(b >= 12 && b <= 14) ? 1 : 2;
};
const polish = (n) => {
  const a = n % 10, b = n % 100;
  if (n === 1) return 0;
  return a >= 2 && a <= 4 && !(b >= 12 && b <= 14) ? 1 : 2;
};
const arabic = (n) => {                       // 0 / 1 / 2 / 3~10 / 11~99 / 그 밖
  const b = n % 100;
  if (n === 0) return 0;
  if (n === 1) return 1;
  if (n === 2) return 2;
  if (b >= 3 && b <= 10) return 3;
  return b >= 11 ? 4 : 5;
};
const RULES = { en: one, de: one, nl: one, es: one, it: one, tr: one, fr: zeroOne, pt: one, 'pt-BR': zeroOne, hi: zeroOne, ru: slavic, pl: polish, ar: arabic };
const FORMS = { en: 2, de: 2, nl: 2, es: 2, it: 2, tr: 2, fr: 2, pt: 2, 'pt-BR': 2, hi: 2, ru: 3, pl: 3, ar: 6 };

// 수로 읽을 수 없으면 마지막 꼴(가장 일반적인 꼴)
const pluralIndex = (lang, value) => {
  const n = Math.abs(Number(value));
  const last = (FORMS[lang] || 2) - 1;
  if (!Number.isFinite(n)) return last;
  if (!Number.isInteger(n)) return lang === 'fr' && n < 2 ? 0 : lang === 'ru' || lang === 'pl' ? 1 : last;
  return (RULES[lang] || one)(n);
};
module.exports = { FORMS, pluralIndex };
