// 고치자마자 앱을 나가도 남는가 — 실제 AppProvider의 자동 저장·위젯 갱신 대목을 통째로 꺼내, 진짜 훅(useSoonOrOnLeave) ·
// 진짜 저장(storage) · 진짜 위젯 체크(widgetTaskHandler) · 진짜 위젯 읽기(widgetData)로 돌린다 (2026-12-24).
// 대역은 시계 · AppState · 기기 저장소 · 작은 React뿐이다. ★나간 뒤에는 시계를 돌리지 않는다★ — 배경에서 JS 타이머가 멎는 것과 같다
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');

const mockR = { slots: null, i: 0, effects: null };
const mockSame = (a, b) => !!a && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
const mockReact = {
  useRef: (init) => { const k = mockR.i++; return (mockR.slots[k] ??= { current: init }); },
  useMemo: (fn, deps) => {
    const k = mockR.i++;
    if (!mockSame(mockR.slots[k]?.deps, deps)) mockR.slots[k] = { deps, value: fn() };
    return mockR.slots[k].value;
  },
  useEffect: (fn, deps) => {
    const { slots } = mockR;
    const k = mockR.i++;
    if (mockSame(slots[k]?.deps, deps)) return;
    mockR.effects.push(() => { slots[k]?.cleanup?.(); slots[k] = { deps, cleanup: fn() }; });
  },
};
jest.mock('react', () => mockReact);
const mockRN = { os: 'android', state: 'active', listeners: new Set() };
jest.mock('react-native', () => ({
  Platform: { get OS() { return mockRN.os; } },
  AppState: {
    get currentState() { return mockRN.state; },
    addEventListener: (_, fn) => { mockRN.listeners.add(fn); return { remove: () => mockRN.listeners.delete(fn) }; },
  },
}));
const mockDisk = { data: new Map(), slow: false, waiting: [], writes: 0 };
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async k => mockDisk.data.get(k) ?? null,
    setItem: async (k, v) => {
      mockDisk.writes += 1;
      if (mockDisk.slow) await new Promise(resolve => mockDisk.waiting.push(resolve));
      mockDisk.data.set(k, v);
    },
    removeItem: async k => { mockDisk.data.delete(k); },
  },
}));
// 위젯 화면·스터디룸은 이 검사와 무관 — 네이티브 모듈을 끌고 오지 않게 막는다
jest.mock('../../widgets/StudyTimeWidget', () => ({ StudyTimeWidget: () => null }));
jest.mock('../../widgets/DDayWidget', () => ({ DDayWidget: () => null }));
jest.mock('../../widgets/SubjectLauncherWidget', () => ({ SubjectLauncherWidget: () => null }));
jest.mock('../../widgets/TodayPlanWidget', () => ({ TodayPlanWidget: () => null }));
jest.mock('../../widgets/TodayTodoWidget', () => ({ TodayTodoWidget: () => null }));
jest.mock('../studyRoom', () => ({ headlessHeartbeat: jest.fn() }));

const storage = require('../storage');
const { withTodoStore } = require('../todoStore');
const { toggleTodoInStorage } = require('../../widgets/widgetTaskHandler');
const { getWidgetData } = require('../../widgets/widgetData');
const useSoonOrOnLeave = require('../../hooks/useSoonOrOnLeave').default;

const source = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8');
const code = n => source.slice(n.start, n.end);
const provider = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] }).program.body
  .find(n => n.declaration?.id?.name === 'AppProvider').declaration.body.body;
const mineCode = code(provider.find(n => n.declarations?.[0].id.name === 'mine').declarations[0].init); // 「지금 화면만 저장한다」
const first = provider.find(n => n.declarations?.[0].id.name === 'autosave');
const last = provider.find(n => n.expression && code(n).includes('updateAllWidgets(active)'));
const block = source.slice(first.start, last.end);
// 돌아왔을 때 위젯에서 체크한 할 일을 다시 읽는 대목
const returning = /consumeWidgetTodoDirty\(\)\.then\([\s\S]*?\n {8}\}\);/.exec(source)[0];

const flush = async () => { for (let i = 0; i < 60; i++) await jest.advanceTimersByTimeAsync(0); };
const disk = name => JSON.parse(mockDisk.data.get(`@yeolgong/${name}`) ?? 'null');
const change = (state) => { mockRN.state = state; [...mockRN.listeners].forEach(fn => fn(state)); };
const PLAN = label => ({ enabled: true, thu: { fixed: [], plans: [{ id: 'p1', label, targetMin: 60 }] } });

