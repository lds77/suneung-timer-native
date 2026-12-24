/**
 * promo-video-sound.mjs — 홍보 영상의 배경음과 효과음. 바깥 음원을 쓰지 않고 파형을 계산해 만든다.
 *
 * ★ 그래서 저작권·출처 표시가 따라붙지 않는다. 정해진 씨앗이라 돌릴 때마다 같은 소리다.
 * 100 BPM, 바장조. 한 박 0.6초, 한 마디 2.4초. 밝은 건반과 가벼운 박수, 밤 장면에서는 북이 빠지고 시계 소리만 남는다.
 * 소리를 꺼도 자막으로 다 읽힌다 — 소리는 덤이다.
 */
import fs from 'node:fs';
import { AT, CUE, BEAT, LENGTH } from './promo-video-story.mjs';

const RATE = 48000, TAU = Math.PI * 2, hz = (n) => 440 * 2 ** ((n - 69) / 12);

export function makeSound({ out }) {
  const N = Math.ceil((LENGTH + 0.05) * RATE), dryL = new Float32Array(N), dryR = new Float32Array(N), wetL = new Float32Array(N), wetR = new Float32Array(N);
  let seed = 20261224; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 1073741824 - 1; };
  /** 한 음을 얹는다. f(초) → 소리값. pan -1~1, wet은 울림으로 보내는 몫 */
  const add = (at, dur, gain, pan, wet, f) => { const s0 = Math.round(at * RATE), n = Math.round(dur * RATE), l = Math.cos((pan + 1) * Math.PI / 4) * gain, r = Math.sin((pan + 1) * Math.PI / 4) * gain; for (let i = 0; i < n; i += 1) { const j = s0 + i; if (j < 0 || j >= N) continue; const e = Math.min(1, (n - i) / (0.006 * RATE)), v = f(i / RATE) * e; dryL[j] += v * l; dryR[j] += v * r; wetL[j] += v * l * wet; wetR[j] += v * r * wet; } };
  const up = (t, a) => Math.min(1, t / a);
  const noise = (lo, hi) => { let a = 0, b = 0; const kl = 1 - Math.exp(-TAU * hi / RATE), kh = 1 - Math.exp(-TAU * lo / RATE); return () => { a += kl * (rnd() - a); b += kh * (a - b); return a - b; }; };

  // ─────────────────── 악기 ───────────────────
  /** 펠트를 댄 건반 — 짧고 포근하게 */
  const felt = (at, note, dur, g, pan = 0) => { const f = hz(note), n = noise(300, 2400); add(at, dur + 0.7, g, pan, 0.3, (t) => { const env = up(t, 0.005) * (0.72 * Math.exp(-t * 3.4) + 0.28 * Math.exp(-t * 1.1)) * (t > dur ? Math.exp(-(t - dur) * 9) : 1); return env * (Math.sin(TAU * f * t) + 0.34 * Math.exp(-t * 5) * Math.sin(TAU * 2.001 * f * t) + 0.12 * Math.exp(-t * 9) * Math.sin(TAU * 3.004 * f * t)) + n() * Math.exp(-t * 95) * 0.11; }); };
  /** 유리 종 — 가락 */
  const bell = (at, note, g, pan = 0) => { const f = hz(note); add(at, 1.3, g, pan, 0.5, (t) => up(t, 0.002) * (Math.exp(-t * 4.6) * Math.sin(TAU * f * t + 0.8 * Math.exp(-t * 9) * Math.sin(TAU * 2 * f * t)) + 0.16 * Math.exp(-t * 14) * Math.sin(TAU * f * 5.4 * t))); };
  const bass = (at, note, dur, g) => { const f = hz(note); add(at, dur + 0.09, g, 0, 0.02, (t) => up(t, 0.007) * Math.exp(-t * 1.5) * (t > dur ? Math.exp(-(t - dur) * 55) : 1) * Math.tanh(1.25 * (Math.sin(TAU * f * t) + 0.36 * Math.sin(TAU * 2 * f * t) + 0.08 * Math.sin(TAU * 3 * f * t)))); };
  const pad = (at, notes, dur, g) => notes.forEach((n, i) => { const f = hz(n); add(at, dur + 0.5, g, i % 2 ? 0.5 : -0.5, 0.55, (t) => Math.min(1, t / 0.35) * Math.min(1, Math.max(0, (dur + 0.5 - t) / 0.6)) * (Math.sin(TAU * f * 1.0018 * t) + Math.sin(TAU * f * 0.9982 * t) + 0.2 * Math.sin(TAU * f * 2 * t)) * 0.5); });
  const kick = (at, g) => add(at, 0.28, g, 0, 0.02, (t) => up(t, 0.0015) * Math.exp(-t * 16) * Math.sin(TAU * (50 * t + 2.4 * (1 - Math.exp(-t * 32)))));
  const clap = (at, g) => { const n = noise(1200, 5200); add(at, 0.2, g, 0.06, 0.32, (t) => { let e = 0; for (const [o, k] of [[0, 0.5], [0.01, 0.7], [0.022, 1]]) if (t >= o) e += k * Math.exp(-(t - o) * (o === 0.022 ? 36 : 220)); return n() * e * 1.4; }); };
  const hat = (at, g, pan) => { const n = noise(6000, 12000); add(at, 0.07, g, pan, 0.05, (t) => n() * up(t, 0.004) * Math.exp(-t * 62)); };

  // ─────────────────── 장면 소리 ───────────────────
  const swish = (at, g, dur = 0.5) => { let a = 0, b = 0; add(at, dur, g, 0, 0.3, (t) => { const u = t / dur, f = 500 + 3800 * Math.sin(Math.PI * Math.min(1, u * 1.1)) ** 2; a += (1 - Math.exp(-TAU * f / RATE)) * (rnd() - a); b += (1 - Math.exp(-TAU * f * 0.35 / RATE)) * (a - b); return (a - b) * Math.sin(Math.PI * u) ** 2 * 1.6; }); };
  /** 형광펜 긋는 소리 */
  const pen = (at, g) => { const n = noise(1800, 6500); add(at, 0.36, g, -0.3, 0.12, (t) => n() * Math.sin(Math.PI * Math.min(1, t / 0.36)) ** 0.7 * (0.75 + 0.25 * Math.sin(TAU * 38 * t))); };
  const press = (at, g) => { const n = noise(900, 4200); add(at, 0.09, g, 0, 0.2, (t) => up(t, 0.0008) * (Math.exp(-t * 75) * Math.sin(TAU * 980 * t) * 0.7 + n() * Math.exp(-t * 230) * 0.6)); };
  const pop = (at, g, note = 76) => add(at, 0.16, g, 0.1, 0.3, (t) => up(t, 0.002) * Math.exp(-t * 26) * Math.sin(TAU * (hz(note) * t + 9 * (1 - Math.exp(-t * 60)) / 6)));
  const clock = (at, g, hi) => { const n = noise(2200, 8000); add(at, 0.07, g, hi ? 0.18 : -0.18, 0.25, (t) => up(t, 0.0006) * (Math.exp(-t * 130) * Math.sin(TAU * (hi ? 2700 : 2150) * t) * 0.6 + n() * Math.exp(-t * 330) * 0.55)); };
  const lock = (at, g) => { press(at, g); press(at + 0.09, g * 0.75); add(at, 0.3, g * 0.8, 0, 0.25, (t) => up(t, 0.002) * Math.exp(-t * 20) * Math.sin(TAU * 140 * t)); };
  /** 시무룩 — 두 음이 내려간다 */
  const sad = (at, g) => { for (const [o, a, b] of [[0, 67, 65], [0.24, 63, 58]]) add(at + o, 0.42, g, 0, 0.4, (t) => { const f = hz(a) * 2 ** ((b - a) / 12 * Math.min(1, t / 0.3)); return up(t, 0.015) * Math.exp(-t * 6) * (Math.sin(TAU * f * t) + 0.25 * Math.sin(TAU * 2 * f * t)); }); };
  /** 점수가 오르는 반짝임 */
  const shine = (at, g) => [77, 81, 84, 89, 93].forEach((n, i) => bell(at + i * 0.055, n, g * (0.75 + i * 0.07), (i - 2) * 0.22));

  // ─────────────────── 곡: 두 박마다 화음 하나 ───────────────────
  const F = [41, 57, 60, 64, 67], Am = [45, 55, 60, 64, 67], Dm = [38, 57, 60, 65, 69], Bb = [46, 58, 62, 65, 69], C = [48, 58, 62, 64, 67], Gm = [43, 58, 62, 65, 70], Csus = [48, 58, 60, 65, 67];
  const beats = Math.round(LENGTH / BEAT), prog = [F, Am, /*2.4*/ Bb, C, Dm, /*6.0 밤*/ Dm, Bb, /*8.4*/ Gm, Csus, /*10.8 낮*/ F, Am, Dm, /*14.4*/ Bb, C, /*16.8*/ F, Dm, /*19.2*/ Bb, C, F];
  const night = (t) => t >= AT.lock - 0.01 && t < AT.score - 0.01;
  prog.forEach((chord, i) => { const t0 = i * 2 * BEAT, dark = night(t0), end = i === prog.length - 1; if (t0 >= LENGTH) return; const [low, ...v] = chord; pad(t0 - 0.05, v, 2 * BEAT + 0.05, dark ? 0.05 : 0.034);
    if (dark) { v.forEach((n, j) => felt(t0 + j * 0.3, n, 0.5, 0.085, (j - 1.5) * 0.3)); bass(t0, low, 1.0, 0.13); return; }
    if (end) { v.concat(v[0] + 12 + 3).forEach((n, j) => felt(t0 + j * 0.045, n, 1.6, 0.12, (j - 2) * 0.2)); bass(t0, 41 - 0, 1.2, 0.18); kick(t0, 0.34); return; }
    for (const [b, len, g] of [[0, 0.42, 0.115], [0.75, 0.2, 0.07], [1.5, 0.3, 0.095]]) v.forEach((n, j) => felt(t0 + b * BEAT + j * 0.006, n, len, g, (j - 1.5) * 0.25));
    const lo = low > 44 ? low - 12 : low; bass(t0, lo, 0.42, 0.19); bass(t0 + 0.75 * BEAT, lo, 0.16, 0.12); bass(t0 + 1.5 * BEAT, lo + 7, 0.24, 0.13); });
  for (let b = 0; b < beats; b += 1) { const t = b * BEAT; if (night(t) || t >= LENGTH - 1.3) continue; const soft = t < AT.plan ? 0.6 : 1; if (b % 2 === 0) kick(t, 0.36 * soft); else { clap(t, 0.2 * soft); kick(t + 0.75 * BEAT, 0.16 * soft); } for (let e = 0; e < 4; e += 1) hat(t + e * BEAT / 4, (e === 2 ? 0.12 : e ? 0.045 : 0.075) * soft, e % 2 ? 0.35 : -0.25); }
  // 가락 — [박, 음]. 자막이 뜨는 순간은 비우고 뒤에서 답한다
  for (const [b, n] of [[1, 81], [1.5, 84], [2.5, 79], [3, 76], [5, 77], [5.5, 81], [6.5, 84], [7, 82], [8, 81], [8.75, 77], [19, 81], [19.5, 84], [20.5, 88], [21, 84], [23, 81], [25, 82], [25.5, 86], [26.5, 84], [27, 79], [29, 81], [29.5, 84], [30.5, 89], [31, 88], [33, 86], [33.5, 82], [34.5, 84], [35, 79], [36, 81], [36.5, 84], [37, 89]]) bell(b * BEAT, n, 0.1, n % 2 ? 0.28 : -0.22);

  // ─────────────────── 장면에 맞춘 소리 ───────────────────
  for (let s = 0; s < 3; s += 1) clock(0.1 + s * 0.6, 0.2, s % 2 === 0); pen(0.18, 0.2); pop(CUE.chip, 0.26, 81);
  swish(AT.plan - 0.14, 0.3); pen(AT.plan + 0.3, 0.14); pop(CUE.planUp, 0.16, 74); press(CUE.start, 0.42); pop(CUE.modes + 0.06, 0.18, 77); press(CUE.mode, 0.42);
  swish(AT.lock - 0.3, 0.26); lock(AT.lock + 0.06, 0.34); for (let s = 0; s < 4; s += 1) clock(AT.lock + 0.6 + s * 0.6 - (s === 3 ? 0 : 0), s === 3 ? 0 : 0.3, s % 2 === 0); pop(CUE.cry, 0.14, 65); sad(CUE.cry + 0.42, 0.17);
  swish(AT.score - 0.28, 0.34); pop(CUE.scoreUp, 0.2, 76); press(CUE.rate, 0.4); shine(CUE.rate + 0.05, 0.16); swish(AT.grass - 0.12, 0.22); pop(CUE.today, 0.26, 84); pop(CUE.today + 0.5, 0.12, 84); swish(AT.week - 0.12, 0.22); pop(CUE.weekUp + 0.06, 0.16, 77); swish(AT.end - 0.18, 0.28); pop(AT.end + 0.24, 0.2, 79);

  // ─────────────────── 울림과 마무리 ───────────────────
  const reverb = (x, shift) => { const y = new Float32Array(N); const combs = [1557, 1617, 1491, 1422, 1277, 1356].map((d) => ({ b: new Float32Array(Math.round((d + shift) * RATE / 44100)), i: 0, z: 0 })), alls = [225, 556, 441].map((d) => ({ b: new Float32Array(Math.round((d + shift) * RATE / 44100)), i: 0 })); for (let n = 0; n < N; n += 1) { let s = 0; for (const c of combs) { const o = c.b[c.i]; c.z = o * 0.6 + c.z * 0.4; c.b[c.i] = x[n] + c.z * 0.79; c.i = (c.i + 1) % c.b.length; s += o; } for (const a of alls) { const o = a.b[a.i]; a.b[a.i] = s + o * 0.5; a.i = (a.i + 1) % a.b.length; s = o - s; } y[n] = s; } return y; };
  const rl = reverb(wetL, 0), rrr = reverb(wetR, 23), pcm = Buffer.alloc(N * 4), fade = Math.round(0.6 * RATE), endAt = Math.round(LENGTH * RATE); let hl = 0, hr = 0; const k = 1 - Math.exp(-TAU * 28 / RATE);
  for (let n = 0; n < N; n += 1) { let l = dryL[n] + rl[n] * 0.1, r = dryR[n] + rrr[n] * 0.1; hl += k * (l - hl); hr += k * (r - hr); l -= hl; r -= hr; const f = Math.max(0, Math.min(1, (endAt - n) / fade)), g = Math.min(1, n / 48) * f * f * (3 - 2 * f); pcm.writeInt16LE(Math.round(Math.tanh(l * 1.1) * g * 32000), n * 4); pcm.writeInt16LE(Math.round(Math.tanh(r * 1.1) * g * 32000), n * 4 + 2); }
  const head = Buffer.alloc(44); head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.length, 40); fs.writeFileSync(out, Buffer.concat([head, pcm]));
}
