// 실제 AppProvider 콜백으로 「할 일의 하루」 연결을 확인한다 (2026-12-02 Play 리뷰 반영).
// 계산은 todoUtils(todoDay.test.js)가 지키고, 여기서는 훅이 그 계산을 제 자리에서 부르는지만 본다.
// 방식은 resultWiring.test.js와 같다 — AST로 콜백만 꺼내 React 상태 경계에 대역을 끼운다.
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const source = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8');
const ast = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] });
const provider = ast.program.body.find(n => n.declaration?.id?.name === 'AppProvider').declaration;
const callback = (name, bindings) => {
  const declaration = provider.body.body.flatMap(n => n.declarations || []).find(n => n.id.name === name);
  const fn = declaration.init.type === 'CallExpression' ? declaration.init.arguments[0] : declaration.init;
  return new Function(...Object.keys(bindings), `return (${source.slice(fn.start, fn.end)});`)(...Object.values(bindings));
};
const todoUtils = require('../todoUtils');

// React 상태 대역: setX(값 | updater)를 부른 순서대로 바로 적용한다 (같은 렌더에서 훅 선언 순서대로 갱신되는 것과 같은 순서)
const stateOf = (init) => {
  const box = { value: init };
  box.set = (next) => { box.value = typeof next === 'function' ? next(box.value) : next; };
  return box;
};

afterEach(() => jest.useRealTimers());

describe('실제 toggleTodo', () => {
  const run = (todos, settings) => {
    const log = stateOf([]);
    const list = stateOf(todos);
    const toggle = callback('toggleTodo', {
      todos, setTodos: list.set, setTodoLog: log.set, settingsRef: { current: settings },
      currentTodoDay: todoUtils.currentTodoDay, recordTodoLog: todoUtils.recordTodoLog,
    });
    return { toggle, log, list };
  };

  test('새벽 1시 반 체크는 전날(할 일의 하루) 한 일로 기록된다', () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 3, 1, 30) });
    const { toggle, log, list } = run([{ id: 'a', text: '수학 30쪽', scope: 'today', done: false }],
      { todoDayStartHour: 4, lastTodoResetDate: '2026-12-02' });
    toggle('a');
    expect(list.value[0]).toMatchObject({ id: 'a', done: true });
    expect(log.value.map(e => [e.id, e.date])).toEqual([['a', '2026-12-02']]);
  });

  test('자정 기준(0시)이면 예전처럼 달력 날짜', () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 3, 1, 30) });
    const { toggle, log } = run([{ id: 'a', text: 'x', scope: 'today', done: false }],
      { todoDayStartHour: 0, lastTodoResetDate: '2026-12-03' });
    toggle('a');
    expect(log.value.map(e => e.date)).toEqual(['2026-12-03']);
  });
});

describe('실제 rolloverTodoDay (앱 복귀 때 하루 넘김)', () => {
  const tmpl = { id: 'tm', isTemplate: true, repeatDays: [3], text: '영단어 50개' }; // 수요일
  const inst = { id: 'i', text: '영단어 50개', scope: 'today', done: false, templateId: 'tm', createdDate: '2026-12-02' };
  const normal = { id: 'n', text: '수학 30쪽', scope: 'today', done: false };
  const run = (settings, missedInit = [], unread = []) => {
    const todos = stateOf([tmpl, inst, normal]);
    const missed = stateOf(missedInit);
    const set = stateOf(settings);
    const roll = callback('rolloverTodoDay', {
      settingsRef: { current: settings }, setTodos: todos.set, setTodoMissed: missed.set, setSettings: set.set,
      currentTodoDay: todoUtils.currentTodoDay, todoDayStartHourOf: todoUtils.todoDayStartHourOf,
      applyDailyTodoReset: todoUtils.applyDailyTodoReset, mergeTodoMissed: todoUtils.mergeTodoMissed,
      isUnreadable: (name) => unread.includes(name),
    });
    return { roll, todos, missed, set };
  };

  test('못 한 일 기록을 못 읽었으면 넘기지 않는다 — 지운 할 일이 어디에도 안 남는다', () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 3, 9, 0) });
    const r = run({ todoDayStartHour: 4, lastTodoResetDate: '2026-12-02' }, [], ['TODO_MISSED']);
    r.roll();
    expect(r.todos.value.map(t => t.id)).toEqual(['tm', 'i', 'n']);
    expect(r.set.value.lastTodoResetDate).toBe('2026-12-02');
  });

  test('새벽 4시 전 복귀는 아무것도 바꾸지 않는다 — 어제 반복 할 일이 그대로 남는다', () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 3, 1, 30) });
    const r = run({ todoDayStartHour: 4, lastTodoResetDate: '2026-12-02' });
    r.roll();
    expect(r.todos.value.map(t => t.id)).toEqual(['tm', 'i', 'n']);
    expect(r.missed.value).toEqual([]);
    expect(r.set.value.lastTodoResetDate).toBe('2026-12-02');
  });

  test('4시 넘어 복귀하면 리셋하고, 체크 못 한 일을 넘어간 날의 못 한 일로 남긴다', () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 3, 8, 0) });
    const before = [{ id: 'z', date: '2026-12-01', text: '옛 기록' }];
    const r = run({ todoDayStartHour: 4, lastTodoResetDate: '2026-12-02' }, before);
    r.roll();
    expect(r.todos.value.map(t => t.id)).toEqual(['tm', 'n']); // 수요일 반복은 사라지고 일반은 이어진다
    expect(r.missed.value.map(m => [m.id, m.date, m.carried])).toEqual([
      ['z', '2026-12-01', undefined], ['i', '2026-12-02', false], ['n', '2026-12-02', true],
    ]);
    expect(r.set.value.lastTodoResetDate).toBe('2026-12-03');
  });

  test('초기 로드 전(마지막 리셋 날짜 없음)에는 로드 쪽에 맡긴다', () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 3, 8, 0) });
    const r = run({ todoDayStartHour: 4, lastTodoResetDate: '' });
    r.roll();
    expect(r.todos.value.map(t => t.id)).toEqual(['tm', 'i', 'n']);
    expect(r.set.value.lastTodoResetDate).toBe('');
  });
});
