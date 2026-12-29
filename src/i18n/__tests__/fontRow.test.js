// 글꼴은 모두 한글 글꼴이라 다른 언어에서는 그 줄을 숨긴다. 한국어로 쓸 때 바꿔 둔 사람과 그런 백업을 넣은 사람에게만 남기고,
// 거기서는 기본으로 되돌리는 것만 된다 — 여섯 가지를 다 고를 수 있었다 (2026-12-29)
const fs = require('fs');
const path = require('path');
const babel = require('@babel/core');
const parser = require('@babel/parser');

const src = fs.readFileSync(path.join(__dirname, '../../screens/SettingsScreen.js'), 'utf8');
const jsx = [require.resolve('@babel/plugin-transform-react-jsx'), { runtime: 'classic', pragma: 'h' }];
// 설정 화면에서 그 글이 든 가장 작은 { … } 토막을 꺼내 돌린다
const piece = (words) => {
  let best = null;
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === 'JSXExpressionContainer' && src.slice(n.start, n.end).includes(words)) best = n.expression; // 안쪽 것이 나중에 온다
    Object.keys(n).forEach((k) => { if (k !== 'loc') walk(n[k]); });
  };
  walk(parser.parse(src, { sourceType: 'module', plugins: ['jsx'] }).program);
  const { code } = babel.transformSync(`run = (${src.slice(best.start, best.end)})`, { babelrc: false, configFile: false, plugins: [jsx] });
  return ({ ko, app, open = () => {} }) => new Function('h', 'I', 'app', 'openPicker', 'let run; const T = {}, FONT_FAMILY_MAP = {}, setShowFontPicker = () => {}, Row = "Row", View = "View", Text = "Text", TouchableOpacity = "TouchableOpacity";' + `${code}; return run;`)(
    (type, props, ...children) => ({ type, ...props, children }), { ko }, app, open);
};
const row = piece('label="글꼴"');
const list = piece("'시스템 기본 글꼴'");
const ALL = ['default', 'pretendard', 'gowunDodum', 'nanumSquare', 'cookieRun', 'maplestory'];
const makeApp = (fontFamily) => { const app = { settings: { fontFamily }, updateSettings: (p) => Object.assign(app.settings, p) }; return app; };

test('한국어 — 줄은 늘 보이고 여섯 가지를 모두 고른다', () => {
  [undefined, ...ALL].forEach((now) => {
    const app = makeApp(now);
    expect(row({ ko: true, app })).toMatchObject({ type: 'Row' });
    expect(list({ ko: true, app }).map((o) => o.key)).toEqual(ALL);
  });
  const app = makeApp('default');
  list({ ko: true, app }).find((o) => o.key === 'cookieRun').onPress();
  expect(app.settings.fontFamily).toBe('cookieRun');
});

test('다른 언어 — 바꾼 적이 없으면 줄이 없고, 바꿔 둔 사람은 기본으로 되돌리기만 한다', () => {
  [undefined, 'default'].forEach((now) => expect(row({ ko: false, app: makeApp(now) })).toBe(false));
  ALL.slice(1).forEach((now) => {
    const app = makeApp(now);
    expect(row({ ko: false, app })).toMatchObject({ type: 'Row' });
    const choices = list({ ko: false, app });
    expect(choices.map((o) => o.key)).toEqual(['default', now]); // 지금 것은 무엇을 쓰는지 보이려고 남긴다
    choices[0].onPress();
    expect(app.settings.fontFamily).toBe('default');
    expect(row({ ko: false, app })).toBe(false); // 되돌리면 줄도 사라진다
  });
});
