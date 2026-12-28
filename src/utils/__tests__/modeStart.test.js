// 모드를 켠 뒤 타이머가 시작되기까지의 짧은 사이 (2026-12-28) — 실제 코드를 꺼내 대역만 끼워 돌린다
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');

const source = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8');
const body = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] }).program.body.map((n) => n.declaration || n).find((n) => n.id?.name === 'AppProvider').body.body;
const run = (n, deps) => new Function(...Object.keys(deps), 'return (' + source.slice(n.start, n.end) + ')')(...Object.values(deps));
const callback = (name, deps) => run(body.flatMap((n) => n.declarations || []).find((n) => n.id.name === name).init.arguments[0], deps);
const effect = (marker, deps) => run(body.map((n) => n.expression).find((n) => n?.callee?.name === 'useEffect' && source.slice(n.start, n.end).includes(marker)).arguments[0], deps);

const setup = () => {
  const s = { timers: [], mode: null };
  const modeStarting = { current: false }, pendingStart = { current: null };
  const resolve = callback('resolveModeSelect', { modeStarting, pendingStart, updateSettings: () => {}, setPendingModeAction: () => {},
    activateScreenOnMode: () => { s.mode = 'screen_on'; }, activateScreenOffMode: () => { s.mode = 'screen_off'; } });
  const listChanged = () => effect('deactivateFocusMode()', { timers: s.timers, focusMode: s.mode, modeStarting, deactivateFocusMode: () => { s.mode = null; } })();
  return { s, resolve, listChanged, pendingStart };
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

// 알림 허용 창이 닫히면 앱이 「돌아온」 것이 되어 타이머 목록이 새로 만들어진다(내용은 같다).
// 그때 「타이머가 없으면 모드 해제」가 돌아, 방금 고른 모드가 풀린 채 공부가 시작됐다
test.each(['normal', 'focus', 'exam'])('시작하는 사이에 목록이 새로 만들어져도 %s 모드를 풀지 않는다', (level) => {
  const { s, resolve, listChanged, pendingStart } = setup();
  pendingStart.current = () => { s.timers = [{ status: 'running' }]; };
  resolve(level);
  const on = s.mode;
  s.timers = [...s.timers];
  listChanged();
  expect(s.mode).toBe(on);
  jest.advanceTimersByTime(50);
  listChanged();
  expect([s.mode, s.timers.length]).toEqual([on, 1]);
});

test('모드 단추를 두 번 눌러도 기다리던 시작은 한 번만 한다', () => {
  const { resolve, pendingStart } = setup();
  const start = jest.fn();
  pendingStart.current = start;
  resolve('focus'); resolve('focus');
  jest.advanceTimersByTime(1000);
  resolve('focus');
  jest.advanceTimersByTime(1000);
  expect(start).toHaveBeenCalledTimes(1);
});

test('다 끝나면 전처럼 모드가 풀린다', () => {
  const { s, resolve, listChanged, pendingStart } = setup();
  pendingStart.current = () => { s.timers = [{ status: 'running' }]; };
  resolve('focus');
  jest.advanceTimersByTime(50);
  s.timers = [{ status: 'completed' }];
  listChanged();
  expect(s.mode).toBeNull();
});
