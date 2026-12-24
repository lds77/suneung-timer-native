/**
 * promo-video-story.mjs — 이야기. 어느 화면이 언제 어디에 놓이는지.
 *
 * 100 BPM, 한 박 0.6초. 장면은 박에 맞춰 바뀐다.
 *   여는 장면 → 계획에서 시작 → 잠금 → 딴짓하면 → 점수 → 잔디 → 주간 계획 → 이름
 * 화면 자리는 너비 1080 캡처 기준이고 shots/<판>.json의 rects에 적는다. 판마다 줄 자리가 다르기 때문이다.
 */
import { TONE, clamp, mix, out3, out5, io3, back, ease } from './promo-video-stage.mjs';

export const BEAT = 0.6, LENGTH = 22.8;
export const AT = { hook: 0, plan: 2.4, lock: 6.0, away: 8.4, score: 10.8, grass: 14.4, week: 16.8, end: 19.2 };
/** 누르는 때와 화면이 바뀌는 때. 소리도 이 표를 본다 */
export const CUE = { chip: 0.72, planUp: 2.72, start: 3.96, modes: 4.14, mode: 5.52, lockUp: 6.12, cry: 8.62, sheet: 10.92, scoreUp: 11.5, rate: 12.66, today: 15.24, weekUp: 16.98, end: 19.2 };

