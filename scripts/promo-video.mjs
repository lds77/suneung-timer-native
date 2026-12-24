/**
 * promo-video.mjs — 열공메이트 홍보 영상. 실제 앱 화면 캡처와 자막 파일로 판마다 가로와 세로를 만든다.
 *
 *   node scripts/promo-video.mjs student              가로(1920×1080)와 세로(1080×1920) 둘 다
 *   node scripts/promo-video.mjs gongsi wide          한쪽만 — wide · tall
 *   node scripts/promo-video.mjs student wide --still=0.4,6   그 순간의 그림만 PNG로
 *   node scripts/promo-video.mjs student --thumb      썸네일
 *   node scripts/promo-video.mjs student wide --scale=2       4K로 (유튜브에 올릴 때)
 *   node scripts/promo-video.mjs gongsi --draft --still=1     화면이 아직 없는 판의 글자리만 본다. DRAFT가 찍힌다
 *
 * 이야기 scripts/promo-video-story.mjs · 그리는 도구 scripts/promo-video-stage.mjs · 소리 scripts/promo-video-sound.mjs
 * 자막 store/promo-video/captions/<판>.json · 화면 목록과 자리 store/promo-video/shots/<판>.json · 결과 store/promo-video/out/<판>/ (깃에 넣지 않는다)
 *
 * ★ 화면을 지어내지 않는다. 캡처를 자르고 확대하고 누른 표시를 얹을 뿐이다. 캡처가 빠지면 멈춘다.
 * ★ 앱의 package.json에는 아무것도 더하지 않는다. 그리는 도구 하나(@napi-rs/canvas)는 저장소 바깥에 깔고 CANVAS로 알려 준다:
 *     mkdir ../promo-tools && cd ../promo-tools && npm init -y && npm i @napi-rs/canvas
 *     CANVAS=../promo-tools/node_modules/@napi-rs/canvas node scripts/promo-video.mjs student
 *   아무것도 깔지 않으려면 CANVAS=chrome — PC에 있는 크롬으로 같은 장면을 그린다(scripts/promo-video-chrome.mjs).
 *   ffmpeg는 PATH에서 찾는다(다른 곳이면 환경 변수 FFMPEG). Node 20 이상, 크롬으로 그릴 때는 22 이상.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import cp from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createKit } from './promo-video-stage.mjs';
import { createStory, LENGTH } from './promo-video-story.mjs';

const self = fileURLToPath(import.meta.url), root = path.resolve(path.dirname(self), '..'), HOME = path.join(root, 'store/promo-video');
const flags = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const [kind = 'student', only] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const FPS = 60, SIZE = { wide: [1920, 1080], tall: [1080, 1920] }, scale = Number(flags.scale ?? 1); const json = (f) => JSON.parse(fs.readFileSync(path.join(HOME, f), 'utf8'));
const CHROME = process.env.CANVAS === 'chrome'; let kitLib = {}; if (!CHROME) try { kitLib = createRequire(self)(process.env.CANVAS ? path.resolve(process.env.CANVAS) : '@napi-rs/canvas'); } catch { throw new Error('그리는 도구가 없다. 이 파일 머리의 CANVAS 안내를 본다'); }
const { createCanvas, loadImage, GlobalFonts } = kitLib;
if (!CHROME) for (const [file, name] of [['Black', 'PromoBlack'], ['Bold', 'PromoBold'], ['SemiBold', 'PromoSemi']]) if (!GlobalFonts.registerFromPath(path.join(HOME, `fonts/Pretendard-${file}.otf`), name)) throw new Error('글꼴을 못 읽음: ' + file);
const onPath = (n) => (process.env.PATH ?? '').split(path.delimiter).map((d) => path.join(d, n)).find((f) => fs.existsSync(f)); const FFMPEG = [process.env.FFMPEG, onPath('ffmpeg'), onPath('ffmpeg.exe')].find((f) => f && fs.existsSync(f)); if (!FFMPEG) throw new Error('ffmpeg를 못 찾음(FFMPEG)');

/** 녹화는 필요한 토막만 그림으로 풀어 둔다: { file, from, dur, fps, at } — at초부터 튼다. 풀어 둔 그림 파일을 차례로 돌려준다 */
function framesOf(name, s) {
  const file = path.join(root, s.file), dir = path.join(os.tmpdir(), 'promo-frames', `${kind}-${name}-${Math.round(fs.statSync(file).mtimeMs)}-${s.from}-${s.dur}-${s.fps}`);
  if (!fs.existsSync(path.join(dir, 'ok'))) { fs.mkdirSync(dir, { recursive: true }); cp.execFileSync(FFMPEG, ['-v', 'error', '-y', '-ss', String(s.from), '-t', String(s.dur), '-i', file, '-vf', `fps=${s.fps}`, path.join(dir, '%04d.png')]); fs.writeFileSync(path.join(dir, 'ok'), ''); }
  return fs.readdirSync(dir).filter((x) => x.endsWith('.png')).sort().map((x) => path.join(dir, x));
}
async function readShots(list) {
  const images = {}; for (const [name, s] of Object.entries(list)) {
    const file = path.join(root, s.file); if (!fs.existsSync(file)) throw new Error(`화면이 없다: ${name} → ${s.file}`);
    if (!/\.mp4$/.test(file)) { images[name] = { ...s, name, img: await loadImage(file) }; continue; }
    const frames = []; for (const f of framesOf(name, s)) frames.push(await loadImage(f)); images[name] = { ...s, name, frames, img: frames[0] };
  } return images;
}
async function stageOf(format, z = scale) {
  const words = json(`captions/${kind}.json`), sheet = json(`shots/${flags.draft ? 'student' : kind}.json`); for (const [n, s] of Object.entries(sheet.shots)) if (!fs.existsSync(path.join(root, s.file))) throw new Error(`화면이 없다: ${n} → ${s.file}`);
  if (CHROME) return (await import('./promo-video-chrome.mjs')).chromeStage({ root, kind, format, size: SIZE[format], scale: z, words, sheet, framesOf, draft: !!flags.draft });
  const images = await readShots(sheet.shots); const art = { mate: await loadImage(path.join(HOME, 'art/mate.png')) }; const [W, H] = SIZE[format];
  const kit = createKit({ createCanvas, images, size: [W, H] }), { draw, cover } = createStory(kit, { words, rects: sheet.rects, art, format }); const canvas = createCanvas(W * z, H * z), g = canvas.getContext('2d');
  const paint = (t) => { draw(g, t, z); if (flags.draft) { g.setTransform(z, 0, 0, z, 0, 0); g.globalAlpha = 0.45; g.fillStyle = '#E8393C'; g.font = `${W * 0.12}px PromoBlack`; g.textAlign = 'center'; g.fillText('DRAFT', W / 2, H * 0.96); g.globalAlpha = 1; } return canvas; };
  const at = (t) => { if (t !== 'cover') return paint(t); cover(g, z); return canvas; };
  return { kit, W: W * z, H: H * z, rgba: async (t) => Buffer.from(at(t).data()), png: async (t) => at(t).toBuffer('image/png'), close: async () => {} };
}
const check = (kit) => { if (kit.problems.length) throw new Error('고칠 것:\n  ' + [...new Set(kit.problems)].join('\n  ')); };

