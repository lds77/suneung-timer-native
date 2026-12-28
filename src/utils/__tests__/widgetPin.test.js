// 홈 화면에 위젯 놓기 (안드로이드, 2026-12-28) — 규칙 · 옛 설치본에서의 침묵 · 권유 카드의 한살이 · 설정의 단추
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');

const mockNative = {};
let mockOS = 'android';
let mockTag = 'ko_KR'; // 폰의 말
let mockPlaced = {};
const mockListeners = new Set(); // 앱이 앞뒤로 오갈 때 듣는 곳들(카드와 「창이 떴나」 확인)
const appState = (s) => [...mockListeners].forEach((fn) => fn(s));
jest.mock('../../../modules/screen-pin', () => ({ default: mockNative }));
jest.mock('react-native', () => ({
  Platform: { get OS() { return mockOS; } },
  AppState: { addEventListener: (_, fn) => { mockListeners.add(fn); return { remove: () => mockListeners.delete(fn) }; } },
  Pressable: 'Pressable', Text: 'Text', View: 'View',
  I18nManager: { getConstants: () => ({ localeIdentifier: mockTag }) },
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('react-native-android-widget', () => ({ getWidgetInfo: async (name) => { if (mockPlaced === 'broken') throw Error('못 읽음'); return Array(mockPlaced[name] || 0).fill({}); } }));
// 화면 조각 하나만 돌리면 되므로 훅 둘만 흉내 낸다
const mockHooks = { at: 0, list: [], due: [] };
jest.mock('react', () => {
  const useState = (first) => {
    const k = mockHooks.at++;
    if (!(k in mockHooks.list)) mockHooks.list[k] = typeof first === 'function' ? first() : first;
    return [mockHooks.list[k], (v) => { mockHooks.list[k] = typeof v === 'function' ? v(mockHooks.list[k]) : v; }];
  };
  const useEffect = (fn, deps) => {
    const k = mockHooks.at++; const old = mockHooks.list[k];
    if (!old || deps.some((d, i) => d !== old.deps[i])) mockHooks.due.push(() => { old?.clean?.(); mockHooks.list[k] = { deps, clean: fn() }; });
  };
  const createElement = (type, props, ...children) => ({ type, props: { ...props, children } });
  return { __esModule: true, default: { useState, useEffect, createElement }, useState, useEffect, createElement };
});

const { PIN_WIDGETS, askToPin, canPinWidget, countPlacedWidgets, pinWidget, shouldOfferWidget } = require('../widgetPin');
const WidgetOffer = require('../../screens/focus/WidgetOffer').default;
const read = (f) => fs.readFileSync(path.join(__dirname, '../../..', f), 'utf8');

const T = new Proxy({}, { get: (_, k) => (k === 'accent' ? '#FF6B9D' : `색-${String(k)}`) });
const makeApp = (settings = {}, sessions = 1) => {
  const app = { settings, sessions: Array(sessions).fill({}), toasts: [], updateSettings: (p) => { Object.assign(app.settings, p); }, showToastCustom: (m) => app.toasts.push(m) };
  return app;
};
const tick = () => new Promise((r) => { setImmediate(r); });
const draw = (app, props = {}) => {
  let out;
  for (let n = 0; n < 5; n += 1) { mockHooks.at = 0; mockHooks.due = []; out = WidgetOffer({ app, T, busy: false, ...props }); if (!mockHooks.due.length) break; mockHooks.due.forEach((f) => f()); }
  return out;
};
const all = (node, hit = []) => { if (Array.isArray(node)) node.forEach((n) => all(n, hit)); else if (node && typeof node === 'object') { hit.push(node); all(node.props?.children, hit); } return hit; };
const words = (node) => (typeof node === 'string' ? node : Array.isArray(node) ? node.map(words).join('') : node?.props ? words(node.props.children) : '');
const button = (tree, name) => all(tree).find((n) => n.type === 'Pressable' && (words(n) === name || n.props.accessibilityLabel === name));

// 화면이 사라진다 — 남은 시계까지 걷는다. 그냥 버리면 1.5초 뒤의 다시 세기가 시험이 끝난 다음에 돈다
const leave = () => { mockHooks.list.forEach((h) => h?.clean?.()); mockHooks.list = []; };
afterEach(leave);
beforeEach(() => {
  appState('background'); appState('active'); // 앞 시험이 띄운 창을 다녀온 것으로
  mockHooks.list = []; mockOS = 'android'; mockPlaced = {}; mockListeners.clear();
  for (const k of Object.keys(mockNative)) delete mockNative[k];
  mockNative.canPinWidget = jest.fn(() => true); mockNative.pinWidget = jest.fn(() => true);
});

describe('놓을 위젯의 이름', () => {
  it('app.config.js에 적은 다섯 위젯과 똑같다 — 하나라도 다르면 단추를 눌러도 아무 일이 없다', () => {
    const conf = read('app.config.js'); const at = conf.indexOf("'react-native-android-widget'");
    const names = [...conf.slice(at, conf.indexOf('@bacons/apple-targets', at)).matchAll(/name:\s*'(\w+)'/g)].map((m) => m[1]);
    expect(Object.values(PIN_WIDGETS).sort()).toEqual(names.sort());
  });
  it('다섯 위젯마다 폰의 위젯 목록에 보일 미리보기 그림이 있다 — 없으면 앱 아이콘만 보여 무엇인지 모른다', () => {
    const conf = read('app.config.js');
    for (const name of Object.values(PIN_WIDGETS)) {
      expect(conf).toMatch(new RegExp(`name: '${name}',[\\s\\S]{0,400}?previewImage: './assets/widget-previews/en/${name}.png'`)); // 번역이 없는 폰에는 영어
    }
    // 여는 말마다 제 그림이 있다. 브라질 포르투갈어는 포르투갈어 그림을, 아직 안 여는 아랍어는 영어 그림을 쓴다
    const { LANGUAGES } = require('../../i18n/languages'), dir = path.join(__dirname, '../../../assets/widget-previews');
    const open = LANGUAGES.filter((l) => l.ready !== false).map((l) => l.id).filter((c) => c !== 'pt-BR');
    expect(fs.readdirSync(dir).sort()).toEqual([...new Set(['ko', 'en', ...open])].sort());
    for (const lang of fs.readdirSync(dir)) for (const name of Object.values(PIN_WIDGETS)) {
      const png = fs.readFileSync(path.join(dir, lang, name + '.png'));
      expect([lang, name, png.readUInt32BE(16), png[25]]).toEqual([lang, name, 456, 6]); // 폭, 그리고 비치는 모서리(색 + 알파)
    }
  });
  it('네이티브가 그 이름을 클래스 이름의 끝에서 찾고, 안드로이드 8 아래에서는 부르지 않는다', () => {
    const kt = read('modules/screen-pin/android/src/main/java/expo/modules/screenpin/ScreenPinModule.kt');
    const pin = kt.slice(kt.indexOf('Function("pinWidget")'));
    expect(pin).toMatch(/SDK_INT < 26\) return@Function false[\s\S]*getInstalledProvidersForPackage\(ctx\.packageName, null\)[\s\S]*substringAfterLast\('\.'\) == name[\s\S]*requestPinAppWidget\(info\.provider, null, null\)/);
    expect(kt.slice(kt.indexOf('Function("canPinWidget")'), kt.indexOf('Function("pinWidget")'))).toMatch(/SDK_INT >= 26 && [\s\S]*isRequestPinAppWidgetSupported/);
  });
});

describe('옛 설치본과 못 하는 홈 앱', () => {
  it('네이티브에 이 기능이 없거나 던지면 조용히 아니라고 한다', () => {
    delete mockNative.canPinWidget; delete mockNative.pinWidget;
    expect(canPinWidget()).toBe(false); expect(pinWidget('StudyTime')).toBe(false);
    mockNative.canPinWidget = () => { throw Error('x'); }; mockNative.pinWidget = () => { throw Error('x'); };
    expect(canPinWidget()).toBe(false); expect(pinWidget('StudyTime')).toBe(false);
  });
  it('띄웠다고 하고 아무 창도 안 보이는 폰에서는 손으로 놓는 법을 말한다. 창이 뜨면 앱이 뒤로 가므로 조용하다', () => {
    jest.useFakeTimers();
    try {
      const ask = (during, native = () => true) => { const missing = jest.fn(); mockNative.pinWidget = native; askToPin('StudyTime', missing); const now = missing.mock.calls.length; during(); jest.advanceTimersByTime(1500); return [now, missing.mock.calls.length, mockListeners.size]; };
      expect(ask(() => {})).toEqual([0, 1, 0]);
      expect(ask(() => appState('background'))).toEqual([0, 0, 0]);
      expect(ask(() => { appState('background'); appState('active'); })).toEqual([0, 0, 0]); // 창에서 바로 취소하고 돌아왔다
      expect(ask(() => {}, () => false)).toEqual([1, 1, 0]); // 못 띄운다고 하면 기다리지 않는다
    } finally { jest.useRealTimers(); }
  });
  it('창이 뜨기 전에 빠르게 두 번 눌러도 창은 하나만 부르고, 다녀오거나 1.5초가 지나면 다시 받는다', () => {
    jest.useFakeTimers();
    try {
      const names = () => mockNative.pinWidget.mock.calls.map((c) => c[0]);
      askToPin('StudyTime', () => {}); askToPin('StudyTime', () => {}); askToPin('DDay', () => {}); expect(names()).toEqual(['StudyTime']);
      appState('background'); appState('active'); askToPin('DDay', () => {}); expect(names()).toEqual(['StudyTime', 'DDay']);
      jest.advanceTimersByTime(1500); askToPin('TodayPlan', () => {}); expect(names()).toEqual(['StudyTime', 'DDay', 'TodayPlan']);
      jest.advanceTimersByTime(1500); expect(mockListeners.size).toBe(0);
    } finally { jest.useRealTimers(); }
  });
  it('다녀온 창의 시계가 남아, 새로 띄운 창의 잠금을 일찍 풀지 않는다', () => {
    jest.useFakeTimers();
    try {
      const missing = jest.fn(), asked = () => mockNative.pinWidget.mock.calls.length;
      askToPin('StudyTime', missing); appState('background'); appState('active'); expect(mockListeners.size).toBe(0);
      jest.advanceTimersByTime(1450); askToPin('DDay', missing); expect(asked()).toBe(2);
      jest.advanceTimersByTime(100); askToPin('DDay', missing); expect(asked()).toBe(2); // 첫 창을 누른 지 1.55초 — 둘째 창은 아직 뜨는 중이다
      jest.advanceTimersByTime(1400); expect([asked(), missing.mock.calls.length]).toEqual([2, 1]); // 둘째는 끝내 안 떴다
    } finally { jest.useRealTimers(); }
  });
  it('놓인 수를 못 세면 null — 0으로 착각해 이미 놓은 분에게 권하지 않는다', async () => {
    mockPlaced = { StudyTime: 1, TodayTodo: 2 }; expect(await countPlacedWidgets()).toBe(3);
    mockPlaced = 'broken'; expect(await countPlacedWidgets()).toBeNull();
    expect(shouldOfferWidget({ can: true, seen: false, sessions: 3, placed: null, busy: false })).toBe(false);
  });
});

describe('권유 카드의 한살이', () => {
  it('기록이 없으면 세지도 띄우지도 않고, 첫 기록이 남은 뒤에 뜬다', async () => {
    const fresh = makeApp({}, 0); draw(fresh); await tick(); expect(draw(fresh)).toBeNull(); expect(mockListeners.size).toBe(0);
    leave();
    const app = makeApp(); expect(draw(app)).toBeNull(); await tick(); expect(words(draw(app))).toContain('홈 화면에 위젯을 놓아 볼까요?');
  });
  it('단추는 그 위젯의 창을 띄우고, 놓고 돌아오면 사라져 다시 안 뜬다', async () => {
    const app = makeApp(); draw(app); await tick(); const tree = draw(app);
    button(tree, '오늘 공부시간 놓기').props.onPress(); appState('background'); appState('active'); button(tree, '과목 바로 시작 놓기').props.onPress();
    expect(mockNative.pinWidget.mock.calls).toEqual([['StudyTime'], ['SubjectLauncher']]); expect(app.settings.widgetOfferSeen).toBeUndefined();
    appState('background'); appState('active'); await tick(); expect(draw(app)).not.toBeNull(); // 창을 취소하고 돌아왔다
    mockPlaced = { StudyTime: 1 }; appState('active'); await tick(); expect(draw(app)).toBeNull(); expect(app.settings.widgetOfferSeen).toBe(true);
    mockPlaced = {}; leave(); draw(app); await tick(); expect(draw(app)).toBeNull(); // 나중에 위젯을 떼도 또 권하지 않는다
  });
  it('홈 앱이 위젯을 늦게 붙이는 폰 — 돌아온 뒤 조금 있다 한 번 더 세어 카드를 걷는다', async () => {
    const app = makeApp(); draw(app); await tick(); draw(app);
    const later = jest.spyOn(global, 'setTimeout').mockImplementation((fn) => { later.fn = fn; return 1; });
    try {
      appState('active'); await tick(); expect(draw(app)).not.toBeNull(); // 막 돌아왔을 때는 아직 0
      mockPlaced = { StudyTime: 1 }; later.fn(); await tick(); expect(draw(app)).toBeNull(); expect(app.settings.widgetOfferSeen).toBe(true);
    } finally { later.mockRestore(); }
  });
  it('X를 누르면 어디서 놓는지 말하고 끝낸다', async () => {
    const app = makeApp(); draw(app); await tick(); button(draw(app), '위젯 권유 닫기').props.onPress();
    expect(app.settings.widgetOfferSeen).toBe(true); expect(app.toasts.join()).toContain('설정 > 홈 화면 위젯'); expect(draw(app)).toBeNull();
  });
  it('폰이 창을 못 띄우면 손으로 놓는 법을 말한다', async () => {
    mockNative.pinWidget = () => false; const app = makeApp(); draw(app); await tick(); button(draw(app), '오늘 공부시간 놓기').props.onPress();
    expect(app.toasts.join()).toContain('길게 누르고');
    expect(app.toasts.join()).toContain('열공메이트를 찾아'); expect(app.toasts.join()).not.toContain('Amiguma');
  });
  it('폰은 다른 말인데 앱만 한국어면 위젯 목록에 적힌 해외 이름도 함께 말한다', async () => {
    mockTag = 'en_US'; mockNative.pinWidget = () => false;
    try { const app = makeApp(); draw(app); await tick(); button(draw(app), '오늘 공부시간 놓기').props.onPress(); expect(app.toasts.join()).toContain('Amiguma'); } finally { mockTag = 'ko_KR'; }
  });
  it('타이머가 켜져 있는 동안, 이미 놓은 분, 못 하는 폰에는 안 뜬다', async () => {
    const app = makeApp(); draw(app); await tick(); expect(draw(app, { busy: true })).toBeNull(); expect(draw(app)).not.toBeNull();
    leave(); mockNative.canPinWidget = () => false; const old = makeApp(); draw(old); await tick(); expect(draw(old)).toBeNull();
    leave(); mockNative.canPinWidget = () => true; mockPlaced = { DDay: 1 }; const has = makeApp(); draw(has); await tick(); expect(draw(has)).toBeNull();
  });
});

describe('화면에 이어져 있다', () => {
  const find = (node, test) => { if (!node || typeof node !== 'object') return null; if (test(node)) return node; for (const v of Object.values(node)) { const hit = Array.isArray(v) ? v.map((x) => find(x, test)).find(Boolean) : v?.type ? find(v, test) : null; if (hit) return hit; } return null; };
  const src = read('src/screens/SettingsScreen.js'); const ast = parser.parse(src, { sourceType: 'module', plugins: ['jsx'] });
  it('설정의 「놓기」는 타이머가 도는 동안 막고(폰의 창이 이탈로 잡힌다), 쉬는 때에는 그 위젯을 연다', () => {
    const put = find(ast.program, (n) => n.type === 'VariableDeclarator' && n.id.name === 'putWidget');
    const run = (timers) => { const app = { ...makeApp(), timers }; const pin = jest.fn(); new Function('app', 'askToPin', `return (${src.slice(put.init.start, put.init.end)})`)(app, pin)('DDay'); return [pin.mock.calls.length, app.toasts.length]; };
    expect(run([{ type: 'countdown', status: 'running' }])).toEqual([0, 1]);
    expect(run([{ type: 'countdown', status: 'finished' }, { type: 'lap', status: 'running' }])).toEqual([1, 0]);
  });
  it('다섯 줄마다 자기 위젯이 달려 있고, 단추는 할 수 있는 폰에서만 보인다', () => {
    const part = src.slice(src.indexOf('title="홈 화면 위젯"'), src.indexOf('손으로 놓는 법'));
    expect([...part.matchAll(/pin: PIN_WIDGETS\.(\w+)/g)].map((m) => m[1])).toEqual(['study', 'dday', 'subject', 'plan', 'todo']);
    expect(part).toMatch(/\{canPin && \([\s\S]*onPress=\{\(\) => putWidget\(w\.pin\)\}/);
  });
  it('집중 탭의 첫 공부 카드 자리에 있고, 타이머가 켜져 있으면 비킨다', () => {
    const focus = read('src/screens/FocusScreen.js');
    expect(focus.indexOf('<WidgetOffer app={app} T={T} busy={nonLapActive.length > 0}')).toBeGreaterThan(focus.indexOf('첫 공부를 시작해볼까요?'));
    expect(read('src/hooks/useAppState.js')).toMatch(/widgetOfferSeen: false,/);
  });
});
