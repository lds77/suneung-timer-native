// 아래에서 올라오는 창의 최대 높이를 %로 적지 않는가 (utils/sheetMax.js)
// 안드로이드에서 %는 창이 뜨는 순간의 작은 높이로 셈한 것이 남아 있다가 첫 터치에 다시 셈해진다 — 창이 솟으면서 첫 터치가 먹지 않았다(2026-12-27)
const fs = require('fs'), path = require('path');
jest.mock('react-native', () => ({ Dimensions: { get: () => ({ width: 360, height: 772 }) } }));
const { sheetMax, SHEET_GAP } = require('../sheetMax');

const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? (e.name === '__tests__' ? [] : files(path.join(dir, e.name))) : /\.js$/.test(e.name) ? [path.join(dir, e.name)] : []));
const sources = ['App.js', ...files('src')].map(f => [f.split(path.sep).join('/'), fs.readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '')]);

test('화면 높이에서 곧장 셈하고, 글자판이 올라와 자리가 줄면 줄어든다', () => {
  expect(sheetMax(0.85)).toEqual({ maxHeight: 656, flexShrink: 1 });
});

test('maxHeight를 %로 적은 곳이 없다', () => {
  const bad = sources.flatMap(([f, s]) => s.split('\n').map((x, i) => [x, i]).filter(([x]) => /maxHeight:[^,}]*%/.test(x)).map(([, i]) => `${f}:${i + 1}`));
  expect(bad).toEqual([]);
});

test('글자판이 올라오는 창은 위쪽에 틈을 남긴다 — 남기지 않으면 창의 머리가 상태 표시줄 밑으로 들어간다', () => {
  const of = (f) => sources.find(([x]) => x === f)[1];
  expect(SHEET_GAP).toBeGreaterThanOrEqual(32);
  expect(of('src/screens/ScheduleEditorScreen.js')).toMatch(/sheetBg: \{[^}]*paddingTop: SHEET_GAP/);
  expect(of('src/screens/stats/styles.js')).toMatch(/moBottom: \{[^}]*paddingTop: SHEET_GAP/);
  // 바깥 막이 창의 형제인 곳 — 막은 화면 전체에 깔고(태블릿에서는 창 양옆까지), 창 위의 누르는 자리가 틈을 남긴다
  for (const f of ['src/screens/PlannerScreen.js', 'src/screens/focus/TodoFormSheet.js']) {
    const veils = [...of(f).split('<Modal visible={showDDayModal}')[0].matchAll(/<KeyboardRoom style=\{\{([^}]*)\}\}>([\s\S]*?)<View /g)];
    expect(veils.length).toBeGreaterThan(0);
    for (const [, room, inner] of veils) {
      expect(room).toContain('backgroundColor:');
      expect(inner).toMatch(/position: 'absolute', left: 0, right: 0, top: 0, bottom: 0/);
      expect(inner).toContain('minHeight: SHEET_GAP');
    }
  }
  // 가운데에 뜨는 디데이 추가 창은 위아래 여백이 그 틈이다
  expect(of('src/screens/PlannerScreen.js').split('<Modal visible={showDDayModal}')[1]).toMatch(/<KeyboardRoom style=\{\{[^}]*\}\}>\s*<View style=\{\{[^}]*paddingVertical: SHEET_GAP/);
});
