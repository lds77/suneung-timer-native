/**
 * promo-video-stage.mjs — 열공메이트 홍보 영상의 그리는 도구. 시간 t(초)를 받아 그 순간의 그림을 그린다.
 *
 * ★ 저절로 흐르는 움직임이 없다. 같은 t는 늘 같은 그림이라 아무 순간이나 따로 뽑아 볼 수 있다.
 * ★ 앱 화면은 실제 캡처를 자르고 확대할 뿐 고치지 않는다. 얹는 것은 폰 테두리, 들어 올린 조각의 그림자, 누른 표시뿐이다.
 * Canvas 2D만 쓴다. 화면 자리는 모두 「너비 1080 캡처」 기준으로 적는다(720짜리 그림도 같은 숫자를 쓴다).
 */
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, k) => a + (b - a) * k;
export const out3 = (x) => 1 - (1 - clamp(x)) ** 3;
export const out5 = (x) => 1 - (1 - clamp(x)) ** 5;
export const io3 = (x) => { x = clamp(x); return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2; };
/** 살짝 넘쳤다 돌아오는 움직임. s가 클수록 많이 넘친다 */
export const back = (x, s = 1.2) => { x = clamp(x); return 1 + (s + 1) * (x - 1) ** 3 + s * (x - 1) ** 2; };
/** at부터 dur초 동안 0→1 */
export const ease = (t, at, dur, f = out3) => f((t - at) / dur);

export const TONE = {
  day: { ink: '#14284B', sub: '#4B618A', onMark: '#14284B', mark: '#FFE15A', shadow: 'rgba(38,66,120,.30)', edge: '#1B2A47', rim: '#5D739C', dim: [228, 237, 250, 0.76] },
  night: { ink: '#FFFFFF', sub: '#AFC0E2', onMark: '#14284B', mark: '#FFE15A', shadow: 'rgba(0,0,0,.55)', edge: '#2A3856', rim: '#7387B4', dim: [9, 15, 28, 0.66] },
};

