// 「첫 공부를 시작해볼까요? · 탭 한 번이면 시작돼요」 — 그 말대로 모드를 묻지 않고 시작한다. 실제 코드를 꺼내 대역만 끼워 돌린다
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const format = require('../format');

const read = (file) => {
  const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
  const ast = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] });
  const body = ast.program.body.map((n) => n.declaration || n).find((n) => n.id?.name === 'AppProvider').body.body;
  const pick = (name) => { const d = body.flatMap((n) => n.declarations || []).find((n) => n.id.name === name).init; return d.type === 'CallExpression' ? d.arguments[0] : d; };
  // 이름 없는 effect는 안에 든 글로 찾는다
  const effect = (marker, deps) => { const n = body.map((x) => x.expression).find((x) => x?.callee?.name === 'useEffect' && source.slice(x.start, x.end).includes(marker)).arguments[0]; return new Function(...Object.keys(deps), 'return (' + source.slice(n.start, n.end) + ')')(...Object.values(deps)); };
  return Object.assign((name, deps) => { const n = pick(name); return new Function(...Object.keys(deps), 'return (' + source.slice(n.start, n.end) + ')')(...Object.values(deps)); }, { effect });
};
const hook = read('../../hooks/useAppState.js');

const setup = ({ mode = null, saved = {} } = {}) => {
  const s = { pending: null, timers: [], settings: { ...saved }, toast: [], off: 0 };
  const focusModeRef = { current: mode }, timersRef = { current: [] }, modeStarting = { current: false };
  const deps = { ...format, focusModeRef, timersRef, modeStarting, pendingStart: { current: null }, pendingWidgetStart: { current: null },
    settingsRef: { get current() { return s.settings; } }, setPendingModeAction: (u) => { s.pending = typeof u === 'function' ? u(s.pending) : u; },
    setTimers: (u) => { s.timers = u(s.timers); }, isUnreadable: () => false, askNotifThen: (a) => { a(); return true; }, showToast: jest.fn(),
    scheduleTimerNotif: jest.fn(), scheduleCapNotif: jest.fn(), scheduleAllPhaseNotifs: jest.fn(), showToastCustom: (m) => s.toast.push(m),
    updateSettings: (p) => Object.assign(s.settings, p), activateScreenOnMode: () => { throw new Error('일반모드가 아니다'); }, activateScreenOffMode: () => { s.off += 1; } };
  for (const name of ['hasActiveTimer', 'pushTimer', 'askMode', 'resolveModeSelect', 'startInNormal', 'beginStart', 'addTimer', 'startSequence']) deps[name] = hook(name, deps);
  // 화면이 다시 그려지면 ref가 새 값을 갖는다
  const render = () => { timersRef.current = s.timers; focusModeRef.current = s.off ? 'screen_off' : mode; };
  // 타이머 목록이 바뀔 때마다 도는 「타이머가 없으면 모드 해제」
  const listChanged = () => hook.effect('deactivateFocusMode()', { timers: s.timers, focusMode: s.off ? 'screen_off' : null, modeStarting, deactivateFocusMode: () => { s.off = 0; } })();
  return { s, listChanged, render, addTimer: deps.addTimer, startSequence: deps.startSequence, pushTimer: deps.pushTimer, pick: deps.resolveModeSelect };
};
const POMO = { type: 'pomodoro', label: '뽀모 25+5', color: '#E17055', totalSec: 0, pomoWorkMin: 25, pomoBreakMin: 5 };

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('첫 공부 카드는 모드를 묻지 않고 일반모드로 바로 시작하고, 모드가 있다는 것을 한 줄로 알린다', () => {
  const { s, addTimer } = setup();
  expect(addTimer({ ...POMO, firstStudy: true })).toBe(true);
  expect(s.pending).toBeNull(); // 고르는 창을 그릴 것이 남지 않는다
  expect(s.off).toBe(1);
  jest.advanceTimersByTime(50);
  expect(s.timers).toMatchObject([{ type: 'pomodoro', status: 'running' }]);
  jest.advanceTimersByTime(600);
  expect(s.toast).toEqual(['일반모드로 시작했어요 · 다음부터는 시작할 때 모드를 고를 수 있어요']);
  expect(s.settings).toEqual({ ultraFocusLevel: 'normal' }); // guideMode를 세우지 않아 다음에 첫 안내가 뜬다
});

test('다른 시작은 전처럼 모드를 묻는다', () => {
  const { s, addTimer } = setup();
  addTimer(POMO);
  jest.advanceTimersByTime(1000);
  expect(typeof s.pending).toBe('function');
  expect(s.timers).toEqual([]);
  expect(s.toast).toEqual([]);
});

test('이미 모드가 켜져 있으면 그 모드 그대로 시작한다', () => {
  const { s, addTimer } = setup({ mode: 'screen_on' });
  addTimer({ ...POMO, firstStudy: true });
  jest.advanceTimersByTime(1000);
  expect(s.timers).toHaveLength(1);
  expect([s.off, s.toast]).toEqual([0, []]);
});

