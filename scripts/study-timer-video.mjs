/**
 * study-timer-video.mjs — 긴 공부 타이머 영상(1920×1080). 눈 오는 밤, 난로 옆의 곰.
 *
 *   node scripts/study-timer-video.mjs --still=0,2.6,12      방 그림만 (초)
 *   node scripts/study-timer-video.mjs --panel=5,1200,3100   그 시각의 완성 그림
 *   node scripts/study-timer-video.mjs --clip=0-14,3001-3030 그 구간만 이어 붙인 맛보기
 *   node scripts/study-timer-video.mjs                       전부 (50분×4, 이 PC에서 한 시간쯤)
 *   node scripts/study-timer-video.mjs --thumb                썸네일 (1920×1080 PNG와 1280×720 JPG)
 *   node scripts/study-timer-video.mjs --dawn --sets=2 --name=dawn-50-10   창밖이 한밤에서 해돋이까지 천천히 바뀐다
 *   … --dawn --still=1 --p=0.6                               그 때(0 한밤 → 1 아침)의 방 그림
 *   … --dawn --lapse                                         밤에서 아침까지를 20초로 줄여 본다
 *   node scripts/study-timer-video.mjs --exam=국어 --items=45문항 --study=4800 --p=1 --name=exam-kor-80   시험 한 과목을 쉬지 않고 재는 판.
 *       끝나기 10분 전(--notice=600)과 끝날 때 작게 울린다. 시험 안내 방송이나 종소리 원음은 쓰지 않는다
 *   node scripts/study-timer-video.mjs --exam=통합사회,통합과학 --items=25문항 --study=2400 --rest=900 --p=0.7 --name=exam-tam-40x2   두 과목을 쉬는 시간을 두고 이어서 잰다.
 *       과목마다 끝나기 10분 전에 한 번, 끝날 때 한 번 울린다. 과목의 길이는 같아야 한다
 *   길이 바꾸기: --study=3000 --rest=600 --sets=4 --ready=10 --end=30   이름: --name=winter-50-10
 *
 * 그리는 법은 study-timer-scene.mjs, 소리는 study-timer-sound.mjs. PC에 깔린 크롬으로 그린다(CHROME). ffmpeg는 스스로 찾는다(FFMPEG).
 * 결과는 store/promo-video/out/timer/ — 깃에 넣지 않는다.
 */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import cp from 'node:child_process'; import { once } from 'node:events'; import { fileURLToPath } from 'node:url';
import { ambience, chime } from './study-timer-sound.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.join(root, 'store/promo-video/out/timer'); fs.mkdirSync(OUT, { recursive: true });
const flags = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; })); const num = (k, d) => Number(flags[k] ?? d);
const STUDY = num('study', 3000), REST = num('rest', 600), SETS = num('sets', 4), READY = num('ready', 10), END = num('end', 30), FPS = num('fps', 20), LOOP = 24, P = { x: 80, y: 130, w: 1240, h: 760 }, NAME = flags.name ?? 'winter-50-10', EXAM = flags.exam ? String(flags.exam) : '', ITEMS = flags.items ? String(flags.items) : '', NOTICE = EXAM ? num('notice', 600) : 0, ROOM_P = Number(flags.p ?? 0), EXAMS = EXAM.split(',').map((x) => x.trim()).filter(Boolean), MANY = EXAMS.length > 1;
const winget = () => { const b = path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft/WinGet/Packages'); try { const p = fs.readdirSync(b).find((d) => d.startsWith('Gyan.FFmpeg_')); const v = fs.readdirSync(path.join(b, p)).find((d) => d.startsWith('ffmpeg')); return path.join(b, p, v, 'bin/ffmpeg.exe'); } catch { return null; } };
const FFMPEG = [process.env.FFMPEG, winget(), '/usr/bin/ffmpeg'].find((f) => f && fs.existsSync(f)); if (!FFMPEG) throw new Error('ffmpeg를 못 찾음(FFMPEG)');
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((f) => f && fs.existsSync(f)); if (!CHROME) throw new Error('크롬을 못 찾음(CHROME)');
const min = (s) => `${Math.round(s / 60)}분`, hours = (s) => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return [h ? `${h}시간` : '', m ? `${m}분` : ''].filter(Boolean).join(' '); };

