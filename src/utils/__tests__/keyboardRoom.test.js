// 키보드를 닫으면 창이 바닥에 다시 붙는가 (2026-12-27 — 결과 창에서 메모를 적고 키보드를 내리면 창 아래로 탭 줄이 비쳤다)
const mockHooks = { slots: [], at: 0, effects: [] };
jest.mock('react', () => {
  const api = {
    useState: (init) => {
      const i = mockHooks.at++;
      if (!(i in mockHooks.slots)) mockHooks.slots[i] = typeof init === 'function' ? init() : init;
      return [mockHooks.slots[i], (v) => { mockHooks.slots[i] = v; }];
    },
    useEffect: (f) => { mockHooks.effects.push(f); },
    createElement: (type, props) => ({ type, props }),
  };
  return { __esModule: true, default: api, ...api };
});
jest.mock('react/jsx-runtime', () => ({ jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) }));
const mockKeyboard = { shown: false, on: {}, removed: 0 };
jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Keyboard: { isVisible: () => mockKeyboard.shown, addListener: (n, f) => { mockKeyboard.on[n] = f; return { remove: () => { mockKeyboard.removed++; } }; } },
  KeyboardAvoidingView: 'KeyboardAvoidingView',
}));
const fs = require('fs');
const path = require('path');
const { Platform } = require('react-native');
const KeyboardRoom = require('../../components/KeyboardRoom').default;

const start = (os) => { Platform.OS = os; Object.assign(mockHooks, { slots: [], at: 0, effects: [] }); Object.assign(mockKeyboard, { shown: false, on: {}, removed: 0 }); };
const draw = (props) => { mockHooks.at = 0; return KeyboardRoom(props).props; };

test('안드로이드: 키보드가 떠 있는 동안에만 자리를 비운다', () => {
  start('android');
  expect(draw({ style: { flex: 1 } })).toMatchObject({ enabled: false, behavior: 'padding', style: { flex: 1 } });
  const stop = mockHooks.effects[0]();
  mockKeyboard.on.keyboardDidShow(); expect(draw({}).enabled).toBe(true);
  mockKeyboard.on.keyboardDidHide(); expect(draw({}).enabled).toBe(false);
  mockKeyboard.on.keyboardDidShow(); expect(draw({}).enabled).toBe(true);
  stop(); expect(mockKeyboard.removed).toBe(2);
});

test('안드로이드: 키보드가 이미 떠 있는 채로 창이 열리면 처음부터 비운다', () => {
  start('android'); mockKeyboard.shown = true;
  expect(draw({}).enabled).toBe(true);
});

test('아이폰: 손대지 않는다 — 닫히는 움직임까지 KeyboardAvoidingView가 스스로 맞춘다', () => {
  start('ios');
  expect(draw({}).enabled).toBe(true);
  expect(mockHooks.effects[0]()).toBeUndefined();
  expect(mockKeyboard.on).toEqual({});
});

// 창(Modal)마다: 글자 칸이 있으면 키보드 자리도 비우는가
test('글자 칸이 있는 창은 모두 키보드 자리를 비운다 — 일정 창만 예외(칸이 맨 위라 가려지지 않는다)', () => {
  const root = path.join(__dirname, '../..'); const bare = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== '__tests__') walk(p); return; }
    if (!/\.js$/.test(e.name)) return;
    const s = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
    // 가장 바깥 창을 하나씩 떼어 본다 (안에 든 창은 바깥 것과 따로 센다)
    const opens = [...s.matchAll(/<Modal\b[\s\S]*?animationType="\w+"/g)];
    for (const o of opens) {
      let depth = 0, end = s.length; const tag = /<Modal\b|<\/Modal>/g; tag.lastIndex = o.index; let t;
      while ((t = tag.exec(s))) { if (t[0] === '</Modal>') { if (--depth === 0) { end = t.index; break; } } else depth++; }
      const own = s.slice(o.index + 6, end).replace(/<Modal\b[\s\S]*?<\/Modal>/g, '');
      if (/<TextInput\b|<TimeField\b/.test(own) && !own.includes('<KeyboardRoom')) bare.push(`${e.name} ${(own.match(/visible=\{([^}]*)\}/) || [])[1]}`);
    }
  });
  walk(root);
  expect(bare).toEqual(['PlannerScreen.js showDDayModal']);
});

test('창 안에서는 모두 이 부품을 쓴다 — KeyboardAvoidingView를 바로 쓰는 곳은 화면 자체를 감싼 둘뿐이다', () => {
  const root = path.join(__dirname, '../..'); const found = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== '__tests__') walk(p); return; }
    if (!/\.js$/.test(e.name) || e.name === 'KeyboardRoom.js') return;
    for (const m of fs.readFileSync(p, 'utf8').matchAll(/<KeyboardAvoidingView[^>]*>/g)) found.push([e.name, m[0]]);
  });
  walk(root);
  expect(found.map(([f]) => f).sort()).toEqual(['FocusScreen.js', 'SettingsScreen.js']);
  // 'height'는 처음 잰 화면 높이를 기억한다 — 태블릿을 돌린 뒤에는 옛 높이로 그린다
  expect(found.filter(([, tag]) => tag.includes("'height'"))).toEqual([]);
});
