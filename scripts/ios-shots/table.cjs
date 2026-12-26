// 앱이 그 지역에서 실제로 쓰는 번역표 — 영어는 지역에 따라 낱말과 날짜 순서가 바뀐다(src/i18n/english.js)
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const m = {}; new Function('exports', read('src/i18n/english.js').replace(/export const (\w+) =/g, 'const $1 = exports.$1 ='))(m);
module.exports = (lang, tag = '') => { const t = JSON.parse(read(`src/i18n/locales/${lang}.json`)); return lang === 'en' ? m.englishFor(t, (/-([A-Z]{2})$/.exec(tag) || [])[1]) : t; };