// 화면 하나 — 다 읽고 한 번 저장까지 끝난 상태에서 시작한다
async function mount({ os = 'android', state = {} } = {}) {
  Object.assign(mockRN, { os, state: 'active' });
  const slots = [];
  const widgets = []; // 위젯을 그릴 때마다 저장소에서 읽은 것
  const vars = {
    ...storage, ...mockReact, useSoonOrOnLeave, withTodoStore, screenRef: { current: storage.newScreen() },
    loading: false, restoring: false, restoringRef: { current: false }, timers: [], timersRef: { current: [] },
    settings: {}, subjects: [], sessions: [], ddays: [], todos: [], todoLog: [], todoMissed: [], countupFavs: [], favs: [],
    weeklySchedule: null, reviewNotes: [],
    updateAllWidgets: async () => { widgets.push(await getWidgetData()); },
    shouldNudgeBackup: () => false, showToastCustom: () => {}, rolloverTodoDay: () => {},
    ...state,
  };
  storage.openScreen(vars.screenRef.current);
  vars.mine = new Function('scope', `with (scope) { return (${mineCode}); }`)(vars);
  const render = (changes = {}) => {
    Object.assign(vars, changes);
    Object.assign(mockR, { slots, i: 0, effects: [] });
    vars.autosave = new Function('scope', `with (scope) { ${block}\nreturn autosave; }`)(vars);
    mockR.effects.forEach(run => run());
  };
  const setter = name => value => render({ [name]: typeof value === 'function' ? value(vars[name]) : value });
  Object.assign(vars, { setTodos: setter('todos'), setTodoLog: setter('todoLog'), setSettings: setter('settings') });
  render();
  await jest.advanceTimersByTimeAsync(5000);
  widgets.length = 0;
  mockDisk.writes = 0;
  return {
    vars, render, widgets,
    leave: async (to = 'background') => { change(to); await flush(); },
    comeBack: async () => { change('active'); new Function('scope', `with (scope) { ${returning} }`)(vars); await flush(); await jest.advanceTimersByTimeAsync(5000); },
  };
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 24, 15, 0) }); // 목요일
  Object.assign(mockDisk, { data: new Map(), slow: false, waiting: [], writes: 0 });
  mockRN.listeners.clear();
  storage.resetReadState();
});
afterEach(() => jest.useRealTimers());

describe('자동 저장', () => {
  test('안드로이드: 고치고 0.5초 안에 나가면 그 자리에서 저장한다', async () => {
    const app = await mount();
    app.render({ todos: [{ id: 'a', text: '수학 30쪽' }], weeklySchedule: PLAN('영어'), settings: { dailyGoalMin: 300 }, reviewNotes: [{ id: 'n' }] });
    await jest.advanceTimersByTimeAsync(100);
    expect(disk('todos')).toEqual([]);
    await app.leave();
    expect(disk('todos')).toEqual([{ id: 'a', text: '수학 30쪽' }]);
    expect(disk('weeklySchedule').thu.plans[0].label).toBe('영어');
    expect(disk('settings')).toEqual({ dailyGoalMin: 300 });
    expect(disk('reviewNotes')).toEqual([{ id: 'n' }]);
  });

  test('아이폰: 앱 전환 화면(inactive)에서 이미 저장하고, 이어지는 background에서 또 하지 않는다', async () => {
    const app = await mount({ os: 'ios' });
    app.render({ todos: [{ id: 'a', text: '수학 30쪽' }] });
    await app.leave('inactive');
    expect(disk('todos')).toHaveLength(1);
    const writes = mockDisk.writes;
    await app.leave('background');
    expect(mockDisk.writes).toBe(writes);
  });

  test('앱 안에 있으면 전처럼 0.5초 뒤, 연달아 고쳐도 마지막 모습으로 한 번', async () => {
    const app = await mount();
    for (const text of ['수', '수학', '수학 30쪽']) {
      app.render({ todos: [{ id: 'a', text }] });
      await jest.advanceTimersByTimeAsync(400);
      expect(mockDisk.writes).toBe(0);
    }
    await jest.advanceTimersByTimeAsync(100);
    expect(disk('todos')[0].text).toBe('수학 30쪽');
    const writes = mockDisk.writes;
    await jest.advanceTimersByTimeAsync(5000);
    expect(mockDisk.writes).toBe(writes);
  });

  test('고친 것이 없으면 나가도 쓰지 않는다', async () => {
    const app = await mount();
    await app.leave();
    expect(mockDisk.writes).toBe(0);
    expect(app.widgets).toHaveLength(0);
  });

  test('나간 뒤에 늦게 반영된 값도 바로 저장한다', async () => {
    const app = await mount();
    await app.leave();
    app.render({ todos: [{ id: 'a', text: '늦게 들어온 것' }] });
    await flush();
    expect(disk('todos')).toHaveLength(1);
  });

  test('할 일을 더하자마자 나가 위젯에서 다른 할 일을 체크해도 둘 다 남는다', async () => {
    const old = { id: 'old', text: '단어 30개', scope: 'today', done: false };
    const app = await mount({ state: { todos: [old] } });
    app.render({ todos: [old, { id: 'new', text: '방금 더한 것', scope: 'today', done: false }] });
    await app.leave();
    await toggleTodoInStorage('old');
    await app.comeBack();
    expect(app.vars.todos.map(t => [t.id, t.done])).toEqual([['old', true], ['new', false]]);
    expect(disk('todos').map(t => [t.id, t.done])).toEqual([['old', true], ['new', false]]);
  });
});

