// 아이폰 백그라운드 오디오(1.0.47) — 소리가 나는 동안 앱이 배경에서 계속 돌아도 전처럼 동작해야 한다.
// 실제 useAppState의 주기 작업을 AST로 꺼내 가짜 시계로 돌린다
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');

const source = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8').replace(/\r\n/g, '\n');
const ast = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] });
const provider = ast.program.body.find(n => n.declaration?.id?.name === 'AppProvider').declaration;
const text = node => source.slice(node.start, node.end);
const build = (code, bindings) => new Function(...Object.keys(bindings), `return (${code});`)(...Object.values(bindings));
const moduleValue = (name, bindings) => build(text(ast.program.body.flatMap(n => n.declarations || [])
  .find(d => d.id.name === name).init), bindings);
const providerValue = (name, bindings) => {
  const init = provider.body.body.flatMap(n => n.declarations || []).find(d => d.id.name === name).init;
  return build(text(init.type === 'CallExpression' ? init.arguments[0] : init), bindings);
};
const effect = (marker, bindings) => build(text(provider.body.body.find(n => n.expression?.callee?.name === 'useEffect'
  && text(n).includes(marker)).expression.arguments[0]), bindings);

const gate = (os, appState) => moduleValue('iosInBackground', { Platform: { OS: os }, AppState: appState });

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('아이폰 배경일 때만 쉰다', () => {
  expect(gate('ios', { currentState: 'background' })()).toBe(true);
  expect(gate('ios', { currentState: 'inactive' })()).toBe(false); // 알림센터를 내린 것은 배경이 아니다
  expect(gate('ios', { currentState: 'active' })()).toBe(false);
  expect(gate('android', { currentState: 'background' })()).toBe(false); // 안드로이드는 전과 같다
});

test('타이머 틱은 아이폰 배경에서 시간을 올리지 않고, 돌아오면 다시 돈다', () => {
  const appState = { currentState: 'background' };
  const setTimers = jest.fn();
  const stop = effect('hasRunningTimer', { hasRunningTimer: true, setTimers,
    iosInBackground: gate('ios', appState), setInterval, clearInterval })();
  jest.advanceTimersByTime(60 * 1000);
  expect(setTimers).not.toHaveBeenCalled();
  appState.currentState = 'active';
  jest.advanceTimersByTime(100);
  expect(setTimers).toHaveBeenCalledTimes(1);
  stop();
});

test('스터디룸 하트비트는 아이폰 배경에서 보내지 않는다', () => {
  const appState = { currentState: 'background' };
  const heartbeatPresence = jest.fn();
  effect('heartbeatPresence()', { loading: false, settings: { studyRoomEnabled: true }, isStudyRoomAvailable: () => true, heartbeatPresence,
    timersRef: { current: [{ type: 'free', status: 'running' }] },
    iosInBackground: gate('ios', appState), setInterval, clearInterval })();
  jest.advanceTimersByTime(30 * 60 * 1000);
  expect(heartbeatPresence).not.toHaveBeenCalled();
  appState.currentState = 'active';
  jest.advanceTimersByTime(10 * 60 * 1000);
  expect(heartbeatPresence).toHaveBeenCalledTimes(1);
});

test('스터디룸 15초 점검도 아이폰 배경에서 쉰다', () => {
  expect(source).toMatch(/setInterval\(\(\) => \{\n\s*if \(iosInBackground\(\)\) return;\n\s*\/\/ 방 이동\/나가기 감지/);
});

test('배경에서 뜬 안내는 돌아올 때까지 남고, 돌아오면 지워진다', () => {
  const appState = { currentState: 'background' };
  const toastRef = { current: null };
  let toast = { visible: false };
  const setToast = next => { toast = typeof next === 'function' ? next(toast) : next; };
  const bindings = { toastRef, setToast, setTimeout, clearTimeout, iosInBackground: gate('ios', appState) };
  const hide = providerValue('hideToastLater', { ...bindings, hideToastLater: wasHidden => hide(wasHidden) });
  providerValue('showToastCustom', { ...bindings, hideToastLater: hide })('응원이 왔어요');
  jest.advanceTimersByTime(60 * 1000);
  expect(toast.visible).toBe(true);
  appState.currentState = 'active';
  jest.advanceTimersByTime(3000);
  expect(toast.visible).toBe(true); // 돌아온 뒤 3초는 온전히 보인다
  jest.advanceTimersByTime(3000);
  expect(toast.visible).toBe(false);
});

test('아이폰 빌드에 백그라운드 오디오를 선언한다', () => {
  const config = require('../../../app.config.js').expo;
  expect(config.ios.infoPlist.UIBackgroundModes).toEqual(['audio']);
});
