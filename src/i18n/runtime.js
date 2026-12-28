// 번역표를 찾아 글을 만드는 곳. i18n/babel-plugin.js가 빌드할 때 각 파일에 `I as __i18n`으로 이어 준다.
//
// ★처음 값은 한국어다★ — boot.js가 다른 언어로 정하지 않는 한 I.ko가 true라서 원래 코드가 그대로 돈다.
// 언어는 앱이 켜질 때 한 번만 정한다. 화면 밖에서 미리 만들어 두는 글(과목 이름, 버튼 목록)이 많아
// 켜진 채로 바꾸면 반만 바뀐다. 바꾸려면 앱을 다시 연다(language.js).
//
// 번역문 문법 — {0} 값 · {0|session|sessions} 수에 따라(plural.js) · {0:mon} 1~12월 이름 · {0:02} 두 자리 · {{ }} 중괄호
import { createElement, Fragment, isValidElement } from 'react';
import { pluralIndex } from './plural';
import { APP_NAME, languageOf } from './languages';

const FIT = { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.7 };
const FIT2 = { ...FIT, numberOfLines: 2 };
const SEG = { flex: undefined, flexGrow: 1, flexShrink: 1, flexBasis: 'auto', paddingHorizontal: 5 };
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const CTX = /@@[a-z0-9]+$/;

let lang = 'ko';
let dict = null;
let fallback = null; // 영어 — 아직 없는 번역은 한국어보다 영어가 낫다

const lookup = (key) => {
  const s = (dict && dict[key]) || (fallback && fallback[key]) || key.replace(CTX, '');
  return s.includes('%APP%') ? s.split('%APP%').join(APP_NAME) : s; // 앱 이름은 한 곳에서 바꾼다(languages.js)
};

const pad2 = v => String(v).padStart(2, '0');
const oneValue = (spec, v) => {
  if (!spec) return v;
  if (spec === ':02') return pad2(v);
  if (spec === ':mon') return lookup(`${v}월@@mon`);
  if (spec === ':low') return typeof v === 'string' && v ? v.charAt(0).toLowerCase() + v.slice(1) : v; // 「vs. last week」 — 홀로 서는 이름을 문장 가운데에 넣을 때. 독일어에는 쓰지 않는다
  if (spec[0] === '|') { const forms = spec.slice(1).split('|'); return forms[pluralIndex(lang, v)] ?? forms[forms.length - 1]; }
  return v;
};

// 「{0} of {1|day|days}」 → [글자 또는 값, …]. {{ }}는 중괄호 글자다
const HOLE = /\{\{|\}\}|\{(\d+)((?::[a-z0-9]+)|(?:\|[^{}]*))?\}/g;
const fill = (text, args) => {
  const out = [];
  let last = 0;
  text.replace(HOLE, (m, n, spec, at) => {
    if (at > last) out.push(text.slice(last, at));
    last = at + m.length;
    if (m === '{{') out.push('{');
    else if (m === '}}') out.push('}');
    else out.push(oneValue(spec, args[+n]));
    return m;
  });
  if (last < text.length) out.push(text.slice(last));
  return out;
};

