// 「언어」 줄은 두 곳에서 쓴다 — 설정(줄 모양 Row를 넘긴다)과 첫 안내 화면 App.js(넘기지 않는다).
// 설정만 보고 고쳤다가, 다른 나라에서 처음 켜자마자 앱이 꺼지는 판이 나갈 뻔했다 (2026-12-27 독립 검토)
const fs = require('fs');
const path = require('path');
const React = require('react');
const loadInLanguage = require('./loadInLanguage');

const ROOT = path.resolve(__dirname, '../../..');
const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.name === '__tests__' || e.name === 'node_modules' ? [] : e.isDirectory() ? walk(`${dir}/${e.name}`) : /\.js$/.test(e.name) ? [`${dir}/${e.name}`] : []));
const uses = ['App.js', ...walk('src')].flatMap((f) => [...fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/<LanguageSetting\b([^>]*(?:=>[^>]*)*)\/>/g)].map((m) => ({ f, props: m[1] })));

const T = new Proxy({}, { get: (_, k) => (typeof k === 'string' ? `#${k}` : undefined) });
const settingsRow = ({ label, right }) => React.createElement('Row', null, label, right);
const draw = (lang, props) => {
  const set = [];
  const { load } = loadInLanguage(lang, {
    react: { ...React, __esModule: true, default: React, useState: (v) => [v, (x) => set.push(x)], useRef: (v) => ({ current: v }) },
    'react-native': { Dimensions: { get: () => ({ width: 360, height: 772 }) }, Alert: { alert() {} }, Modal: 'Modal', ScrollView: 'ScrollView', StyleSheet: { create: (x) => x, absoluteFill: {} }, Text: 'Text', TouchableOpacity: 'TouchableOpacity', View: 'View' },
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
  });
  const LanguageSetting = load('src/components/LanguageSetting.js').default;
  const passed = { T, ...(/\bRow=/.test(props) ? { Row: settingsRow } : {}), ...(/\brunning=/.test(props) ? { running: false } : {}) };
  const words = [];
  const open = (el) => { // 함수로 된 것까지 끝까지 펼친다 — 없는 모양이면 여기서 걸린다
    if (el == null || typeof el === 'boolean') return;
    if (typeof el === 'string' || typeof el === 'number') { words.push(String(el)); return; }
    if (Array.isArray(el)) { el.forEach(open); return; }
    if (el.type === undefined || el.type === null) throw new Error(`그릴 것이 없다: ${JSON.stringify(Object.keys(el.props))}`);
    if (typeof el.type === 'function') { open(el.type(el.props)); return; }
    open(el.props.children);
  };
  const tree = LanguageSetting(passed);
  open(tree);
  return { words, tree, set };
};

describe('「언어」 줄', () => {
  test('쓰는 곳은 설정과 첫 안내 화면 둘이다', () => {
    expect(uses.map((u) => u.f).sort()).toEqual(['App.js', 'src/screens/SettingsScreen.js']);
    expect(uses.find((u) => u.f === 'App.js').props).not.toMatch(/\bRow=/); // 첫 안내는 줄 모양을 넘기지 않는다
  });
  test.each(['en', 'ja', 'ko'])('%s — 쓰는 곳마다 넘기는 것만으로 끝까지 그려진다', (lang) => {
    uses.forEach(({ f, props }) => {
      const { words } = draw(lang, props);
      expect([f, words.some((w) => /English|日本語|한국어/.test(w))]).toEqual([f, true]);
      expect([f, words.includes(lang === 'ko' ? '언어 (Language)' : lang === 'en' ? 'Language' : '言語')]).toEqual([f, true]);
    });
  });
  test('누르면 고르는 창이 열린다 — 첫 안내 화면에서도', () => {
    const { tree, set } = draw('en', uses.find((u) => u.f === 'App.js').props);
    const row = React.Children.toArray(tree.props.children)[0];
    row.type(row.props).props.onPress();
    expect(set).toEqual([true]);
  });
});