// ─────────────────── 시간표: 초 → 시계판 ───────────────────
const REST_SAY = ['물 한 잔 마셔요', '일어나서 어깨를 쭉 펴요', '창밖을 멀리 봐요', '목을 천천히 돌려요', '다음에 볼 쪽을 펴 둬요']; const parts = [{ mode: 'ready', len: READY }]; if (EXAM) EXAMS.forEach((subj, i) => { parts.push({ mode: 'study', len: STUDY - NOTICE, subj }, { mode: 'last', len: NOTICE, subj }); if (i < EXAMS.length - 1) parts.push({ mode: 'rest', len: REST, next: EXAMS[i + 1] }); }); else for (let i = 0; i < SETS; i += 1) { parts.push({ mode: 'study', len: STUDY, set: i + 1 }); if (i < SETS - 1) parts.push({ mode: 'rest', len: REST, set: i + 1 }); } parts.push({ mode: 'done', len: END }); { let at = 0; for (const p of parts) { p.at = at; at += p.len; } } const TOTAL = parts.at(-1).at + END;
function state(sec) {
  const p = parts.findLast((q) => sec >= q.at), s = Math.floor(sec - p.at), left = p.len - s, base = { sets: SETS, bar: DAWN ? '#C6DAFF' : undefined };
  if (EXAM) { // 한 과목을 끊지 않고 — 세트 막대 대신 알려 줄 말을 적는다
    const all = `${min(STUDY)}${ITEMS ? ` · ${ITEMS}` : ''}`, e = { ...base, sets: 0, done: 0, mode: p.mode };
    if (p.mode === 'ready') return { ...e, chip: '준비', left, total: p.len, line: '문제지를 펴고, 폰은 뒤집어 두세요', count: MANY ? `${EXAMS.join(' · ')} ${min(STUDY)}씩` : `${EXAM} ${all}` };
    if (p.mode === 'study') return { ...e, chip: p.subj, side: all, left: left + NOTICE, total: STUDY, count: `끝나기 ${min(NOTICE)} 전과 끝날 때, 작게 울려요` };
    if (p.mode === 'rest') return { ...e, chip: '쉬는 시간', side: `다음은 ${p.next}`, left, total: p.len, count: '시험장에서는 답안지를 걷고 다음 문제지를 나눠 주는 시간이에요', say: REST_SAY[Math.floor(s / 60) % REST_SAY.length] };
    if (p.mode === 'last') return { ...e, chip: p.subj, side: `마지막 ${min(NOTICE)}`, left, total: STUDY, count: '답을 옮겨 적고, 빠진 문제가 없는지 봐요' };
    return { ...e, chip: '끝!', big: MANY ? hours(STUDY * EXAMS.length) : min(STUDY), line: MANY ? '두 과목 모두 끝까지 앉아 있었어요. 수고했어요' : `${EXAM} ${min(STUDY)}, 끝까지 앉아 있었어요. 수고했어요`, line2: '채점한 점수와 걸린 시간을 적어 두면, 다음에 견줄 수 있어요', count: '' };
  }
  if (p.mode === 'ready') return { ...base, mode: 'ready', chip: '준비', left, total: p.len, done: 0, line: '책을 펴고, 폰은 뒤집어 두세요', count: `${min(STUDY)}씩 ${SETS}세트` };
  if (p.mode === 'study') return { ...base, mode: 'study', chip: '공부', side: `${p.set}세트`, left, total: p.len, done: p.set - 1 + s / p.len, count: `${SETS}세트 중 ${p.set}세트` };
  if (p.mode === 'rest') return { ...base, mode: 'rest', chip: '쉬는 시간', side: `다음은 ${p.set + 1}세트`, left, total: p.len, done: p.set, count: `${SETS}세트 중 ${p.set}세트 마침`, line: s >= 25 && s < 60 ? `방금 ${min(STUDY)}, 열공메이트에 기록해 둬요` : undefined, say: REST_SAY[Math.floor(s / 60) % REST_SAY.length] };
  return { ...base, mode: 'done', chip: '완주!', big: hours(STUDY * SETS), line: `${SETS}세트를 모두 마쳤어요. 수고했어요`, line2: '오늘 공부를 기록으로 남기려면, 열공메이트', done: SETS, count: '끝!' };
}