export function createStory(kit, { words, rects: R, art, format }) {
  const { W, H, wide } = kit; const pick = (a, b) => (wide ? a : b); const cap = (key, at, to, o = {}) => kit.caption({ key, words: words[key], at, to, ...L.cap, ...o });
  const L = {
    cap: pick({ x: 126, y: 392, w: 660, size: 124, sub: 46 }, { x: 540, y: 228, w: 960, size: 122, sub: 50, align: 'center' }),
    home: pick({ x: 1330, y: 74, w: 440 }, { x: 540, y: 640, w: 700 }),
  };
  const hookPose = pick({ x: 1420, y: 96, w: 610, rot: 0.045 }, { x: 540, y: 716, w: 800, rot: 0 });
  const pose = (a, b, k) => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), w: mix(a.w, b.w, k), rot: mix(a.rot ?? 0, b.rot ?? 0, k) });
  const full = (g, name, t, dx = 0) => { const s = kit.shot(name, t); if (s) kit.crop(g, s, [0, 0, 1080, Math.min(kit.TALL, s.img.height * 1080 / s.img.width - (s.top ?? 0))], dx, 0, 1080, Math.min(kit.TALL, s.img.height * 1080 / s.img.width - (s.top ?? 0))); };
  const piece = (name, rect, t) => (g, w, h) => { const s = kit.shot(name, t); if (s) kit.crop(g, s, rect, 0, 0, w, h); };
  const target = (rect, x, y, w) => [x, y, w, w * rect[3] / rect[2]];
  const inLift = (q, rect, [px, py]) => [q[0] + (px - rect[0]) * q[2] / rect[2], q[1] + (py - rect[1]) * q[3] / rect[3]];
  const veil = (g, tone, k) => { const [r, gg, b, a] = tone.dim; g.fillStyle = `rgba(${r},${gg},${b},${a * clamp(k)})`; g.fillRect(0, -kit.HEAD, 1080, kit.TALL + kit.HEAD); };
  const mate = (g, x, y, h, k, rot = 0) => { if (k <= 0) return; const w = h * art.mate.width / art.mate.height; g.save(); g.translate(x, y); g.rotate(rot); g.scale(mix(0.7, 1, k), mix(0.7, 1, k)); g.globalAlpha *= clamp(k * 3); g.shadowColor = 'rgba(38,66,120,.28)'; g.shadowBlur = 40; g.shadowOffsetY = 16; g.imageSmoothingQuality = 'high'; g.drawImage(art.mate, -w / 2, -h, w, h); g.restore(); };

  // ─────────────────── 자막 ───────────────────
  const C = {
    hook: kit.caption({ key: 'hook', words: words[pick('hookWide', 'hookTall')], at: 0, to: AT.plan + 0.06, instant: true, penAt: 0.16, ...pick({ x: 126, y: 322, w: 900, size: 142, sub: 50 }, { x: 540, y: 226, w: 980, size: 122, sub: 54, align: 'center' }) }),
    plan: cap('plan', AT.plan, AT.lock), lock: cap('lock', AT.lock, AT.away), away: cap('away', AT.away, AT.score), score: cap('score', AT.score, CUE.rate + 0.1), rated: cap('rated', CUE.rate + 0.1, AT.grass, { penAt: 0.12 }), grass: cap('grass', AT.grass, AT.week), week: cap('week', AT.week, AT.end),
  };

  // ─────────────────── 여는 장면 → 계획 ───────────────────
  function sceneDay(g, t) {
    const tone = TONE.day; g.drawImage(kit.papers.day, 0, 0); const go = io3((t - AT.plan + 0.12) / 0.62), p = pose({ ...hookPose, y: hookPose.y - 22 * clamp(t / 2.4) }, L.home, go);
    const chosen = t >= CUE.modes, up = back(ease(t, CUE.planUp, 0.62, (x) => x), 0.9) * (1 - io3((t - CUE.start - 0.06) / 0.3)), up2 = back(ease(t, CUE.modes + 0.08, 0.55, (x) => x), 0.9);
    kit.phone(g, { ...p, tone }, (q) => { const k = io3((t - AT.plan + 0.1) / 0.55); if (k < 1) full(q, 'run', t, -1080 * k); if (k > 0) full(q, chosen ? 'modes' : 'plan', t, 1080 * (1 - k)); veil(q, tone, Math.max(up, up2)); });
    const chip = R.chip[pick('wide', 'tall')], ck = back(ease(t, CUE.chip, 0.6, (x) => x), 1.6) * (1 - io3((t - AT.plan + 0.16) / 0.34));   // 여는 장면의 조각
    if (ck > 0) { const to = target(chip.rect, ...pick([1470, 640, 408], [90, 704, 900])); const c = [to[0] + to[2] / 2, to[1] + to[3] / 2], from = [c[0] - to[2] * 0.3, c[1] - to[3] * 0.3 + 40, to[2] * 0.6, to[3] * 0.6]; if (chip.burst) kit.burst(g, t, CUE.chip + 0.12, c[0], c[1], 290, 14); kit.lift(g, ck, from, to, tone, 34, piece(chip.img, chip.rect, t), { tilt: pick(-0.05, 0) }); }
    const bob = Math.sin(t * 2.6) * 0.022; mate(g, ...pick([1010, 1048, 430], [206, 1690, 430]), 1 - io3((t - AT.plan + 0.24) / 0.4), bob);
    if (up > 0) { const to = target(R.planRows, ...pick([806, 318, 1010], [90, 596, 900])); kit.lift(g, up, kit.project(p, R.planRows), to, tone, 36, piece('plan', R.planRows, t)); kit.tap(g, t, CUE.start, ...inLift(to, R.planRows, R.planGo), pick(44, 46)); }
    if (up2 > 0) { const to = target(R.modeCards, ...pick([846, 128, 930], [90, 640, 900])); kit.lift(g, up2, kit.project(p, R.modeCards), to, tone, 40, piece('modes', R.modeCards, t)); kit.tap(g, t, CUE.mode, ...inLift(to, R.modeCards, R.modeGo), pick(48, 50)); }
    for (const k of ['hook', 'plan']) C[k](g, t, tone);
  }
  const modeSpot = (() => { const to = target(R.modeCards, ...pick([846, 128, 930], [90, 640, 900])); return inLift(to, R.modeCards, R.modeGo); })();

  // ─────────────────── 밤: 잠금, 딴짓하면 ───────────────────
  function sceneNight(g, t) {
    const tone = TONE.night; g.save(); kit.wipe(g, io3((t - AT.lock + 0.3) / 0.56), modeSpot); g.drawImage(kit.papers.night, 0, 0);
    const near = pick({ x: 1330, y: -128, w: 640 }, { x: 540, y: 330, w: 800 }), far = L.home; const a = out5((t - AT.lock + 0.1) / 0.9), leave = io3((t - AT.away + 0.06) / 0.5); const z = 1 + 0.02 * clamp((t - AT.lock) / 2.4); const p = pose(pose(far, { ...near, w: near.w * z }, a), far, leave);
    const cry = clamp((t - AT.away + 0.06) / 0.3), up = back(ease(t, CUE.cry, 0.6, (x) => x), 1.0); const ck = pick(0, a * (1 - leave));
    kit.phone(g, { ...p, tone, bg: '#0B0B0C' }, (q) => { full(q, 'locked', t); if (cry > 0) { q.save(); q.globalAlpha *= cry; full(q, 'cry', t); q.restore(); } veil(q, tone, up); });
    if (!wide) { const q = g.createLinearGradient(0, 0, 0, 640); q.addColorStop(0, 'rgba(13,20,36,1)'); q.addColorStop(0.78, 'rgba(13,20,36,.96)'); q.addColorStop(1, 'rgba(13,20,36,0)'); g.save(); g.globalAlpha = ck; g.fillStyle = q; g.fillRect(0, 0, W, 640); g.restore(); }
    if (up > 0) { const to = target(R.cry, ...pick([860, 118, 900], [90, 636, 900])); const sh = t - CUE.cry - 0.4, shake = sh > 0 && sh < 0.6 ? Math.sin(sh * 42) * 11 * (1 - sh / 0.6) : 0; to[0] += shake; kit.lift(g, up, kit.project(p, R.cry), to, tone, 46, piece('cry', R.cry, t)); }
    for (const k of ['lock', 'away']) C[k](g, t, tone); g.restore();
  }

  // ─────────────────── 다시 낮: 점수, 잔디, 주간 ───────────────────
  function sceneAfter(g, t) {
    const tone = TONE.day; g.save(); kit.wipe(g, io3((t - AT.score + 0.26) / 0.56), pick([1320, 560], [540, 1080])); g.drawImage(kit.papers.day, 0, 0); const p = { ...L.home };
    const rated = t >= CUE.rate + 0.05, sUp = back(ease(t, CUE.scoreUp, 0.6, (x) => x), 0.9) * (1 - io3((t - AT.grass + 0.2) / 0.32));
    const toGrass = io3((t - AT.grass + 0.08) / 0.5), toWeek = io3((t - AT.week + 0.08) / 0.5); const gUp = back(ease(t, AT.grass + 0.24, 0.6, (x) => x), 0.9) * (1 - io3((t - AT.week + 0.2) / 0.32)), wUp = back(ease(t, CUE.weekUp, 0.62, (x) => x), 0.8) * (1 - io3((t - AT.end + 0.12) / 0.4));
    kit.phone(g, { ...p, tone }, (q) => {
      if (toGrass < 1) { q.save(); q.translate(-1080 * toGrass, 0); const k = out5((t - CUE.sheet) / 0.6); full(q, 'done', t); if (k > 0) { const s = kit.shot(rated ? 'rated' : 'result', t); q.save(); q.globalAlpha = k; if (s) kit.crop(q, s, [0, 0, 1080, R.sheetTop], 0, 0, 1080, R.sheetTop); q.restore(); const dy = (kit.TALL - R.sheetTop) * (1 - k); q.save(); kit.rr(q, 0, R.sheetTop + dy, 1080, 1900, 60); q.clip(); if (s) kit.crop(q, s, [0, R.sheetTop, 1080, kit.TALL - R.sheetTop], 0, R.sheetTop + dy, 1080, kit.TALL - R.sheetTop); q.restore(); } q.restore(); }
      if (toGrass > 0 && toWeek < 1) full(q, t >= CUE.today ? 'grassAfter' : 'grassBefore', t, 1080 * (1 - toGrass) - 1080 * toWeek); if (toWeek > 0) full(q, 'week', t, 1080 * (1 - toWeek)); veil(q, tone, Math.max(sUp, gUp, wUp));
    });
    if (sUp > 0) {
      const a = target(R.score, ...pick([850, 112, 930], [90, 622, 900])), b = target(R.rate, a[0], a[1] + a[3] + pick(34, 34), a[2]); const dy = rated ? R.ratedShift : 0; const mv = ([x, y, w, h]) => [x, y + dy, w, h];
      const pop = rated ? 1 + 0.075 * Math.exp(-(t - CUE.rate) * 6) * Math.cos((t - CUE.rate) * 13) : 1, grow = ([x, y, w, h], z) => [x - w * (z - 1) / 2, y - h * (z - 1) / 2, w * z, h * z];
      kit.burst(g, t, CUE.rate + 0.04, a[0] + a[2] / 2, a[1] + a[3] * 0.5, pick(590, 560), 26); kit.lift(g, sUp, kit.project(p, R.rate), b, tone, 40, piece(rated ? 'rated' : 'result', mv(R.rate), t)); kit.lift(g, sUp, kit.project(p, R.score), grow(a, pop), tone, 44, piece(rated ? 'rated' : 'result', mv(R.score), t));
      kit.tap(g, t, CUE.rate, ...inLift(b, R.rate, R.rateGo), pick(50, 52));
    }
    if (gUp > 0) { const to = target(R.grass, ...pick([826, 158, 990], [70, 662, 940])); kit.lift(g, gUp, kit.project(p, R.grass), to, tone, 40, piece(t >= CUE.today ? 'grassAfter' : 'grassBefore', R.grass, t)); const q = t - CUE.today; if (q > -0.02 && gUp > 0.9) { const [cx, cy] = inLift(to, R.grass, R.today), s = to[2] / R.grass[2] * 24; g.save(); for (const d of [0, 0.5, 1.0]) { const v = clamp((q - d) / 0.7); if (q < d || v >= 1) continue; const e = s * mix(1, 3.4, out3(v)); g.globalAlpha = (1 - v) * 0.95; g.lineWidth = mix(11, 3, v); g.strokeStyle = '#FFC400'; kit.rr(g, cx - e, cy - e, 2 * e, 2 * e, e * 0.35); g.stroke(); } g.restore(); } }
    if (R.dday && gUp > 0) { const v = back(ease(t, AT.grass + 0.62, 0.55, (x) => x), 1.5) * (1 - io3((t - AT.week + 0.2) / 0.32)), to = target(R.dday.rect, ...pick([1488, 842, 320], [650, 1330, 320])); kit.lift(g, v, [to[0] + to[2] * 0.2, to[1] + to[3] * 0.2 + 30, to[2] * 0.6, to[3] * 0.6], to, tone, 30, piece(R.dday.img, R.dday.rect, t), { tilt: 0.04 }); }
    if (wUp > 0) { const to = target(R.week, ...pick([870, 62, 880], [70, 600, 940])); kit.lift(g, wUp, kit.project(p, R.week), to, tone, 40, piece('week', R.week, t)); }
    for (const k of ['score', 'rated', 'grass', 'week']) C[k](g, t, tone); g.restore();
  }

  // ─────────────────── 끝: 이름 ───────────────────
  function sceneEnd(g, t) {
    const tone = TONE.day, e = words.end, q = t - AT.end; g.save(); kit.wipe(g, io3((q + 0.16) / 0.6), [W / 2, H * 0.46]); g.drawImage(kit.papers.day, 0, 0); const k = (d, len = 0.55) => clamp((q - d) / len);
    const F = pick({ mate: [W / 2, 560, 430], name: [776, 176], tag: [886, 58] }, { mate: [W / 2, 860, 500], name: [1060, 172], tag: [1180, 56], pill: [1262, 60], note: [1474, 46], perk: [1546, 46] });
    if (wide) for (const [name, x, y, rot, d] of [['week', 226, 250, -0.15, 0.2], ['done', 1694, 250, 0.15, 0.28]]) { const v = out5(k(d, 0.9)); if (v > 0) kit.phone(g, { x, y: y + 520 * (1 - v), w: 420, rot: rot * v, tone, alpha: clamp(v * 2) }, (z) => full(z, name, t)); }
    mate(g, F.mate[0], F.mate[1], F.mate[2], back(k(0.12, 0.6), 1.7), Math.sin(Math.max(0, q - 0.5) * 3) * 0.03 * clamp((q - 0.5) / 0.4));
    const up = (d, fn) => { const v = out5(k(d)); if (v <= 0) return; g.save(); g.globalAlpha *= clamp(v * 1.5); g.translate(0, 46 * (1 - v)); fn(); g.restore(); };
    up(0.34, () => kit.text(g, e.brand, W / 2, F.name[0], 900, F.name[1], -0.05, tone.ink, 'center')); up(0.5, () => kit.text(g, e.tag, W / 2, F.tag[0], 700, F.tag[1], -0.03, '#2C5F9E', 'center'));
    if (!F.pill) { g.restore(); return; }
    up(0.68, () => { const px = F.pill[1], tw = kit.wid(e.search, 700, px, -0.02), w = tw + px * 3.2, h = px * 2, x = W / 2 - w / 2, y = F.pill[0]; g.save(); g.shadowColor = 'rgba(38,66,120,.2)'; g.shadowBlur = 34; g.shadowOffsetY = 12; g.fillStyle = '#fff'; kit.rr(g, x, y, w, h, h / 2); g.fill(); g.restore(); const cx = x + px * 1.35, cy = y + h * 0.47; g.lineWidth = px * 0.14; g.lineCap = 'round'; g.strokeStyle = '#E8393C'; g.beginPath(); g.arc(cx, cy, px * 0.31, 0, 7); g.stroke(); g.beginPath(); g.moveTo(cx + px * 0.24, cy + px * 0.24); g.lineTo(cx + px * 0.48, cy + px * 0.48); g.stroke(); kit.text(g, e.search, x + px * 2.2, y + h / 2 + px * 0.35, 700, px, -0.02, tone.ink); });
    up(0.84, () => kit.text(g, e.note, W / 2, F.note[0], 700, F.note[1], -0.02, tone.sub, 'center')); if (e.perk) up(0.98, () => kit.text(g, e.perk, W / 2, F.perk[0], 700, F.perk[1], -0.02, tone.sub, 'center')); g.restore();
  }

  /** 가로 썸네일. 플레이 웹 화면은 왼쪽 절반에 앱 이름을 덮어서, 볼 것을 오른쪽에 모으고 글을 넣지 않는다 */
  function cover(g) {
    const tone = TONE.day; g.drawImage(kit.papers.day, 0, 0); kit.burst(g, 0.42, 0, 1600, 690, 420, 20); kit.phone(g, { x: 1250, y: 74, w: 640, rot: 0.04, tone }, (q) => full(q, 'run', 0.5)); const to = target(R.score, 1390, 596, 450); kit.lift(g, 1, to, to, tone, 40, piece('rated', [R.score[0], R.score[1] + R.ratedShift, R.score[2], R.score[3]], 0), { tilt: -0.05 }); mate(g, 830, 1046, 540, 1, -0.02);
  }
  const draw = (g, t, scale = 1) => {
    g.setTransform(scale, 0, 0, scale, 0, 0); g.globalAlpha = 1;
    if (t < AT.lock + 0.3) sceneDay(g, t); if (t >= AT.lock - 0.3 && t < AT.score + 0.34) sceneNight(g, t); if (t >= AT.score - 0.26 && t < AT.end + 0.5) sceneAfter(g, t); if (t >= AT.end - 0.16) sceneEnd(g, t);
  };
  return { draw, cover: (g, scale) => { g.setTransform(scale, 0, 0, scale, 0, 0); g.globalAlpha = 1; if (wide) cover(g); else draw(g, 1.9, scale); } };
}
