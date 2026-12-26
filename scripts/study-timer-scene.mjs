/**
 * study-timer-scene.mjs — 긴 공부 타이머 영상의 방과 시계판. Canvas 2D만 쓴다.
 *
 * ★ 방(room)은 LOOP초마다 정확히 되풀이된다. 움직이는 것은 모두 「한 바퀴에 몇 번」이 정수라 이어 붙여도 튀지 않는다.
 * ★ 시계판(panel)은 1초에 한 장이다. 숫자 폭이 같은 글꼴 설정이라 초가 바뀌어도 글자가 흔들리지 않는다.
 * 그림은 앱의 곰(store/promo-video/art/mate.png) 하나뿐이고 나머지는 여기서 그린다.
 */
export const SIZE = [1920, 1080], LOOP = 24, PANEL = { x: 80, y: 130, w: 990, h: 760 };
const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), ease = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); };
/** 때(0 한밤 → 1 아침)에 맞는 색. keys는 [때, 색] */
const tint = (keys, p) => { let i = 0; while (i < keys.length - 2 && p > keys[i + 1][0]) i += 1; const [[a, c], [b, d]] = [keys[i], keys[i + 1]], k = clamp((p - a) / (b - a)), [x, y] = [rgb(c), rgb(d)]; return `rgb(${x.map((v, j) => Math.round(v + (y[j] - v) * k)).join(',')})`; };