// ─────────────────── 창밖의 때 (--dawn) ───────────────────
/** 0 한밤 → 1 아침. 앞의 18%는 한밤 그대로, 끝나기 조금 전에 다 밝는다. at(k)는 k번째 때가 되는 초(방 한 바퀴의 배수) */
const DAWN = !!flags.dawn, STEPS = num('steps', 17), at = (k) => Math.round(TOTAL * (0.18 + 0.79 * k / (STEPS - 1)) / LOOP) * LOOP, phase = (sec) => (DAWN ? Math.min(1, Math.max(0, (sec / TOTAL - 0.18) / 0.79)) : ROOM_P);

// ─────────────────── 크롬에 그리게 하기 ───────────────────
const PAGE = `<!doctype html><meta charset="utf-8"><script type="module">
import { createScene, PANEL } from '/repo/scripts/study-timer-scene.mjs';
for (const [f, n] of [['Black','PromoBlack'],['Bold','PromoBold'],['SemiBold','PromoSemi']]) { const face = new FontFace(n, 'url(/repo/store/promo-video/fonts/Pretendard-' + f + '.otf)'); await face.load(); document.fonts.add(face); }
const bear = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = '/repo/store/promo-video/art/mate.png'; }); const createCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const scene = createScene({ createCanvas, bear, tag: ${JSON.stringify(MANY ? '시험 시간 그대로, 두 과목을 이어서' : EXAM ? '시험 시간 그대로, 한 과목씩' : undefined)} }), P = ${JSON.stringify(P)}; const full = createCanvas(1920, 1080), g = full.getContext('2d', { willReadFrequently: true }), pc = createCanvas(P.w, P.h), q = pc.getContext('2d', { willReadFrequently: true });
const panel = (s) => { q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, P.w, P.h); scene.panel(q, s); if (s.say) { q.save(); q.translate(-P.x, -P.y); scene.bubble(q, s.say); q.restore(); } };
let now = 0; const post = (id, b) => fetch('/out/' + id, { method: 'POST', body: b });
window.timer = { thumb: async (t, s, id) => { scene.room(g, t, now); scene.thumb(g, s); await post(id, await new Promise((ok) => full.toBlob(ok, 'image/png'))); }, when: (p) => { now = p; return true; }, room: async (t, id) => { scene.room(g, t, now); await post(id, g.getImageData(0, 0, 1920, 1080).data); }, panel: async (s, id) => { panel(s); await post(id, q.getImageData(0, 0, P.w, P.h).data); }, png: async (t, s, id) => { scene.room(g, t, now); if (s) { panel(s); g.drawImage(pc, P.x, P.y); } await post(id, await new Promise((ok) => full.toBlob(ok, 'image/png'))); } };
</script>`;
async function open() {
  const inbox = new Map(), TYPE = { '.mjs': 'text/javascript', '.png': 'image/png', '.otf': 'font/otf' }; const server = http.createServer((a, r) => { const u = decodeURIComponent(new URL(a.url, 'http://x').pathname); if (a.method === 'POST') { const c = []; a.on('data', (d) => c.push(d)); a.on('end', () => { r.end(); inbox.get(u)?.(Buffer.concat(c)); inbox.delete(u); }); return; } if (u === '/') { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(PAGE); return; } const ok = /^\/repo\/(scripts\/study-timer-scene\.mjs|store\/promo-video\/(fonts|art)\/[\w.-]+)$/.test(u), f = path.join(root, u.slice(6)); if (!ok || !fs.existsSync(f)) { r.statusCode = 404; r.end(); return; } r.setHeader('content-type', TYPE[path.extname(f)] ?? 'application/octet-stream'); fs.createReadStream(f).pipe(r); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); const home = fs.mkdtempSync(path.join(os.tmpdir(), 'timer-chrome-')), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const chrome = cp.spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', `--user-data-dir=${home}`, '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' }); const pf = path.join(home, 'DevToolsActivePort'); for (let i = 0; !fs.existsSync(pf); i += 1) { if (i > 150) throw new Error('크롬이 안 뜬다'); await wait(100); } await wait(200);
  const port = fs.readFileSync(pf, 'utf8').split('\n')[0], tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'), ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; }); let n = 0, id = 0; const calls = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); calls.get(m.id)?.(m); calls.delete(m.id); };
  const send = (method, params = {}) => new Promise((ok) => { n += 1; calls.set(n, ok); ws.send(JSON.stringify({ id: n, method, params })); }); const run = async (expression) => { const { result: r } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? '그리다 멈춤'); return r.result?.value; };
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` }); for (let i = 0; !(await run('!!window.timer').catch(() => false)); i += 1) { if (i > 150) throw new Error('장면을 못 읽었다'); await wait(200); }
  const get = async (how, ...a) => { id += 1; const back = new Promise((ok) => inbox.set(`/out/${id}`, ok)); await run(`window.timer.${how}(${a.map((x) => JSON.stringify(x ?? null)).join(',')}, ${id})`); return back; };
  return { get, when: (p) => run(`window.timer.when(${p})`), close: async () => { try { await Promise.race([send('Browser.close'), wait(1500)]); } catch { /* 닫힘 */ } ws.close(); chrome.kill(); server.closeAllConnections?.(); server.close(); await wait(600); try { fs.rmSync(home, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }); } catch { /* 임시 폴더는 남아도 된다 */ } } };
}
const ff = (args) => { const r = cp.spawnSync(FFMPEG, ['-hide_banner', '-v', 'error', '-y', ...args], { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr.slice(-800)); }; const clock = (s) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

class Done extends Error {}
/**
 * 밤에서 아침까지. 때마다 방 한 바퀴를 그려 두고, 이웃한 두 때를 몇 분에 걸쳐 겹친다 — 곰과 불꽃의 움직임이 똑같은 그림이라 겹쳐도 번지지 않는다.
 * 토막은 방 한 바퀴의 배수에서 끊어 이어도 튀지 않는다.
 */
async function sunrise({ loop, log, aud }) {
  const rooms = []; for (let k = 0; k < STEPS; k += 1) rooms.push(await loop(path.join(OUT, `room-${FPS}-${k}of${STEPS}.mkv`), k / (STEPS - 1)));
  const cuts = [[0, at(0), 0], ...Array.from({ length: STEPS - 1 }, (_, k) => [at(k), at(k + 1), k, k + 1]), [at(STEPS - 1), TOTAL, STEPS - 1]].filter(([a, b]) => b > a), bits = [];
  for (const [a, b, from, to] of cuts) {
    const bit = path.join(OUT, `${NAME}-${String(a).padStart(5, '0')}.mkv`), n = to === undefined ? 1 : 2; bits.push(bit);
    const room = n === 1 ? '[0:v]null[bg]' : `[1:v]format=yuva420p,fade=t=in:st=0:d=${b - a}:alpha=1[n];[0:v][n]overlay=format=yuv420[bg]`;
    const enc = cp.spawn(FFMPEG, ['-hide_banner', '-v', 'error', '-y', ...[from, to].slice(0, n).flatMap((k) => ['-stream_loop', '-1', '-i', rooms[k]]), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${P.w}x${P.h}`, '-r', '1', '-i', 'pipe:0',
      '-filter_complex', `${room};[${n}:v]scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuva420p[p];[bg][p]overlay=${P.x}:${P.y}:eof_action=repeat,format=yuv420p[v]`,
      '-map', '[v]', '-t', String(b - a), '-r', String(FPS), '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'animation', '-crf', String(flags.crf ?? 21), '-g', String(FPS * 5), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', bit], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let t = a; t < b; t += 1) if (!enc.stdin.write(await page.get('panel', state(t)))) await once(enc.stdin, 'drain');
    enc.stdin.end(); const [code] = await once(enc, 'exit'); if (code) throw new Error('압축 실패 ' + code); log(`${clock(b)} / ${clock(TOTAL)}`);
  }
  const list = path.join(OUT, `${NAME}-list.txt`), file = path.join(OUT, `${NAME}.mp4`); fs.writeFileSync(list, bits.map((f) => `file '${path.basename(f)}'`).join('\n'));
  ff(['-f', 'concat', '-safe', '0', '-i', list, '-i', aud, '-map', '0:v', '-map', '1:a', '-c', 'copy', '-movflags', '+faststart', file]); for (const f of [...bits, list]) fs.unlinkSync(f);
  log(`${path.relative(root, file)} ${Math.round(fs.statSync(file).size / 1048576)}MB · ${clock(TOTAL)}`);
}
const page = await open(); if (flags.p) await page.when(Number(flags.p));
try {
  if (flags.thumb) { const f = path.join(OUT, `${NAME}-thumb.png`); fs.writeFileSync(f, await page.get('thumb', num('thumb', 1.2) || 1.2, EXAM ? { a: flags.title ?? `수능 ${EXAMS.join(' · ')}`, b: `${min(STUDY)} 실전`, c: flags.chip ?? `${ITEMS ? `${ITEMS}${MANY ? '씩' : ''} · ` : ''}${min(NOTICE)} 전 알림`, d: flags.sub ?? '조용한 아침, 장작 소리' } : { a: `${min(STUDY)} 공부`, b: `${min(REST)} 휴식`, c: `${SETS}세트 · ${hours(STUDY * SETS + REST * (SETS - 1))}`, d: flags.sub ?? '눈 오는 밤, 장작 소리' })); ff(['-i', f, '-vf', 'scale=1280:-1:flags=lanczos', '-q:v', '2', f.replace('.png', '.jpg')]); console.log(path.relative(root, f)); }
  else if (flags.still || flags.panel) { for (const t of String(flags.still || flags.panel).split(',').map(Number)) { if (flags.panel) await page.when(phase(t)); const f = path.join(OUT, `${flags.still ? 'room' : 'at'}-${t}${flags.p ? `-p${flags.p}` : ''}.png`); fs.writeFileSync(f, await page.get('png', t % LOOP, flags.panel ? state(t) : null)); console.log(path.relative(root, f)); } }
  else {
    const ranges = flags.clip ? String(flags.clip).split(',').map((r) => r.split('-').map(Number)) : [[0, TOTAL]], secs = ranges.reduce((a, [x, y]) => a + y - x, 0), started = Date.now(), log = (s) => console.log(`${clock((Date.now() - started) / 1000)} ${s}`);
    // 1) 방 24초
    const ROOM = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
    const loop = async (file, p, count = LOOP * FPS, step = null) => {
      if (fs.existsSync(file) && !flags.fresh) return file; await page.when(p);
      const e = cp.spawn(FFMPEG, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '1920x1080', '-r', String(FPS), '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p', '-c:v', 'libx264', '-preset', 'fast', '-crf', step ? '18' : '9', ...ROOM, file], { stdio: ['pipe', 'inherit', 'inherit'] });
      for (let i = 0; i < count; i += 1) { if (step) await page.when(step(i)); if (!e.stdin.write(await page.get('room', i / FPS))) await once(e.stdin, 'drain'); }
      e.stdin.end(); const [c] = await once(e, 'exit'); if (c) throw new Error('방 뽑기 실패'); log(`${path.basename(file)} 다 그림`); return file;
    };
    if (flags.lapse) { flags.fresh = true; await loop(path.join(OUT, `${NAME}-lapse.mp4`), 0, 20 * FPS, (i) => i / (20 * FPS - 1)); throw new Done(); }
    const roomFile = DAWN ? null : await loop(path.join(OUT, `room-${FPS}${ROOM_P ? `-p${ROOM_P}` : ''}${EXAM ? '-exam' : ''}.mkv`), ROOM_P);
    // 2) 소리 — 맛보기와 전체가 같은 소리를 쓴다
    const amb = path.join(OUT, 'ambience.wav'); if (!fs.existsSync(amb) || flags.fresh) { const r = ambience(amb, 480); log(`난로 소리 8분 만듦 (가장 큰 값 ${r.top.toFixed(3)})`); } for (const k of ['study', 'rest', 'done']) chime(k, path.join(OUT, `chime-${k}.wav`));
    const marks = parts.filter((p) => p.mode !== 'ready').map((p) => ({ at: p.at, mode: p.mode === 'last' ? 'rest' : EXAM && p.mode === 'rest' ? 'done' : p.mode })), cues = []; let run = 0; for (const [a, b] of ranges) { for (const m of marks) if (m.at >= a && m.at < b) cues.push({ at: run + m.at - a, mode: m.mode }); run += b - a; }
    // ★ 3.5dB 키워 −30 LUFS에 맞춘다 (2026-12-25) — 비슷한 난로·빗소리 타이머 스물다섯 편의 가운데값이 −29.8이었다. 그대로면 −33.5라 폰에서 작게 들린다.
    //   유튜브는 큰 소리만 줄이고 작은 소리는 키워 주지 않는다. 더 키우지는 말 것: 종소리가 −10dBFS까지 올라와 조용한 방에서 놀란다
    const aud = path.join(OUT, `${NAME}${flags.clip ? '-clip' : ''}.m4a`), KIND = ['study', 'rest', 'done']; const split = KIND.map((k, i) => { const c = cues.filter((x) => x.mode === k); return c.length ? `[${i + 1}:a]asplit=${c.length}${c.map((_, j) => `[${k}${j}]`).join('')};` + c.map((x, j) => `[${k}${j}]adelay=${Math.round(x.at * 1000)}:all=1[${k}d${j}]`).join(';') + ';' : ''; }).join(''), outs = KIND.flatMap((k) => cues.filter((x) => x.mode === k).map((_, j) => `[${k}d${j}]`));
    ff(['-stream_loop', '-1', '-i', amb, ...KIND.flatMap((k) => ['-i', path.join(OUT, `chime-${k}.wav`)]), '-filter_complex', `${split}[0:a]atrim=0:${secs}[bed];[bed]${outs.join('')}amix=inputs=${outs.length + 1}:duration=first:normalize=0,afade=t=in:d=2,afade=t=out:st=${secs - 4}:d=4,volume=3.5dB[a]`, '-map', '[a]', '-t', String(secs), '-c:a', 'aac', '-b:a', '160k', aud]); log(`소리 ${clock(secs)} 이어 붙임`);
    if (DAWN) { await sunrise({ loop, log, aud }); console.log(marks.map((m) => `${clock(m.at)} ${m.mode}`).join('\n')); throw new Done(); }
    // 3) 시계판을 1초에 한 장씩 얹어 압축
    const file = path.join(OUT, `${NAME}${flags.clip ? '-clip' : ''}.mp4`), enc = cp.spawn(FFMPEG, ['-hide_banner', '-v', 'error', '-y', '-stream_loop', '-1', '-i', roomFile, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${P.w}x${P.h}`, '-r', '1', '-i', 'pipe:0', '-i', aud, '-filter_complex', `[1:v]scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuva420p[p];[0:v][p]overlay=${P.x}:${P.y}:eof_action=repeat,format=yuv420p[v]`, '-map', '[v]', '-map', '2:a', '-t', String(secs), '-r', String(FPS), '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'animation', '-crf', String(flags.crf ?? 21), '-g', String(FPS * 5), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'copy', '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
    let done = 0; for (const [a, b] of ranges) for (let s = a; s < b; s += 1) { if (!enc.stdin.write(await page.get('panel', state(s)))) await once(enc.stdin, 'drain'); done += 1; if (done % 600 === 0) log(`${clock(done)} / ${clock(secs)}`); } enc.stdin.end(); const [code] = await once(enc, 'exit'); if (code) throw new Error('압축 실패 ' + code); log(`${path.relative(root, file)} ${Math.round(fs.statSync(file).size / 1048576)}MB · ${clock(secs)}`); if (!flags.clip) console.log(marks.map((m) => `${clock(m.at)} ${m.mode}`).join('\n'));
  }
} catch (e) { if (!(e instanceof Done)) throw e; } finally { await page.close(); }