// 안드로이드는 앱이 살아 있는 채 화면만 새로 만들 수 있다 — 앞 화면의 0.5초 뒤 저장이 새 화면이 읽은 뒤에 돌 수 있다 (2026-12-28)
describe('화면만 새로 만들어질 때', () => {
  const openNext = async () => { // 새 화면의 처음 읽기 — 순서는 useAppState의 초기 로드와 같다(storageGuard.test.js가 그 줄을 그대로 돌린다)
    const no = storage.newScreen();
    await withTodoStore(() => {});
    storage.openScreen(no);
    storage.resetReadState({ remount: true });
    return storage.loadTodos();
  };

  test('앞 화면이 못 읽어 비워 둔 할 일을, 새 화면이 잘 읽은 뒤에 쓰지 않는다', async () => {
    mockDisk.data.set('@yeolgong/todos', '{broken');
    expect(await storage.loadTodos()).toEqual([]);
    const app = await mount(); // 앞 화면 — 저장은 막혀 있다
    mockDisk.data.set('@yeolgong/todos', '[{"id":"old"}]'); // 이번에는 읽힌다(잠깐의 실패였다)
    app.render({ settings: { dailyGoalMin: 300 } });
    await jest.advanceTimersByTimeAsync(100); // 0.4초 뒤에 저장하려던 참에
    expect(await openNext()).toEqual([{ id: 'old' }]);
    await jest.advanceTimersByTimeAsync(5000);
    expect(disk('todos')).toEqual([{ id: 'old' }]);
    expect(disk('settings')).not.toEqual({ dailyGoalMin: 300 }); // 다른 것도 앞 화면은 쓰지 않는다
    await app.leave();
    expect(disk('todos')).toEqual([{ id: 'old' }]);
  });

  test('나가면서 고친 것은 새 화면이 읽는다', async () => {
    const app = await mount();
    app.render({ todos: [{ id: 'a', text: '방금 더한 것' }] });
    await jest.advanceTimersByTimeAsync(100);
    change('background'); // 글자 크기를 바꾸려고 설정 앱으로 나간 순간 — 아직 다 쓰지 않았다
    expect(await openNext()).toEqual([{ id: 'a', text: '방금 더한 것' }]);
  });

  test('위젯 표시를 확인하느라 3초 넘게 멎었던 앞 화면의 저장도, 그사이 새 화면이 읽었으면 쓰지 않는다', async () => {
    mockDisk.data.set('@yeolgong/todos', '{broken');
    await storage.loadTodos();
    const app = await mount();
    mockDisk.data.set('@yeolgong/todos', '[{"id":"old"}]');
    let answer; app.vars.consumeWidgetTodoDirty = () => new Promise(resolve => { answer = resolve; });
    app.render({ settings: { dailyGoalMin: 300 } });
    await jest.advanceTimersByTimeAsync(600);
    const next = openNext();
    await jest.advanceTimersByTimeAsync(3100);
    expect(await next).toEqual([{ id: 'old' }]);
    answer(false);
    await flush();
    expect(disk('todos')).toEqual([{ id: 'old' }]);
  });
});

