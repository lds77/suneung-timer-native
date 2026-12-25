/**
 * study-timer-sound.mjs — 긴 공부 타이머 영상의 소리. 바깥 음원 없이 파형을 계산해 만든다.
 *
 * ambience(초): 난로의 장작 소리와 창밖의 바람. 끝과 처음이 이어져 되풀이해도 튀지 않는다.
 * chime(종류): 공부 시작(study) · 쉬는 시간(rest) · 완주(done). 놀라지 않게 부드러운 두세 음이다.
 */
import fs from 'node:fs';
const RATE = 48000, TAU = Math.PI * 2;
const wav = (file, L, R) => { const n = L.length, b = Buffer.alloc(44 + n * 4); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40); for (let i = 0; i < n; i += 1) { b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4); b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4); } fs.writeFileSync(file, b); };
// ★ 32비트 정수 셈만 쓴다. 큰 수를 곱하는 흔한 식은 소수점 정밀도를 넘어 짧게 맴돌고, 그러면 잡음이 웅웅거린다(스펙트럼 그림에 세로줄이 되풀이된다)
const random = (a) => () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const dB = (x) => 10 ** (x / 20);

export function ambience(file, seconds) {
  const N = Math.round(seconds * RATE), X = RATE * 4, L = new Float32Array(N + X), R = new Float32Array(N + X), rnd = random(77120251), white = () => rnd() * 2 - 1;
  // 천천히 바뀌는 세기 — 몇 초에 한 번 새 값으로 흘러간다
  const drift = (every, lo, hi) => { let a = lo + rnd() * (hi - lo), b = lo + rnd() * (hi - lo), n = 0, len = every * RATE; return () => { if (n >= len) { a = b; b = lo + rnd() * (hi - lo); n = 0; len = every * RATE * (0.6 + rnd() * 0.8); } const k = n / len; n += 1; return a + (b - a) * k * k * (3 - 2 * k); }; };
  // 이어지는 소리 넷을 따로 만들어 크기를 dB로 맞춰 얹는다: 불의 낮은 울림 · 너울거리는 불길 · 숯이 삭는 얇은 소리 · 창밖 바람
  const M = N + X, low = (hz) => { let y = 0; const k = 1 - Math.exp(-TAU * hz / RATE); return (x) => { y += k * (x - y); return y; }; }; const lay = (out, level, make) => { const buf = new Float32Array(M); let p = 0; for (let i = 0; i < M; i += 1) { buf[i] = make(); p += buf[i] * buf[i]; } const g = dB(level) / Math.sqrt(p / M); for (let i = 0; i < M; i += 1) out[i] += buf[i] * g; };
  for (const out of [L, R]) {
    { const l1 = low(120), l2 = low(120), l3 = low(34), roar = drift(1.6, 0.55, 1); lay(out, -35, () => { const v = l2(l1(white())); return (v - l3(v)) * roar(); }); }
    { const h1 = low(520), h2 = low(520), h3 = low(190), flick = drift(0.13, 0.25, 1), slow = drift(2.3, 0.5, 1); lay(out, -45, () => { const v = h2(h1(white())); return (v - h3(v)) * flick() * slow(); }); }
    { const s1 = low(7000), s2 = low(2600), hiss = drift(2.7, 0.35, 1); lay(out, -55, () => { const v = s1(white()); return (v - s2(v)) * hiss(); }); }
    { const w1 = low(430), w2 = low(430), w3 = low(210), wind = drift(8, 0.03, 1); lay(out, -46, () => { const v = w2(w1(white())); const k = wind(); return (v - w3(v)) * k * k; }); }
  }
  // 타닥타닥 — 작은 것은 자주, 큰 것은 드물게. 몰려서 오기도 한다
  const crack = (at, amp, freq, decay, pan, tail) => { const s0 = Math.floor(at * RATE), n = Math.floor(decay * 7 * RATE), l = Math.cos((pan + 1) * Math.PI / 4) * amp, r = Math.sin((pan + 1) * Math.PI / 4) * amp; let y1 = 0, y2 = 0, high = 1e-9; const q = 0.9 + rnd() * 0.075, c = 2 * q * Math.cos(TAU * freq / RATE), d = q * q, one = new Float32Array(n); for (let i = 0; i < n; i += 1) { const e = Math.exp(-i / (decay * RATE)), y = white() * e * (i < 24 ? i / 24 : 1) + c * y1 - d * y2; y2 = y1; y1 = y; one[i] = y * e; high = Math.max(high, Math.abs(one[i])); } for (let i = 0; i < n; i += 1) { const v = one[i] / high; const j = (s0 + i) % (N); L[j] += v * l; R[j] += v * r; if (tail) { const j2 = (s0 + i + 620) % N, j3 = (s0 + i + 1130) % N; L[j2] += v * r * 0.16; R[j2] += v * l * 0.16; L[j3] += v * l * 0.09; R[j3] += v * r * 0.09; } } };
  const step = 0.02; let t = 0, level = 0.5, goal = 0.5, hold = 0; while (t < seconds) { if (hold <= 0) { goal = rnd() ** 1.6; hold = 0.5 + rnd() * 3.2; } hold -= step; level += (goal - level) * 0.045; const p = rnd(); if (p < step * (1.6 + 13 * level)) crack(t + rnd() * step, dB(-31 + 9 * (rnd() + rnd() + rnd() - 1.5) + 4 * level), 1300 + rnd() * 5200, 0.0009 + rnd() * 0.0032, rnd() * 1.3 - 0.65, false); if (rnd() < step * 0.62) crack(t, dB(-25 + rnd() * 6), 900 + rnd() * 3400, 0.0022 + rnd() * 0.005, rnd() * 1.1 - 0.55, true); if (rnd() < step * 0.13) { crack(t, dB(-20 + rnd() * 4), 420 + rnd() * 900, 0.006 + rnd() * 0.009, rnd() * 0.8 - 0.4, true); for (let k = 0; k < 4; k += 1) crack(t + 0.02 + rnd() * 0.16, dB(-30 + rnd() * 7), 1800 + rnd() * 4200, 0.001 + rnd() * 0.002, rnd() * 1.2 - 0.6, false); } t += step; }
  // 끝의 4초를 처음에 겹쳐 이음매를 없앤다 (이어지는 소리만 — 타닥 소리는 이미 둥글게 돌았다)
  const l = L.slice(0, N), r = R.slice(0, N); for (let i = 0; i < X; i += 1) { const k = i / X, a = Math.sin(k * Math.PI / 2), z = Math.cos(k * Math.PI / 2); l[i] = L[i] * a + L[N + i] * z; r[i] = R[i] * a + R[N + i] * z; }
  let top = 0; for (let i = 0; i < N; i += 1) top = Math.max(top, Math.abs(l[i]), Math.abs(r[i])); const g = Math.min(1.4, 0.2 / top); for (let i = 0; i < N; i += 1) { l[i] *= g; r[i] *= g; } wav(file, l, r); return { top, g };
}

