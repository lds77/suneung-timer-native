/**
 * promo-video-chrome.mjs — 그리는 도구를 따로 깔지 않고, PC에 있는 크롬으로 같은 장면을 그린다.
 *
 *   CANVAS=chrome node scripts/promo-video.mjs student        (다른 곳에 있으면 CHROME=크롬 실행 파일)
 *
 * 이야기(promo-video-story)와 그리는 법(promo-video-stage)은 브라우저의 2D 그리기만 쓰므로 그대로 불러 쓴다.
 * 이 PC 안에서만 열리는 작은 서버로 그림·글꼴·녹화 장면을 건네고, 다 그린 장면을 그대로(RGBA) 돌려받는다. 인터넷은 쓰지 않는다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import cp from 'node:child_process';

const TYPE = { '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.otf': 'font/otf' };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const findChrome = () => [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((f) => f && fs.existsSync(f));

const PAGE = `<!doctype html><meta charset="utf-8"><title>홍보 영상</title><script type="module">
import { createKit } from '/repo/scripts/promo-video-stage.mjs';
import { createStory } from '/repo/scripts/promo-video-story.mjs';
const job = await (await fetch('/job')).json(), z = job.scale, [W, H] = job.size;
for (const [file, name] of [['Black', 'PromoBlack'], ['Bold', 'PromoBold'], ['SemiBold', 'PromoSemi']]) { const face = new FontFace(name, 'url(/repo/store/promo-video/fonts/Pretendard-' + file + '.otf)'); await face.load(); document.fonts.add(face); }
const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('그림을 못 읽음: ' + src)); i.src = src; });
const createCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const images = {}; for (const s of job.shots) { const imgs = await Promise.all(s.urls.map(load)); images[s.name] = s.movie ? { ...s, frames: imgs, img: imgs[0] } : { ...s, img: imgs[0] }; }
const kit = createKit({ createCanvas, images, size: [W, H] }), { draw, cover } = createStory(kit, { words: job.words, rects: job.rects, art: { mate: await load('/repo/store/promo-video/art/mate.png') }, format: job.format });
const canvas = createCanvas(W * z, H * z), g = canvas.getContext('2d', { willReadFrequently: true });
const stamp = () => { if (!job.draft) return; g.setTransform(z, 0, 0, z, 0, 0); g.globalAlpha = 0.45; g.fillStyle = '#E8393C'; g.font = W * 0.12 + 'px PromoBlack'; g.letterSpacing = '0px'; g.textAlign = 'center'; g.fillText('DRAFT', W / 2, H * 0.96); g.globalAlpha = 1; };
const paint = (t) => { if (t === 'cover') cover(g, z); else { draw(g, t, z); stamp(); } };
const post = (id, body) => fetch('/out/' + id, { method: 'POST', body });
window.promo = { rgba: async (t, id) => { paint(t); await post(id, g.getImageData(0, 0, W * z, H * z).data); return kit.problems; }, png: async (t, id) => { paint(t); await post(id, await new Promise((ok) => canvas.toBlob(ok, 'image/png'))); return kit.problems; } };
</script>`;

/** @returns {{ rgba(t), png(t), problems, W, H, close() }} t는 초, 또는 'cover'(썸네일) */
export async function chromeStage({ root, kind, format, size, scale, words, sheet, framesOf, draft }) {
  const CHROME = findChrome(); if (!CHROME) throw new Error('크롬을 못 찾음(CHROME)');
  const shots = Object.entries(sheet.shots).map(([name, s]) => { const movie = /\.mp4$/.test(s.file); return { ...s, name, movie, files: movie ? framesOf(name, s) : [path.join(root, s.file)] }; });
  const open = new Map(); shots.forEach((s) => { s.urls = s.files.map((f, i) => { const u = `/shot/${s.name}/${i}${path.extname(f)}`; open.set(u, f); return u; }); });
  const job = { kind, format, size, scale, draft, words, rects: sheet.rects, shots: shots.map(({ files, ...s }) => s) }; const inbox = new Map();
  const server = http.createServer((q, r) => {
    const u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (q.method === 'POST') { const parts = []; q.on('data', (c) => parts.push(c)); q.on('end', () => { r.end(); inbox.get(u)?.(Buffer.concat(parts)); inbox.delete(u); }); return; }
    if (u === '/') { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(PAGE); return; }
    if (u === '/job') { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(job)); return; }
    const inRepo = /^\/repo\/(scripts\/promo-video-(stage|story)\.mjs|store\/promo-video\/(fonts|art)\/[\w.-]+)$/.test(u) ? path.join(root, u.slice(6)) : null, f = open.get(u) ?? inRepo;
    if (!f || !fs.existsSync(f)) { r.statusCode = 404; r.end(); return; }
    r.setHeader('content-type', TYPE[path.extname(f)] ?? 'application/octet-stream'); fs.createReadStream(f).pipe(r);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'promo-chrome-'));
  const chrome = cp.spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', `--user-data-dir=${home}`, '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' });
  const portFile = path.join(home, 'DevToolsActivePort'); for (let i = 0; !fs.existsSync(portFile); i += 1) { if (i > 150) throw new Error('크롬이 안 뜬다'); await wait(100); } await wait(150);
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0]; const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; }); let n = 0; const calls = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { calls.get(m.id)?.(m); calls.delete(m.id); } };
  const send = (method, params = {}) => new Promise((ok) => { n += 1; calls.set(n, ok); ws.send(JSON.stringify({ id: n, method, params })); });
  const evaluate = async (expression) => { const { result: r } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  for (let i = 0; !(await evaluate('!!window.promo').catch(() => false)); i += 1) { if (i > 300) throw new Error('화면을 못 읽었다 — ' + await evaluate('document.body?.innerText ?? ""')); await wait(200); }
  const kit = { problems: [] }; let id = 0;
  const get = async (how, t) => { id += 1; const back = new Promise((ok) => inbox.set(`/out/${id}`, ok)); kit.problems.push(...await evaluate(`window.promo.${how}(${JSON.stringify(t)}, ${id})`)); return back; };
  return {
    kit, W: size[0] * scale, H: size[1] * scale, rgba: (t) => get('rgba', t), png: (t) => get('png', t),
    async close() {
      const gone = chrome.exitCode === null ? new Promise((ok) => chrome.once('exit', ok)) : null; try { await Promise.race([send('Browser.close'), wait(1500)]); } catch { /* 이미 닫혔다 */ }
      ws.close(); await Promise.race([gone, wait(5000)]); chrome.kill(); server.closeAllConnections?.(); server.close();
      for (let i = 0; i < 20; i += 1) { try { fs.rmSync(home, { recursive: true, force: true }); return; } catch { await wait(250); } } // 크롬의 딸린 프로그램이 파일을 조금 더 쥐고 있다
    },
  };
}
