// 앱에서 고친 것이 홈 화면 위젯에 바로 비치는가 — 실제 AppProvider의 위젯 갱신 effect를 AST로 꺼내 돌린다 (2026-12-24).
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');

const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');
const source = read('../../hooks/useAppState.js');
const code = n => source.slice(n.start, n.end);
const effect = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] }).program.body
  .find(n => n.declaration?.id?.name === 'AppProvider').declaration.body.body
  .map(n => n.expression)
  .find(e => e?.type === 'CallExpression' && code(e).includes('updateAllWidgets(active)'));
const depNames = effect.arguments[1].elements.map(e => e.name);

// 위젯이 읽는 저장 칸 → 그 칸이 비추는 화면 상태. 타이머는 초마다 바뀌는 값을 뺀 widgetTimerSig로 본다
const STATE_OF = {
  SETTINGS: 'settings', SUBJECTS: 'subjects', SESSIONS: 'sessions', DDAYS: 'ddays',
  WEEKLY: 'weeklySchedule', TODOS: 'todos', TIMER_SNAPSHOT: 'widgetTimerSig',
};

test('위젯이 읽는 저장 칸은 모두 갱신 조건에 들어 있다', () => {
  const keys = [...read('../widgetData.js').matchAll(/^ {2}([A-Z_]+): '@yeolgong\//gm)].map(m => m[1]);
  expect(keys.sort()).toEqual(Object.keys(STATE_OF).sort()); // 새 칸을 읽게 되면 여기서 걸린다
  keys.forEach(k => expect(depNames).toContain(STATE_OF[k]));
});

describe('갱신 effect', () => {
  const PLAN = { enabled: true, thu: { plans: [{ id: 'p1', label: '수학', targetMin: 60 }] } };
  const mount = () => {
    const vars = {
      loading: false, sessions: [], subjects: [], ddays: [], settings: {}, todos: [], weeklySchedule: null, widgetTimerSig: '',
      widgetUpdateRef: { current: null }, timersRef: { current: [] }, updateAllWidgets: jest.fn(),
    };
    let last = null;
    const render = (changes = {}) => {
      Object.assign(vars, changes);
      const run = node => new Function(...Object.keys(vars), `return (${code(node)});`)(...Object.values(vars));
      const deps = run(effect.arguments[1]);
      if (last && deps.every((v, i) => Object.is(v, last[i]))) return;
      last = deps;
      run(effect.arguments[0])();
    };
    render();
    jest.advanceTimersByTime(5000);
    vars.updateAllWidgets.mockClear();
    return { render, updated: vars.updateAllWidgets };
  };
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  test('계획을 넣거나 지우면 위젯을 다시 그린다', () => {
    const { render, updated } = mount();
    render({ weeklySchedule: PLAN });
    jest.advanceTimersByTime(5000);
    expect(updated).toHaveBeenCalledTimes(1);
    render({ weeklySchedule: { enabled: true, thu: { plans: [] } } });
    jest.advanceTimersByTime(5000);
    expect(updated).toHaveBeenCalledTimes(2);
  });

  test('바뀐 것이 없으면 다시 그리지 않는다', () => {
    const { render, updated } = mount();
    render();
    jest.advanceTimersByTime(5000);
    expect(updated).not.toHaveBeenCalled();
  });
});