export function createKit({ createCanvas, images, size: [W, H] }) {
  const wide = W > H; const problems = [];
  const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); };

  // ─────────────────── 바탕: 플래너 종이(낮)와 스탠드 켠 책상(밤) ───────────────────
  function paper(name) {
    const c = createCanvas(W, H), g = c.getContext('2d');
    if (name === 'day') {
      const q = g.createLinearGradient(0, 0, W * 0.5, H); q.addColorStop(0, '#F6F9FE'); q.addColorStop(0.55, '#E9F0FB'); q.addColorStop(1, '#D7E4F8'); g.fillStyle = q; g.fillRect(0, 0, W, H);
      const glow = (x, y, r, col) => { const p = g.createRadialGradient(x, y, 0, x, y, r); p.addColorStop(0, col); p.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); g.fillStyle = p; g.fillRect(0, 0, W, H); };
      glow(W * 0.94, H * 0.08, Math.max(W, H) * 0.46, 'rgba(255,205,190,.34)'); glow(W * 0.08, H * 0.95, Math.max(W, H) * 0.5, 'rgba(120,165,235,.26)');
      const step = 60; g.strokeStyle = 'rgba(44,95,158,.075)'; g.lineWidth = 1.5; g.beginPath(); for (let x = (W / 2) % step; x < W; x += step) { g.moveTo(x, 0); g.lineTo(x, H); } for (let y = (H / 2) % step; y < H; y += step) { g.moveTo(0, y); g.lineTo(W, y); } g.stroke();
    } else {
      g.fillStyle = '#0D1424'; g.fillRect(0, 0, W, H); const [x, y] = wide ? [W * 0.72, H * 0.3] : [W * 0.5, H * 0.5], r = Math.max(W, H) * (wide ? 0.55 : 0.52);
      const p = g.createRadialGradient(x, y, 0, x, y, r); [['rgba(255,206,130,.30)', 0], ['rgba(120,130,190,.16)', 0.45], ['rgba(13,20,36,0)', 1]].forEach(([v, k]) => p.addColorStop(k, v)); g.fillStyle = p; g.fillRect(0, 0, W, H);
    }
    // 색 띠가 지지 않게 아주 고운 결을 섞는다
    const n = createCanvas(256, 256), m = n.getContext('2d'), d = m.createImageData(256, 256); let s = 11; for (let i = 0; i < d.data.length; i += 4) { s = (s * 1103515245 + 12345) % 2147483648; const v = s / 1073741824 - 1; d.data[i] = d.data[i + 1] = d.data[i + 2] = v > 0 ? 255 : 0; d.data[i + 3] = Math.abs(v) * 6; }
    m.putImageData(d, 0, 0); g.fillStyle = g.createPattern(n, 'repeat'); g.fillRect(0, 0, W, H); return c;
  }
  const papers = { day: paper('day'), night: paper('night') };

  // ─────────────────── 글 ───────────────────
  const probe = createCanvas(8, 8).getContext('2d'); const FONT = { 900: 'PromoBlack', 700: 'PromoBold', 600: 'PromoSemi' };
  const split = (s) => s.split(/(\{[^}]+\})/).filter(Boolean).map((p) => (p[0] === '{' ? { s: p.slice(1, -1), mark: true } : { s: p }));
  const set = (g, w, px, tight) => { g.font = `${px}px ${FONT[w]}`; g.letterSpacing = `${(px * tight).toFixed(2)}px`; };
  const wid = (s, w, px, tight) => { set(probe, w, px, tight); return probe.measureText(s).width; };
  const lineW = (parts, w, px, tight) => parts.reduce((a, p) => a + wid(p.s, w, px, tight), 0) - px * tight;
  function fit(lines, w, px, tight, max, what) { const need = Math.max(...lines.map((l) => lineW(l, w, px, tight))); if (need <= max) return px; const k = max / need; if (k < 0.72) problems.push(`${what}: 글이 길다 (${Math.round(k * 100)}%)`); return Math.floor(px * k); }
  /** 형광펜. 왼쪽에서 오른쪽으로 k만큼 그어진다 */
  function pen(g, x, y, w, h, k, col) { if (k <= 0) return; g.save(); g.beginPath(); g.rect(x - 40, y - 40, (w + 80) * k, h + 80); g.clip(); g.fillStyle = col; g.beginPath(); g.moveTo(x + 5, y + h * 0.05); g.quadraticCurveTo(x + w * 0.5, y - h * 0.035, x + w - 4, y + h * 0.02); g.quadraticCurveTo(x + w + h * 0.07, y + h * 0.5, x + w - 7, y + h * 0.97); g.quadraticCurveTo(x + w * 0.5, y + h * 1.05, x + 2, y + h); g.quadraticCurveTo(x - h * 0.06, y + h * 0.5, x + 5, y + h * 0.05); g.fill(); g.restore(); }
  /** 자막 한 벌. {중괄호}에는 형광펜이 그어진다. instant면 0초부터 다 떠 있다 */
  function caption({ words, at, to, x, y, w: max, size, sub: subPx = 0, align = 'left', instant = false, penAt = 0.28, oneLine = false, key = '' }) {
    const lines = (oneLine ? [words.title.join(' ')] : words.title).map(split), T = -0.04, big = fit(lines, 900, size, T, max, key), gap = big * 1.24; const sub = words.sub && subPx ? [split(words.sub)] : null, small = sub ? fit(sub, 700, subPx, -0.02, max, key + ' 작은 글') : 0;
    return (g, t, tone) => {
      if (t < at - 1e-4 || t >= to) return; const bye = out3((t - (to - 0.22)) / 0.22); let order = 0;
      const row = (i, draw) => { const k = instant ? 1 : out5((t - at - 0.03 - i * 0.09) / 0.55); if (k <= 0) return; g.save(); g.globalAlpha *= clamp(k * 1.6) * (1 - bye); g.translate(0, mix(big * 0.55, 0, k) - bye * 26); draw(k); g.restore(); };
      lines.forEach((l, i) => row(i, () => {
        const full = lineW(l, 900, big, T); let cx = align === 'center' ? x - full / 2 : x; const base = y + big * 0.86 + gap * i;
        for (const p of l) { const w = wid(p.s, 900, big, T); set(g, 900, big, T); g.textBaseline = 'alphabetic'; g.textAlign = 'left';
          if (p.mark) { const k = io3((t - at - penAt - order * 0.16) / 0.42); order += 1; const px = big * 0.1, bx = cx - px, bw = w - big * T * -1 + px * 2, by = base - big * 0.83, bh = big * 1.08; pen(g, bx, by, bw, bh, k, tone.mark); g.fillStyle = tone.ink; g.fillText(p.s, cx, base); if (tone.ink !== tone.onMark && k > 0) { g.save(); g.beginPath(); g.rect(bx - 40, by - 40, (bw + 80) * k, bh + 80); g.clip(); g.fillStyle = tone.onMark; g.fillText(p.s, cx, base); g.restore(); } } else { g.fillStyle = tone.ink; g.fillText(p.s, cx, base); }
          cx += w; }
      }));
      if (sub) row(lines.length, () => { const full = lineW(sub[0], 700, small, -0.02); set(g, 700, small, -0.02); g.textAlign = 'left'; g.fillStyle = tone.sub; g.fillText(sub[0].map((p) => p.s).join(''), align === 'center' ? x - full / 2 : x + 2, y + gap * lines.length + small * 1.1); });
    };
  }
  const text = (g, s, x, y, w, px, tight, col, align = 'left') => { set(g, w, px, tight); g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = col; g.fillText(s, align === 'center' ? x - (wid(s, w, px, tight) - px * tight) / 2 : x, y); };

  // ─────────────────── 앱 화면 ───────────────────
  /** 이름으로 그 순간의 그림을 고른다. 녹화는 t에 맞는 장을 고른다 */
  const shot = (name, t = 0) => { const s = images[name]; if (!s) { problems.push(`화면 없음: ${name}`); return null; } if (!s.frames) return s; return { ...s, img: s.frames[clamp(Math.floor((t - (s.at ?? 0)) * s.fps), 0, s.frames.length - 1)] }; };
  /** 캡처의 한 조각(1080 기준)을 그린다 */
  function crop(g, s, [x, y, w, h], dx, dy, dw, dh) { const k = s.img.width / 1080, oy = s.top ?? 0; const sy = (y + oy) * k; if (sy < -1 || (y + oy + h) * k > s.img.height + 2 || x < -1 || x + w > 1081) problems.push(`캡처 밖을 자름: ${s.name} ${[x, y, w, h].map(Math.round)}`); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(s.img, x * k, sy, w * k, h * k, dx, dy, dw, dh); }

  /** 폰. x는 가운데, y는 화면 위쪽, w는 화면 너비. draw(g)는 너비 1080 좌표로 그린다. 돌려주는 at()은 캡처 자리 → 영상 자리 */
  const TALL = 2196, HEAD = 56;   // HEAD: 상태 표시줄을 잘라 낸 캡처 위에 두는 빈 칸
  function phone(g, { x, y, w, rot = 0, tone, bg = '#F5F6FA', alpha = 1, h = TALL }, draw) {
    const s = w / 1080, ph = (h + HEAD) * s, b = w * 0.026, R = w * 0.115; g.save(); g.globalAlpha *= alpha; g.translate(x, y + ph / 2); g.rotate(rot); g.translate(-w / 2, -ph / 2);
    g.save(); g.shadowColor = tone.shadow; g.shadowBlur = w * 0.16; g.shadowOffsetY = w * 0.07; g.fillStyle = tone.edge; rr(g, -b, -b, w + 2 * b, ph + 2 * b, R + b); g.fill(); g.restore();
    const e = g.createLinearGradient(-b, 0, w + b, 0); [[0, tone.rim], [0.05, tone.edge], [0.95, tone.edge], [1, tone.rim]].forEach(([k, v]) => e.addColorStop(k, v)); g.fillStyle = e; rr(g, -b, -b, w + 2 * b, ph + 2 * b, R + b); g.fill(); g.fillStyle = '#0A101D'; rr(g, -b * 0.55, -b * 0.55, w + 1.1 * b, ph + 1.1 * b, R + b * 0.5); g.fill();
    g.save(); rr(g, 0, 0, w, ph, R); g.clip(); g.fillStyle = bg; g.fillRect(0, 0, w, ph); g.scale(s, s); g.translate(0, HEAD); draw(g); g.restore(); g.restore();
  }
  const project = ({ x, y, w }, [rx, ry, rw, rh]) => { const s = w / 1080; return [x - w / 2 + rx * s, y + (ry + HEAD) * s, rw * s, rh * s]; };

  /** 화면의 한 조각을 폰에서 떼어 크게 들어 올린다. from·to는 [x, y, w, h] 영상 자리 */
  function lift(g, k, from, to, tone, radius, draw, { tilt = 0 } = {}) {
    if (k <= 0) return; const q = from.map((v, i) => mix(v, to[i], k)), s = q[2] / to[2], r = radius * s; g.save(); g.translate(q[0] + q[2] / 2, q[1] + q[3] / 2); g.rotate(tilt * clamp(k)); g.translate(-q[2] / 2, -q[3] / 2); g.globalAlpha *= clamp(k * 5);
    const z = clamp(k); g.save(); g.shadowColor = tone.shadow; g.shadowBlur = 70 * z; g.shadowOffsetY = 30 * z; g.fillStyle = '#fff'; rr(g, 0, 0, q[2], q[3], r); g.fill(); g.restore();
    g.save(); rr(g, 0, 0, q[2], q[3], r); g.clip(); draw(g, q[2], q[3]); g.restore(); g.restore();
  }
  /** 누른 표시. 앞뒤 화면이 모두 있을 때만 쓴다 */
  function tap(g, t, at, x, y, D) {
    const q = t - at; if (q < -0.45 || q > 0.6) return; const seen = q < 0 ? out3((q + 0.45) / 0.25) : 1 - clamp((q - 0.05) / 0.25), d = D * (q < 0 ? mix(1.55, 0.86, io3((q + 0.45) / 0.45)) : mix(0.86, 1.12, clamp(q / 0.3)));
    if (seen > 0) { g.save(); g.globalAlpha *= seen; g.shadowColor = 'rgba(10,20,45,.35)'; g.shadowBlur = D * 0.5; g.shadowOffsetY = D * 0.1; g.fillStyle = 'rgba(255,255,255,.62)'; g.beginPath(); g.arc(x, y, d, 0, 7); g.fill(); g.shadowColor = 'transparent'; g.lineWidth = D * 0.13; g.strokeStyle = 'rgba(20,40,75,.85)'; g.stroke(); g.restore(); }
    const v = clamp(q / 0.6); if (q >= 0 && v < 1) { g.save(); g.globalAlpha *= (1 - v) * 0.85; g.lineWidth = D * 0.16 * (1 - v * 0.6); g.strokeStyle = '#FFD21F'; g.beginPath(); g.arc(x, y, D * mix(0.9, 3, out3(v)), 0, 7); g.stroke(); g.restore(); }
  }
  /** 동그랗게 번지며 다음 장면으로 */
  const wipe = (g, k, [x, y]) => { if (k >= 1) return; const far = Math.hypot(Math.max(x, W - x), Math.max(y, H - y)); g.beginPath(); g.arc(x, y, Math.max(0.01, far * k), 0, 7); g.clip(); };
  /** 톡 터지는 종이 조각 */
  function burst(g, t, at, x, y, R, n = 14) { const q = (t - at) / 0.9; if (q <= 0 || q >= 1) return; const cols = ['#FFE15A', '#FF6B9D', '#4A90D9', '#5CB85C', '#F5A623']; for (let i = 0; i < n; i += 1) { const a = (i / n) * Math.PI * 2 + (i % 3) * 0.21, far = R * (0.72 + ((i * 37) % 10) / 22) * out3(q * 1.25), px = x + Math.cos(a) * far * 1.25, py = y + Math.sin(a) * far + 60 * q * q; g.save(); g.globalAlpha *= 1 - q ** 3; g.translate(px, py); g.rotate(a + q * 3); g.fillStyle = cols[i % 5]; const s = R * 0.075 * (1 - q * 0.35); rr(g, -s, -s * 0.45, s * 2, s * 0.9, s * 0.4); g.fill(); g.restore(); } }

  return { W, H, wide, problems, papers, rr, caption, text, wid, fit, split, shot, crop, phone, project, lift, tap, wipe, burst, HEAD, TALL };
}
