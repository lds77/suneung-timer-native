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
test('글자 칸이 있는 창은 모두 키보드 자리를 비운다', () => {
  const root = path.join(__dirname, '../..'); const bare = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== '__tests__') walk(p); return; }
    if (!/\.js$/.test(e.name)) return;
    const s = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
    // 가장 바깥 창을 하나씩 떼어 본다 (안에 든 창은 바깥 것과 따로 센다)
    const opens = [...s.matchAll(/<Modal\b[\s\S]*?animationType="\w+"/g)];
    expect([e.name, opens.length]).toEqual([e.name, (s.match(/<Modal\b/g) || []).length]); // 하나라도 못 떼면 그 뒤로 짝이 밀린다
    for (const o of opens) {
      let depth = 0, end = s.length; const tag = /<Modal\b|<\/Modal>/g; tag.lastIndex = o.index; let t;
      while ((t = tag.exec(s))) { if (t[0] === '</Modal>') { if (--depth === 0) { end = t.index; break; } } else depth++; }
      const own = s.slice(o.index + 6, end).replace(/<Modal\b[\s\S]*?<\/Modal>/g, '');
      if (/<TextInput\b|<TimeField\b/.test(own) && !own.includes('<KeyboardRoom')) bare.push(`${e.name} ${(own.match(/visible=\{([^}]*)\}/) || [])[1]}`);
    }
  });
  walk(root);
  expect(bare).toEqual([]);
});

// 이름 칸은 맨 위라 보이지만, 글자판이 달력 아랫줄과 「추가」를 덮었다 (2026-12-29)
test('디데이 추가 창: 취소·추가 단추는 넘어가는 자리 밖에 있어 글자판이 떠도 보인다', () => {
  const s = fs.readFileSync(path.join(__dirname, '../../screens/PlannerScreen.js'), 'utf8');
  const own = s.slice(s.indexOf('<Modal visible={showDDayModal}'));
  const saveAt = own.indexOf('onPress={handleSaveDDay}');
  expect(saveAt).toBeGreaterThan(0);
  expect(own.lastIndexOf('</ScrollView>', saveAt)).toBeGreaterThan(own.indexOf('<TextInput'));
});

test('창 안에서는 모두 이 부품을 쓴다 — KeyboardAvoidingView를 바로 쓰는 곳은 집중 탭의 화면 자체뿐이다(안드로이드에서는 아무 일도 안 한다)', () => {
  const root = path.join(__dirname, '../..'); const found = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== '__tests__') walk(p); return; }
    if (!/\.js$/.test(e.name) || e.name === 'KeyboardRoom.js') return;
    for (const m of fs.readFileSync(p, 'utf8').matchAll(/<KeyboardAvoidingView[^>]*>/g)) found.push([e.name, m[0]]);
  });
  walk(root);
  // 다른 화면을 감싸면 안 된다 — 키보드가 닫힌 뒤에도 마지막 값을 쥐고 있다가 태블릿을 돌리는 순간 그 값으로 자리를 비운다
  expect(found.map(([f]) => f).sort()).toEqual(['FocusScreen.js']);
  expect(found[0][1]).toContain("behavior={Platform.OS === 'ios' ? 'padding' : undefined}");
});
