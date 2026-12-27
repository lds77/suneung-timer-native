// 색을 안 적어 폰이 정해 버리던 자리 (2026-12-28)
const fs = require('fs');
const path = require('path');
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
const { Platform } = require('react-native');
const { switchTrack } = require('../switchTrack');
const { getTheme } = require('../../constants/colors');

const src = path.join(__dirname, '../..');
const all = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.name === '__tests__' ? [] : e.isDirectory() ? all(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []));
const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('모든 스위치가 꺼진 바닥의 색을 스스로 정한다', () => {
  const missing = all(src).filter((f) => fs.readFileSync(f, 'utf8').includes('<Switch')).flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/trackColor=\{([^\n]*)/g)].filter((m) => !/switchTrack\(|false:/.test(m[1])).map(() => path.relative(src, f)));
  expect(missing).toEqual([]);
});

test('안드로이드에서 꺼진 스위치가 두 테마의 바탕과 카드에서 보인다', () => {
  for (const dark of [false, true]) {
    const T = getTheme(dark, 'navy');
    const off = switchTrack(T).false;
    expect(contrast(off, T.bg)).toBeGreaterThan(1.7);
    expect(contrast(off, T.card)).toBeGreaterThan(1.7);
    expect(off).not.toBe(T.accent);
  }
  Platform.OS = 'ios';
  expect(switchTrack(getTheme(false)).false).toBeUndefined(); // 아이폰은 운영체제의 회색 그대로
});

test('어두운 테마에서 검은 글자로 남던 「+」와 「✓」에 색이 있다', () => {
  const fav = fs.readFileSync(path.join(src, 'screens/focus/FavoritesCard.js'), 'utf8');
  expect(fav).not.toContain('<Text style={S.favCellIcon}>');
  const week = fs.readFileSync(path.join(src, 'screens/StatsScreen.js'), 'utf8').match(/<Text style=\{\{ fontSize: 12[^\n]*met \? '✓'/)[0];
  expect(week).toContain('color:');
});
