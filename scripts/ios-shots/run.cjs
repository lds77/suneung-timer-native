/**
 * run.cjs — 스토어에 쓸 아이폰·아이패드 화면을 시뮬레이터에서 찍는다 (2026-12-26). 맥에서만 돈다(codemagic.yaml의 ios-shots).
 *
 *   node scripts/ios-shots/run.cjs <앱.app> <iphone|ipad> <언어,…|all> [장면,…]     ko는 한국 스토어용이다(장면에 시험 타이머가 더 있다)
 *
 * 앱은 시작 파일을 entry.js로 바꿔 시뮬레이터용으로 빌드한 것이다 — 앱이 시킨 대로 스스로 화면을 넘기고, 여기서는 사진만 찍는다.
 * 기록은 안드로이드 그림과 같은 지어낸 학생의 것(data.json)이고, 그림은 shots/<언어>/<iphone|ipad>/<이름>.png에 놓는다.
 *
 * ★ 하나가 안 돼도 나머지를 끝까지 찍는다. 무엇이 왜 안 됐는지(그때 화면의 글자까지) shots/<기기>.json에 남긴다 — 맥 시간이 한 달 250분뿐이다.
 * ★ 앱이 보는 시계는 시험 기록의 날짜다(entry.js). 맥의 시계는 건드리지 않고, 위쪽 막대의 시각만 거기에 맞춘다.
 * ★ 시간대는 맥의 것이 아니라 서울이어야 한다 — 시험 기록이 서울의 저녁 9시다. 맥은 세계 표준시라 첫 시험에서 「오후 1시 44분에 끝나요」로 찍혔다.
 */
const { execFileSync, spawnSync } = require('node:child_process');
const crypto = require('node:crypto'), fs = require('node:fs'), path = require('node:path');
const { scenes } = require('./scenes.cjs');

const ROOT = path.join(__dirname, '../..'), OUT = path.join(ROOT, 'shots');
const [APP_PATH, device, what = 'all', names] = process.argv.slice(2);
if (process.platform !== 'darwin' || !APP_PATH || !['iphone', 'ipad'].includes(device)) { console.error('맥에서: node scripts/ios-shots/run.cjs <앱.app> <iphone|ipad> <언어,…|all> [장면,…]'); process.exit(2); }
const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'data.json'), 'utf8'));
const NAME = process.env.APP_NAME || 'Amiguma';
const MODEL = { iphone: /^iPhone 17$/, ipad: /^iPad Pro 13-inch/ }[device]; // 1206×2622 · 2064×2752
const only = names && names !== 'all' ? names.split(',') : null, LANGS = what === 'all' ? ['ko', ...Object.keys(DATA.words)] : what.split(',');
Object.assign(DATA.tag, { ko: 'ko-KR' }); Object.assign(DATA.exam, { ko: '2027-11-18' }); // 한국어는 번역표가 없다 — 적힌 글이 그대로 화면의 글이다
/** 맥 작업은 정한 시간에서 끊기고, 끊기면 찍은 것도 못 받는다. 이만큼 지나면 거기까지만 싸서 나온다 */
const UNTIL = Date.now() + Number(process.env.SHOT_MINUTES || 34) * 60e3;
const MIN = 60000;

const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const run = (cmd, args, opt) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 27, ...opt });
const simctl = (...a) => run('xcrun', ['simctl', ...a]);
const until = (say, tries, ms, test) => { for (let i = 0; i < tries; i += 1) { const v = test(); if (v) return v; wait(ms); } throw Error(`기다려도 안 된다: ${say}`); };
const BUNDLE = run('/usr/libexec/PlistBuddy', ['-c', 'Print :CFBundleIdentifier', path.join(APP_PATH, 'Info.plist')]).trim();
/** 위쪽 막대의 시각. 날짜까지 적어야 아이패드 막대의 날짜도 바뀐다. 막대는 맥의 시간대로 그리므로, 거기서 서울의 시각으로 보일 때를 넘긴다 */
const OFFSET = (() => { const { TZ, ...env } = process.env; const [, s, h, m] = run('date', ['+%z'], { env }).match(/([+-])(\d\d)(\d\d)/); return (s === '-' ? -1 : 1) * (Number(h) * 60 + Number(m)); })(); // 작업에 적어 둔 TZ는 빼고 맥 자체의 것
const clock = (ms) => new Date(ms + (540 - OFFSET) * MIN).toISOString();

