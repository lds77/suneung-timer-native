// 전체 알림을 끄고 켤 때의 재예약 경합 — 실제 훅 함수(effect·scheduleTimerNotif·scheduleAllPhaseNotifs)를
// AST로 꺼내 알림 API 대역에 물려 Promise 완료 순서를 바꿔 본다 (2026-12-16 아스트라 재검토 2 P2).
// 소스 문자열 확인으로는 「다시 끈 뒤에 늦게 끝난 예약이 살아남는」 순서를 못 잡는다.
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const source = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8');
const ast = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] });
const provider = ast.program.body.find(n => n.declaration?.id?.name === 'AppProvider').declaration;
const fnSource = (name) => {
  const d = provider.body.body.flatMap(n => n.declarations || []).find(n => n.id.name === name);
  const fn = d.init.type === 'CallExpression' ? d.init.arguments[0] : d.init;
  return source.slice(fn.start, fn.end);
};
const effectSource = (marker) => {
  const st = provider.body.body.find(n => n.type === 'ExpressionStatement' && n.expression.callee?.name === 'useEffect'
    && source.slice(n.start, n.end).includes(marker));
  const fn = st.expression.arguments[0];
  return source.slice(fn.start, fn.end);
};
const make = (src, b) => new Function(...Object.keys(b), `return (${src});`)(...Object.values(b));
const { buildPhaseNotifSpecs } = require('../timerCore');

const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };

// OS 예약 저장소 대역 — getAll을 붙잡아 두었다가 원하는 때 풀 수 있다
const fakeNotifications = () => {
  const store = new Map();
  const held = [];
  let holdGetAll = false;
  let holdScheduleReturn = false;
  let seq = 0;
  const N = {
    store, held,
    hold(on) { holdGetAll = on; },
    holdScheduleReturn(on) { holdScheduleReturn = on; }, // 예약은 바로 되고 응답만 늦다
    releaseAll() { held.splice(0).forEach(r => r()); },
    SchedulableTriggerInputTypes: { DATE: 'date', TIME_INTERVAL: 'timeInterval' },
    getAllScheduledNotificationsAsync: () => {
      const snap = () => [...store.values()];
      if (!holdGetAll) return Promise.resolve(snap());
      return new Promise(r => held.push(() => r(snap())));
    },
    cancelScheduledNotificationAsync: async (id) => { store.delete(id); },
    cancelAllScheduledNotificationsAsync: async () => { store.clear(); },
    scheduleNotificationAsync: (req) => {
      const id = req.identifier || `n${++seq}`;
      store.set(id, { identifier: id, content: req.content });
      if (!holdScheduleReturn) return Promise.resolve(id);
      return new Promise(r => held.push(() => r(id)));
    },
  };
  return N;
};

const setup = (timers) => {
  const Notifications = fakeNotifications();
  const settingsRef = { current: { notifEnabled: true } };
  const timersRef = { current: timers };
  const refs = {
    Notifications, settingsRef, timersRef,
    Platform: { OS: 'ios' },
    notifIdMap: { current: new Map() },
    phaseNotifMap: { current: new Map() },
    phaseNotifRunId: { current: new Map() },
    lockAlarmIds: { current: new Map() },
    scheduleWidgetRefresh: () => {}, scheduleLockAlarm: () => {}, cancelLockAlarm: () => {}, cancelWidgetRefresh: () => {},
    buildPhaseNotifSpecs,
    notifOpChain: { current: new Map() }, NOTIF_OP_TIMEOUT_MS: 15000,
  };
  refs.cancelTaggedNotifs = make(fnSource('cancelTaggedNotifs'), refs);
  refs.scheduleTimerNotifNow = make(fnSource('scheduleTimerNotifNow'), refs);
  refs.cancelTimerNotifNow = make(fnSource('cancelTimerNotifNow'), refs);
  refs.scheduleAllPhaseNotifsNow = make(fnSource('scheduleAllPhaseNotifsNow'), refs);
  refs.queueNotifOp = make(fnSource('queueNotifOp'), refs);
  refs.scheduleTimerNotif = make(fnSource('scheduleTimerNotif'), refs);
  refs.cancelTimerNotif = make(fnSource('cancelTimerNotif'), refs);
  refs.scheduleAllPhaseNotifs = make(fnSource('scheduleAllPhaseNotifs'), refs);
  refs.getRealRemainingSec = () => 600;
  refs.scheduleCapNotif = make(fnSource('scheduleCapNotif'), refs);
  const effectRefs = {
    ...refs,
    prevNotifEnabledRef: { current: null },
    notifCancelRef: { current: Promise.resolve() },
    notifGenRef: { current: 0 },
  };
  // effect는 렌더마다 settings·loading을 새로 본다
  const runEffect = (notifEnabled) => {
    settingsRef.current = { ...settingsRef.current, notifEnabled };
    make(effectSource('prevNotifEnabledRef.current = settings.notifEnabled'),
      { ...effectRefs, settings: settingsRef.current, loading: false })();
  };
  return { ...refs, runEffect };
};

const countdown = { id: 'a', type: 'countdown', status: 'running', label: 'A', startedAt: 0, resumedAt: 0, elapsedSecAtResume: 0, totalSec: 1200 };

