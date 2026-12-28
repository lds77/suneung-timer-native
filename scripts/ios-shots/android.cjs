#!/usr/bin/env node
/**
 * android.cjs — 아이폰과 같은 순서(scenes.cjs)·같은 시험 기록(data.json)으로 안드로이드 가상 폰에서 찍는다. 한 언어에 1분 남짓.
 *
 *   node scripts/ios-shots/android.cjs <언어,…|all> [장면,…|all]      그림: <RAW>/<언어>/play/<이름>.png (RAW는 환경 변수, 없으면 shots)
 *
 *   DEVICE=tab node scripts/ios-shots/android.cjs …    10인치 태블릿(1200×2000, 225dpi — 240이면 글자가 큰 말에서 할 일 줄이 아래 메뉴에 가린다)을 눕혀서 다섯 장면(집중 탭은 타이머가 도는 ring) → <RAW>/<언어>/tab/. 끝나면 폰 크기로 되돌린다
 *
 * 장면 widgets는 이름을 적었을 때만 찍는다 — 가상 폰의 홈 화면 둘째 쪽에 우리 위젯 다섯을 놓아 두어야 한다(위젯은 손으로 한 번만 놓으면 언어를 따라 바뀐다).
 * 먼저: 가상 폰에 시작 파일을 entry.js로 바꾼 시험판(com.yeolgong.timer.preview)이 깔려 있어야 한다. 그 앱의 기록은 시험 기록으로 덮인다.
 * ★ 가상 폰 전용이다. 진짜 폰이면 멈춘다. 시계는 앱 안에서만 옮긴다(tour-clock.json) — 폰의 시계는 건드리지 않는다.
 */
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '../..'), APP = process.env.APP || 'com.yeolgong.timer.preview', NAME = process.env.APP_NAME || 'Amiguma', DIR = `/data/data/${APP}`;
const ADB = process.env.ADB || 'F:/android-sdk/platform-tools/adb.exe', RAW = process.env.RAW || path.join(ROOT, 'shots'), WORK = path.join(os.tmpdir(), `yg-shots-${process.pid}`);
const env = { ...process.env, MSYS_NO_PATHCONV: '1' };
const adb = (...a) => cp.execFileSync(ADB, a, { env, encoding: 'utf8', maxBuffer: 1 << 27, stdio: ['ignore', 'pipe', 'pipe'] });
const sh = (c) => adb('shell', c), wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'data.json'), 'utf8')), { scenes } = require('./scenes.cjs');
const TAB = process.env.DEVICE === 'tab', TAB_SCENES = ['ring', 'result', 'week', 'heat', 'notes'];
const HOME_ACTIVITY = TAB && sh(`cmd package resolve-activity --brief -c android.intent.category.LAUNCHER ${APP}`).trim().split('\n').pop().trim();
const [langs = 'en', names = 'all'] = process.argv.slice(2), only = names === 'all' ? (TAB ? TAB_SCENES : null) : names.split(',');
if (!/ranchu|goldfish/.test(sh('getprop ro.hardware'))) throw Error('가상 폰이 아니다 — 앱 자료를 덮는 도구라 진짜 폰에서는 돌리지 않는다');
adb('root'); wait(1200); fs.mkdirSync(WORK, { recursive: true });

/** 위쪽 막대에는 시각·와이파이·배터리만 */
const pad = (x) => String(x).padStart(2, '0');
function bar(ms) {
  const d = new Date(ms + 9 * 3600000), demo = (rest) => `am broadcast -a com.android.systemui.demo -e command ${rest} >/dev/null`; // data.json의 지금은 서울 시각이다
  sh([demo('enter'), demo(`clock -e hhmm ${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`), demo('notifications -e visible false'), demo('battery -e level 100 -e plugged false'),
    demo('network -e wifi show -e level 4 -e fully true'), demo('network -e mobile hide'), demo('network -e satellite show -e connection off -e level 0')].join('; '));
}
/** 앱 폴더에 파일 하나를 통째로 갈아 넣는다(앱이 반쪽을 읽지 않게 이름을 나중에 바꾼다) */
function put(name, text) {
  const f = path.join(WORK, name), to = `${DIR}/files/${name}`; fs.writeFileSync(f, text); adb('push', f, `/data/local/tmp/${name}`);
  sh(`O=$(stat -c %u:%g ${DIR}); cp /data/local/tmp/${name} ${to}.part; chown $O ${to}.part; restorecon ${to}.part; mv ${to}.part ${to}; rm -f /data/local/tmp/${name}`);
}
let n = 0;
/** 순서를 건네고, 돌려받는 함수로 끝났다는 답을 기다린다 */
function tour(tag, steps) {
  const id = `${tag}-${process.pid}-${n += 1}`; put('tour.json', JSON.stringify({ id, steps }));
  return () => {
    for (let i = 0; i < 200; i += 1) {
      let d = null; try { d = JSON.parse(sh(`cat ${DIR}/files/tour-done.json 2>/dev/null`)); } catch { /* 아직 안 썼다 */ }
      if (d?.id === id) { if (!d.ok) throw Error(`${d.error}\n  화면: ${d.texts.slice(0, 500)}`); return; }
      wait(400);
    }
    throw Error('80초 동안 답이 없다');
  };
}