function boot() {
  const all = JSON.parse(simctl('list', '-j'));
  const type = all.devicetypes.filter((d) => MODEL.test(d.name)).pop();
  const num = (r) => r.version.split('.').reduce((n, v) => n * 100 + Number(v), 0) * 100 ** (3 - r.version.split('.').length);
  const runtime = all.runtimes.filter((r) => r.isAvailable && r.platform === 'iOS').sort((a, b) => num(b) - num(a))[0];
  if (!type || !runtime) throw Error(`시뮬레이터가 없다: ${MODEL} · iOS ${runtime?.version} · 있는 것 ${all.devicetypes.map((d) => d.name).join(', ')}`);
  const id = simctl('create', `yeolgong-${device}`, type.identifier, runtime.identifier).trim();
  simctl('boot', id); simctl('bootstatus', id, '-b');
  simctl('install', id, APP_PATH);
  console.log(type.name, 'iOS', runtime.version, BUNDLE);
  return id;
}

const id = boot(), report = [];
const bar = (ms) => simctl('status_bar', id, 'override', '--time', clock(ms), '--batteryState', 'discharging', '--batteryLevel', '100', '--wifiMode', 'active', '--wifiBars', '3', '--cellularMode', 'active', '--cellularBars', '4', '--dataNetwork', 'wifi', '--operatorName', '');
process.on('exit', () => { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${device}.json`), JSON.stringify(report, null, 1)); });
const box = () => simctl('get_app_container', id, BUNDLE, 'data').trim();
const stop = () => spawnSync('xcrun', ['simctl', 'terminate', id, BUNDLE]);
const locale = (l) => require('./table.cjs')(l, DATA.tag[l]), en = locale('en');

for (const lang of LANGS) {
  const KO = lang === 'ko', table = KO ? {} : locale(lang), own = KO ? {} : DATA.words[lang], out = path.join(OUT, lang, device);
  fs.mkdirSync(out, { recursive: true });
  let short = null; // 주간표에만: 좁은 칸에서 끊기지 않는 짧은 이름(안드로이드와 같다)
  const w = (s) => { if (KO) return s.replaceAll('%APP%', '열공메이트'); const v = short?.[s] || own[s] || table[s] || en[s]; if (!v && /[가-힣]/.test(s)) throw Error(`${lang}: 「${s}」의 번역이 없다`); return (v || s).replaceAll('%APP%', NAME); };
  const turn = (v) => (typeof v === 'string' ? (/[가-힣]/.test(v) ? w(v) : v) : Array.isArray(v) ? v.map(turn) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, turn(x)])) : v);
  let order = 0;
  /** 시킬 일을 적고, 끝났다는 답을 기다린다 */
  const tour = (steps) => {
    const docs = path.join(box(), 'Documents'), doneAt = path.join(docs, 'tour-done.json'), job = `${lang}-${process.pid}-${order += 1}`;
    fs.mkdirSync(docs, { recursive: true });
    fs.writeFileSync(path.join(docs, 'tour.part'), JSON.stringify({ id: job, steps })); fs.renameSync(path.join(docs, 'tour.part'), path.join(docs, 'tour.json'));
    return () => {
      const done = until(`화면 넘기기 ${JSON.stringify(steps)}`, 360, 250, () => { try { const d = JSON.parse(fs.readFileSync(doneAt, 'utf8')); return d.id === job && d; } catch { return null; } });
      if (!done.ok) throw Object.assign(Error(done.error), { texts: done.texts });
    };
  };
  /** 시험 기록을 넣고 그 언어로 켠다. 첫 할 일은 켜기 전에 적어 둔다 — 지난번에 적은 것을 다시 하지 않게 */
  const open = (steps) => {
    stop(); wait(300);
    const home = box(), docs = path.join(home, 'Documents'), kv = path.join(home, 'Library/Application Support', BUNDLE, 'RCTAsyncLocalStorage_V1');
    fs.rmSync(kv, { recursive: true, force: true }); fs.mkdirSync(kv, { recursive: true }); fs.mkdirSync(docs, { recursive: true });
    fs.rmSync(path.join(docs, 'tour-done.json'), { force: true });
    const rows = structuredClone(DATA.rows); rows.ddays[0].date = DATA.exam[lang];
    const saved = { uiLanguage: lang }; for (const [k, v] of Object.entries(rows)) saved[k] = JSON.stringify(turn(v));
    const list = {};
    for (const [k, v] of Object.entries(saved)) { // 1,024자가 넘는 값은 따로 된 파일에 있고, 목록에는 null이 적힌다(RNCAsyncStorage.mm)
      const key = `@yeolgong/${k}`;
      if (v.length <= 1024) list[key] = v; else { list[key] = null; fs.writeFileSync(path.join(kv, crypto.createHash('md5').update(key).digest('hex')), v); }
    }
    fs.writeFileSync(path.join(kv, 'manifest.json'), JSON.stringify(list));
    fs.writeFileSync(path.join(docs, 'ui-language.txt'), lang);
    fs.writeFileSync(path.join(docs, 'tour-clock.json'), JSON.stringify({ now: DATA.now }));
    const done = tour(steps);
    bar(DATA.now);
    run('xcrun', ['simctl', 'launch', id, BUNDLE, '-AppleLanguages', `(${DATA.tag[lang]})`, '-AppleLocale', DATA.tag[lang].replace('-', '_')], { env: { ...process.env, SIMCTL_CHILD_TZ: 'Asia/Seoul' } });
    done();
  };
  const snap = (name) => { simctl('io', id, 'screenshot', '--type=png', path.join(out, `${name}.png`)); console.log('찍음', device, lang, name); };
  const SETS = scenes(w, DATA.now, KO);
  for (const set of SETS) {
    if (only && !set.some(([n]) => only.includes(n))) continue;
    if (Date.now() > UNTIL) { report.push(...set.map(([name]) => ({ lang, name, ok: false, error: '시간이 다 돼 안 찍음' }))); continue; }
    // 처음 넷이 모두 안 되면 앱이나 순서가 통째로 틀린 것이다 — 남은 시간을 아낀다
    if (report.length >= 4 && report.every((r) => !r.ok)) { console.error(`처음 넷이 모두 안 됐다: ${report[0].error}`); process.exit(1); }
    let now = ''; short = set.some(([n]) => n === 'week') ? DATA.short?.[lang]?.week : null;
    try {
      set.forEach(([name, steps, at], i) => {
        const from = Date.now(); now = name;
        if (i === 0) open(steps); else tour(steps)();
        if (at) { bar(at); wait(500); }
        snap(name); report.push({ lang, name, ok: true, 초: Math.round((Date.now() - from) / 1000) });
      });
    } catch (e) {
      console.log('안 됨', device, lang, now, e.message);
      try { snap(`_안됨-${now}`); } catch { /* 사진도 안 되면 글로만 남긴다 */ }
      report.push({ lang, name: now, ok: false, error: e.message, texts: e.texts });
    }
  }
}
const bad = report.filter((r) => !r.ok);
console.log(`${device}: 찍은 것 ${report.length - bad.length} · 안 된 것 ${bad.length}`);
if (bad.length) process.exitCode = 1;