/** 일꾼: from부터 to 앞까지의 장면을 그려 손실 없이 이어 둔다 */
async function piece(format, from, to, file) {
  const stage = await stageOf(format), { W, H } = stage; const enc = cp.spawn(FFMPEG, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int+lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '0', '-colorspace', 'bt709', '-color_range', 'tv', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = from; i < to; i += 1) { const data = await stage.rgba((i + 0.5) / FPS); if (!enc.stdin.write(data)) await once(enc.stdin, 'drain'); } enc.stdin.end(); const [code] = await once(enc, 'exit'); await stage.close(); if (code) throw new Error('ffmpeg ' + code); check(stage.kit);
}
async function make(format) {
  const OUT = path.join(HOME, 'out', kind); fs.mkdirSync(OUT, { recursive: true }); const tail = (scale === 1 ? '' : `-${scale}x`) + (flags.draft ? '-draft' : '');
  if (flags.still || flags.thumb) {
    const s = await stageOf(format, flags.thumb ? 2 : 1); if (flags.thumb) { const f = path.join(OUT, `thumb-${format}${tail}.png`); fs.writeFileSync(f, await s.png('cover')); await s.close(); console.log(path.relative(root, f)); check(s.kit); return; }
    for (const t of String(flags.still).split(',').map(Number)) { const f = path.join(OUT, `still-${format}-${t.toFixed(2).padStart(5, '0')}.png`); fs.writeFileSync(f, await s.png(t)); console.log(path.relative(root, f)); } await s.close(); check(s.kit); return;
  }
  const { makeSound } = await import('./promo-video-sound.mjs'); const count = Math.round(LENGTH * FPS), jobs = Number(flags.jobs ?? Math.max(1, Math.min(4, os.cpus().length))), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'promo-work-'));
  try {
    const cuts = Array.from({ length: jobs + 1 }, (_, i) => Math.round(count * i / jobs)); const files = cuts.slice(1).map((_, i) => path.join(tmp, `${i}.mkv`)); await (await stageOf(format)).close();
    await Promise.all(files.map(async (f, i) => { const c = cp.spawn(process.execPath, [self, kind, format, `--scale=${scale}`, `--piece=${cuts[i]},${cuts[i + 1]},${f}`, ...(flags.draft ? ['--draft'] : [])], { stdio: 'inherit' }); const [code] = await once(c, 'exit'); if (code) throw new Error('장면을 그리다 멈춤'); }));
    const list = path.join(tmp, 'list.txt'); fs.writeFileSync(list, files.map((f) => `file '${f.replace(/\\/g, '/')}'`).join('\n')); const wav = path.join(tmp, 'sound.wav'); makeSound({ out: wav, format });
    // 소리 크기는 두 번 재서 맞춘다(-14 LUFS, 최고점 -1.5 dB)
    const seen = cp.spawnSync(FFMPEG, ['-hide_banner', '-i', wav, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'], { encoding: 'utf8' }).stderr; const m = JSON.parse(seen.slice(seen.lastIndexOf('{'), seen.lastIndexOf('}') + 1));
    const norm = `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`; const video = path.join(OUT, `yeolgong-${kind}-${format}${tail}.mp4`);
    cp.execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-i', wav, '-map', '0:v', '-map', '1:a', '-af', norm, '-c:v', 'libx264', '-preset', 'slow', '-crf', String(flags.crf ?? 17), '-profile:v', 'high', ...(scale === 1 ? ['-refs', '4', '-level', '4.2'] : []), '-g', '120', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2', '-t', String(LENGTH), '-movflags', '+faststart', video], { stdio: 'inherit' });
    if (flags.wav) fs.copyFileSync(wav, path.join(OUT, `sound-${format}.wav`)); console.log(path.relative(root, video), `${Math.round(fs.statSync(video).size / 104857.6) / 10}MB`);
  } finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); }
}
if (flags.piece) { const [a, b, ...f] = String(flags.piece).split(','); await piece(only, Number(a), Number(b), f.join(',')); } else for (const f of only ? [only] : ['wide', 'tall']) await make(f);