export const I = {
  ko: true,
  to: ' ~ ', // 「08:00 ~ 16:30」의 물결 — 다른 언어는 줄표로 잇는다. 일본어·중국어는 빈칸 없는 전각 물결(08:00〜16:30)
  // 괄호 — 일본어·중국어는 전각을 쓴다. 번역표에 없는, 코드가 값만 싸는 자리에 쓴다
  paren: s => (/^(ja|zh)/.test(lang) ? `（${s}）` : `(${s})`),
  week0: 0, // 한 주의 첫날(0 일요일 · 1 월요일) — 한국어는 언제나 일요일. 셈은 utils/week.js
  // 글자 — 템플릿 문자열과 같은 규칙으로 값을 글자로 바꾼다
  t: (key, ...args) => fill(lookup(key), args).map(String).join(''),
  // 화면 자식 — 값에 굵은 글자나 아이콘 같은 요소가 들어 있을 수 있다. null·false는 React처럼 아무것도 안 그린다
  tx: (key, ...args) => {
    const parts = fill(lookup(key), args.map(a => (a === null || a === undefined || typeof a === 'boolean' ? '' : a)));
    if (parts.every(p => typeof p === 'string' || typeof p === 'number')) return parts.join('');
    return createElement(Fragment, null, ...parts.map((p, i) => (isValidElement(p) && p.key == null ? createElement(Fragment, { key: i }, p) : p)));
  },
  // 3/4가 3월 4일인지 4월 3일인지 나라마다 다르다 — 번역표가 정한다
  md: (m, d) => fill(lookup('{0}/{1}@@md'), [m, d]).join(''),
  // 해까지 있는 날짜 「2026-12-28」 — 저장하는 글은 그대로 두고 화면에 적을 때만 그 나라 순서로 바꾼다(28.12.2026 · Dec 28, 2026)
  ymd: (s) => {
    const [, y, m, d] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '') || [];
    if (I.ko || !y) return s;
    const md = I.md(+m, +d);
    if (/^(ja|zh)/.test(lang)) return `${y}/${md}`;
    if (lang === 'en') return /^\d/.test(md) ? `${md} ${y}` : `${md}, ${y}`; // 23 Dec 2026 · Dec 23, 2026
    const mark = (/[/.-]/.exec(md) || [' '])[0];
    return md.endsWith(mark) ? md + y : `${md}${mark}${y}`;
  },
  // 날짜와 요일 「12/22(화)」 — 다른 언어는 그 나라 순서로 적고 괄호 앞을 띈다(일본어·중국어는 붙인다). thisYear와 해가 다르면 해까지 적는다
  mdw: (s, thisYear) => {
    const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!p) return '';
    const y = +p[1], m = +p[2], d = +p[3], wd = I.wd(new Date(y, m - 1, d).getDay()), other = thisYear && y !== thisYear;
    if (I.ko) return `${other ? `${y}/` : ''}${m}/${d}(${wd})`;
    return `${other ? I.ymd(s) : I.md(m, d)}${lang === 'ja' ? `(${wd})` : /^zh/.test(lang) ? `（${wd}）` : ` (${wd})`}`;
  },
  // 「06시」의 시 — 「6時」·「6点」에는 앞에 0을 붙이지 않는다. 나머지는 06:00 · 06 Uhr처럼 두 자리
  hh: h => (lang === 'ja' || lang === 'zh-Hans' ? String(h) : String(h).padStart(2, '0')),
  // 이름 뒤에 붙는 「(3/12)」 — 중국어는 전각 괄호
  of: (n, max) => (/^zh/.test(lang) ? `（${n}/${max}）` : `(${n}/${max})`),
  // 첫 글자를 대문자로 — 문장 가운데에 넣으려고 소문자로 적은 말(evening · malam)이 홀로 이름으로 설 때
  cap: s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s),
  // 백분율 — 튀르키예어는 %가 앞(%75), 프랑스어·독일어는 사이에 빈칸(75 %). 아이폰 위젯의 pctLabel과 같아야 한다
  pct: n => (lang === 'tr' ? `%${n}` : lang === 'fr' || lang === 'de' ? `${n}\u00a0%` : `${n}%`),
  // 이름 칸의 글자 수 — 한글 한 글자가 알파벳 두 글자쯤 된다
  max: n => (lang === 'ko' || /^(ja|zh)/.test(lang) ? n : n * 2),
  // 다른 언어는 글이 길어 좁은 칸을 넘친다 — <Text {...I.fit}>는 한 줄로 두고 칸에 맞게 줄인다. 한국어에서는 아무것도 안 붙는다
  // ★RN 0.85는 minimumFontScale을 보지 않아 아주 작게까지 줄어든다★ — 정해진 짧은 글에만 쓰고, 사용자가 지은 긴 이름에는 쓰지 말 것
  fit: null,
  // 두 줄까지 — 숫자가 붙은 조금 긴 글(「Tiempo efectivo 277h 48m」)은 한 줄로 줄이면 못 읽을 만큼 작아진다
  fit2: null,
  // 나란한 고르는 칸의 폭 — 똑같이 나누면 긴 말만 칸 끝에 닿는다. 글 길이에 맞춰 나누고 남는 자리를 고루 준다
  seg: null,
  // 짧은 길이 「2h 5m」 — h·m이 낯선 언어는 languages.js의 hm
  hm: (h, m) => {
    const [uh, um, only = um] = languageOf(lang)?.hm || ['h', 'm']; // only: 분만 있을 때(프랑스어 1 h 10 · 50min)
    if (h > 0 && m > 0) return `${h}${uh} ${m}${um}`;
    return h > 0 ? `${h}${uh}` : `${m}${only}`;
  },
  // 앱 화면의 짧은 길이 — 시간이 있으면 hm과 같고, 분만 있으면 그 나라 말로(50 min). 자리가 좁은 위젯은 hm을 그대로 쓴다
  short: (h, m) => (h > 0 || !languageOf(lang)?.min ? I.hm(h, m) : fill(lookup('{0}분'), [m]).join('')),
  // 「Effective 277h 48m」이 두 줄로 나뉠 때 시간이 가운데서 끊기지 않게 — 숫자와 숫자, 숫자와 끝의 단위(2 h 49 min) 사이를 붙은 빈칸으로. 한국어는 그대로
  whole: s => (lang === 'ko' ? s : s.replace(/\d+ ?[^\s\d]+ \d+(?: ?[^\s\d]+)?/g, m => m.replace(/ /g, '\u00a0')).replace(/(\d) (?=[^\s\d]{1,5}$)/, '$1\u00a0')),
  // 시험까지 남은 날 — 한국어는 D-24 · D-Day · D+3. 다른 나라 학생에게는 낯선 꼴이라 번역표가 그 나라 말로 적는다
  // (24 days · Today · 3 days ago — 프랑스어 J-24, 인도네시아어 H-24는 그 나라의 보통 표기다). 아이폰 위젯의 ddayLabel과 같아야 한다
  dday: (n) => (I.ko
    ? (n === 0 ? 'D-Day' : n > 0 ? `D-${n}` : `D+${-n}`)
    : fill(lookup(n === 0 ? 'D-Day@@dday' : n > 0 ? 'D-{0}@@dday' : 'D+{0}@@dday'), [Math.abs(n)]).join('')),
  // 시험에 딸린 할 일 목록의 이름 — 한국어는 「D-Day」
  examList: () => (I.ko ? 'D-Day' : lookup('D-Day@@list')),
  // 쓴 사람의 글을 감싸는 따옴표 — 언어마다 다르다(„…“ · « … » · 「…」)
  quote: s => (I.ko ? `"${s}"` : fill(lookup('"{0}"@@quote'), [s]).join('')),
  // 공부 계획을 넣는 창의 제목 — 한국어는 달력 일정과 같은 「일정 추가」, 다른 언어는 일정(event)과 계획(plan)이 다른 말이다
  planTitle: edit => lookup(edit ? '일정 수정@@plan' : '일정 추가@@plan'),
  wd: i => lookup(`${WEEK[i]}@@wd`),
  week: () => WEEK.map(d => lookup(`${d}@@wd`)),
  // 시각 — 12시간을 쓰는 언어는 AM/PM 자리를 번역표가 정한다
  clock: (h, m = 0) => {
    if (languageOf(lang)?.clock === 24) return `${pad2(h)}:${pad2(m)}`;
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return fill(lookup('{0} {1}시 {2}분@@clock'), [lookup(h < 12 ? '오전@@clock' : '오후@@clock'), h12, pad2(m)]).join('');
  },
};