const table = (l) => require('./table.cjs')(l, DATA.tag[l]), en = table('en'), bad = [];
sh('settings put system accelerometer_rotation 0; settings put system user_rotation 0; ' + (TAB ? `wm size 1200x2000; wm density ${process.env.TAB_DPI || 225}; wm user-rotation lock 1` : 'wm size 1080x2316; wm density 480; wm user-rotation lock 0') + '; settings put system font_scale 1.0; settings put global sysui_demo_allowed 1; settings put global hide_error_dialogs 1');
for (const lang of langs === 'all' ? Object.keys(DATA.words) : langs.split(',')) {
  const t0 = Date.now(), own = DATA.words[lang], mine = table(lang), out = path.join(RAW, lang, TAB ? 'tab' : 'play'); fs.mkdirSync(out, { recursive: true });
  let short = null; // 위젯과 주간표에만: 좁은 칸에서 끊기지 않는 짧은 이름
  const w = (s) => { const v = short?.[s] || own[s] || mine[s] || en[s]; if (!v && /[가-힣]/.test(s)) throw Error(`${lang}: 「${s}」의 번역이 없다`); return (v || s).replaceAll('%APP%', NAME); };
  const turn = (v) => (typeof v === 'string' ? (/[가-힣]/.test(v) ? w(v) : v) : Array.isArray(v) ? v.map(turn) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, turn(x)])) : v);
  const open = (steps) => {
    // 밀린 위젯 일감(workdb)도 지운다 — 앱을 억지로 끄면 남았다가, 옛 크기를 든 채 다음 언어의 위젯을 덮어 그린다
    sh(`am force-stop ${APP}; rm -f ${DIR}/files/tour-done.json ${DIR}/no_backup/androidx.work.workdb*; mkdir -p ${DIR}/databases ${DIR}/files; cmd locale set-app-locales ${APP} --locales ${DATA.tag[lang]}; pm grant ${APP} android.permission.POST_NOTIFICATIONS`);
    const rows = structuredClone(DATA.rows); rows.ddays[0].date = DATA.exam[lang];
    const saved = { uiLanguage: lang, ...Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, JSON.stringify(turn(v))])) };
    // 판 번호가 0이면 앱의 저장소가 「처음 만든다」며 표를 지우고 새로 만든다(막 깐 앱에서 넣은 기록이 사라진다)
    put('data.sql', ['PRAGMA user_version=1;', 'BEGIN;', 'CREATE TABLE IF NOT EXISTS catalystLocalStorage (key TEXT NOT NULL PRIMARY KEY, value TEXT NOT NULL);', 'DELETE FROM catalystLocalStorage;',
      ...Object.entries(saved).map(([k, v]) => `INSERT INTO catalystLocalStorage VALUES ('@yeolgong/${k}', '${v.replace(/'/g, "''")}');`), 'COMMIT;'].join('\n'));
    sh(`O=$(stat -c %u:%g ${DIR}); sqlite3 ${DIR}/databases/RKStorage < ${DIR}/files/data.sql; rm -f ${DIR}/files/data.sql; chown -R $O ${DIR}/databases; restorecon -R ${DIR}/databases`);
    put('ui-language.txt', lang); put('tour-clock.json', JSON.stringify({ now: DATA.now }));
    const done = tour(lang, steps); sh(`input keyevent 224; input keyevent 82; ${TAB ? `am start -n ${HOME_ACTIVITY}` : `monkey -p ${APP} -c android.intent.category.LAUNCHER 1`} >/dev/null 2>&1`); done(); // monkey는 끝나면서 화면 방향의 잠금을 풀어, 태블릿은 가끔 선 채로 찍혔다
  };
  const snap = (name) => {
    const png = cp.execFileSync(ADB, ['exec-out', 'screencap', '-p'], { env, maxBuffer: 1 << 27 });
    if (TAB && png.readUInt32BE(16) < png.readUInt32BE(20)) throw Error('화면이 눕지 않았다');
    fs.writeFileSync(path.join(out, `${name}.png`), png);
  };
  if (only?.includes('widgets')) {
    short = DATA.short?.[lang]?.widgets;
    try { bar(DATA.now); open([{ see: w('오늘의 계획') }, { wait: 2500 }]); sh('input keyevent 3; sleep 1; input keyevent 3; sleep 2; input swipe 900 1500 150 1500 200; sleep 2'); snap('widgets'); } catch (e) { bad.push(`${lang} widgets`); console.log(`안 됨  ${lang} widgets — ${e.message.slice(0, 600)}`); }
  }
  for (const all of scenes(w, DATA.now)) {
    if (only && !all.some(([name]) => only.includes(name))) continue;
    const set = TAB ? all.slice(0, all.findLastIndex(([name]) => only.includes(name)) + 1) : all; // 태블릿은 쓸 장면까지만 넘긴다
    short = set.some(([name]) => name === 'week') ? DATA.short?.[lang]?.week : null;
    let at = '';
    try {
      set.forEach(([name, steps, clock], i) => { at = name; bar(clock || DATA.now); if (i === 0) open(steps); else tour(lang, steps)(); snap(name); });
    } catch (e) { bad.push(`${lang} ${at}`); console.log(`안 됨  ${lang} ${at} — ${e.message.slice(0, 900)}`); try { snap(`_안됨-${at}`); } catch { /* 사진도 안 됨 */ } }
  }
  console.log(`${lang} ${Math.round((Date.now() - t0) / 1000)}초`);
}
sh(`am force-stop ${APP}; am broadcast -a com.android.systemui.demo -e command exit >/dev/null`); fs.rmSync(WORK, { recursive: true, force: true });
if (TAB) sh('wm size 1080x2316; wm density 480; wm user-rotation lock 0');
if (bad.length) { console.log(`안 된 장면 ${bad.length}: ${bad.join(' · ')}`); process.exitCode = 1; }
