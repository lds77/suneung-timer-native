// 플래너 알림 · 공부 리마인더 배선 — 실제 AppProvider에서 「무엇을(sync) · 얼마 뒤에 · 언제부터 · 무엇이 바뀌면(deps)」을 AST로 꺼내,
// 진짜 훅(useNotifResync) · 진짜 맞추기(notifSync) · 진짜 목록 계산으로 돌린다 (2026-12-22 점검, 2026-12-23 배선을 훅으로 옮김).
// 대역은 시계 · AppState · OS 예약 저장소 · 작은 React뿐이다. 목록 계산과 맞추기의 낱낱은 plannerNotif · studyReminderNotif · notifSync.test.js
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');

// 작은 React — 그리는 화면 하나의 칸을 slots에 두고, 의존값이 달라진 effect만 정리하고 다시 돌린다
const mockR = { slots: null, i: 0, effects: null };
const mockSame = (a, b) => !!a && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
jest.mock('react', () => ({
  useRef: (init) => { const k = mockR.i++; return (mockR.slots[k] ??= { current: init }); },
  useCallback: (fn, deps) => {
    const k = mockR.i++;
    if (!mockSame(mockR.slots[k]?.deps, deps)) mockR.slots[k] = { deps, fn };
    return mockR.slots[k].fn;
  },
  useEffect: (fn, deps) => {
    const { slots } = mockR;
    const k = mockR.i++;
    if (mockSame(slots[k]?.deps, deps)) return;
    mockR.effects.push(() => { slots[k]?.cleanup?.(); slots[k] = { deps, cleanup: fn() }; });
  },
}));
const mockRN = { os: 'android', state: 'active', listeners: new Set() };
jest.mock('react-native', () => ({
  Platform: { get OS() { return mockRN.os; } },
  AppState: {
    get currentState() { return mockRN.state; },
    addEventListener: (_, fn) => { mockRN.listeners.add(fn); return { remove: () => mockRN.listeners.delete(fn) }; },
  },
}));

const source = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8');
const ast = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] });
const provider = ast.program.body.find(n => n.declaration?.id?.name === 'AppProvider').declaration.body.body;
const code = n => source.slice(n.start, n.end);
const inModule = ast.program.body.flatMap(n => n.declarations || []);
const inProvider = provider.flatMap(n => n.declarations || []);
const declared = name => [...inModule, ...inProvider].find(d => d.id.name === name)?.init;
const resyncCall = sync => provider.map(n => n.expression)
  .filter(e => e?.callee?.name === 'useNotifResync' && e.arguments[0].name === sync);
const PLANNER = 'schedulePlannerReminders';
const STUDY = 'scheduleStudyReminders';

const flush = async () => { for (let i = 0; i < 60; i++) await jest.advanceTimersByTimeAsync(0); };
const DAY = 24 * 60 * 60 * 1000;

