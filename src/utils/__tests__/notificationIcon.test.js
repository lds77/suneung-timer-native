// 알림 그림 — 안드로이드는 이 그림의 「투명하지 않은 자리」만 한 가지 색으로 칠한다.
// 앱 아이콘(네모가 꽉 찬 그림)을 넣어 두면 상태 줄에 회색 네모로만 보인다. 처음부터 그랬다 (2026-12-26 가상 폰에서 발견).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '../../..');
const config = fs.readFileSync(path.join(ROOT, 'app.config.js'), 'utf8');

// 8비트 RGBA, 줄 섞기 없는 PNG만 읽는다
function readPng(file) {
  const b = fs.readFileSync(file);
  const width = b.readUInt32BE(16); const height = b.readUInt32BE(20);
  if (b[24] !== 8 || b[25] !== 6 || b[28] !== 0) throw new Error('8비트 RGBA PNG가 아니다: ' + file);
  const data = [];
  for (let at = 8; at < b.length;) { const len = b.readUInt32BE(at); if (b.toString('latin1', at + 4, at + 8) === 'IDAT') data.push(b.subarray(at + 8, at + 8 + len)); at += len + 12; }
  const raw = zlib.inflateSync(Buffer.concat(data)); const stride = width * 4; const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const kind = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= 4 ? out[y * stride + x - 4] : 0; const u = y ? out[(y - 1) * stride + x] : 0; const c = x >= 4 && y ? out[(y - 1) * stride + x - 4] : 0;
      let add = 0;
      if (kind === 1) add = a; else if (kind === 2) add = u; else if (kind === 3) add = (a + u) >> 1;
      else if (kind === 4) { const p = a + u - c; const pa = Math.abs(p - a); const pb = Math.abs(p - u); const pc = Math.abs(p - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      out[y * stride + x] = (v + add) & 255;
    }
  }
  return { width, height, out };
}

const look = (file) => {
  const { width, height, out } = readPng(path.join(ROOT, file));
  let clear = 0; let solid = 0; let colored = 0;
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] === 0) clear++; else if (out[i + 3] > 250) solid++;
    if (out[i + 3] > 40 && (out[i] < 235 || out[i + 1] < 235 || out[i + 2] < 235)) colored++;
  }
  const all = width * height;
  return { width, height, clear: clear / all, solid: solid / all, colored: colored / all };
};

describe('안드로이드가 한 가지 색으로 칠하는 그림', () => {
  const notif = config.match(/'expo-notifications',\s*\{\s*icon:\s*'([^']+)'/)?.[1];
  const mono = config.match(/monochromeImage:\s*'([^']+)'/)?.[1];

  test('알림 그림은 투명한 바탕 위의 흰 그림이다', () => {
    const v = look(notif);
    expect(v.width).toBe(v.height);
    expect(v.clear).toBeGreaterThan(0.2);
    expect(v.solid).toBeGreaterThan(0.2);
    expect(v.colored).toBe(0);
  });

  test('테마 아이콘 그림도 같고, 잘려 나가는 바깥 6분의 1은 비어 있다', () => {
    const v = look(mono);
    expect([v.width, v.height]).toEqual([1024, 1024]);
    expect(v.clear).toBeGreaterThan(0.5);
    expect(v.solid).toBeGreaterThan(0.1);
    expect(v.colored).toBe(0);
    const { width, out } = readPng(path.join(ROOT, mono)); const edge = Math.floor(width / 6);
    let outside = 0;
    for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) if ((x < edge || y < edge || x >= width - edge || y >= width - edge) && out[(y * width + x) * 4 + 3]) outside++;
    expect(outside).toBe(0);
  });
});
