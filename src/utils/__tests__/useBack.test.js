// 화면 위에 얹은 창이 안드로이드의 뒤로 가기를 받는지 (2026-12-31)
// 받지 않던 때에는 「어떻게 공부할래?」에서 뒤로 가기를 누르면 창이 남은 채 앱이 통째로 내려갔다.
const mockBack = [];
const mockSlots = []; let mockAt = 0;
jest.mock('react', () => ({
  useRef: (first) => { const k = mockAt++; return (mockSlots[k] ||= { current: first }); },
  useEffect: (run, deps) => { const s = (mockSlots[mockAt++] ||= {}); if (s.deps && s.deps.every((d, i) => Object.is(d, deps[i]))) return; s.clean?.(); s.deps = deps; s.clean = run(); },
}));
jest.mock('react-native', () => ({ BackHandler: { addEventListener: (name, f) => { mockBack.push([name, f]); return { remove: () => mockBack.splice(mockBack.findIndex((b) => b[1] === f), 1) }; } } }));
const useBack = require('../../hooks/useBack').default;

const draw = (on, onBack) => { mockAt = 0; useBack(on, onBack); };
const leave = () => mockSlots.splice(0).forEach((s) => s.clean?.());
const press = () => [...mockBack].reverse().some(([name, f]) => name === 'hardwareBackPress' && f()); // 안드로이드처럼 나중 것부터 묻는다
afterEach(leave);

test('창이 떠 있는 동안에만 받고, 닫히면 놓는다', () => {
  const close = jest.fn();
  draw(false, close); expect(press()).toBe(false); // 창이 없으면 앱이 원래대로 한다
  draw(true, close); expect(press()).toBe(true); expect(close).toHaveBeenCalledTimes(1);
  draw(false, close); expect(press()).toBe(false); expect(close).toHaveBeenCalledTimes(1);
  draw(true, close); leave(); expect(mockBack).toHaveLength(0);
});

test('다시 그려진 뒤에도 지금 것을 부른다', () => {
  const before = jest.fn(), now = jest.fn();
  draw(true, before); draw(true, now); expect(mockBack).toHaveLength(1);
  press(); expect(before).not.toHaveBeenCalled(); expect(now).toHaveBeenCalledTimes(1);
});

test('모드 고르는 창이 이것을 쓴다 — 보이는 때와 받는 때가 같다', () => {
  const app = require('fs').readFileSync(require('path').join(__dirname, '../../../App.js'), 'utf8');
  expect(app).toMatch(/const choosing = !!app\.pendingModeAction && !app\.settings\.modeAutoStart;\s+useBack\(choosing, \(\) => app\.cancelModeSelect\(\)\);/);
  expect(app).toMatch(/\{choosing && \(\s+<View style=\{\{ position: 'absolute'/);
});
