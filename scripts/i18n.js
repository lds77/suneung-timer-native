// 번역 점검 도구 (2026-12-24)
//   node scripts/i18n.js list            화면 글 목록 → i18n/messages.json (원문·파일·줄·자리표시에 든 식)
//   node scripts/i18n.js check           언어마다 빠진 것·자리표시 어긋남·안 쓰는 것. 어긋남이 있으면 실패(1)
//   node scripts/i18n.js missing ja      그 언어에 아직 없는 원문만
//   node scripts/i18n.js moved           한국어 글을 다듬어 열쇠가 바뀐 것 찾기(옛 글 → 새 글). --write를 붙이면 번역을 새 열쇠로 옮긴다
//                                        뜻까지 바뀌었으면 옮긴 뒤 번역문도 고쳐야 한다
// 새 라이브러리 없이 @babel/core(이미 있는 개발 부품)만 쓴다.
const fs = require('fs');
const path = require('path');
const babel = require(process.env.I18N_BABEL || '@babel/core');
const plugin = require('../i18n/babel-plugin');

const ROOT = path.resolve(__dirname, '..');
const LOCALES = path.join(ROOT, 'src/i18n/locales');

function sourceFiles() {
  const out = ['App.js'];
  const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).forEach(e => {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) { if (e.name !== '__tests__' && rel !== 'src/i18n') walk(rel); } else if (e.name.endsWith('.js')) out.push(rel);
  });
  walk('src');
  return out;
}

function collect() {
  const map = new Map();
  sourceFiles().forEach(file => {
    const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
    babel.transform(code, {
      filename: path.join(ROOT, file), babelrc: false, configFile: false, ast: false, code: false,
      parserOpts: { plugins: ['jsx'] }, sourceType: 'module',
      plugins: [[plugin, { root: ROOT, onMessage: m => {
        if (!map.has(m.key)) map.set(m.key, { key: m.key, args: m.args, at: [] });
        const where = `${m.file}:${m.line}`;
        const e = map.get(m.key);
        if (!e.at.includes(where)) e.at.push(where);
      } }]],
    });
  });
  require('../i18n/rules').EXTRA.forEach(x => { if (!map.has(x.key)) map.set(x.key, { key: x.key, args: [], at: ['i18n/runtime.js:0'], note: x.note }); });
  return [...map.values()];
}

const holes = s => [...new Set((s.replace(/@@[a-z0-9]+$/, '').replace(/\{\{|\}\}/g, '').match(/\{(\d+)/g) || []).map(x => x.slice(1)))].sort();

function readLocale(lang) {
  const f = path.join(LOCALES, `${lang}.json`);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
}
const langs = () => fs.readdirSync(LOCALES).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));

function check({ quiet = false } = {}) {
  const msgs = collect();
  const keys = new Set(msgs.map(m => m.key));
  const forms = require('../src/i18n/plural').FORMS;
  const result = {};
  let broken = 0;
  langs().forEach(lang => {
    const dict = readLocale(lang);
    const missing = msgs.filter(m => !(m.key in dict)).map(m => m.key);
    const unused = Object.keys(dict).filter(k => !keys.has(k));
    const bad = [];
    Object.entries(dict).forEach(([k, v]) => {
      if (typeof v !== 'string') { bad.push([k, '글자가 아님']); return; }
      const want = holes(k); const have = holes(v);
      const extra = have.filter(h => !want.includes(h));
      const lost = want.filter(h => !have.includes(h));
      if (extra.length) bad.push([k, `없는 자리 {${extra.join(',')}}`]);
      if (lost.length && !DROP_OK.has(k)) bad.push([k, `빠진 자리 {${lost.join(',')}}`]);
      (v.match(/\{\d+\|[^{}]*\}/g) || []).forEach(p => {
        const n = p.slice(1, -1).split('|').length - 1;
        if (n !== (forms[lang] || 2)) bad.push([k, `수에 따른 말이 ${n}개 — ${forms[lang] || 2}개여야 함`]);
      });
      // 「한국어」는 설정의 언어 목록에 적힌 그대로다 — 그 글자를 찾아 누르게 하려고 한글로 둔다
      if (/[\uac00-\ud7a3]/.test(v.replace(/한국어/g, '')) && lang !== 'ko') bad.push([k, '번역에 한글이 남음']);
    });
    broken += bad.length;
    result[lang] = { total: msgs.length, missing: missing.length, unused: unused.length, bad: bad.length };
    if (!quiet) {
      console.log(`${lang}: ${msgs.length - missing.length}/${msgs.length}  빠짐 ${missing.length} · 안 씀 ${unused.length} · 어긋남 ${bad.length}`);
      bad.slice(0, 40).forEach(([k, why]) => console.log(`   ✗ ${why}: ${JSON.stringify(k)} → ${JSON.stringify(dict[k])}`));
      if (process.argv.includes('--unused')) unused.forEach(k => console.log(`   · 안 씀: ${JSON.stringify(k)}`));
    }
  });
  return { result, broken };
}
// 조사(을/를)처럼 다른 언어에서는 버려도 되는 자리
const DROP_OK = new Set(require('../i18n/rules').DROP_OK || []);