// 따라 쓴 글이 같은가 — 대소문자·띄어쓰기·문장부호·따옴표 모양·라틴 글자의 악센트는 안 따진다
const loose = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[\s\u0021-\u002f\u003a-\u0040\u005b-\u0060\u007b-\u007e\u00a1\u00ab\u00b7\u00bb\u00bf\u0964\u060c\u061b\u061f\u2000-\u206f\u3000-\u303f\uff01-\uff0f\uff1a-\uff20]/g, '');
export const sameText = (a, b) => { const x = loose(a); return !!x && x === loose(b); };

// 이름 앞의 그림 문자만 뗀다
export const stripIcon = label => label.replace(/^(?:[\u2000-\u2bff\u3000-\u303f\ufe0f\u200d]|[\ud83c-\ud83e][\udc00-\udfff]|\s)+/, '') || label;

export const currentLanguage = () => lang;
export const isKorean = () => I.ko;

// 앱을 켤 때 boot.js가 한 번 부른다
export const setLanguage = (id, tables = {}, week0 = 0) => {
  lang = id;
  dict = tables.dict || null;
  fallback = tables.fallback || null;
  I.ko = id === 'ko';
  I.week0 = I.ko ? 0 : week0;
  I.to = I.ko ? ' ~ ' : id === 'ja' ? '〜' : /^zh/.test(id) ? '～' : ' – ';
  I.fit = I.ko ? null : FIT;
  I.fit2 = I.ko ? null : FIT2;
  I.seg = I.ko ? null : SEG;
};
