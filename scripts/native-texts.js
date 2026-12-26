// 네이티브(위젯·권한 문구·알림 채널) 번역 넣기 (2026-12-24)
//   node scripts/native-texts.js          i18n/native/texts의 source.tsv(이름·한국어·영어·설명) + <언어>.tsv → 아래 파일들의 표를 다시 쓴다
//   node scripts/native-texts.js --check  Swift·Kotlin에 번역 표를 거치지 않는 한글이 남았는지, 열쇠가 표에 있는지만 본다
// 파일이 없는 언어와 languages.js에서 ready:false인 언어는 건너뛴다(그 언어는 영어로 나온다).
const fs = require('fs'), path = require('path');
const REPO = path.resolve(__dirname, '..');
const TEXTS = path.join(REPO, 'i18n/native/texts');
const at = (...p) => path.join(REPO, ...p);
const read = f => fs.readFileSync(f, 'utf8');
const HANGUL = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/;

const { LANGUAGES, APP_NAME } = new Function(read(at('src/i18n/languages.js')).replace(/^export /gm, '') + '\nreturn { LANGUAGES, APP_NAME };')();
const { FORMS } = require(at('src/i18n/plural.js'));

const unescape = s => JSON.parse('"' + s.replace(/\\?"/g, '\\"') + '"');
const rows = f => read(f).split('\n').map(l => l.replace(/\r$/, '')).filter(l => l.trim()).map(l => l.split('\t'));
const SOURCE = new Map(rows(path.join(TEXTS, 'source.tsv')).map(([name, ko, en]) => [name, { ko: unescape(ko), en: unescape(en) }]));

// ── 어느 파일에 무엇이 들어가나 ──
// 문자열이면 원문(열쇠)이 source.tsv의 한국어와 같다. 코드의 한국어가 조금 다르면 [이름, 코드의 원문]
const WIDGET = [
  ['w_study'], ['w_study_d', '오늘 공부한 시간과 목표 달성률을 보여줘요.'],
  ['w_dday'], ['w_dday_d', '시험까지 남은 날을 임박한 순으로 보여줘요.'],
  ['dday_left'], ['dday_today'], ['dday_past'], // 앱의 표(D-{0}@@dday …)와 같은 글 — src/i18n/__tests__/runtime.test.js가 견준다
  ['w_subject'], ['w_subject_d', '즐겨찾는 과목을 눌러 바로 타이머를 시작해요.'],
  ['w_plan'], ['w_plan_d', '플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.'],
  ['w_todo'], ['w_todo_d_ios', '오늘 할 일과 완료 현황을 보여줘요.'],
  ...['studied_today', 'today_study', 'no_exam', 'add_todo', 'todo_done', 'next_todo', 'more', 'add_subject', 'week_amount',
    'make_plan', 'plan_done', 'done', 'min_of', 'min', 'goal', 'streak', 'this_week', 'total', 'daily_avg', 'streak_label', 'streak_days'].map(n => [n]),
];
const FILES = [
  { file: 'targets/widgets/L10n.swift', kind: 'swift', names: WIDGET, units: true },
  { file: 'modules/focus-shield/ios/FocusShieldTexts.swift', kind: 'swift', names: [['cancel'], ['finish'], ['pick_allow'], ['pick_block']] },
  { file: 'modules/timer-notif/android/src/main/java/expo/modules/timernotif/TimerNotifTexts.kt', kind: 'kotlin', names: [['ch_focus'], ['ch_focus_d']] },
  { file: 'modules/screen-pin/android/src/main/java/expo/modules/screenpin/ScreenPinTexts.kt', kind: 'kotlin', names: [['ch_timer']] },
];
const keyOf = ([name, ko]) => ko || SOURCE.get(name).ko;
FILES.forEach(({ file, names }) => {
  const keys = names.map(keyOf);
  if (new Set(keys).size !== keys.length) throw new Error(`${file}: 같은 열쇠가 둘 — Swift는 실행 중에 죽는다`);
});
// 안드로이드 위젯 이름(app.config.js) → 번역 이름
const ANDROID = { app_name: 'app_name',
  widget_studytime_label: 'w_study', widget_studytime_description: 'w_study_d',
  widget_dday_label: 'w_dday', widget_dday_description: 'w_dday_d',
  widget_subjectlauncher_label: 'w_subject', widget_subjectlauncher_description: 'w_subject_d',
  widget_todayplan_label: 'w_plan', widget_todayplan_description: 'w_plan_d',
  widget_todaytodo_label: 'w_todo', widget_todaytodo_description: 'w_todo_d' };
const IOS = { CFBundleDisplayName: 'app_name', NSCameraUsageDescription: 'camera', NSPhotoLibraryUsageDescription: 'photos', NSMicrophoneUsageDescription: 'mic' };

const problems = [];
const holes = s => [...new Set((s.match(/\{\d+/g) || []))].sort().join();
function load(lang) {
  const file = path.join(TEXTS, `${lang}.tsv`);
  if (lang !== 'en' && !fs.existsSync(file)) return null;
  // 영어는 source.tsv가 원본이다 — 새로 더한 글도 여기서 바로 나온다
  const got = new Map(lang === 'en' ? [...SOURCE].map(([n, s]) => [n, s.en]) : rows(file).map(([n, t]) => [n, unescape(t || '')]));
  const out = new Map();
  SOURCE.forEach((src, name) => {
    const text = got.get(name);
    const bad = why => problems.push(`${lang} ${name}: ${why}`);
    if (!text || !text.trim()) return bad('번역이 없다 → 영어로 나온다');
    if (HANGUL.test(text)) return bad('한글이 남았다');
    if (/[\u0000-\u0009\u000b-\u001f\u2028\u2029]/.test(text)) return bad('쓸 수 없는 글자');
    if (holes(text) !== holes(src.en)) return bad(`값 자리가 다르다 (${text})`);
    if (/\{\d+:/.test(text) || /\{\{|\}\}/.test(text)) return bad('네이티브에서는 못 쓰는 표시');
    for (const m of text.match(/\{\d+\|[^}]*\}/g) || []) {
      if (m.split('|').length - 1 !== (FORMS[lang] || 2)) return bad(`수에 따른 꼴의 개수 (${m})`);
    }
    out.set(name, text.split('%APP%').join(APP_NAME));
  });
  return out;
}

const quote = (s, kind) => {
  const q = JSON.stringify(s); // \n · \" · \\ 는 Swift·Kotlin에서도 같은 뜻이다
  if (/\\[^n"\\]/.test(q)) throw new Error(`따옴표로 못 싸는 글: ${q}`);
  return kind === 'kotlin' ? q.replace(/\$/g, '\\$') : q;
};
const swiftId = lang => lang.replace('-', '') + 'Words';
function table(kind, names, tables) {
  const pairs = t => names.filter(n => t.has(n[0])).map(n => [quote(keyOf(n), kind), quote(t.get(n[0]), kind)]);
  if (kind === 'kotlin') {
    return ['  private val TABLES: Map<String, Map<String, String>> = mapOf(',
      ...[...tables].map(([lang, t]) => `    "${lang}" to mapOf(${pairs(t).map(([k, v]) => `${k} to ${v}`).join(', ')}),`), '  )'];
  }
  // 언어마다 따로, 타입을 적어서 — 큰 사전 하나로 쓰면 Swift 컴파일러가 타입을 맞추느라 오래 걸린다
  return [...[...tables].flatMap(([lang, t]) => [`    private static let ${swiftId(lang)}: [String: String] = [`,
    ...pairs(t).map(([k, v]) => `        ${k}: ${v},`), '    ]']),
  '    private static let tables: [String: [String: String]] = [', ...[...tables.keys()].map(l => `        "${l}": ${swiftId(l)},`), '    ]'];
}
// 「2h 5m」의 h·m 자리가 다른 언어 (languages.js hm) — 앱과 위젯이 같은 글자를 쓰게
const unitTable = tables => ['    private static let units: [String: [String]] = [',
  ...LANGUAGES.filter(l => l.hm && tables.has(l.id)).map(l => `        "${l.id}": [${l.hm.map(u => quote(u, 'swift')).join(', ')}],`), '    ]'];
const BEGIN = '▼ 번역 표 시작', END = '▲ 번역 표 끝';
function replaceBlock(file, lines) {
  const old = read(at(file)).split('\n');
  const a = old.findIndex(l => l.includes(BEGIN)), b = old.findIndex(l => l.includes(END));
  if (a < 0 || b < a) throw new Error(`${file}: 표 자리 표시가 없다`);
  fs.writeFileSync(at(file), [...old.slice(0, a + 1), ...lines, ...old.slice(b)].join('\n'));
}

function generate() {
  const tables = new Map(), skipped = [];
  LANGUAGES.filter(l => l.id !== 'ko').forEach(({ id, ready }) => {
    const t = ready === false ? null : load(id);
    if (t) tables.set(id, t); else skipped.push(`${id}(${ready === false ? 'ready:false' : '파일 없음'})`);
  });
  FILES.forEach(({ file, kind, names, units }) => replaceBlock(file, [...table(kind, names, tables), ...(units ? unitTable(tables) : [])]));
  const dir = at('i18n/native');
  fs.readdirSync(dir).filter(f => f.endsWith('.json')).forEach(f => fs.unlinkSync(path.join(dir, f))); // 빠진 언어의 옛 파일을 남기지 않는다
  const json = (f, v) => fs.writeFileSync(path.join(dir, f), JSON.stringify(v, null, 2) + '\n');
  const pick = (map, t, wrap = s => s) => Object.fromEntries(Object.entries(map).filter(([, n]) => t.has(n)).map(([k, n]) => [k, wrap(t.get(n))]));
  // Expo는 값을 key = "값"; 으로 그대로 적는다 — 따옴표는 여기서 미리 막는다
  tables.forEach((t, id) => json(`${id}.json`, { ios: pick(IOS, t, s => s.replace(/["\\]/g, '\\$&')) }));
  json('android.json', Object.fromEntries([...tables].map(([id, t]) => [id, pick(ANDROID, t)])));
  console.log(`넣은 언어 ${tables.size}: ${[...tables.keys()].join(' ')}\n건너뛴 언어: ${skipped.join(' ') || '없음'}`);
}

// ── 점검 ──
function literals(code) { // 주석을 뺀 "…" 글자들과 바로 앞 글자
  const out = []; let i = 0, line = 1;
  while (i < code.length) {
    if (code.startsWith('//', i)) { while (i < code.length && code[i] !== '\n') i++; continue; }
    if (code.startsWith('/*', i)) { const e = code.indexOf('*/', i); line += code.slice(i, e).split('\n').length - 1; i = e + 2; continue; }
    if (code[i] === '"') {
      let j = i + 1; while (code[j] !== '"') { if (code[j] === '\\') j++; if (code[j] === '\n' || j >= code.length) throw new Error(`닫히지 않은 따옴표 ${line}`); j++; }
      out.push({ line, text: code.slice(i + 1, j), before: code.slice(Math.max(0, i - 60), i) }); i = j + 1; continue;
    }
    if (code[i] === '\n') line++;
    i++;
  }
  return out;
}
function check() {
  const walk = d => fs.readdirSync(at(d), { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
  const keysFor = f => new Set(FILES.filter(x => path.dirname(x.file) === path.dirname(f)).flatMap(x => x.names.map(keyOf)));
  const used = new Set(); let bad = 0, n = 0;
  [...walk('targets'), ...walk('modules')].filter(f => /\.(swift|kt)$/.test(f)).forEach(f => {
    if (FILES.some(x => x.file === f)) return;
    literals(read(at(f))).filter(l => HANGUL.test(l.text) || keysFor(f).has(l.text)).forEach(l => { // 한글이 없는 열쇠(D-{0})도 센다
      n++;
      const wrapped = /(\bL\(|\bLSplit\(|Texts\.text\((isAllow \? |isAllow \? "[^"]*" : )?|Texts\.get\(ctx, )$/.test(l.before);
      const key = JSON.parse(`"${l.text}"`);
      const known = keysFor(f).has(key);
      if (known) used.add(path.dirname(f) + key);
      if (!wrapped || !known) { bad++; console.log(`✗ ${f}:${l.line} ${wrapped ? '표에 없는 열쇠' : '번역을 안 거친 한글'} "${l.text}"`); }
    });
  });
  FILES.forEach(x => x.names.forEach(nm => { if (!used.has(path.dirname(x.file) + keyOf(nm))) { bad++; console.log(`✗ ${x.file}: 안 쓰는 열쇠 ${nm[0]}`); } }));
  console.log(`한글 글자 ${n}개, 문제 ${bad}개`);
  return bad;
}

if (!process.argv.includes('--check')) generate();
if (problems.length) console.log('번역 문제\n  ' + problems.join('\n  '));
process.exitCode = check() || problems.length ? 1 : 0;