test('추천이 연속모드여도 같다', () => {
  const { s, startSequence } = setup();
  startSequence({ items: [{ label: '수학', totalSec: 1500 }, { label: '영어', totalSec: 1500 }], firstStudy: true });
  jest.advanceTimersByTime(50);
  expect(s.pending).toBeNull();
  expect(s.timers).toHaveLength(1);
});

test('묻지 않는 것은 첫 공부 카드 하나뿐이다', () => {
  const src = path.join(__dirname, '../..');
  const all = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.name === '__tests__' ? [] : e.isDirectory() ? all(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []));
  const uses = all(src).flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => /firstStudy: true/.test(l)).map((l) => l.trim()));
  expect(uses).toHaveLength(1);
  expect(uses[0]).toContain('runFav(rec, { firstStudy: true })');
});

test('알림 허용 창이 닫히며 목록이 새로 만들어져도 막 켠 모드를 풀지 않는다', () => {
  const { s, addTimer, listChanged } = setup();
  addTimer({ ...POMO, firstStudy: true });
  s.timers = s.timers.map((t) => t); // 앱이 돌아올 때 하는 정리 — 내용은 같고 목록만 새것
  listChanged();
  expect(s.off).toBe(1);
  jest.advanceTimersByTime(50);
  listChanged();
  expect(s.off).toBe(1);
  expect(s.timers).toHaveLength(1);
  s.timers = []; // 다 끝나면 전처럼 풀린다
  listChanged();
  expect(s.off).toBe(0);
});

// 실제 앱에서 다섯 번에 한 번꼴로 타이머가 둘 돌았다(가상 폰, 2026-12-28) — 25분을 공부하면 50분이 적혔다
describe.each([
  ['한 과목', (x) => x.addTimer({ ...POMO, firstStudy: true })],
  ['연속모드', (x) => x.startSequence({ items: [{ label: '수학', totalSec: 1500 }], firstStudy: true })],
])('첫 공부 카드를 톡톡 두 번 눌러도 타이머는 하나다 — %s', (_, tap) => {
  test.each([
    ['화면이 그려지기도 전', () => {}],
    ['모드가 켜지고 시작을 기다리는 사이', (x) => { x.render(); jest.advanceTimersByTime(20); }],
    ['타이머가 막 들어갔고 화면은 아직', (x) => { x.render(); jest.advanceTimersByTime(50); }],
    ['화면까지 그려진 뒤', (x) => { x.render(); jest.advanceTimersByTime(50); x.render(); }],
  ])('두 번째가 %s', (__, wait) => {
    const x = setup();
    // 받아들이지 않은 둘째에는 아니라고 답한다 — 부른 화면이 시작된 줄 알고 고른 것을 지우거나 집중 탭으로 넘겼다
    expect(tap(x)).toBe(true); wait(x); expect(tap(x)).toBeFalsy(); x.render();
    jest.advanceTimersByTime(1000);
    expect(x.s.timers).toHaveLength(1);
    expect(x.s.toast.filter((m) => m.startsWith('일반모드로 시작했어요'))).toHaveLength(1);
    expect(x.s.pending).toBeNull(); // 시작한 뒤에 모드를 고르는 창이 뒤늦게 뜨지 않는다
  });
});

test('모드를 고르는 창이 떠 있는 사이 다른 길로 타이머가 시작됐으면, 창에서 골라도 둘째가 생기지 않는다', () => {
  const { s, addTimer, pushTimer, pick } = setup();
  addTimer(POMO);
  expect(typeof s.pending).toBe('function');
  pushTimer({ id: 1, type: 'countdown', status: 'running' }); // 홈 화면의 위젯에서 시작한 것
  pick('normal');
  jest.advanceTimersByTime(1000);
  expect(s.timers.map((t) => t.id)).toEqual([1]);
  expect(s.pending).toBeNull();
});

test('5분을 못 채우고 그만두면 카드가 다시 나온다 — 그때도 탭 한 번에 시작한다', () => {
  const { s, addTimer } = setup({ saved: { ultraFocusLevel: 'normal' } }); // 첫 번째 시작이 적어 둔 값
  addTimer({ ...POMO, firstStudy: true });
  jest.advanceTimersByTime(50);
  expect(s.timers).toHaveLength(1);
});

test.each([[{ modeAutoStart: true, ultraFocusLevel: 'exam' }], [{ modeAutoStart: true, ultraFocusLevel: 'focus' }], [{ ultraFocusLevel: 'exam' }]])(
  '모드를 이미 정해 둔 사람은 첫 공부도 그 뜻대로 시작하고, 정해 둔 것이 바뀌지 않는다 %j', (saved) => {
    const { s, addTimer } = setup({ saved });
    addTimer({ ...POMO, firstStudy: true });
    jest.advanceTimersByTime(1000);
    expect(typeof s.pending).toBe('function'); // 자동 시작이면 App.js가 이것을 받아 정해 둔 모드로 시작한다
    expect([s.settings, s.toast]).toEqual([saved, []]);
  });