// 화면 하나. 대역에 없는 이름은 훅에서 선언을 찾아 쓴다 (useRef는 빈 ref로, useCallback·함수는 실제 코드로, useMemo는 의존값까지 실제로).
// remountOf: 같은 프로세스에서 다시 만들어진 화면 — 모듈에 있는 것(맞추기 줄)과 기기는 그대로다
function mount({ sync = PLANNER, weeklySchedule, settings = {}, sessions = [], loading = false, os = 'android', store, appState = 'active', remountOf }) {
  Object.assign(mockRN, { os, state: appState });
  const shared = remountOf?.shared ?? { store: store ?? new Map(), device: { slow: false, fails: new Set(), waiting: [] } };
  const { device } = shared; // slow: 예약의 답을 붙잡아 두었다가 release()로 푼다. fails: 그 종류의 부탁이 실패한다
  const calls = [];
  let runs = 0; // 맞춘 횟수 — 맞출 때마다 기기에 목록을 한 번 묻는다
  const bodies = new Map(); // id → 마지막에 건 문구
  const ask = async (kind, id) => {
    if (id) calls.push(`${kind} ${id}`); else runs += 1;
    if (kind === 'schedule' && device.slow) await new Promise(resolve => device.waiting.push(resolve));
    if (device.fails.has(kind)) throw new Error(kind);
  };
  const vars = {
    ...require('../format'), ...require('../plannerNotif'), ...require('../studyReminderNotif'), ...require('../notifSync'),
    loading, weeklySchedule, sessions, settings: { notifEnabled: true, plannerNotifEnabled: true, ...settings },
    Platform: { OS: os },
    Notifications: {
      SchedulableTriggerInputTypes: { DATE: 'date' },
      scheduleNotificationAsync: async (r) => {
        await ask('schedule', r.identifier);
        shared.store.set(r.identifier, r.trigger.date.getTime());
        bodies.set(r.identifier, r.content.body);
        return r.identifier;
      },
      cancelScheduledNotificationAsync: async (id) => { await ask('cancel', id); shared.store.delete(id); },
      getAllScheduledNotificationsAsync: async () => { await ask('list'); return [...shared.store.keys()].map(identifier => ({ identifier })); },
    },
  };
  vars.weeklyScheduleRef = { current: weeklySchedule };
  vars.settingsRef = { current: vars.settings };
  vars.sessionsRef = { current: sessions };
  const evaluate = node => new Function('scope', `with (scope) { return (${code(node)}); }`)(scope);
  const memo = new Map();
  const scope = new Proxy(vars, {
    has: (t, k) => k in t || (typeof k === 'string' && !!declared(k)),
    get: (t, k) => {
      if (k === Symbol.unscopables) return undefined;
      if (k in t) return t[k];
      const init = declared(k);
      const hook = init.callee?.name;
      if (hook === 'useMemo') {
        const deps = evaluate(init.arguments[1]);
        if (!mockSame(memo.get(k)?.deps, deps)) memo.set(k, { deps, value: evaluate(init.arguments[0])() });
        return memo.get(k).value;
      }
      if (init.type === 'CallExpression' && !hook) return evaluate(init); // 그릴 때마다 다시 세는 값 (sessions.filter(…))
      t[k] = hook === 'useRef' ? { current: init.arguments[0] ? evaluate(init.arguments[0]) : undefined }
        : evaluate(hook === 'useCallback' ? init.arguments[0] : init);
      return t[k];
    },
  });
  // 모듈에 있는 줄은 다시 만들어진 화면도 같이 쓴다
  if (remountOf) vars.syncNotifs = remountOf.vars.syncNotifs;
  else void scope.syncNotifs;

  const [call] = resyncCall(sync);
  const resync = require('../../hooks/useNotifResync').default;
  const slots = [];
  const render = (changes = {}) => {
    Object.assign(vars, changes);
    vars.weeklyScheduleRef.current = vars.weeklySchedule;
    vars.settingsRef.current = vars.settings;
    vars.sessionsRef.current = vars.sessions;
    Object.assign(mockR, { slots, i: 0, effects: [] });
    resync(...call.arguments.map(evaluate));
    mockR.effects.forEach(run => run());
  };
  render();
  const change = (state) => { mockRN.state = state; [...mockRN.listeners].forEach(fn => fn(state)); };
  const unmount = () => slots.forEach(s => s?.cleanup?.());
  // 걸려 있는 알림 — [id, 'MM-DD HH:MM']. 플래너·리마인더 id 끝의 날짜는 울리는 날과 같은지 보고 뗀다
  const pending = () => [...shared.store].sort((a, b) => a[1] - b[1]).map(([id, ms]) => {
    const d = new Date(ms);
    const p = n => String(n).padStart(2, '0');
    const dated = `-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    return `${/^(planner|reminder)-/.test(id) && id.endsWith(dated) ? id.slice(0, -dated.length) : id} ${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  });
  const release = async () => { device.slow = false; device.waiting.splice(0).forEach(fn => fn()); await flush(); };
  return { render, change, unmount, pending, calls, runs: () => runs, bodies, store: shared.store, shared, vars, device, release };
}

// 2026-12-22 화요일 09시. 화 15시 수학, 수 17시 영어, 목 18시 과학. 오늘과 내일 것이 걸린다
const plan = (id, start, over = {}) => ({ id, label: id, start, end: '23:30', targetMin: 60, ...over });
const WS = { enabled: true, tue: { fixed: [], plans: [plan('수학', '15:00')] }, wed: { fixed: [], plans: [plan('영어', '17:00')] },
  thu: { fixed: [], plans: [plan('과학', '18:00')] } };
const TUE = ['planner-pre-수학 12-22 14:50', 'planner-start-수학 12-22 15:00'];
const WED = ['planner-pre-영어 12-23 16:50', 'planner-start-영어 12-23 17:00'];
const THU = ['planner-pre-과학 12-24 17:50', 'planner-start-과학 12-24 18:00'];
const clockTo = (day, h, m = 0, s = 0) => jest.setSystemTime(new Date(2026, 11, day, h, m, s));
// 시각이 된 알림은 OS가 울리고 비운다
const ring = app => [...app.store].forEach(([id, ms]) => { if (ms <= Date.now()) app.store.delete(id); });
beforeEach(() => { jest.useFakeTimers(); mockRN.listeners.clear(); clockTo(22, 9); });
afterEach(() => jest.useRealTimers());

test('두 묶음 모두 이 훅으로 이어져 있고, 맞추는 줄은 모듈에 하나다', () => {
  expect([PLANNER, STUDY].map(sync => resyncCall(sync).length)).toEqual([1, 1]);
  expect(inModule.filter(d => d.id.name === 'syncNotifs')).toHaveLength(1);
  expect(inProvider.some(d => d.id.name === 'syncNotifs')).toBe(false);
});

describe.each(['android', 'ios'])('날이 바뀌면 그날부터 이틀치로 다시 건다 (%s)', (os) => {
  const started = async () => {
    const app = mount({ weeklySchedule: WS, os });
    await jest.advanceTimersByTimeAsync(1500);
    expect(app.pending()).toEqual([...TUE, ...WED]);
    return app;
  };
  // 배경에 있는 동안 JS 타이머는 돌지 않는다 — 시계만 옮긴다
  const away = (app, day, h) => { app.change('background'); clockTo(day, h); ring(app); };

  test('하루 동안 앱을 안 열어도 다음 날 것이 온다 — 이틀째부터는 없다', async () => {
    const app = await started();
    away(app, 23, 8);
    expect(app.pending()).toEqual(WED);
    away(app, 24, 8);
    expect(app.pending()).toEqual([]);
  });
  test('배경에 둔 채 다음 날 돌아오면 그다음 날 것이 더 걸리고, 이미 걸린 것은 만지지 않는다', async () => {
    const app = await started();
    away(app, 23, 8);
    app.calls.length = 0;
    app.change('active');
    await flush();
    expect(app.pending()).toEqual([...WED, ...THU]);
    expect(app.calls).toEqual(['schedule planner-pre-과학-2026-12-24', 'schedule planner-start-과학-2026-12-24']);
  });
  test('며칠 뒤에 돌아와도 그날부터 이틀치만 걸린다', async () => {
    const app = await started();
    away(app, 29, 8); // 다음 주 화요일
    app.change('active');
    await flush();
    expect(app.pending()).toEqual(['planner-pre-수학 12-29 14:50', 'planner-start-수학 12-29 15:00',
      'planner-pre-영어 12-30 16:50', 'planner-start-영어 12-30 17:00']);
  });
  test('켜 둔 채 자정을 넘기면 1분 안에 그다음 날 것이 더 걸린다', async () => {
    const app = await started();
    clockTo(22, 23, 59);
    ring(app);
    await jest.advanceTimersByTimeAsync(2 * 60000);
    expect(app.pending()).toEqual([...WED, ...THU]);
  });
  test('같은 날 나갔다 오거나 켜 두는 동안에는 다시 맞추지 않는다', async () => {
    const app = await started();
    app.change('background');
    clockTo(22, 11);
    app.change('active');
    await jest.advanceTimersByTimeAsync(10 * 60000);
    expect(app.runs()).toBe(1);
    expect(app.pending()).toEqual([...TUE, ...WED]);
  });
  test('플래너 알림을 꺼 두었으면 날이 바뀌어도 걸지 않는다', async () => {
    const app = mount({ weeklySchedule: WS, os, settings: { plannerNotifEnabled: false } });
    await jest.advanceTimersByTimeAsync(1500);
    away(app, 23, 8);
    app.change('active');
    await flush();
    expect(app.pending()).toEqual([]);
  });
  test('화면을 떠나면(언마운트) 지켜보기도 끝난다', async () => {
    const app = await started();
    app.unmount();
    away(app, 23, 8);
    app.change('active');
    await jest.advanceTimersByTimeAsync(2 * 60000);
    expect(app.pending()).toEqual(WED); // 목요일 것은 걸지 않는다
  });
});

test('아이폰은 배경에서 소리로 JS가 살아 있어도 쉬고, 돌아올 때 건다 (iosInBackground 규칙)', async () => {
  const app = mount({ weeklySchedule: WS, os: 'ios' });
  await jest.advanceTimersByTimeAsync(1500);
  app.change('background');
  clockTo(22, 23, 59);
  ring(app);
  await jest.advanceTimersByTimeAsync(2 * 60000);
  expect(app.pending()).toEqual(WED);
  app.change('active');
  await flush();
  expect(app.pending()).toEqual([...WED, ...THU]);
});

test('다시 걸 때 다른 알림은 건드리지 않는다', async () => {
  const app = mount({ weeklySchedule: WS });
  await jest.advanceTimersByTimeAsync(1500);
  const others = ['complete-tmr_1', 'phase-tmr_1-1', 'reminder-daily-2026-12-24', 'report-weekly', 'report-monthly', 'away-now'];
  others.forEach(id => app.store.set(id, Date.now() + 5 * DAY));
  clockTo(23, 8);
  ring(app);
  app.change('active');
  await flush();
  expect([...app.store.keys()]).toEqual(expect.arrayContaining(others));
  expect(app.pending().filter(p => p.startsWith('planner-'))).toEqual([...WED, ...THU]);
});

// 안드로이드는 배경에서 JS 타이머가 멈춘다 — 나간 뒤에는 시간을 흘리지 않고(flush만) 결과를 본다
describe('1.5초를 기다리는 사이에 앱을 나간다', () => {
  const edited = { ...WS, tue: { fixed: [], plans: [plan('국어', '16:00')] } };
  const KOR = ['planner-pre-국어 12-22 15:50', 'planner-start-국어 12-22 16:00'];

  test('계획을 바꾸고 바로 나가도 새 계획이 걸리고 지운 계획은 없어진다', async () => {
    const app = mount({ weeklySchedule: WS });
    await jest.advanceTimersByTimeAsync(1500);
    app.render({ weeklySchedule: edited });
    await jest.advanceTimersByTimeAsync(300);
    app.change('background');
    await flush();
    expect(app.pending()).toEqual([...KOR, ...WED]);
  });
  test('알림을 끄고 바로 나가도 걸려 있던 것이 지워진다', async () => {
    const app = mount({ weeklySchedule: WS });
    await jest.advanceTimersByTimeAsync(1500);
    app.render({ settings: { notifEnabled: true, plannerNotifEnabled: false } });
    app.change('background');
    await flush();
    expect(app.pending()).toEqual([]);
  });
  test('앱을 켜고 1.5초 안에 나가도 그날 알림이 걸린다 (켤 때 예약을 모두 지운다)', async () => {
    const app = mount({ weeklySchedule: WS });
    await jest.advanceTimersByTimeAsync(400);
    app.change('background');
    await flush();
    expect(app.pending()).toEqual([...TUE, ...WED]);
  });
  test('다 불러오기 전에 나갔어도 불러오기가 끝나면 바로 건다', async () => {
    const app = mount({ weeklySchedule: WS, appState: 'background' });
    await flush();
    expect(app.pending()).toEqual([...TUE, ...WED]);
  });
  test('기다리는 것이 없으면 나갈 때 아무것도 하지 않고, 나갈 때 한 번 했으면 돌아와서 또 하지 않는다', async () => {
    const app = mount({ weeklySchedule: WS });
    app.change('background');
    await flush();
    app.change('active');
    await jest.advanceTimersByTimeAsync(5000);
    app.change('background');
    await flush();
    expect(app.runs()).toBe(1);
  });
});

describe('내일 것까지 미리 건다', () => {
  const start = async (over = {}) => {
    const app = mount({ weeklySchedule: WS, ...over });
    await jest.advanceTimersByTimeAsync(1500);
    return app;
  };
  test('내일 계획을 고치거나 지우면 내일 것만 바뀐다', async () => {
    const app = await start();
    app.render({ weeklySchedule: { ...WS, wed: { fixed: [], plans: [plan('영어', '20:00')] } } });
    await jest.advanceTimersByTimeAsync(1500);
    expect(app.pending()).toEqual([...TUE, 'planner-pre-영어 12-23 19:50', 'planner-start-영어 12-23 20:00']);
    app.render({ weeklySchedule: { ...WS, wed: { fixed: [], plans: [plan('영어', '20:00', { skipWeeks: ['2026-12-20'] })] } } });
    app.change('background');
    await flush();
    expect(app.pending()).toEqual(TUE);
  });
  test('플래너 알림이나 시간표를 끄면 이틀치가 모두 지워진다', async () => {
    const app = await start();
    app.render({ settings: { notifEnabled: true, plannerNotifEnabled: false } });
    await jest.advanceTimersByTimeAsync(1500);
    expect(app.pending()).toEqual([]);
    const off = await start();
    off.render({ weeklySchedule: { ...WS, enabled: false } });
    await jest.advanceTimersByTimeAsync(1500);
    expect(off.pending()).toEqual([]);
  });
  test('앱을 업데이트하기 전에 걸린 옛 id(날짜 없음)는 지워져 두 번 울리지 않는다', async () => {
    const store = new Map([['planner-start-수학', new Date(2026, 11, 22, 15).getTime()]]);
    expect((await start({ store })).pending()).toEqual([...TUE, ...WED]);
  });
  test('아이폰은 예약 자리(앱당 64개)를 남기려고 내일 것을 덜 건다 — 안드로이드는 다 건다', async () => {
    const full = n => ({ fixed: [], plans: Array.from({ length: n }, (_, i) => plan(`${i}`, `${String(10 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)) });
    const weeklySchedule = { enabled: true, tue: full(12), wed: full(12) };
    const ofDay = (app, day) => app.pending().filter(p => p.includes(` 12-${day} `)).length;
    const ios = await start({ weeklySchedule, os: 'ios' });
    expect([ofDay(ios, 22), ofDay(ios, 23)]).toEqual([24, 0]); // 오늘 것은 줄이지 않는다
    const light = await start({ weeklySchedule: { ...weeklySchedule, tue: full(6) }, os: 'ios' });
    expect([ofDay(light, 22), ofDay(light, 23)]).toEqual([12, 8]);
    const android = await start({ weeklySchedule });
    expect([ofDay(android, 22), ofDay(android, 23)]).toEqual([24, 24]);
  });
});

describe('겹친 재예약과 남은 예약', () => {
  const two = { ...WS, tue: { fixed: [], plans: [plan('수학', '15:00'), plan('국어', '16:00')] } };

  // 앞 재예약이 아직 걸고 있는 동안 바꾸고 나간다
  const whileScheduling = async (changes) => {
    const app = mount({ weeklySchedule: two });
    app.device.slow = true;
    await jest.advanceTimersByTimeAsync(1500);
    app.render(changes);
    app.change('background');
    await flush();
    await app.release();
    return app.pending();
  };
  test('거는 도중에 계획을 지우고 나가도 지운 계획이 살아남지 않는다', async () => {
    expect(await whileScheduling({ weeklySchedule: WS })).toEqual([...TUE, ...WED]);
  });
  test('거는 도중에 플래너 알림을 끄고 나가면 하나도 남지 않는다', async () => {
    expect(await whileScheduling({ settings: { notifEnabled: true, plannerNotifEnabled: false } })).toEqual([]);
  });
  test('앱이 새로 켜져 건 것을 잊었어도, 이제 없는 계획의 예약을 찾아 지운다', async () => {
    const first = mount({ weeklySchedule: two });
    await jest.advanceTimersByTimeAsync(1500);
    first.unmount();
    const again = mount({ weeklySchedule: WS, store: first.store });
    again.store.set('complete-tmr_1', Date.now() + DAY);
    await jest.advanceTimersByTimeAsync(1500);
    expect(again.pending()).toEqual([...TUE, 'complete-tmr_1 12-23 09:00', ...WED]);
  });
  test('예약 목록을 못 읽어도 이번에 건 것은 지울 수 있다', async () => {
    const app = mount({ weeklySchedule: two });
    await jest.advanceTimersByTimeAsync(1500);
    app.device.fails.add('list');
    app.render({ weeklySchedule: WS });
    await jest.advanceTimersByTimeAsync(1500);
    expect(app.pending()).toEqual([...TUE, ...WED]);
  });
  test('계획을 곧 시작하도록 앞당기면 옛 시각의 「시작 10분 전」이 남지 않는다', async () => {
    clockTo(22, 18);
    const at = start => ({ ...WS, tue: { fixed: [], plans: [plan('수학', start)] } });
    const app = mount({ weeklySchedule: at('20:00') });
    await jest.advanceTimersByTimeAsync(1500);
    app.render({ weeklySchedule: at('18:05') }); // 10분 전(17:55)은 이미 지났다
    await jest.advanceTimersByTimeAsync(1500);
    expect(app.pending()).toEqual(['planner-start-수학 12-22 18:05', ...WED]);
  });
  test('그대로인 계획은 지웠다 거는 틈 없이 바로 바꿔 건다', async () => {
    const app = mount({ weeklySchedule: WS });
    await jest.advanceTimersByTimeAsync(1500);
    app.render({ weeklySchedule: two });
    await jest.advanceTimersByTimeAsync(1500);
    expect(app.calls.filter(c => c.startsWith('cancel'))).toEqual([]);
    expect(app.pending()).toEqual([...TUE, 'planner-pre-국어 12-22 15:50', 'planner-start-국어 12-22 16:00', ...WED]);
  });
  test('지운 계획의 알림부터 치우고 나서 건다 — 새로 거는 동안 지운 것이 울리지 않는다', async () => {
    const app = mount({ weeklySchedule: two });
    await jest.advanceTimersByTimeAsync(1500);
    app.calls.length = 0;
    app.render({ weeklySchedule: WS });
    await jest.advanceTimersByTimeAsync(1500);
    const lastCancel = app.calls.findLastIndex(c => c.startsWith('cancel'));
    expect(app.calls.slice(0, lastCancel + 1).every(c => c.startsWith('cancel') && c.includes('국어'))).toBe(true);
    expect(lastCancel).toBe(1);
  });
  test('화면이 다시 만들어져도(프로세스는 그대로) 앞 화면에서 늦게 끝난 일이 새 화면이 건 것을 지우지 않는다', async () => {
    const first = mount({ weeklySchedule: WS });
    first.device.slow = true;
    await jest.advanceTimersByTimeAsync(1500); // 앞 화면이 걸다가 답을 기다린다
    first.unmount();
    const again = mount({ weeklySchedule: two, remountOf: first });
    await jest.advanceTimersByTimeAsync(1500);
    await again.release();
    expect(again.pending()).toEqual([...TUE, 'planner-pre-국어 12-22 15:50', 'planner-start-국어 12-22 16:00', ...WED]);
  });
  test.each([PLANNER, STUDY])('전체 알림을 껐다 바로 켜도, 늦게 끝난 「모두 지우기」가 새로 건 것을 지우지 않는다 (%s)', async (sync) => {
    const on = { notifEnabled: true, plannerNotifEnabled: true, dailyReminderEnabled: true, dailyReminderHour: 20, dailyReminderMin: 0 };
    const app = mount({ sync, weeklySchedule: WS, settings: on });
    await jest.advanceTimersByTimeAsync(2000);
    const before = app.pending();
    expect(before.length).toBeGreaterThan(0);
    let clearAll;
    app.vars.notifCancelRef = { current: new Promise((r) => { clearAll = () => { app.store.clear(); r(); }; }) };
    app.render({ settings: { ...on, notifEnabled: false } });
    app.render({ settings: { ...on } });
    await jest.advanceTimersByTimeAsync(3000);
    clearAll();
    await flush();
    expect(app.pending()).toEqual(before);
  });
  test('기다리는 사이에 화면이 사라지면 걸지 않는다 — 다시 만들어진 화면이 불러온 뒤에 건다', async () => {
    const first = mount({ weeklySchedule: WS });
    await jest.advanceTimersByTimeAsync(500);
    first.unmount();
    await jest.advanceTimersByTimeAsync(5000);
    expect(first.calls).toEqual([]);
  });
  test.each([[PLANNER, 4], [STUDY, 3]])('다 불러오기 전에는 아무것도 안 하고, 불러온 뒤에 한 번만 건다 (%s, %i개)', async (sync, count) => {
    const app = mount({ sync, weeklySchedule: WS, settings: ON, loading: true });
    await jest.advanceTimersByTimeAsync(5000);
    expect(app.calls).toEqual([]);
    app.render({ loading: false });
    await jest.advanceTimersByTimeAsync(5 * 60000);
    expect([app.runs(), app.calls.length]).toEqual([1, count]);
  });
});

describe('걸지 못했을 때', () => {
  test('앱으로 돌아오면 다시 건다 — 켜 둔 동안 되풀이하지는 않고, 되면 그만둔다', async () => {
    const app = mount({ weeklySchedule: WS });
    app.device.fails.add('schedule');
    await jest.advanceTimersByTimeAsync(1500);
    expect(app.pending()).toEqual([]);
    await jest.advanceTimersByTimeAsync(10 * 60000);
    expect(app.runs()).toBe(1);
    app.device.fails.clear();
    app.change('background');
    app.change('active');
    await flush();
    expect(app.pending()).toEqual([...TUE, ...WED]);
    app.change('background');
    app.change('active');
    await flush();
    expect(app.runs()).toBe(2);
  });
  test('이미 걸려 있던 알림은 남는다', async () => {
    const app = mount({ weeklySchedule: WS });
    await jest.advanceTimersByTimeAsync(1500);
    app.device.fails.add('schedule');
    app.render({ weeklySchedule: { ...WS, tue: { fixed: [], plans: [plan('수학', '15:30')] } } });
    await jest.advanceTimersByTimeAsync(1500);
    expect(app.pending()).toEqual([...TUE, ...WED]);
  });
});

test('밤늦게 끝난 일정의 「끝나고 10분」이 0시를 넘겨도 온다 — 켜 둔 채 날이 바뀌어도', async () => {
  const late = { ...WS, tue: { fixed: [{ id: 'f', label: '독서실', start: '19:00', end: '23:55' }], plans: [plan('수학', null)] } };
  const app = mount({ weeklySchedule: late });
  await jest.advanceTimersByTimeAsync(1500);
  const END = 'planner-fixedend-f-2026-12-22 12-23 00:05';
  expect(app.pending()).toEqual([END, ...WED]);
  clockTo(22, 23, 59);
  await jest.advanceTimersByTimeAsync(2 * 60000); // 0시를 넘겨 다시 맞췄다
  expect(app.pending()).toEqual([END, ...WED, ...THU]);
});

test('깨진 백업에서 온 시간표에 빈 칸이 섞여 있어도 화면이 그려지고, 나머지 계획은 걸린다', async () => {
  const broken = { ...WS, tue: { fixed: [null], plans: [undefined, ...WS.tue.plans, plan('이상', 930)] } };
  const app = mount({ weeklySchedule: broken });
  await jest.advanceTimersByTimeAsync(1500);
  expect(app.pending()).toEqual([...TUE, ...WED]);
  expect(() => app.render({ weeklySchedule: { ...WS, tue: { fixed: 'x', plans: {} } } })).not.toThrow();
});

test.each([[PLANNER, 1500], [STUDY, 2000]])('전체 알림을 껐다 켜기만 해도 예약이 돌아온다 (%s)', async (sync, wait) => {
  const on = { notifEnabled: true, plannerNotifEnabled: true, dailyReminderEnabled: true, dailyReminderHour: 20, dailyReminderMin: 0 };
  const app = mount({ sync, weeklySchedule: WS, settings: on });
  await jest.advanceTimersByTimeAsync(wait);
  const before = app.pending();
  expect(before.length).toBeGreaterThan(0);
  app.render({ settings: { ...on, notifEnabled: false } });
  await jest.advanceTimersByTimeAsync(wait);
  expect(app.pending()).toEqual([]);
  app.render({ settings: on });
  await jest.advanceTimersByTimeAsync(wait);
  expect(app.pending()).toEqual(before);
});

// 앱을 켤 때 도는 문장 하나를 그대로 꺼내 돌린다
const statement = (type, has) => {
  const found = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === type && has(n)) found.push(n);
    Object.keys(n).forEach(k => { if (k !== 'loc') walk(n[k]); });
  };
  walk(provider);
  expect(found).toHaveLength(1);
  return code(found[0]);
};
describe('앱을 켤 때', () => {
  test('「모두 지우기」가 끝난 뒤에 타이머를 되살린다 — 먼저 넘어가면 그 타이머의 완료 알림이 기다린 만큼 늦는다', async () => {
    const run = new Function('Notifications', 'gone', `let staleNotifCleanupDone = false; return (async () => { ${
      statement('IfStatement', n => code(n.test) === '!staleNotifCleanupDone')} })();`);
    const done = jest.fn();
    let finish;
    run({ cancelAllScheduledNotificationsAsync: () => new Promise((resolve) => { finish = resolve; }) }, () => false).then(done);
    await jest.advanceTimersByTimeAsync(60000);
    expect(done).not.toHaveBeenCalled();
    finish();
    await flush();
    expect(done).toHaveBeenCalled();
  });
  test('저장된 시간표에 빈 칸이 있어도 멈추지 않고, 고친 것을 저장한다 — 고칠 것이 없으면 저장하지 않는다', () => {
    const run = new Function('ws', 'setWeeklySchedule', 'saveWeeklySchedule', 'tidyWeeklySchedule', 'getWeekStartStr', 'followWeek', 'namedIn',
      statement('IfStatement', n => code(n.test).startsWith("ws && typeof ws === 'object'")));
    const load = (ws) => {
      const [set, save] = [jest.fn(), jest.fn()];
      run(ws, set, save, require('../../screens/planner/helpers').tidyWeeklySchedule, require('../format').getWeekStartStr, require('../../i18n/ownNames').followWeek, undefined);
      return [set.mock.calls, save.mock.calls];
    };
    const fixed = { ...WS, wed: { fixed: [], plans: WS.wed.plans } };
    expect(load({ ...WS, wed: { fixed: [null], plans: WS.wed.plans } })).toEqual([[[fixed]], [[fixed]]]);
    expect(load(WS)).toEqual([[[WS]], []]);
  });
});

describe('오늘 계획을 끝낸다', () => {
  const did = (durationSec) => [{ id: 's1', date: '2026-12-22', planId: '수학', durationSec }];
  const SCHOOL = { ...WS, tue: { fixed: [{ id: 'f', label: '학교', start: '08:20', end: '14:00' }], plans: WS.tue.plans } };

  test('목표를 채우면 그 계획의 시작 알림과 「남은 계획」 알림이 지워지고, 기록을 지우면 다시 걸린다', async () => {
    const app = mount({ weeklySchedule: SCHOOL });
    await jest.advanceTimersByTimeAsync(1500);
    expect(app.pending()).toEqual(['planner-fixedend-f 12-22 14:10', ...TUE, ...WED]);
    app.render({ sessions: did(3600) });
    await jest.advanceTimersByTimeAsync(1500);
    expect(app.pending()).toEqual(WED);
    app.render({ sessions: [] });
    await jest.advanceTimersByTimeAsync(1500);
    expect(app.pending()).toEqual(['planner-fixedend-f 12-22 14:10', ...TUE, ...WED]);
  });
  test('목표에 못 미친 기록이나 메모·평가 수정으로는 다시 걸지 않는다', async () => {
    const app = mount({ weeklySchedule: WS });
    await jest.advanceTimersByTimeAsync(1500);
    app.render({ sessions: did(600) });
    app.render({ sessions: did(600).map(s => ({ ...s, memo: '메모' })) });
    await jest.advanceTimersByTimeAsync(5000);
    expect(app.runs()).toBe(1);
    expect(app.pending()).toEqual([...TUE, ...WED]);
  });
  test('어제 끝낸 계획이 있어도 오늘 것은 걸린다', async () => {
    const app = mount({ weeklySchedule: WS, sessions: did(3600) });
    await jest.advanceTimersByTimeAsync(1500);
    expect(app.pending()).toEqual(WED);
    app.change('background');
    clockTo(23, 8);
    app.change('active');
    app.render();
    await jest.advanceTimersByTimeAsync(1500);
    expect(app.pending()).toEqual([...WED, ...THU]);
  });
});

// ── 매일 공부 리마인더 · 연속 끊김 위기 알림 — 플래너 알림과 같은 훅, 같은 줄. 내일 것까지 건다 (사용자 결정 2026-12-23) ──
const ON = { dailyReminderEnabled: true, dailyReminderHour: 18, dailyReminderMin: 0, streakReminderEnabled: true, streak: 7, lastStudyDate: '2026-12-21' };
const DAILY = day => `reminder-daily 12-${day} 18:00`;
const STREAK = day => `reminder-streak 12-${day} 21:30`;
const didToday = [{ id: 's', date: '2026-12-22', durationSec: 1800 }];
const study = async (over = {}, more = {}) => {
  const app = mount({ sync: STUDY, settings: { ...ON, ...over }, ...more });
  await jest.advanceTimersByTimeAsync(2000);
  return app;
};

describe.each(['android', 'ios'])('공부 리마인더 (%s)', (os) => {
  const away = (app, day, h, m) => { app.change('background'); clockTo(day, h, m); ring(app); };

  test('하루 동안 앱을 안 열어도 다음 날 리마인더가 온다 — 이틀째부터는 없다', async () => {
    const app = await study({}, { os });
    expect(app.pending()).toEqual([DAILY(22), STREAK(22), DAILY(23)]);
    away(app, 23, 9);
    expect(app.pending()).toEqual([DAILY(23)]);
    away(app, 24, 9);
    expect(app.pending()).toEqual([]);
  });
  test('돌아오면 그날부터 이틀치로 다시 건다. 이미 끊긴 연속은 말하지 않는다', async () => {
    const app = await study({}, { os });
    away(app, 24, 9); // 마지막 공부는 21일
    app.change('active');
    await flush();
    expect(app.pending()).toEqual([DAILY(24), DAILY(25)]);
    expect([...new Set(['24', '25'].map(d => app.bodies.get(`reminder-daily-2026-12-${d}`)))]).toEqual(['잠깐이라도 좋으니 시작해봐!']);
  });
  test('공부를 끝내면 오늘 것은 지워지고, 내일 것에 이어진 연속이 붙는다', async () => {
    const app = await study({}, { os });
    app.render({ sessions: didToday });
    app.render({ settings: { ...app.vars.settings, streak: 8, lastStudyDate: '2026-12-22' } });
    await jest.advanceTimersByTimeAsync(2000);
    expect(app.pending()).toEqual([DAILY(23), STREAK(23)]);
    expect(app.bodies.get('reminder-daily-2026-12-23')).toBe('8일 연속 공부 중! 오늘도 이어가자!');
    app.render({ sessions: [] }); // 기록을 지웠다. 연속은 오늘 몫까지 세어져 있어 「오늘 끊겨요」는 아니다
    await jest.advanceTimersByTimeAsync(2000);
    expect(app.pending()).toEqual([DAILY(22), DAILY(23), STREAK(23)]);
  });
  test('같은 수의 기록으로 바뀌어도(백업 복원) 오늘 공부한 것이 있으면 오늘 것은 지워진다', async () => {
    const app = await study({}, { os, sessions: [{ id: 'a', date: '2026-12-21', durationSec: 1800 }] });
    expect(app.pending()).toContain(DAILY(22));
    app.render({ sessions: didToday });
    await jest.advanceTimersByTimeAsync(2000);
    expect(app.pending()).toEqual([DAILY(23)]);
  });
  test('방금 지난 시각으로 바꾸면 오늘은 옛 시각에 울리지 않는다', async () => {
    clockTo(22, 18);
    const app = await study({ dailyReminderHour: 20, streakReminderEnabled: false }, { os });
    app.render({ settings: { ...app.vars.settings, dailyReminderHour: 17, dailyReminderMin: 55 } });
    await jest.advanceTimersByTimeAsync(2000);
    expect(app.pending()).toEqual(['reminder-daily 12-23 17:55']);
  });
  test('켜 둔 채 자정을 넘기면 1분 안에 그다음 날 것이 더 걸린다', async () => {
    const app = await study({ streakReminderEnabled: false }, { os });
    clockTo(22, 23, 59);
    ring(app);
    await jest.advanceTimersByTimeAsync(2 * 60000);
    expect(app.pending()).toEqual([DAILY(23), DAILY(24)]);
  });
  test('정한 시각 바로 앞에 돌아와 다시 맞추는 사이에 시각이 되어도 그날 알림이 사라지지 않는다', async () => {
    const app = await study({ streakReminderEnabled: false }, { os });
    away(app, 23, 17, 59);
    jest.setSystemTime(Date.now() + 59500);
    app.change('active');                                             // 17:59:59.5 — 날이 바뀌어 다시 맞춘다
    app.render({ settings: { ...app.vars.settings, streak: 1 } });    // 2초 뒤에 또 맞춘다 — 그때는 이미 18시가 지났다
    await jest.advanceTimersByTimeAsync(2000);
    expect(app.pending()).toEqual([DAILY(23), DAILY(24)]);            // 아직 안 울렸다(절전 중에는 몇 분 늦다)
  });
  test('같은 날 드나드는 것으로는 다시 맞추지 않고, 꺼 두었으면 날이 바뀌어도 걸지 않는다', async () => {
    const app = await study({}, { os });
    app.change('background');
    clockTo(22, 12);
    app.change('active');
    await jest.advanceTimersByTimeAsync(10 * 60000);
    expect(app.runs()).toBe(1);
    app.unmount();
    const off = await study({ dailyReminderEnabled: false, streakReminderEnabled: false }, { os });
    away(off, 23, 9);
    off.change('active');
    await flush();
    expect(off.pending()).toEqual([]);
  });
});

test.each([
  ['시', { dailyReminderHour: 19 }, ['reminder-daily 12-22 19:00', STREAK(22), 'reminder-daily 12-23 19:00']],
  ['분', { dailyReminderMin: 30 }, ['reminder-daily 12-22 18:30', STREAK(22), 'reminder-daily 12-23 18:30']],
  ['매일 리마인더 끄기', { dailyReminderEnabled: false }, [STREAK(22)]],
  ['연속 알림 끄기', { streakReminderEnabled: false }, [DAILY(22), DAILY(23)]],
  ['연속 일수', { streak: 4 }, [DAILY(22), DAILY(23)]],
  ['마지막 공부 날', { lastStudyDate: '2026-12-20' }, [DAILY(22), DAILY(23)]],
])('공부 리마인더 — %s만 바뀌어도 다시 맞춘다', async (_, change, expected) => {
  const app = await study();
  app.render({ settings: { ...app.vars.settings, ...change } });
  await jest.advanceTimersByTimeAsync(2000);
  expect(app.pending()).toEqual(expected);
});

test('업데이트하기 전에 걸린 옛 리마인더(날짜 없는 id)는 지워져 두 번 울리지 않는다', async () => {
  const store = new Map([['reminder-daily', new Date(2026, 11, 22, 18).getTime()], ['reminder-streak', new Date(2026, 11, 22, 21, 30).getTime()]]);
  expect((await study({}, { store })).pending()).toEqual([DAILY(22), STREAK(22), DAILY(23)]);
});

describe('공부 리마인더 — 2초를 기다리는 사이에 앱을 나간다', () => {
  test('앱을 켜고 바로 나가도 걸린다 (켤 때 예약을 모두 지운다)', async () => {
    const app = mount({ sync: STUDY, settings: ON });
    await jest.advanceTimersByTimeAsync(500);
    app.change('background');
    await flush();
    expect(app.pending()).toEqual([DAILY(22), STREAK(22), DAILY(23)]);
    app.unmount();
    const behind = mount({ sync: STUDY, settings: ON, appState: 'background' });
    await flush();
    expect(behind.pending()).toEqual([DAILY(22), STREAK(22), DAILY(23)]);
  });
  test('공부를 끝내고 바로 나가면 오늘 「공부 시작해볼까?」·「오늘 끊겨요」가 울리지 않는다', async () => {
    const app = await study();
    app.render({ sessions: didToday });
    app.change('background');
    await flush();
    expect(app.pending()).toEqual([DAILY(23)]);
  });
  test('끄고 바로 나가도 지워진다', async () => {
    const app = await study();
    app.render({ settings: { ...app.vars.settings, dailyReminderEnabled: false, streakReminderEnabled: false } });
    app.change('background');
    await flush();
    expect(app.pending()).toEqual([]);
  });
  test('기다리는 것이 없으면 나갈 때 아무것도 하지 않는다', async () => {
    const app = await study();
    app.change('background');
    await flush();
    expect(app.runs()).toBe(1);
  });
});
