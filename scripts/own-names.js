// 해외판으로 내보낸 「앱이 지은 이름」(기본 과목·계획·타이머)을 적어 두는 도구 (2026-12-28) — src/i18n/ownNames.js 머리말 참고
//   node scripts/own-names.js                    지금 번역과 적어 둔 것을 견준다(테스트와 같은 잣대)
//   node scripts/own-names.js --write            적는다. 내보내기 전이면 지금 번역 그대로, 내보낸 뒤면 새로 생긴 것만 더하고 있던 것은 남긴다
//   node scripts/own-names.js --released 1.0.48  내보낸 판을 적는다. 그 뒤로 고친 번역은 옛 말을 PAST에 적어야 테스트가 통과한다
const fs = require('fs');
const path = require('path');
const load = require('../src/i18n/__tests__/loadInLanguage');
const { LANGUAGES } = require('../src/i18n/languages');

const FILE = path.join(__dirname, '../src/i18n/__tests__/ownNamesFrozen.json');
const [mode, version] = process.argv.slice(2);
const old = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : { released: null, names: {} };
const now = {}, lost = [];
let added = 0;
for (const { id } of LANGUAGES.filter(l => l.id !== 'ko')) {
  const own = load(id).load('src/i18n/ownNames.js');
  const kept = old.released || mode !== '--write' ? old.names[id] || {} : {}; // 내보내기 전에는 새로 적는다
  now[id] = {};
  for (const kind of Object.keys(own.KINDS)) now[id][kind] = Object.fromEntries(Object.entries(kept[kind] || {}).map(([k, v]) => [k, [...v]]));
  for (const [kind, key, name] of own.madeIn(id)) {
    const list = (now[id][kind][key] ||= []);
    if (!list.includes(name)) { list.push(name); added++; }
  }
  for (const [kind, keys] of Object.entries(now[id])) for (const [key, names] of Object.entries(keys)) for (const n of names) {
    const got = own.knows(n, kind, id); if (got !== key) lost.push(`${id} ${kind} 「${key}」 ${n}${got ? ` → 「${got}」로 읽힌다` : ''}`);
  }
}
if (mode === '--released') old.released = version;
if (mode === '--write' || mode === '--released') {
  const body = Object.entries(now).map(([l, kinds]) => `    ${JSON.stringify(l)}: {\n${Object.entries(kinds).map(([k, v]) => `      ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n    }`).join(',\n');
  fs.writeFileSync(FILE, `{\n  "released": ${JSON.stringify(old.released)},\n  "names": {\n${body}\n  }\n}\n`);
}
console.log(`${old.released ? `${old.released}으로 내보냄` : '아직 내보내지 않음'} · 언어 ${Object.keys(now).length} · ${mode === '--write' || mode === '--released' ? '적음' : '적혀 있지 않은 이름'} ${added} · 못 알아보는 이름 ${lost.length}`);
lost.forEach(x => console.log('  ' + x));
if (lost.length) process.exitCode = 1;