// 두 글이 얼마나 닮았나(0~1) — 두 글자씩 끊어 겹치는 비율
const pairs = s => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; };
function similar(a, b) {
  const x = pairs(a); const y = pairs(b); let same = 0; let all = 0;
  x.forEach((n, g) => { same += Math.min(n, y.get(g) || 0); all += n; });
  y.forEach(n => { all += n; });
  return all ? (2 * same) / all : 0;
}
// 새 열쇠마다 가장 닮은 「안 쓰는 옛 열쇠」. 자리표시가 같아야 번역을 그대로 옮길 수 있다
function findMoved(newKeys, oldKeys) {
  const left = new Set(oldKeys);
  return newKeys.map(to => {
    const best = [...left].filter(k => holes(k).join() === holes(to).join()).map(k => [similar(k, to), k]).sort((a, b) => b[0] - a[0])[0];
    if (!best || best[0] < 0.55) return null;
    left.delete(best[1]);
    return { from: best[1], to, like: best[0] };
  }).filter(Boolean);
}
const writeLocale = (lang, dict) => fs.writeFileSync(path.join(LOCALES, `${lang}.json`),
  `{\n${Object.entries(dict).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}\n`);
function moved(write) {
  const order = collect().map(m => m.key);
  const en = readLocale('en');
  const list = findMoved(order.filter(k => !(k in en)), Object.keys(en).filter(k => !order.includes(k)));
  if (write) {
    langs().forEach(lang => {
      const d = readLocale(lang);
      list.forEach(({ from, to }) => { if (from in d && !(to in d)) { d[to] = d[from]; delete d[from]; } });
      const sorted = {};
      order.forEach(k => { if (k in d) sorted[k] = d[k]; });
      Object.keys(d).forEach(k => { if (!(k in sorted)) sorted[k] = d[k]; });
      writeLocale(lang, sorted);
    });
  }
  return list;
}

module.exports = { collect, check, holes, sourceFiles, findMoved };

if (require.main === module) {
  const cmd = process.argv[2];
  if (cmd === 'list') {
    const msgs = collect();
    fs.writeFileSync(process.argv[3] || path.join(ROOT, 'i18n/messages.json'), JSON.stringify(msgs, null, 1) + '\n');
    console.log(`${msgs.length}개`);
  } else if (cmd === 'missing') {
    const d = readLocale(process.argv[3]);
    collect().filter(m => !(m.key in d)).forEach(m => console.log(JSON.stringify(m.key), m.at[0]));
  } else if (cmd === 'moved') {
    const list = moved(process.argv.includes('--write'));
    list.forEach(x => console.log(`${x.like.toFixed(2)}  ${JSON.stringify(x.from)}\n   → ${JSON.stringify(x.to)}`));
    console.log(`${list.length}개${process.argv.includes('--write') ? ' 옮김' : ''}`);
  } else if (cmd === 'check') process.exit(check().broken ? 1 : 0);
  else console.log('list | check | missing <언어> | moved [--write]');
}
