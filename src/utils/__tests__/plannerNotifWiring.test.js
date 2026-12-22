// 플래너 알림 재예약 — 실제 AppProvider의 플래너 effect와 함수를 AST로 꺼내, 시계·AppState·OS 예약 저장소만
// 대역으로 두고 순서대로 돌린다 (2026-12-22 점검). 순수 목록 계산은 plannerNotif.test.js
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const source = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8');
const ast = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] });
const provider = ast.program.body.find(n => n.declaration?.id?.name === 'AppProvider').declaration.body.body;
const code = n => source.slice(n.start, n.end);
const declared = name => [...ast.program.body, ...provider].flatMap(n => n.declarations || []).find(d => d.id.name === name)?.init;
const effectsWith = marker => provider.filter(n => n.expression?.callee?.name === 'useEffect' && code(n).includes(marker))
  .map(n => n.expression);

const flush = async () => { for (let i = 0; i < 20; i++) await jest.advanceTimersByTimeAsync(0); };
const DAY = 24 * 60 * 60 * 1000;

// 대역에 없는 이름은 훅에서 선언을 찾아 쓴다 (useRef는 빈 ref로, useCallback·useMemo·함수는 실제 코드로)
function mount({ marker = 'lannerReminder', weeklySchedule, settings = {}, sessions = [], os = 'android', store = new Map(), appState = 'active' }) {
  const listeners = new Set();
  const calls = [];
  const bodies = new Map(); // id → 마지막에 건 문구
  const log = (kind, id) => { calls.push(`${kind} ${id}`); };
  const device = { slow: false, listFails: false, waiting: [] }; // slow: 예약 응답을 붙잡아 두었다가 release()로 푼다
  const vars = {
    ...require('../format'), ...require('../plannerNotif'),
    loading: false, weeklySchedule, sessions, settings: { notifEnabled: true, plannerNotifEnabled: true, ...settings },
    Platform: { OS: os },
    AppState: { currentState: appState, addEventListener: (_, fn) => { listeners.add(fn); return { remove: () => listeners.delete(fn) }; } },
    Notifications: {
      SchedulableTriggerInputTypes: { DATE: 'date' },
      scheduleNotificationAsync: async (r) => {
        if (device.slow) await new Promise(resolve => device.waiting.push(resolve));
        log('schedule', r.identifier);
        store.set(r.identifier, r.trigger.date.getTime());
        bodies.set(r.identifier, r.content.body);
        return r.identifier;
      },
      cancelScheduledNotificationAsync: async (id) => { log('cancel', id); store.delete(id); },
      getAllScheduledNotificationsAsync: async () => {
        if (device.listFails) throw new Error('list');
        return [...store.keys()].map(identifier => ({ identifier }));
      },
    },
  };
  vars.weeklyScheduleRef = { current: weeklySchedule };
  vars.settingsRef = { current: vars.settings };
  vars.sessionsRef = { current: sessions };
  const evaluate = node => new Function('scope', `with (scope) { return (${code(node)}); }`)(scope);
  const scope = new Proxy(vars, {
    has: (t, k) => k in t || (typeof k === 'string' && !!declared(k)),
    get: (t, k) => {
      if (k === Symbol.unscopables) return undefined;
      if (k in t) return t[k];
      const init = declared(k);
      const hook = init.callee?.name;
      if (hook === 'useMemo') return evaluate(init.arguments[0])(); // 렌더마다 새로 계산한 값
      t[k] = hook === 'useRef' ? { current: init.arguments[0] ? evaluate(init.arguments[0]) : undefined }
        : evaluate(hook === 'useCallback' ? init.arguments[0] : init);
      return t[k];
    },
  });
  const effects = effectsWith(marker);
  const ran = effects.map(() => null);
  const render = (changes = {}) => {
    Object.assign(vars, changes);
    vars.weeklyScheduleRef.current = vars.weeklySchedule;
    vars.settingsRef.current = vars.settings;
    vars.sessionsRef.current = vars.sessions;
    effects.forEach((e, i) => {
      const deps = evaluate(e.arguments[1]);
      if (ran[i] && deps.every((d, j) => Object.is(d, ran[i].deps[j]))) return;
      ran[i]?.cleanup?.();
      ran[i] = { deps, cleanup: evaluate(e.arguments[0])() };
    });
  };
  const change = (state) => { vars.AppState.currentState = state; [...listeners].forEach(fn => fn(state)); };
  const unmount = () => ran.forEach(r => r?.cleanup?.());
  render();
  // 걸려 있는 알림 — [id, 'MM-DD HH:MM']. 플래너 id 끝의 날짜는 울리는 날과 같은지 보고 뗀다
  const pending = () => [...store].sort((a, b) => a[1] - b[1]).map(([id, ms]) => {
    const d = new Date(ms);
    const p = n => String(n).padStart(2, '0');
    const dated = `-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    return `${id.startsWith('planner-') && id.endsWith(dated) ? id.slice(0, -dated.length) : id} ${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  });
  const release = async () => { device.slow = false; device.waiting.splice(0).forEach(fn => fn()); await flush(); };
  return { render, change, unmount, pending, calls, bodies, store, vars, device, release };
}

// 2026-12-22 화요일 09시. 화 15시 수학, 수 17시 영어, 목 18시 과학. 오늘과 내일 것이 걸린다
const plan = (id, start, over = {}) => ({ id, label: id, start, end: '23:30', targetMin: 60, ...over });
const WS = { enabled: true, tue: { fixed: [], plans: [plan('수학', '15:00')] }, wed: { fixed: [], plans: [plan('영어', '17:00')] },
  thu: { fixed: [], plans: [plan('과학', '18:00')] } };
const TUE = ['planner-pre-수학 12-22 14:50', 'planner-start-수학 12-22 15:00'];
const WED = ['planner-pre-영어 12-23 16:50', 'planner-start-영어 12-23 17:00'];
const THU = ['planner-pre-과학 12-24 17:50', 'planner-start-과학 12-24 18:00'];
const clockTo = (day, h, m = 0) => jest.setSystemTime(new Date(2026, 11, day, h, m));
// 시각이 된 알림은 OS가 울리고 비운다
const ring = app => [...app.store].forEach(([id, ms]) => { if (ms <= Date.now()) app.store.delete(id); });
beforeEach(() => { jest.useFakeTimers(); clockTo(22, 9); });
afterEach(() => jest.useRealTimers());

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
  test('배경에 둔 채 다음 날 돌아오면 그다음 날 것이 더 걸리고, 이미 걸린 것은 지웠다 거는 틈 없이 한 번만 남는다', async () => {
    const app = await started();
    away(app, 23, 8);
    app.change('active');
    await flush();
    expect(app.pending()).toEqual([...WED, ...THU]);
    expect(app.calls.filter(c => c.startsWith('cancel') && c.includes('영어'))).toEqual([]);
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
  test('같은 날 나갔다 오거나 켜 두는 동안에는 알림을 다시 만지지 않는다', async () => {
    const app = await started();
    const before = app.calls.length;
    app.change('background');
    clockTo(22, 11);
    app.change('active');
    await jest.advanceTimersByTimeAsync(10 * 60000);
    expect(app.calls).toHaveLength(before);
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
  const others = ['complete-tmr_1', 'phase-tmr_1-1', 'reminder-daily', 'reminder-streak', 'report-weekly', 'report-monthly', 'away-now'];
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
    const once = app.calls.length;
    app.change('active');
    await jest.advanceTimersByTimeAsync(5000);
    app.change('background');
    await flush();
    expect(app.calls).toHaveLength(once);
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
    expect([ofDay(ios, 22), ofDay(ios, 23)]).toEqual([24, 8]);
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
  test('화면이 다시 만들어져 id 목록을 잃어도, 이제 없는 계획의 예약을 찾아 지운다', async () => {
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
    app.device.listFails = true;
    app.render({ weeklySchedule: WS });
    await jest.advanceTimersByTimeAsync(1500);
    expect(app.pending()).toEqual([...TUE, ...WED]);
  });
  test('그대로인 계획은 지웠다 거는 틈 없이 바로 바꿔 건다', async () => {
    const app = mount({ weeklySchedule: WS });
    await jest.advanceTimersByTimeAsync(1500);
    app.render({ weeklySchedule: two });
    await jest.advanceTimersByTimeAsync(1500);
    expect(app.calls.filter(c => c.startsWith('cancel'))).toEqual([]);
    expect(app.pending()).toEqual([...TUE, 'planner-pre-국어 12-22 15:50', 'planner-start-국어 12-22 16:00', ...WED]);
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
    const before = app.calls.length;
    app.render({ sessions: did(600) });
    app.render({ sessions: did(600).map(s => ({ ...s, memo: '메모' })) });
    await jest.advanceTimersByTimeAsync(5000);
    expect(app.calls).toHaveLength(before);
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

// ── 매일 공부 리마인더 · 연속 끊김 위기 알림 (같은 원인, 같은 방식) ──
describe.each(['android', 'ios'])('공부 리마인더도 날이 바뀌면 다시 건다 (%s)', (os) => {
  const ON = { notifEnabled: true, dailyReminderEnabled: true, dailyReminderHour: 18, dailyReminderMin: 0,
    streakReminderEnabled: true, streak: 7, lastStudyDate: '2026-12-21' };
  const start = async (over = {}, sessions = []) => {
    const app = mount({ marker: 'tudyReminder', os, settings: { ...ON, ...over }, sessions });
    await jest.advanceTimersByTimeAsync(2000);
    return app;
  };
  const nextDay = async (app, day, h) => {
    app.change('background');
    app.store.clear();
    clockTo(day, h);
    app.change('active');
    await flush();
  };
  const studied = [{ id: 's', date: '2026-12-22', durationSec: 1800 }];

  test('공부하지 않은 채 하루가 지나 돌아와도 그날 리마인더가 걸린다', async () => {
    const app = await start({ streakReminderEnabled: false });
    expect(app.pending()).toEqual(['reminder-daily 12-22 18:00']);
    await nextDay(app, 23, 9);
    expect(app.pending()).toEqual(['reminder-daily 12-23 18:00']);
    await nextDay(app, 24, 19); // 시각이 지난 뒤에 돌아오면 전처럼 다음 날로
    expect(app.pending()).toEqual(['reminder-daily 12-25 18:00']);
  });
  test('어제 공부했고 오늘 아직이면 연속 끊김 알림도 걸린다', async () => {
    const app = await start({ lastStudyDate: '2026-12-22' }, studied);
    expect(app.pending()).toEqual(['reminder-daily 12-23 18:00']);
    await nextDay(app, 23, 9);
    expect(app.pending()).toEqual(['reminder-daily 12-23 18:00', 'reminder-streak 12-23 21:30']);
  });
  test('이미 끊긴 연속을 「오늘 끊겨요」·「N일 연속」이라고 새로 알리지 않는다', async () => {
    const app = await start();
    await nextDay(app, 24, 9); // 마지막 공부는 21일
    expect(app.pending()).toEqual(['reminder-daily 12-24 18:00']);
    expect(app.bodies.get('reminder-daily')).toBe('잠깐이라도 좋으니 시작해봐!');
  });
  test('켜 둔 채 자정을 넘기면 1분 안에 걸린다', async () => {
    const app = await start({ streakReminderEnabled: false });
    app.store.clear();
    clockTo(22, 23, 59);
    await jest.advanceTimersByTimeAsync(2 * 60000);
    expect(app.pending()).toEqual(['reminder-daily 12-23 18:00']);
  });
  test('같은 날 드나드는 것으로는 다시 만지지 않고, 꺼 두었으면 날이 바뀌어도 걸지 않는다', async () => {
    const app = await start();
    const before = app.calls.length;
    app.change('background');
    clockTo(22, 12);
    app.change('active');
    await jest.advanceTimersByTimeAsync(10 * 60000);
    expect(app.calls).toHaveLength(before);
    const off = await start({ dailyReminderEnabled: false, streakReminderEnabled: false });
    await nextDay(off, 23, 9);
    expect(off.pending()).toEqual([]);
  });
});

describe('공부 리마인더 — 2초를 기다리는 사이에 앱을 나간다', () => {
  const settings = { dailyReminderEnabled: true, dailyReminderHour: 18, dailyReminderMin: 0, streakReminderEnabled: true, streak: 7, lastStudyDate: '2026-12-21' };
  const BOTH = ['reminder-daily 12-22 18:00', 'reminder-streak 12-22 21:30'];
  test('앱을 켜고 바로 나가도 걸린다 (켤 때 예약을 모두 지운다)', async () => {
    const app = mount({ marker: 'tudyReminder', settings });
    await jest.advanceTimersByTimeAsync(500);
    app.change('background');
    await flush();
    expect(app.pending()).toEqual(BOTH);
    expect(mount({ marker: 'tudyReminder', settings, appState: 'background' }).calls.length).toBeGreaterThan(0);
  });
  test('공부를 끝내고 바로 나가면 오늘 「공부 시작해볼까?」·「오늘 끊겨요」가 울리지 않는다', async () => {
    const app = mount({ marker: 'tudyReminder', settings });
    await jest.advanceTimersByTimeAsync(2000);
    expect(app.pending()).toEqual(BOTH);
    app.render({ sessions: [{ id: 's', date: '2026-12-22', durationSec: 1800 }] });
    app.change('background');
    await flush();
    expect(app.pending()).toEqual(['reminder-daily 12-23 18:00']);
  });
  test('기다리는 것이 없으면 나갈 때 아무것도 하지 않는다', async () => {
    const app = mount({ marker: 'tudyReminder', settings });
    await jest.advanceTimersByTimeAsync(2000);
    const before = app.calls.length;
    app.change('background');
    await flush();
    expect(app.calls).toHaveLength(before);
  });
});