export function createScene({ createCanvas, bear, tag = '50분 공부하고 10분 쉬어요' }) {
  const [W, H] = SIZE; let seed = 20261225; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const wave = (n, t, ph = 0) => Math.sin(TAU * (n * t / LOOP + ph));
  const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const FLOOR = 868, WIN = { x: 1084, y: 92, w: 462, h: 404 }, FIRE = { x: 1652, y: 560, w: 236, h: 306 };

  // ─────────────────── 움직이지 않는 것 (때마다 한 번) ───────────────────
  /** 벽 색만 때를 따라 바뀐다. 벽돌 무늬가 때마다 달라지지 않게 난수를 늘 같은 자리에서 시작한다 */
  const WALL = [[[0, '#2B3957'], [0.45, '#343C62'], [0.7, '#575C8A'], [1, '#4C6A9E']], [[0, '#222E4B'], [0.45, '#2E3457'], [0.7, '#56517C'], [1, '#446091']], [[0, '#1D2742'], [0.45, '#292D4C'], [0.7, '#524A70'], [1, '#3D5785']]];
  function drawBase(p) {
    seed = 20261225; const base = createCanvas(W, H);
    const g = base.getContext('2d'); let q = g.createLinearGradient(0, 0, 0, FLOOR); [0, 0.55, 1].forEach((at, i) => q.addColorStop(at, tint(WALL[i], p))); g.fillStyle = q; g.fillRect(0, 0, W, FLOOR);
    q = g.createLinearGradient(0, FLOOR, 0, H); [['#7D5640', 0], ['#694632', 0.5], ['#523525', 1]].forEach(([c, s]) => q.addColorStop(s, c)); g.fillStyle = q; g.fillRect(0, FLOOR, W, H - FLOOR);
    g.fillStyle = '#A9795A'; g.fillRect(0, FLOOR, W, 10); g.fillStyle = 'rgba(30,16,10,.35)'; g.fillRect(0, FLOOR + 10, W, 5);
    g.strokeStyle = 'rgba(40,22,14,.34)'; g.lineWidth = 3; for (const y of [944, 1012]) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    for (const [x, y, h] of [[300, 883, 61], [860, 883, 61], [1500, 883, 61], [560, 944, 68], [1180, 944, 68], [1790, 944, 68], [220, 1012, 68], [930, 1012, 68], [1600, 1012, 68]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + h); g.stroke(); }
    // 깔개
    g.save(); g.translate(1395, 934); g.scale(1, 0.2); for (const [r, c] of [[322, '#8E3B3A'], [296, '#C2604F'], [262, '#A74A45'], [250, '#C97059']]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = c; g.fill(); } g.restore();
    // 창틀 바깥 그림자
    g.save(); g.shadowColor = 'rgba(6,10,22,.55)'; g.shadowBlur = 46; g.shadowOffsetY = 20; g.fillStyle = '#7A553D'; rr(g, WIN.x - 20, WIN.y - 20, WIN.w + 40, WIN.h + 40, 18); g.fill(); g.restore();
    // 벽난로
    const F = FIRE; g.save(); g.shadowColor = 'rgba(6,8,18,.5)'; g.shadowBlur = 40; g.shadowOffsetX = -12; g.fillStyle = '#6E4037'; g.fillRect(F.x - 66, F.y - 76, 400, FLOOR + 10 - (F.y - 76)); g.restore();
    for (let y = F.y - 76, i = 0; y < FLOOR + 6; y += 34, i += 1) for (let x = F.x - 66 - (i % 2 ? 38 : 0); x < W; x += 76) { const a = Math.max(x, F.x - 66), b = Math.min(x + 72, W); if (b <= a) continue; const v = rnd(); g.fillStyle = `rgb(${134 + v * 28},${76 + v * 18},${62 + v * 14})`; rr(g, a, y, b - a, 30, 4); g.fill(); }
    g.fillStyle = '#54392B'; rr(g, F.x - 92, F.y - 118, 400, 44, 8); g.fill(); g.fillStyle = '#7C5843'; rr(g, F.x - 92, F.y - 118, 400, 14, 7); g.fill();
    g.fillStyle = '#191012'; g.beginPath(); g.moveTo(F.x, FLOOR); g.lineTo(F.x, F.y + 74); g.quadraticCurveTo(F.x + F.w / 2, F.y - 34, F.x + F.w, F.y + 74); g.lineTo(F.x + F.w, FLOOR); g.closePath(); g.fill(); g.lineWidth = 9; g.strokeStyle = '#4C2B26'; g.stroke();
    // 선반 위: 화분과 액자
    g.fillStyle = '#D9C6A5'; rr(g, 1642, 364, 92, 78, 8); g.fill(); g.fillStyle = '#7FA9C9'; g.fillRect(1651, 373, 74, 60); g.fillStyle = '#F2F6FB'; g.beginPath(); g.moveTo(1651, 433); g.lineTo(1680, 396); g.lineTo(1696, 414); g.lineTo(1708, 402); g.lineTo(1725, 433); g.closePath(); g.fill();
    g.fillStyle = '#C97B5A'; g.beginPath(); g.moveTo(1776, 394); g.lineTo(1846, 394); g.lineTo(1836, 442); g.lineTo(1786, 442); g.closePath(); g.fill(); g.strokeStyle = '#5E9B72'; g.lineWidth = 9; g.lineCap = 'round'; for (const [a, b] of [[-46, -62], [-24, -86], [2, -96], [28, -84], [48, -58]]) { g.beginPath(); g.moveTo(1811, 396); g.quadraticCurveTo(1811 + a * 0.3, 396 + b * 0.7, 1811 + a, 396 + b); g.stroke(); }
    // 책 더미
    for (const [x, y, w, h, c, e] of [[1090, 818, 190, 40, '#C9574E', '#E9DCC3'], [1108, 780, 164, 38, '#3F7FC4', '#E9DCC3'], [1098, 746, 172, 34, '#46A07C', '#E9DCC3']]) { g.save(); g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = 14; g.shadowOffsetY = 7; g.fillStyle = c; rr(g, x, y + 22, w, h, 6); g.fill(); g.restore(); g.fillStyle = e; g.fillRect(x + w - 16, y + 27, 12, h - 10); g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x + 18, y + 22, 9, h); }
    // 이름
    g.textBaseline = 'alphabetic'; g.fillStyle = '#FFF4DF'; g.font = '44px PromoBlack'; g.letterSpacing = '-1.4px'; g.fillText('열공메이트', 104, 994); const w = g.measureText('열공메이트').width; g.font = '30px PromoSemi'; g.letterSpacing = '-0.4px'; g.globalAlpha = 0.82; g.fillText(tag, 104 + w + 22, 992); g.globalAlpha = 1;
    return base;
  }
  let base = drawBase(0);
  // 창밖 — 언덕과 나무
  /** 때 p(0 한밤 → 0.6 해 뜨기 → 1 아침)의 창밖. 한밤(0)은 첫 영상과 같은 그림이다 */
  const stars = Array.from({ length: 34 }, () => ({ o: 0.25 + rnd() * 0.5, x: rnd() * WIN.w, y: rnd() * 190, r: 0.8 + rnd() * 1.1 }));
  const SKY = [
    [[0, '#0C1636'], [0.3, '#142250'], [0.5, '#38508F'], [0.68, '#6C93CF'], [1, '#7DB6EA']],
    [[0, '#1D2F60'], [0.3, '#3B4584'], [0.5, '#A4789F'], [0.68, '#F2B49B'], [1, '#C4E2F6']],
    [[0, '#41588F'], [0.3, '#8A6A97'], [0.5, '#F0986F'], [0.68, '#FFD38C'], [1, '#FFF3D6']],
  ];
  function drawView(p) {
    const view = createCanvas(WIN.w, WIN.h), g = view.getContext('2d'); let q = g.createLinearGradient(0, 0, 0, WIN.h); [0, 0.55, 1].forEach((at, i) => q.addColorStop(at, tint(SKY[i], p))); g.fillStyle = q; g.fillRect(0, 0, WIN.w, WIN.h);
    const dark = 1 - ease(p / 0.46); g.fillStyle = '#FFFFFF'; for (const a of stars) { g.globalAlpha = a.o * dark; g.beginPath(); g.arc(a.x, a.y, a.r, 0, 7); g.fill(); }
    const low = 40 * ease(p / 0.5); g.globalAlpha = 1 - ease((p - 0.2) / 0.34); q = g.createRadialGradient(112, 92 + low, 10, 112, 92 + low, 130); q.addColorStop(0, 'rgba(255,243,207,.6)'); q.addColorStop(1, 'rgba(255,243,207,0)'); g.fillStyle = q; g.fillRect(0, 0, 300, 300); g.fillStyle = '#FFF3CF'; g.beginPath(); g.arc(112, 92 + low, 35, 0, 7); g.fill(); g.globalAlpha = 1;
    // 해 — 언덕 뒤에서 올라온다. 오르기 전에는 언덕 위로 빛만 번진다
    const up = ease((p - 0.5) / 0.5), sx = 306, sy = 344 - 218 * up, glow = ease((p - 0.34) / 0.3); if (glow > 0) { q = g.createRadialGradient(sx, sy, 8, sx, sy, 300); q.addColorStop(0, `rgba(255,226,150,${0.85 * glow})`); q.addColorStop(0.35, `rgba(255,176,104,${0.42 * glow * (1 - 0.6 * up)})`); q.addColorStop(1, 'rgba(255,170,110,0)'); g.fillStyle = q; g.fillRect(0, 0, WIN.w, WIN.h); g.fillStyle = tint([[0.5, '#FFB45E'], [0.75, '#FFD987'], [1, '#FFF3C4']], p); g.beginPath(); g.arc(sx, sy, 37, 0, 7); g.fill(); }
    const leaf = tint([[0, '#24425A'], [0.5, '#3B4560'], [0.7, '#4E6B66'], [1, '#3F7F68']], p), snow = tint([[0, '#EAF1FB'], [0.45, '#D8CEE4'], [0.65, '#FFE9DA'], [1, '#FFFFFF']], p);
    const hill = (x, y, a, b, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); }; hill(390, 420, 330, 128, tint([[0, '#9FB4DC'], [0.4, '#A79BC4'], [0.62, '#E8B7AE'], [1, '#D3E4F6']], p)); hill(70, 428, 300, 112, tint([[0, '#C4D3EF'], [0.4, '#C6B7D6'], [0.62, '#F6CFBF'], [1, '#E9F2FC']], p));
    const tree = (x, y, s) => { for (const [k, w, h] of [[0, 60, 54], [32, 78, 58], [66, 96, 64]]) { g.fillStyle = leaf; g.beginPath(); g.moveTo(x, y + k * s); g.lineTo(x - w * s / 2, y + (k + h) * s); g.lineTo(x + w * s / 2, y + (k + h) * s); g.closePath(); g.fill(); g.fillStyle = snow; g.beginPath(); g.moveTo(x, y + k * s); g.lineTo(x - w * s * 0.27, y + (k + h * 0.55) * s); g.quadraticCurveTo(x - w * s * 0.1, y + (k + h * 0.4) * s, x, y + (k + h * 0.6) * s); g.quadraticCurveTo(x + w * s * 0.12, y + (k + h * 0.4) * s, x + w * s * 0.27, y + (k + h * 0.55) * s); g.closePath(); g.fill(); } };
    tree(58, 236, 0.62); tree(372, 214, 0.86); tree(432, 250, 0.62); hill(250, 452, 380, 100, tint([[0, '#EEF4FD'], [0.4, '#DCD3E8'], [0.62, '#FFE6D6'], [1, '#FFFFFF']], p));
    return view;
  }
  const flakes = Array.from({ length: 84 }, () => ({ x: rnd() * WIN.w, y: rnd(), r: 1.3 + rnd() * 3.1, k: 2 + Math.floor(rnd() * 3), a: 6 + rnd() * 16, n: 1 + Math.floor(rnd() * 3), ph: rnd(), o: 0.5 + rnd() * 0.45 }));
  const sparks = Array.from({ length: 9 }, () => ({ x: rnd() * 0.7 + 0.15, k: 5 + Math.floor(rnd() * 5), ph: rnd(), n: 9 + Math.floor(rnd() * 9), r: 1.6 + rnd() * 1.8 }));
  const TONGUES = [[0.2, 62, 112, 31, 0.1], [0.36, 76, 168, 37, 0.45], [0.53, 88, 206, 29, 0.8], [0.69, 74, 158, 41, 0.25], [0.83, 58, 104, 35, 0.6]];
  const BLINKS = [2.6, 8.1, 8.45, 14.9, 20.3];

  // 곰 — 눈꺼풀 색은 그림에서 뽑는다
  const probe = createCanvas(bear.width, bear.height), pg = probe.getContext('2d', { willReadFrequently: true }); pg.drawImage(bear, 0, 0); const fur = pg.getImageData(236, 208, 1, 1).data; const FUR = `rgb(${fur[0]},${fur[1]},${fur[2]})`;
  function drawBear(g, t) {
    const w = 352, k = w / bear.width, h = bear.height * k, x = 1394, y = 938, up = 1 + 0.0045 * wave(6, t);
    g.save(); g.fillStyle = 'rgba(40,12,10,.32)'; g.beginPath(); g.ellipse(x, y - 6, 132, 15, 0, 0, 7); g.fill(); g.translate(x, y); g.scale(1 / Math.sqrt(up), up); g.translate(-w / 2, -h); g.imageSmoothingQuality = 'high'; g.drawImage(bear, 0, 0, w, h);
    const shut = Math.max(0, ...BLINKS.map((b) => { const d = Math.abs(t - b); return d < 0.13 ? 1 - Math.max(0, d - 0.06) / 0.07 : 0; }));
    if (shut > 0) for (const ex of [236, 461]) { const cx = ex * k, cy = 246 * k, r = 28 * k; g.fillStyle = FUR; g.beginPath(); g.ellipse(cx, cy - r * (1 - shut), r * 1.02, r * 1.05 * shut, 0, 0, 7); g.fill(); if (shut > 0.75) { g.strokeStyle = '#1B1614'; g.lineWidth = 7 * k; g.lineCap = 'round'; g.beginPath(); g.arc(cx, cy - 13 * k, 24 * k, 0.24 * Math.PI, 0.76 * Math.PI); g.stroke(); } }
    // 불빛이 닿는 오른쪽
    g.globalCompositeOperation = 'source-atop'; g.restore();
  }
  function drawFire(g, t) {
    const F = FIRE; g.save(); g.beginPath(); g.moveTo(F.x, FLOOR); g.lineTo(F.x, F.y + 74); g.quadraticCurveTo(F.x + F.w / 2, F.y - 34, F.x + F.w, F.y + 74); g.lineTo(F.x + F.w, FLOOR); g.closePath(); g.clip();
    const beat = 1 + 0.07 * wave(53, t) + 0.05 * wave(97, t, 0.3) + 0.04 * wave(19, t, 0.7); let q = g.createRadialGradient(F.x + F.w / 2, FLOOR - 40, 10, F.x + F.w / 2, FLOOR - 40, 230 * beat); q.addColorStop(0, 'rgba(255,146,44,.85)'); q.addColorStop(0.55, 'rgba(196,66,20,.42)'); q.addColorStop(1, 'rgba(80,20,10,0)'); g.fillStyle = q; g.fillRect(F.x, F.y - 40, F.w, 400);
    const by = FLOOR - 46; const tongue = (cx, w, h, n, ph, c, blur) => { const lean = w * (0.34 * wave(n, t, ph) + 0.16 * wave(n * 2 + 3, t, ph * 1.7)), top = by - h * (1 + 0.14 * wave(n + 14, t, ph + 0.2) + 0.08 * wave(n * 2 + 1, t, ph)); g.save(); g.shadowColor = c; g.shadowBlur = blur; g.fillStyle = c; g.beginPath(); g.moveTo(cx - w / 2, by); g.bezierCurveTo(cx - w * 0.62, by - h * 0.42, cx + lean * 0.2 - w * 0.16, by - h * 0.55, cx + lean, top); g.bezierCurveTo(cx + lean * 0.4 + w * 0.26, by - h * 0.5, cx + w * 0.64, by - h * 0.4, cx + w / 2, by); g.quadraticCurveTo(cx, by + 26, cx - w / 2, by); g.fill(); g.restore(); };
    for (const [c, s, b] of [['#E4481B', 1, 26], ['#FF8A24', 0.74, 14], ['#FFD25E', 0.47, 8], ['#FFF2C0', 0.24, 4]]) for (const [px, w, h, n, ph] of TONGUES) tongue(F.x + F.w * px, w * (0.35 + 0.65 * s), h * s, n, ph, c, b);
    for (const s of sparks) { const p = (s.k * t / LOOP + s.ph) % 1; g.globalAlpha = Math.sin(Math.PI * p) * 0.9; g.fillStyle = '#FFD98A'; g.beginPath(); g.arc(F.x + F.w * s.x + 12 * wave(s.n, t, s.ph), by - 30 - 210 * p, s.r * (1 - 0.5 * p), 0, 7); g.fill(); } g.globalAlpha = 1;
    // 장작
    for (const [x, y, w, a] of [[F.x + 118, FLOOR - 24, 206, 0.05], [F.x + 104, FLOOR - 50, 150, -0.16], [F.x + 142, FLOOR - 52, 146, 0.2]]) { g.save(); g.translate(x, y); g.rotate(a); q = g.createLinearGradient(0, -17, 0, 17); q.addColorStop(0, '#8A5637'); q.addColorStop(1, '#3A2118'); g.fillStyle = q; rr(g, -w / 2, -17, w, 34, 15); g.fill(); g.fillStyle = '#D29A67'; g.beginPath(); g.ellipse(w / 2 - 8, 0, 9, 16, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(80,40,20,.6)'; g.lineWidth = 2; g.beginPath(); g.ellipse(w / 2 - 8, 0, 4.5, 8.5, 0, 0, 7); g.stroke(); g.globalAlpha = 0.5 + 0.22 * wave(31, t, x); g.fillStyle = '#FF7A2A'; rr(g, -w / 2 + 14, 9, w - 44, 5, 3); g.fill(); g.restore(); }
    g.restore();
    q = g.createRadialGradient(F.x + F.w / 2, FLOOR - 60, 30, F.x + F.w / 2, FLOOR - 60, 700); const v = 0.3 * beat; q.addColorStop(0, `rgba(255,170,80,${v})`); q.addColorStop(0.35, `rgba(255,160,80,${v * 0.42})`); q.addColorStop(1, 'rgba(255,150,70,0)'); g.save(); g.globalCompositeOperation = 'soft-light'; g.fillStyle = q; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.24; g.fillRect(0, 0, W, H); g.restore();
  }

  let seen = null, view = null, beam = null;
  /** 창으로 든 볕. 가장자리를 흐려 벽에 자른 듯한 선이 안 생기게 한다 — 때마다 한 번만 그린다 */
  function drawBeam(p) {
    const day = ease((p - 0.42) / 0.58); if (day <= 0) return null;
    const c = createCanvas(W, H), g = c.getContext('2d'), q = g.createLinearGradient(WIN.x + WIN.w / 2, WIN.y, WIN.x - 60, H);
    [[0, 0.8], [0.45, 0.5], [1, 0.16]].forEach(([at, a]) => q.addColorStop(at, `rgba(255,216,146,${a * day})`)); g.filter = 'blur(46px)'; g.fillStyle = q;
    g.beginPath(); g.moveTo(WIN.x + 26, WIN.y + 40); g.lineTo(WIN.x + WIN.w - 26, WIN.y + 40); g.lineTo(WIN.x + WIN.w - 150, H + 60); g.lineTo(WIN.x - 430, H + 60); g.closePath(); g.fill(); return c;
  }
  /** p: 창밖의 때 (0이면 늘 한밤 — 첫 영상 그대로) */
  function room(g, t, p = 0) {
    if (seen !== p) { base = drawBase(p); view = drawView(p); beam = drawBeam(p); seen = p; }
    g.drawImage(base, 0, 0);
    const day = ease((p - 0.42) / 0.58); if (day > 0) { g.save(); g.globalCompositeOperation = 'soft-light'; g.fillStyle = `rgba(255,228,186,${0.34 * day})`; g.fillRect(0, 0, W, H); g.restore(); }
    g.save(); g.translate(WIN.x, WIN.y); g.beginPath(); g.rect(0, 0, WIN.w, WIN.h); g.clip(); g.drawImage(view, 0, 0); g.fillStyle = '#FFFFFF';
    for (const f of flakes) { const y = ((f.y + f.k * t / LOOP) % 1) * (WIN.h + 20) - 10, x = f.x + f.a * wave(f.n, t, f.ph); g.globalAlpha = f.o * (1 - ease((p - 0.2) / 0.35)); g.beginPath(); g.arc(x, y, f.r, 0, 7); g.fill(); } g.globalAlpha = 1; g.restore();
    g.strokeStyle = '#8D654A'; g.lineWidth = 18; rr(g, WIN.x - 9, WIN.y - 9, WIN.w + 18, WIN.h + 18, 10); g.stroke(); g.fillStyle = '#8D654A'; g.fillRect(WIN.x + WIN.w / 2 - 6, WIN.y, 12, WIN.h); g.fillRect(WIN.x, WIN.y + 178, WIN.w, 12);
    g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(WIN.x + WIN.w / 2 + 6, WIN.y, 4, WIN.h); g.fillRect(WIN.x, WIN.y + 190, WIN.w, 4); g.fillStyle = '#A2785A'; rr(g, WIN.x - 38, WIN.y + WIN.h + 14, WIN.w + 76, 26, 8); g.fill();
    g.fillStyle = '#F3F8FF'; g.beginPath(); g.moveTo(WIN.x, WIN.y + WIN.h); g.quadraticCurveTo(WIN.x + 90, WIN.y + WIN.h - 30, WIN.x + 190, WIN.y + WIN.h - 9); g.quadraticCurveTo(WIN.x + 340, WIN.y + WIN.h - 34, WIN.x + WIN.w, WIN.y + WIN.h - 12); g.lineTo(WIN.x + WIN.w, WIN.y + WIN.h); g.closePath(); g.fill();
    if (beam) { // 창으로 든 볕이 바닥까지 비스듬히 떨어진다
      g.save(); g.globalCompositeOperation = 'soft-light'; g.drawImage(beam, 0, 0); g.restore();
    }
    drawBear(g, t); drawFire(g, t);
  }

  // ─────────────────── 시계판 (1초에 한 장) ───────────────────
  const COLOR = { study: '#FFE066', rest: '#7FE0B0', ready: '#BFD0F5', done: '#FFE066', last: '#FFB98F' };
  function panel(g, s) {
    const { w, h } = PANEL; g.clearRect(0, 0, w, h); const color = COLOR[s.mode]; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; const x = 24;
    const say = (txt, px, font, y, c, at = x) => { g.font = `${px}px ${font}`; g.letterSpacing = `${(-px * 0.028).toFixed(2)}px`; g.fillStyle = c; g.fillText(txt, at, y); return g.measureText(txt).width; };
    g.font = '46px PromoBlack'; g.letterSpacing = '-1.2px'; const cw = g.measureText(s.chip).width + 66; g.fillStyle = color; rr(g, x, 40, cw, 82, 41); g.fill(); g.fillStyle = '#1C2743'; g.fillText(s.chip, x + 33, 97); if (s.side) say(s.side, 38, 'PromoBold', 95, '#C6D2EC', x + cw + 26);
    g.save(); g.shadowColor = 'rgba(4,8,20,.42)'; g.shadowBlur = 34; g.shadowOffsetY = 12; g.fillStyle = '#FBF6EA';
    if (s.big) { let px = 214; g.font = `${px}px PromoBlack`; g.letterSpacing = '-9px'; const over = g.measureText(s.big).width / (w - 60); if (over > 1) { px = Math.floor(px / over); g.font = `${px}px PromoBlack`; } g.fillText(s.big, x - 6, 372); }
    else { // 숫자 폭을 같게 — 자리마다 가운데에 놓는다
      const mm = String(Math.floor(s.left / 60)).padStart(2, '0'), ss = String(s.left % 60).padStart(2, '0'); g.font = '322px PromoBlack'; g.letterSpacing = '0px'; g.textAlign = 'center'; const cell = 209, colon = 94; let at = x - 8; for (const ch of [...mm, ':', ...ss]) { const cwid = ch === ':' ? colon : cell; g.fillText(ch, at + cwid / 2, ch === ':' ? 392 : 412); at += cwid; }
    } g.restore(); g.textAlign = 'left';
    if (s.big) { if (s.line) say(s.line, 46, 'PromoBold', 470, '#E8EDF8'); if (s.line2) say(s.line2, 36, 'PromoSemi', 534, '#C6D2EC'); }
    else { g.fillStyle = 'rgba(255,255,255,.15)'; rr(g, x, 482, 900, 20, 10); g.fill(); const k = clamp(1 - s.left / s.total); if (k > 0) { g.save(); rr(g, x, 482, 900, 20, 10); g.clip(); g.fillStyle = color; rr(g, x, 482, Math.max(20, 900 * k), 20, 10); g.fill(); g.restore(); } if (s.line) say(s.line, 44, 'PromoBold', 582, '#EDF1FA'); }
    const y = s.big ? 604 : 640; for (let i = 0; i < s.sets; i += 1) { const sx = x + i * 152; g.fillStyle = 'rgba(255,255,255,.17)'; rr(g, sx, y, 136, 16, 8); g.fill(); const p = clamp(s.done - i); if (p > 0) { g.save(); rr(g, sx, y, 136, 16, 8); g.clip(); g.fillStyle = s.bar ?? '#8DB4FF'; g.fillRect(sx, y, 136 * p, 16); g.restore(); } }
    if (s.count) say(s.count, 36, 'PromoBold', y + 21, '#C6D2EC', s.sets ? x + s.sets * 152 + 14 : x);
  }
  /** 썸네일 — 작은 화면에서도 읽히게 두 줄만 크게 */
  function thumb(g, s) {
    g.save(); const dim = g.createLinearGradient(0, 0, 1180, 0); dim.addColorStop(0, 'rgba(12,18,38,.42)'); dim.addColorStop(0.72, 'rgba(12,18,38,.34)'); dim.addColorStop(1, 'rgba(12,18,38,0)'); g.fillStyle = dim; g.fillRect(0, 0, 1180, H); g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.shadowColor = 'rgba(4,8,20,.5)'; g.shadowBlur = 40; g.shadowOffsetY = 14;
    const line = (txt, y, px, c) => { g.font = `${px}px PromoBlack`; g.letterSpacing = `${(-px * 0.045).toFixed(1)}px`; g.fillStyle = c; g.fillText(txt, 76, y); }; line(s.a, 420, 236, '#FBF6EA'); line(s.b, 676, 236, '#FFE066');
    g.shadowColor = 'transparent'; g.font = '66px PromoBlack'; g.letterSpacing = '-2px'; const w = g.measureText(s.c).width + 84; g.fillStyle = '#FBF6EA'; rr(g, 84, 92, w, 112, 56); g.fill(); g.fillStyle = '#1C2743'; g.fillText(s.c, 126, 171); g.restore();
    g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 24; g.font = '64px PromoBlack'; g.letterSpacing = '-2px'; g.fillStyle = '#FFF4DF'; g.fillText(s.d, 84, 812); g.restore();
  }
  /** 쉬는 시간의 말풍선 — 방 위에 얹는다(시계판과 따로) */
  function bubble(g, text) { g.save(); g.font = '34px PromoBold'; g.letterSpacing = '-0.9px'; const tw = g.measureText(text).width, w = tw + 56, x = 1288 - w, y = 520; g.shadowColor = 'rgba(8,10,22,.4)'; g.shadowBlur = 22; g.shadowOffsetY = 8; g.fillStyle = '#FFFDF6'; g.beginPath(); g.roundRect(x, y, w, 74, 26); g.fill(); g.beginPath(); g.moveTo(1240, y + 62); g.lineTo(1300, y + 96); g.lineTo(1276, y + 50); g.closePath(); g.fill(); g.shadowColor = 'transparent'; g.fillStyle = '#24304E'; g.textBaseline = 'alphabetic'; g.fillText(text, x + 28, y + 49); g.restore(); }
  return { room, panel, bubble, thumb };
}