// 앱이 뒤에 살아 있으면 위젯의 체크도 같은 JS에서 돈다. 안드로이드는 위젯을 누르는 순간 멈춰 있던 앱의 시계도 함께 깨어나,
// 뒤에서 끝난 타이머를 그때 기록하고 자동 저장을 부른다 — 「공부 끝 → 위젯에서 할 일 체크」에서 둘이 겹친다 (2026-12-24)
describe('위젯에서 체크하는 사이 앱이 저장해도', () => {
  const old = { id: 'old', text: '단어 30개', scope: 'today', done: false };
  const recorded = { sessions: [{ id: 's1' }] }; // 뒤에서 끝난 타이머의 기록
  const steps = async (n) => { for (let i = 0; i < n; i++) await Promise.resolve(); };

  test('체크한 뒤 앱의 다른 값이 바뀌면 — 옛 목록을 쓰지 않고 다시 읽는다', async () => {
    const app = await mount({ state: { todos: [old] } });
    await app.leave();
    await toggleTodoInStorage('old');
    app.render(recorded);
    await flush();
    expect(app.vars.todos[0].done).toBe(true); // 돌아오기 전에 이미 읽었다
    expect(disk('todos')[0].done).toBe(true);
    await app.comeBack();
    expect(app.vars.todos[0].done).toBe(true);
    expect(disk('todoLog')).toHaveLength(1);
  });

  test('체크를 쓰는 도중 어느 틈에 겹쳐도 체크가 남고, 위젯도 체크된 모습으로 그린다', async () => {
    for (let gap = 0; gap <= 40; gap++) {
      Object.assign(mockDisk, { data: new Map() });
      mockRN.listeners.clear();
      storage.resetReadState();
      const app = await mount({ state: { todos: [old] } });
      await app.leave();
      const toggling = toggleTodoInStorage('old');
      await steps(gap);
      app.render(recorded);
      await toggling;
      await flush();
      const drawn = app.widgets.map(w => w.todos[0].done);
      await app.comeBack();
      expect({ gap, screen: app.vars.todos[0].done, disk: disk('todos')[0].done, log: disk('todoLog').length, drawn: drawn.at(-1) })
        .toEqual({ gap, screen: true, disk: true, log: 1, drawn: true });
    }
  });

  test('저장할 것이 없이 위젯만 다시 그릴 때도(쉬는 시간이 끝남 등) 체크를 다 쓴 다음에 읽는다', async () => {
    for (let gap = 0; gap <= 20; gap++) {
      Object.assign(mockDisk, { data: new Map() });
      mockRN.listeners.clear();
      storage.resetReadState();
      const app = await mount({ state: { todos: [old], timers: [{ id: 't', type: 'pomodoro', status: 'running', pomoPhase: 'break' }] } });
      await app.leave();
      const toggling = toggleTodoInStorage('old');
      await steps(gap);
      app.render({ timers: [{ id: 't', type: 'pomodoro', status: 'running', pomoPhase: 'work' }] });
      await toggling;
      await flush();
      expect({ gap, drawn: app.widgets.map(w => w.todos[0].done) }).toEqual({ gap, drawn: [true] });
    }
  });

  test('앞의 일이 영영 답하지 않아도 그 뒤의 할 일은 저장한다', async () => {
    const app = await mount();
    withTodoStore(() => new Promise(() => {}));
    app.render({ todos: [old] });
    await jest.advanceTimersByTimeAsync(500);
    expect(disk('todos')).toEqual([]);
    await jest.advanceTimersByTimeAsync(3000);
    expect(disk('todos')).toHaveLength(1);
  });

  test('기다리는 사이 백업 복원이 시작되면 옛 할 일을 쓰지 않는다', async () => {
    const app = await mount();
    let done;
    withTodoStore(() => new Promise(resolve => { done = resolve; }));
    app.render({ todos: [old] });
    await jest.advanceTimersByTimeAsync(500);
    app.vars.restoringRef.current = true;
    done();
    await flush();
    expect(disk('todos')).toEqual([]);
  });
});