export function chime(kind, file) {
  const NOTES = { study: [[0, 72], [0.42, 79], [1.7, 72], [2.12, 79]], rest: [[0, 79], [0.4, 76], [0.8, 72], [2.3, 79], [2.7, 76], [3.1, 72]], done: [[0, 67], [0.28, 72], [0.56, 76], [0.84, 79], [1.2, 84]] }[kind]; const N = Math.round(RATE * (NOTES.at(-1)[0] + 3.4)), L = new Float32Array(N), R = new Float32Array(N);
  for (const [at, note] of NOTES) { const f = 440 * 2 ** ((note - 69) / 12), s = Math.round(at * RATE); for (let i = 0; s + i < N; i += 1) { const t = i / RATE, on = Math.min(1, t / 0.006), v = on * (Math.exp(-t * 2.1) * Math.sin(TAU * f * t) + 0.32 * Math.exp(-t * 4.6) * Math.sin(TAU * f * 2.756 * t) * 0.6 + 0.16 * Math.exp(-t * 9) * Math.sin(TAU * f * 5.404 * t) + 0.2 * Math.exp(-t * 2.6) * Math.sin(TAU * f * 2 * t)) * 0.11; L[s + i] += v; R[s + i] += v * 0.94; const e = s + i + 1490; if (e < N) { R[e] += v * 0.13; L[e] += v * 0.09; } } }
  for (let i = 0; i < RATE * 0.5; i += 1) { const k = i / (RATE * 0.5); L[N - 1 - i] *= k; R[N - 1 - i] *= k; } wav(file, L, R);
}