describe('완료 알림 예약 — 대기 뒤 다시 본다', () => {
  it('지우는 동안 전체 알림이 꺼지면 걸지 않는다', async () => {
    const s = setup([countdown]);
    s.Notifications.hold(true);
    const p = s.scheduleTimerNotif('a', 'A', 600);
    await flush();
    s.settingsRef.current = { notifEnabled: false };
    s.Notifications.releaseAll();
    await p;
    expect(s.Notifications.store.size).toBe(0);
    expect(s.notifIdMap.current.has('a')).toBe(false);
  });
  it('켜져 있으면 전처럼 건다', async () => {
    const s = setup([countdown]);
    await s.scheduleTimerNotif('a', 'A', 600);
    expect([...s.Notifications.store.keys()]).toEqual(['complete-a']);
  });
});

describe('전체 알림 끄기 → 켜기 → 끄기 → 켜기 (아스트라 재검토 3 P2 — 앞 재예약이 뒤 재예약의 같은 identifier를 지웠다)', () => {
  const P0 = Date.now() + 1000; // 두 실행이 같은 페이즈 시각을 갖도록 고정
  const pomo = () => ({ id: 'p', type: 'pomodoro', status: 'running', label: 'P', pomoPhase: 'work', pomoSet: 0,
    pomoWorkMin: 25, pomoBreakMin: 5, pomoTotalSets: 4, startedAt: P0, resumedAt: P0, elapsedSecAtResume: 0 });
  const offOnOffOn = async (timers, holdKind) => {
    const s = setup(timers);
    s.runEffect(true);
    s.runEffect(false);
    await flush();
    if (holdKind === 'getAll') s.Notifications.hold(true); else s.Notifications.holdScheduleReturn(true);
    s.runEffect(true); // 첫 재예약 A — 붙잡힌다
    await flush();
    s.Notifications.hold(false); s.Notifications.holdScheduleReturn(false);
    s.runEffect(false);
    await flush();
    s.runEffect(true); // 둘째 재예약 B
    await flush();
    s.Notifications.releaseAll(); // A가 늦게 끝난다
    await flush();
    return [...s.Notifications.store.keys()];
  };
  const baseline = async (timers) => {
    const s = setup(timers);
    s.runEffect(true); s.runEffect(false); await flush(); s.runEffect(true); await flush();
    return [...s.Notifications.store.keys()];
  };
  it.each(['getAll', 'scheduleReturn'])('카운트다운: 앞 재예약의 %s가 늦어도 최종적으로 완료 알림이 남는다', async (kind) => {
    expect(await offOnOffOn([countdown], kind)).toEqual(['complete-a']);
  });
  it.each(['getAll', 'scheduleReturn'])('뽀모도로: 앞 재예약의 %s가 늦어도 페이즈 알림이 그대로 남는다', async (kind) => {
    const expected = await baseline([pomo()]);
    expect(expected.length).toBeGreaterThan(0);
    expect((await offOnOffOn([pomo()], kind)).sort()).toEqual(expected.sort());
  });
  it('재개 직후 일시정지: 예약이 끝나기 전에 취소가 와도 최종적으로 알림이 없다', async () => {
    const s = setup([countdown]);
    s.Notifications.hold(true);
    s.scheduleTimerNotif('a', 'A', 600);
    await flush();
    s.cancelTimerNotif('a');
    s.Notifications.releaseAll();
    await flush();
    s.Notifications.releaseAll();
    await flush();
    expect([...s.Notifications.store.keys()]).toEqual([]);
  });
});

describe('전체 알림 끄기 → 켜기 → 다시 끄기 (아스트라 재현 순서)', () => {
  it('카운트다운: 재예약이 목록 조회를 기다리는 동안 다시 끄면 아무것도 남지 않는다', async () => {
    const s = setup([countdown]);
    s.runEffect(true); // 앱 시작
    s.runEffect(false);
    await flush();
    s.Notifications.hold(true);
    s.runEffect(true); // 재예약 시작 → cancelTaggedNotifs의 getAll에서 붙잡힘
    await flush();
    expect(s.Notifications.held.length).toBeGreaterThan(0);
    s.runEffect(false); // 두 번째 전체 취소
    await flush();
    s.Notifications.releaseAll();
    await flush();
    expect(s.settingsRef.current.notifEnabled).toBe(false);
    expect([...s.Notifications.store.keys()]).toEqual([]);
  });
  it('뽀모도로: 같은 순서에서 페이즈 알림이 남지 않는다', async () => {
    const pomo = { id: 'p', type: 'pomodoro', status: 'running', label: 'P', pomoPhase: 'work', pomoSet: 0,
      pomoWorkMin: 25, pomoBreakMin: 5, pomoTotalSets: 4, startedAt: Date.now(), resumedAt: Date.now(), elapsedSecAtResume: 0 };
    const s = setup([pomo]);
    s.runEffect(true);
    s.runEffect(false);
    await flush();
    s.Notifications.hold(true);
    s.runEffect(true);
    await flush();
    s.runEffect(false);
    await flush();
    s.Notifications.releaseAll();
    await flush();
    expect([...s.Notifications.store.keys()]).toEqual([]);
  });
  it('끄기 → 켜기면 진행 중 카운트다운의 완료 알림이 다시 걸린다', async () => {
    const s = setup([countdown]);
    s.runEffect(true);
    s.runEffect(false);
    await flush();
    s.runEffect(true);
    await flush();
    expect([...s.Notifications.store.keys()]).toEqual(['complete-a']);
  });
  it('재예약을 기다리는 동안 그 타이머를 멈추면 걸지 않는다', async () => {
    const s = setup([countdown]);
    s.runEffect(true);
    s.runEffect(false);
    await flush();
    s.Notifications.hold(true);
    s.runEffect(true);
    await flush();
    s.timersRef.current = [{ ...countdown, status: 'paused' }];
    s.Notifications.releaseAll();
    await flush();
    expect([...s.Notifications.store.keys()]).toEqual([]);
  });
});