describe('백업 복원', () => {
  test('복원을 시작하면 기다리던 저장을 버린다 — 나가도 옛 화면의 값을 쓰지 않는다', async () => {
    const app = await mount();
    app.render({ todos: [{ id: 'a', text: '옛 화면의 것' }] });
    app.vars.autosave.drop(); // beginBackupRestore가 하는 일 (resultWiring.test.js)
    app.vars.restoringRef.current = true;
    await app.leave();
    expect(disk('todos')).toEqual([]);
    app.render({ restoring: true });
    await jest.advanceTimersByTimeAsync(5000);
    expect(disk('todos')).toEqual([]);
  });

  test('버린 뒤 화면이 한 번 더 그려져 새로 기다리게 돼도, 복원 중에는 쓰지 않는다', async () => {
    const app = await mount();
    app.vars.restoringRef.current = true;
    app.render({ todos: [{ id: 'a', text: '옛 화면의 것' }] });
    await app.leave();
    expect(disk('todos')).toEqual([]);
  });

  test('복원이 끝나면 다시 저장한다', async () => {
    const app = await mount();
    app.vars.restoringRef.current = true;
    app.render({ restoring: true });
    app.vars.restoringRef.current = false;
    app.render({ restoring: false, todos: [{ id: 'b', text: '복원한 것' }] });
    await jest.advanceTimersByTimeAsync(500);
    expect(disk('todos')).toEqual([{ id: 'b', text: '복원한 것' }]);
  });
});

describe('홈 화면 위젯', () => {
  test('계획을 고치고 바로 나가면, 위젯이 고친 계획을 그린다', async () => {
    const app = await mount({ state: { weeklySchedule: PLAN('옛 계획') } });
    app.render({ weeklySchedule: PLAN('새 계획') });
    await jest.advanceTimersByTimeAsync(100);
    await app.leave();
    expect(app.widgets.map(w => w.plans.map(p => p.label))).toEqual([['새 계획']]);
  });

  test('저장이 아직 안 끝났으면 다 쓴 다음에 그린다', async () => {
    const app = await mount({ state: { weeklySchedule: PLAN('옛 계획') } });
    mockDisk.slow = true;
    app.render({ weeklySchedule: PLAN('새 계획') });
    await jest.advanceTimersByTimeAsync(600); // 저장은 시작했고 위젯은 아직 기다리는 때
    await app.leave();
    expect(app.widgets).toHaveLength(0);
    mockDisk.slow = false;
    mockDisk.waiting.splice(0).forEach(done => done());
    await flush();
    expect(app.widgets.map(w => w.plans.map(p => p.label))).toEqual([['새 계획']]);
  });

  test('앱 안에 있으면 전처럼 0.9초 뒤 한 번', async () => {
    const app = await mount({ state: { weeklySchedule: PLAN('옛 계획') } });
    app.render({ weeklySchedule: PLAN('새 계획') });
    await jest.advanceTimersByTimeAsync(800);
    expect(app.widgets).toHaveLength(0);
    await jest.advanceTimersByTimeAsync(4000);
    expect(app.widgets).toHaveLength(1);
  });
});

describe('훅만', () => {
  const hook = (work) => {
    const slots = [];
    const render = (deps, ready = true) => {
      Object.assign(mockR, { slots, i: 0, effects: [] });
      const api = useSoonOrOnLeave(work, 500, ready, deps);
      mockR.effects.forEach(run => run());
      return api;
    };
    return { render, unmount: () => slots.forEach(s => s?.cleanup?.()) };
  };

  test('한 번 실패해도(또는 영영 답이 없어도) 다음 것은 한다', async () => {
    mockRN.state = 'active';
    const work = jest.fn()
      .mockImplementationOnce(() => { throw new Error('꽉 참'); })
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockImplementation(async () => {});
    const { render } = hook(work);
    const api = render([1]);
    await expect(api.flush()).resolves.toBeUndefined();
    render([2]);
    change('background');
    mockRN.state = 'active';
    render([3]);
    await jest.advanceTimersByTimeAsync(500);
    expect(work).toHaveBeenCalledTimes(3);
  });

  test('돌려주는 것은 다시 그려도 같은 것이다 — 오래 산 콜백이 쥐고 있어도 된다', () => {
    mockRN.state = 'active';
    const { render } = hook(async () => {});
    expect(render([1])).toBe(render([2]));
  });

  test('쉬라고 하면(ready 거짓) 기다리던 것을 버리고, 나가도 하지 않는다', async () => {
    mockRN.state = 'active';
    const work = jest.fn(async () => {});
    const { render } = hook(work);
    render([1]);
    render([1], false);
    change('background');
    await jest.advanceTimersByTimeAsync(5000);
    expect(work).not.toHaveBeenCalled();
  });

  test('화면이 사라지면 더 듣지 않는다', () => {
    const before = mockRN.listeners.size;
    const { render, unmount } = hook(async () => {});
    render([1]);
    expect(mockRN.listeners.size).toBe(before + 1);
    unmount();
    expect(mockRN.listeners.size).toBe(before);
  });
});
