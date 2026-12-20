// 묶음 3 — 네이티브 호출만 대역으로 두고 실제 틱·AppState·예약 effect를 순서대로 실행한다.
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const timers = require('../timerCore');
const days = require('../studyDayCore');
const format = require('../format');
const away = require('../focusAway');
const { pomoPhaseTargetSec } = require('../pomo');
const { sequenceResultData } = require('../pendingResults');
const { durationEditClash } = require('../manualSession');
const mockDisk = new Map();
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
const mockConsumeIntent = jest.fn();
jest.mock('../../../modules/screen-pin', () => ({ default: { consumeInitialWidgetIntent: mockConsumeIntent } }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async k => mockDisk.get(k) ?? null,
    setItem: jest.fn(async (k, v) => { mockDisk.set(k, v); }),
    removeItem: async k => { mockDisk.delete(k); },
  },
}));

function read(file) {
  const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
  const ast = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] });
  const code = n => source.slice(n.start, n.end);
  const fn = name => ast.program.body.map(n => n.declaration || n).find(n => n.id?.name === name);
  const evaluate = (node, deps) => new Function(...Object.keys(deps), 'return (' + code(node) + ')')(...Object.values(deps));
  const effect = (owner, marker) => fn(owner).body.body.find(n =>
    n.expression?.callee?.name === 'useEffect' && code(n).includes(marker))?.expression;
  const init = (name, owner = 'AppProvider') => fn(owner).body.body.flatMap(n => n.declarations || []).find(n => n.id.name === name)?.init;
  const nested = (node, name) => {
    let result;
    require('@babel/types').traverseFast(node, n => {
      if (n.type === 'VariableDeclarator' && n.id.name === name) result = n.init;
    });
    return result;
  };
  const callback = (name, deps) => {
    const n = init(name);
    return evaluate(n.type === 'CallExpression' ? n.arguments[0] : n, deps);
  };
  return { fn, evaluate, effect, init, callback, nested };
}
const hook = read('../../hooks/useAppState.js');
const app = read('../../../App.js');
const { callback } = hook;
const effect = (marker, deps) => hook.evaluate(hook.effect('AppProvider', marker).arguments[0], deps);
const ref = current => ({ current });
const setter = target => update => { target.current = update(target.current); };
const start = new Date(2026, 11, 19, 10).getTime();
const at = seconds => jest.setSystemTime(start + seconds * 1000);
beforeEach(() => { jest.useFakeTimers(); at(0); });
afterEach(() => jest.useRealTimers());

function sequence(n, seqBreakSec = 0) {
  return { type: 'sequence', seqTotal: n, seqIndex: 0, seqPhase: 'work', seqBreakSec, totalSec: 600,
    seqItems: Array.from({ length: n }, (_, i) => ({ label: String(i), totalSec: 600 })) };
}

function clock(timer, strict = true, overrides = {}) {
  const timersRef = ref([{ id: 't', type: 'free', label: 'A', status: 'running', resumedAt: start,
    startedAt: start, elapsedSecAtResume: 0, elapsedSec: 0, pauseCount: 0, ...timer }]);
  const records = [];
  const ultraRef = ref({ exitCount: 0, totalAwayMs: 0 });
  const noop = () => {};
  const deps = {
    ...timers, ...away, pomoPhaseTargetSec, sequenceResultData, timersRef, ultraRef,
    settingsRef: ref({ ultraFocusLevel: strict ? 'exam' : 'normal', notifEnabled: !strict }),
    focusModeRef: ref(strict ? 'screen_on' : 'screen_off'), Platform: { OS: 'android' },
    setTimers: setter(timersRef), setUltraFocus: setter(ultraRef), hasRunningTimer: true,
    iosInBackground: () => false, bgTime: ref(null), screenOffBg: ref(false), iosDeferAway: ref(false),
    screenLockedRef: ref(false), breakEndsAtBg: ref(null), lastTouchAt: ref(0),
    sessionsRef: ref([]), restoringRef: ref(false), lastSnapshotSaveRef: ref(0),
    saveQueue: { persistIfBehind: noop, requestSnapshot: noop },
    isScreenOff: () => true, isScreenPinned: () => false, isInCall: () => false,
    msSinceCall: () => null, awayMsSinceScreenOn: () => 20000, AWAY_MIN_MS: away.awayMinMs('android'),
    disarmAwayWatch: noop, pinScreen: noop, cancelAwayNudges: noop, dismissAwaySticky: noop,
    setLiveActivityAway: noop, restoreBrightness: noop, applyFocusBrightness: noop,
    syncLiveActivity: noop, syncOngoingNotif: noop, ongoingNotifEnabled: noop,
    consumeWidgetTodoDirty: async () => false, rolloverTodoDay: noop, updateAllWidgets: noop,
    scheduleWeeklyReport: noop, scheduleMonthlyReport: noop, scheduleReports: noop, reportRequest: ref(null),
    scheduleCapNotif: jest.fn(), scheduleTimerNotif: jest.fn(), cancelTimerNotif: jest.fn(),
    getRealRemainingSec: timers.realRemainingSec, scheduleAllPhaseNotifs: jest.fn(),
    lounge: { beginPhase: jest.fn() }, phaseNotifMap: ref(new Map()), seqRescheduleQueue: ref([]),
    Vibration: { vibrate: jest.fn() }, fireNotif: jest.fn(), showToastCustom: noop,
    Notifications: { dismissNotificationAsync: async () => {}, cancelScheduledNotificationAsync: async () => {} },
    calcResult: timers.calcTimerResult, RESULT_MODAL_MIN_SEC: 300, setCompletedResultData: noop,
    recordSessionInternal: spec => { records.push(spec); return 's' + records.length; },
    AppState: { addEventListener: (_, fn) => { deps.change = fn; } },
    setInterval: fn => { deps.tick = fn; },
    ...overrides,
  };
  if (deps.notifOpChain) {
    for (const name of ['queueNotifOp', 'cancelTaggedNotifs', 'scheduleAllPhaseNotifsNow', 'scheduleAllPhaseNotifs']) {
      deps[name] = callback(name, deps);
    }
  }
  for (const name of ['needsChallenge', 'planResultExtras', 'recordPomoSet', 'pomoFlip', 'seqFlip',
    'fastForwardPhases', 'fireComplete', 'dismissChallenge']) deps[name] = callback(name, deps);
  effect('hasRunningTimer', deps)();
  effect('breakEndsAtBg.current', deps)();
  return { deps, records, timer: () => timersRef.current[0] };
}

function comeBack(timer, tickFirst, offUntil = 1620) {
  const h = clock(timer);
  const { change, tick } = h.deps;
  at(120);
  tick();
  change('background');
  at(offUntil + 20);
  if (tickFirst) tick();
  change('active');
  tick();
  return h;
}

describe('3-4 울트라 복귀', () => {
  test.each([false, true])('2분 공부·25분 화면 꺼짐·20초 이탈은 27분 정지 (틱 먼저 %s)', first => {
    const { timer, deps } = comeBack({}, first);
    expect(timer()).toMatchObject({ status: 'paused', pausedByUltra: true, pauseCount: 1,
      elapsedSec: 1620, elapsedSecAtResume: 1620, resumedAt: null, pausedAt: start + 1620000 });
    expect(deps.scheduleCapNotif).not.toHaveBeenCalled();
  });

  test.each([false, true])('화면 꺼짐 동안 끝난 목표는 한 번만 기록 (틱 먼저 %s)', first => {
    const { timer, records, deps } = comeBack({ type: 'countdown', totalSec: 1500 }, first);
    expect(timer().status).toBe('completed');
    expect(deps.ultraRef.current.exitCount).toBe(0);
    expect(deps.cancelTimerNotif).not.toHaveBeenCalled();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ durationSec: 1500, spanEndAt: start + 1500000 });
  });

  test('이탈 중 도달할 목표는 완료하지 않고 재개 시 초 미만까지 이어 간다', () => {
    const { timer, deps, records } = comeBack({ type: 'countdown', totalSec: 1630 }, true, 1620.75);
    expect(records).toHaveLength(0);
    expect(timer().elapsedSecAtResume).toBe(1620.75);
    at(1700);
    deps.dismissChallenge();
    expect(deps.scheduleTimerNotif).toHaveBeenCalledWith('t', 'A', 9.25);
    at(1709.25);
    deps.tick();
    expect(records[0].spanEndAt).toBe(start + 1709250);
  });

  test('뽀모도로 공부와 휴식을 넘긴 뒤 다음 세트만 정지한다', () => {
    const { timer, records } = comeBack({ type: 'pomodoro', pomoSet: 0, pomoPhase: 'work',
      pomoWorkMin: 20, pomoBreakMin: 5 }, false);
    expect(timer()).toMatchObject({ pomoSet: 1, pomoPhase: 'work', status: 'paused', elapsedSec: 120 });
    expect(records.map(r => r.durationSec)).toEqual([1200]);
    expect(records[0].exitCount).toBe(0);
  });

  test.each(['pomodoro', 'sequence'])('잠금을 풀 때 이미 %s 휴식이면 이탈이 아니다', type => {
    const seq = sequence(3);
    seq.seqItems[1].isBreak = true;
    const { timer, deps, records } = comeBack(type === 'pomodoro'
      ? { type, pomoSet: 0, pomoPhase: 'work', pomoWorkMin: 25, pomoBreakMin: 5 } : seq,
    true, type === 'pomodoro' ? 1620 : 720);
    expect(timer()).toMatchObject({ status: 'running', elapsedSec: 140 });
    expect(timers.inStudyBreak(timer())).toBe(true);
    expect(records).toHaveLength(1);
    expect(deps.ultraRef.current.exitCount).toBe(0);
    expect(deps.ultraRef.current.showChallenge).toBeFalsy();
  });

  test('잠금 해제 후 휴식이 끝나면 다음 공부 시작부터 이탈로 센다', () => {
    const { timer, deps } = comeBack(sequence(2, 60), false, 656);
    expect(timer()).toMatchObject({ seqIndex: 1, status: 'paused', elapsedSec: 0, pausedAt: start + 660000 });
    expect(deps.ultraRef.current.totalAwayMs).toBe(16000);
  });

  test('연속모드 여러 경계를 따라잡아 휴식은 빼고 기록한다', () => {
    const { timer, records } = comeBack(sequence(3, 60), true);
    expect(timer()).toMatchObject({ seqIndex: 2, seqPhase: 'work', status: 'paused', elapsedSec: 300 });
    expect(records.map(r => r.startedAt)).toEqual([start, start + 660000]);
  });

  test('연속모드가 잠금 중 끝났으면 챌린지를 띄우지 않는다', () => {
    const { timer, records, deps } = comeBack(sequence(2), false);
    expect(timer().status).toBe('completed');
    expect(records).toHaveLength(2);
    expect(deps.ultraRef.current.showChallenge).toBeFalsy();
  });

  test('새 항목 0초에서 정지했다면 챌린지를 푼 시각부터 공부한다', () => {
    const { timer, records, deps } = comeBack(sequence(2), true, 600);
    expect(timer()).toMatchObject({ seqIndex: 1, elapsedSec: 0, pausedByUltra: true });
    at(660); deps.dismissChallenge();
    at(1260); deps.tick();
    expect(records.map(r => r.startedAt)).toEqual([start, start + 660000]);
  });

  test('잠금만 풀고 바로 돌아오면 정지하지 않는다', () => {
    const { timer, deps } = clock({}, true, { awayMsSinceScreenOn: () => 500 });
    at(120); deps.change('background');
    at(1620); deps.tick(); deps.change('active');
    expect(timer()).toMatchObject({ status: 'running', elapsedSec: 1620 });
    expect(deps.scheduleCapNotif).toHaveBeenCalledTimes(1);
  });

  test('카운트다운 복귀는 실행 중일 때만 남은 시간으로 재예약한다', () => {
    const countdown = { type: 'countdown', totalSec: 600 };
    const live = clock(countdown, false);
    at(120); live.deps.change('background');
    at(180); live.deps.change('active');
    expect(live.deps.scheduleTimerNotif).toHaveBeenCalledWith('t', 'A', 420);
    const stopped = comeBack(countdown, false, 180);
    expect(stopped.timer().status).toBe('paused');
    expect(stopped.deps.scheduleTimerNotif).not.toHaveBeenCalled();
  });

  test('iOS 잠금 전 이탈은 배경 진입부터 정지한다', () => {
    const { timer, deps } = clock({}, true, {
      Platform: { OS: 'ios' }, AWAY_MIN_MS: away.awayMinMs('ios'),
      isInCallIOS: () => false, callDetectSupported: () => false, consumeCallHeldIOS: () => false,
      consumeScreenLock: () => start + 180000, lockDetectSupported: () => true, isScreenOff: () => false,
      wasIdleBeforeBackground: () => false, scheduleAwayNudges: jest.fn(), screenWentOffAround: () => false,
    });
    at(120); deps.change('background');
    at(1620); deps.change('active'); deps.tick();
    expect(timer()).toMatchObject({ status: 'paused', elapsedSec: 120, pausedAt: start + 120000 });
  });
});

// OS 저장소만 메모리로 바꾸고 기록 생성, 두 저장 effect와 콜드스타트의 map까지 실제 코드를 쓴다.
function diskClock(timer, sessions, storage) {
  const saveQueue = require('../saveQueue').createSaveQueue(storage);
  const sessionsRef = ref(sessions);
  const settingsRef = ref({ ultraFocusLevel: 'exam' });
  const lounge = { beginPhase: jest.fn(), ledger: { seconds: () => 0, participated: () => false }, recorded: jest.fn() };
  const state = { ...days, ...format, ...timers, settingsRef, lounge, sessionsRef, streakBatchRef: ref([]),
    sessionDedupeRef: ref(new Map()), setSessions: setter(sessionsRef), setSettings: setter(settingsRef) };
  const recordSessionInternal = callback('recordSessionInternal', {
    ...state, timersRef: ref([]), updateStreak: callback('updateStreak', state),
  });
  const h = clock(timer, true, { ...state, saveQueue, recordSessionInternal });
  const save = () => {
    const deps = { ...h.deps, sessions: sessionsRef.current, timers: h.deps.timersRef.current,
      lastSnapshotShapeRef: ref('[]'), focusMode: 'screen_on', loading: false, restoring: false,
      SESSION_SAVE_RETRY_MS: [2000, 5000, 15000] };
    effect('saveQueue.persistSessions(sessions)', deps)();
    effect('snapshotShape(timers)', deps)();
    return jest.advanceTimersByTimeAsync(1);
  };
  const restore = snapshot => {
    h.deps.focusModeRef.current = null;
    return hook.evaluate(hook.nested(hook.effect('AppProvider', 'await loadTimerSnapshot()'), 'restored'), {
      ...h.deps, activeTimers: snapshot.timers, now: Date.now(), gap: Math.floor((Date.now() - snapshot.savedAt) / 1000),
    });
  };
  return { ...h, save, restore, saveQueue };
}

test.each([0, 0.75])('울트라 정산 쓰기 실패 후 재실행해도 첫 과목 10분만 기록하고 12분 + %s초에 정지한다', async fraction => {
  mockDisk.clear();
  const storage = require('../storage');
  const h = diskClock(sequence(2), [], storage);
  await h.save();
  at(120); h.deps.tick(); h.deps.change('background');
  await jest.advanceTimersByTimeAsync(1);
  at(740 + fraction); h.deps.change('active');
  expect(h.timer()).toMatchObject({ status: 'paused', seqIndex: 1, elapsedSec: 120 });
  const io = require('@react-native-async-storage/async-storage').default;
  const write = io.setItem.getMockImplementation();
  io.setItem.mockImplementationOnce(async (key, value) => {
    if (key === '@yeolgong/sessions') throw new Error('session write failed');
    return write(key, value);
  });
  await h.save();
  expect(h.saveQueue.peek().dirty).toBe(true);
  expect(await storage.loadSessions()).toEqual([]);
  expect((await storage.loadTimerSnapshot()).timers[0]).toMatchObject({ seqIndex: 0, status: 'running' });

  jest.clearAllTimers(); // 2초 뒤 재시도 전에 종료
  jest.resetModules();
  at(1260);
  const reopened = require('../storage');
  const fresh = diskClock({}, await reopened.loadSessions(), reopened);
  const restored = fresh.restore(await reopened.loadTimerSnapshot());
  expect(restored).toEqual([expect.objectContaining({ seqIndex: 1, status: 'paused', pausedByUltra: true,
    elapsedSec: 120, elapsedSecAtResume: 120 + fraction, pausedAt: start + (720 + fraction) * 1000 })]);
  fresh.deps.timersRef.current = restored;
  await fresh.save();
  expect(await reopened.loadSessions()).toEqual([expect.objectContaining({
    timerType: 'countdown', durationSec: 600, dedupeKey: 'seq|t|0|' + start,
  })]);
  expect((await reopened.loadTimerSnapshot()).timers).toEqual(restored);
});

test('복원 대기 중인 정지 표시는 위젯과 스터디룸에서도 실행으로 읽지 않는다', async () => {
  const { getWidgetData, activeRunningInfo } = require('../../widgets/widgetData');
  const { heartbeatEligible } = require('../studyRoomCore');
  const timer = { id: 't', type: 'countdown', startedAt: start, resumedAt: start, status: 'running',
    totalSec: 600, elapsedSec: 120, ultraStopAt: start + 200000 };
  expect(heartbeatEligible(timer, start + 300000)).toBe(false);
  expect(activeRunningInfo(timer, start + 300000)).toBeNull();
  mockDisk.clear();
  mockDisk.set('@yeolgong/timerSnapshot', JSON.stringify({ timers: [timer] }));
  at(660);
  expect((await getWidgetData()).totalSec).toBe(0);
});

test('위젯도 이미 끊긴 연속일은 표시하지 않는다', async () => {
  const { getWidgetData } = require('../../widgets/widgetData');
  mockDisk.clear();
  mockDisk.set('@yeolgong/settings', JSON.stringify({ lastStudyDate: '2026-12-14', streak: 5 }));
  expect((await getWidgetData()).streak).toBe(0);
});

// 초기 URL을 다루는 effect의 실제 소유자가 Root면 폰트 교체에도 유지된다.
async function widget(native = false) {
  const url = 'yeolgong://start?subjectId=m';
  const getInitialURL = jest.fn(async () => url);
  let intent = {};
  const consumed = new WeakSet();
  mockConsumeIntent.mockImplementation(value => {
    if (!native) return undefined;
    if (value !== url || consumed.has(intent)) return false;
    consumed.add(intent);
    return true;
  });
  let consumeInitialWidgetIntent;
  jest.isolateModules(() => { ({ consumeInitialWidgetIntent } = require('../screenPin')); });
  let receive;
  const addTimer = jest.fn(() => { state.pendingModeAction = true; });
  const state = { settings: { onboardingDone: true, modeAutoStart: true, guideAutoStart: true },
    subjects: [{ id: 'm' }], addTimer, resolveModeSelect: jest.fn(() => { state.pendingModeAction = false; }) };
  const deps = { app: state, appRef: ref(state), useRef: ref, consumeInitialWidgetIntent,
    parseDeepLink: app.evaluate(app.fn('parseDeepLink'), {}),
    navigationRef: { isReady: () => true, navigate: jest.fn() },
    Linking: { getInitialURL, addEventListener: (_, fn) => { receive = fn; return { remove: () => { receive = null; } }; } } };
  const root = app.effect('Root', 'Linking.getInitialURL');
  const autoStart = app.evaluate(app.effect('MainApp', 'a.settings.modeAutoStart').arguments[0], deps);
  let cleanup;
  const mount = (newRoot = false) => {
    cleanup?.();
    if (newRoot) deps.initialUrlRead = app.evaluate(app.init('initialUrlRead', 'Root'), deps);
    deps.linksReady = app.evaluate(app.init('linksReady', 'Root'), deps);
    cleanup = app.evaluate(root.arguments[0], deps)();
  };
  state.loading = true;
  mount(true);
  expect(getInitialURL).not.toHaveBeenCalled();
  state.loading = false;
  state.settings.onboardingDone = false;
  mount();
  expect(getInitialURL).not.toHaveBeenCalled();
  state.settings.onboardingDone = true;
  mount();
  await jest.advanceTimersByTimeAsync(301);
  expect(addTimer).toHaveBeenCalledTimes(1);
  autoStart();
  expect(state.resolveModeSelect).toHaveBeenCalledTimes(1);
  addTimer.mockClear(); // 최초 실행을 종료한 뒤 폰트로 MainApp만 교체
  autoStart();
  mount(); // Root의 같은 ref로 effect를 재실행해도 초기 URL 재조회 금지
  await jest.advanceTimersByTimeAsync(301);
  expect(getInitialURL).toHaveBeenCalledTimes(1);
  autoStart();
  expect(state.resolveModeSelect).toHaveBeenCalledTimes(1);
  const remount = async (newIntent = false) => {
    if (newIntent) intent = {};
    mount(true);
    await jest.advanceTimersByTimeAsync(301);
    autoStart();
  };
  return { addTimer, getInitialURL, remount, autoStart, started: state.resolveModeSelect, tap: () => receive({ url }) };
}

describe('3-5 위젯', () => {
  test('MainApp 재마운트에도 초기 URL은 한 번만 읽는다', async () => {
    expect((await widget()).getInitialURL).toHaveBeenCalledTimes(1);
  });
  test('자동 시작 중 폰트만 바꾸면 새 타이머가 생기지 않는다', async () => {
    expect((await widget()).addTimer).not.toHaveBeenCalled();
  });
  test('폰트 변경 후 같은 과목의 새 탭은 처리한다', async () => {
    const { tap, addTimer } = await widget();
    tap();
    await jest.advanceTimersByTimeAsync(301);
    expect(addTimer).toHaveBeenCalledTimes(1);
    expect(addTimer).toHaveBeenCalledWith(expect.objectContaining({ subjectId: 'm' }));
  });
  test.each([false, true])('Root 재생성은 기존 Intent를 다시 실행하지 않고 같은 과목 새 탭은 시작 (네이티브 지원 %s)', async native => {
    const { remount, started, tap, autoStart } = await widget(native);
    await remount();
    expect(started).toHaveBeenCalledTimes(1);
    tap();
    await jest.advanceTimersByTimeAsync(301);
    autoStart();
    expect(started).toHaveBeenCalledTimes(2);
    if (native) {
      await remount(true);
      expect(started).toHaveBeenCalledTimes(3);
    }
  });
});

function streak(history = [], prev = {}) {
  const settingsRef = ref({ streak: 0, ultraStreak: 0, ultraFocusLevel: 'exam', ...prev });
  const sessionsRef = ref(history);
  const deps = { ...days, ...format, settingsRef, sessionsRef, timersRef: ref([]), streakBatchRef: ref([]),
    // 복원 중 여러 건이 한 렌더 안에서 들어온다. 아직 sessionsRef에는 이전 목록만 있다.
    setSessions: jest.fn(), setSettings: setter(settingsRef), buildSessionRecord: timers.buildSessionRecord,
    lounge: { ledger: { seconds: () => 0, participated: () => false }, recorded: jest.fn() } };
  deps.updateStreak = callback('updateStreak', deps);
  if (hook.init('updateUltraStreak')) deps.updateUltraStreak = callback('updateUltraStreak', deps);
  const record = callback('recordSessionInternal', deps);
  return (day, ultra = false) => {
    record({ startedAt: new Date(2026, 11, day, 23, 50).getTime(), durationSec: 1200,
      focusMode: ultra ? 'screen_on' : 'screen_off' });
    return settingsRef.current;
  };
}

describe('2-7 연속 공부일', () => {
  beforeEach(() => jest.setSystemTime(new Date(2026, 11, 20, 0, 10)));
  test('토요일 23시 50분부터 일요일 00시 10분까지는 토요일 하루다', () => {
    expect(streak()(19, true)).toMatchObject({ lastStudyDate: '2026-12-19', ultraStreakDate: '2026-12-19' });
  });
  test('며칠 전 복원은 오늘을 추가하지 않고 최신 날짜도 되돌리지 않는다', () => {
    const add = streak([], { lastStudyDate: '2026-12-19', streak: 2 });
    expect(add(12)).toMatchObject({ streak: 2, lastStudyDate: '2026-12-19' });
  });
  test('같은 날은 한 번, 늦게 연결된 공부일은 모드별로 센다', () => {
    const add = streak([{ date: '2026-12-16', durationSec: 600, manual: true }]);
    add(17, true);
    add(19, true);
    add(19, true);
    expect(add(18)).toMatchObject({ streak: 3, ultraStreak: 1 });
    expect(add(18, true)).toMatchObject({ streak: 3, ultraStreak: 3, ultraStreakBest: 3 });
  });
  test('당일 직접 입력과 삭제 전 인정한 연속일은 유지하고 과거 직접 입력은 소급하지 않는다', () => {
    const today = { date: '2026-12-20', durationSec: 600, manual: true };
    const prev = { streak: 2, lastStudyDate: '2026-12-19', ultraStreak: 1, ultraStreakDate: '2026-12-19' };
    const history = [{ date: '2026-12-17', durationSec: 600, manual: true }, today];
    expect(days.streakAfterSession(prev, history, today)).toMatchObject({
      streak: 3, lastStudyDate: today.date, ultraStreak: 1,
    });
  });

  const ultraDay = (day, durationSec = 300) => timers.buildSessionRecord({
    startedAt: new Date(2026, 11, day, 23, 50).getTime(), durationSec, focusMode: 'screen_on',
  }, { ultraFocusLevel: 'exam' });
  const saved = (date, count) => ({ lastStudyDate: date, streak: count, ultraStreakDate: date,
    ultraStreak: count, ultraStreakBest: count });

  test('구버전이 자정 넘어 인정한 20일은 19일·21일을 잇지 않는다', () => {
    jest.setSystemTime(new Date(2026, 11, 21, 23, 59));
    const prev = saved('2026-12-20', 1);
    const history = [ultraDay(19, 1200)];
    expect(streak(history, prev)(21, true)).toMatchObject(saved('2026-12-21', 1));
    expect(streak([...history, ultraDay(20)], prev)(21, true)).toMatchObject(saved('2026-12-21', 3));
  });

  test('구버전 구간 중간에 종료일만 있으면 거기서 끊는다', () => {
    jest.setSystemTime(new Date(2026, 11, 22, 23, 59));
    const add = streak([ultraDay(19, 1200), ultraDay(21)], saved('2026-12-21', 2));
    expect(add(22, true)).toMatchObject(saved('2026-12-22', 2));
  });

  test('0초는 빈 날을 채우지 않고 기록은 그대로 둔다', () => {
    const history = [ultraDay(18), ultraDay(19, 0)];
    expect(streak(history, saved('2026-12-19', 1))(20, true)).toMatchObject(saved('2026-12-20', 1));
    expect(history[1].durationSec).toBe(0);
  });

  test('미래 날짜가 저장된 목록과 설정 모두에 있어도 실제 최근 이틀을 센다', () => {
    const history = [ultraDay(19), ultraDay(25)];
    expect(streak(history, saved('2026-12-25', 1))(20, true)).toMatchObject(saved('2026-12-20', 2));
    expect(history[1].date).toBe('2026-12-25');
  });

  const reminders = async settings => {
    const schedule = jest.fn();
    await callback('scheduleStudyReminders', {
      ...days, ...format, settingsRef: ref({ ...settings, notifEnabled: true, streakReminderEnabled: true,
        dailyReminderEnabled: true, dailyReminderHour: 20, dailyReminderMin: 0 }),
      sessionsRef: ref([]), Platform: { OS: 'android' },
      Notifications: { cancelScheduledNotificationAsync: async () => {}, scheduleNotificationAsync: schedule,
        SchedulableTriggerInputTypes: { DATE: 'date' } },
    })();
    return schedule.mock.calls.map(([r]) => r.content.body);
  };

  test('며칠 전 복원으로 끝난 5일은 최장 기록에만 남는다', async () => {
    const add = streak([10, 11, 12, 13].map(day => ultraDay(day)), saved('2026-12-13', 4));
    const restored = add(14, true);
    expect(restored).toMatchObject({ streak: 0, lastStudyDate: '2026-12-14', ultraStreak: 0, ultraStreakBest: 5 });
    expect(await reminders(restored)).toEqual(['잠깐이라도 좋으니 시작해봐!']);
  });

  test('알림 실행 때도 날짜를 검사해 어제까지 이어진 연속일만 알린다', async () => {
    expect(await reminders(saved('2026-12-19', 5))).toContain('5일 연속이 오늘 끊겨요! 잠깐이라도 공부하자!');
    expect(await reminders(saved('2026-12-14', 5))).toEqual(['잠깐이라도 좋으니 시작해봐!']);
  });
});

function reports(schedule = jest.fn(async () => {})) {
  const settings = { notifEnabled: true, weeklyReportEnabled: true, monthlyReportEnabled: true };
  const sessions = ref([{ id: 'a', date: format.getToday(), startedAt: start - 3600000, durationSec: 3600 }]);
  const sessionsRef = ref(sessions.current);
  const deps = { ...days, ...format, settings, settingsRef: ref(settings), sessionsRef, loading: false,
    setSessions: setter(sessions), durationEditClash, reportRequest: ref(null), reportDebounceRef: ref(null), Platform: { OS: 'android' },
    useMemo: fn => fn(), notifOpChain: ref(new Map()), NOTIF_OP_TIMEOUT_MS: 15000,
    Notifications: { dismissNotificationAsync: async () => {}, cancelScheduledNotificationAsync: async () => {}, scheduleNotificationAsync: schedule,
      SchedulableTriggerInputTypes: { DATE: 'date' } } };
  for (const name of ['queueNotifOp', 'scheduleWeeklyReport', 'scheduleMonthlyReport', 'scheduleReports']) {
    if (hook.init(name)) deps[name] = callback(name, deps);
  }
  const node = hook.effect('AppProvider', '[reportKey,');
  let previous;
  let cleanup;
  const render = async (wait = 2600) => {
    deps.sessions = sessions.current;
    sessionsRef.current = sessions.current;
    if (hook.init('reportKey')) deps.reportKey = hook.evaluate(hook.init('reportKey'), deps);
    const inputs = hook.evaluate(node.arguments[1], deps);
    if (!previous || inputs.some((v, i) => v !== previous[i])) {
      cleanup?.();
      cleanup = hook.evaluate(node.arguments[0], deps)();
    }
    previous = inputs;
    await jest.advanceTimersByTimeAsync(wait);
  };
  const background = () => clock({ status: 'paused' }, false, deps).deps.change('background');
  return { render, sessions, schedule, background, edit: callback('updateSessionDuration', deps) };
}

describe('2-8 리포트', () => {
  test('한 건을 60분에서 10분으로 줄이면 주·월 예약 본문도 10분이다', async () => {
    const { render, edit, schedule } = reports();
    await render();
    expect(schedule).toHaveBeenCalledTimes(2);
    schedule.mockClear();
    expect(edit('a', 600)).toBe(true);
    await render();
    expect(schedule.mock.calls.map(([r]) => [r.identifier, r.content.body]).sort()).toEqual([
      ['report-monthly', '총 10분 · 1일 공부'], ['report-weekly', '총 10분 · 1일 공부'] ]);
  });
  test('메모만 바꾸면 유지하고 날짜가 바뀌면 다시 예약한다', async () => {
    const { render, sessions, schedule } = reports();
    await render();
    sessions.current = [{ ...sessions.current[0], memo: 'm' }];
    await render();
    expect(schedule).toHaveBeenCalledTimes(2);
    sessions.current = [{ ...sessions.current[0], date: '2026-12-18' }];
    await render();
    expect(schedule).toHaveBeenCalledTimes(4);
  });
  test('이전 예약이 늦게 끝나도 연속 수정의 최신 합계만 남는다', async () => {
    let release;
    const wait = new Promise(resolve => { release = resolve; });
    const posted = new Map();
    const { render, sessions } = reports(async r => {
      if (r.content.body.includes('1시간')) await wait;
      posted.set(r.identifier, r.content.body);
    });
    await render();
    for (const durationSec of [1200, 600]) {
      sessions.current = [{ ...sessions.current[0], durationSec }];
      await render();
    }
    release();
    await jest.advanceTimersByTimeAsync(1);
    expect([...posted.values()]).toEqual(['총 10분 · 1일 공부', '총 10분 · 1일 공부']);
  });

  test.each([false, true])('23시 1초 전 수정하고 즉시 배경 전환 (렌더 완료 %s)', async rendered => {
    const { render, edit, schedule, background } = reports();
    await render();
    jest.setSystemTime(new Date(2026, 11, 19, 22, 59, 59));
    schedule.mockClear();
    expect(edit('a', 600)).toBe(true);
    if (rendered) await render(0);
    background();
    await jest.advanceTimersByTimeAsync(1);
    expect(schedule.mock.calls.map(([r]) => r.content.body)).toEqual(['총 10분 · 1일 공부', '총 10분 · 1일 공부']);
  });

  test('15초 넘은 옛 예약의 완료 뒤에도 주·월 모두 수정한 시간이 남는다', async () => {
    let release;
    const wait = new Promise(resolve => { release = resolve; });
    const posted = new Map();
    const { render, edit } = reports(async r => {
      if (r.content.body.includes('1시간')) await wait;
      posted.set(r.identifier, r.content.body);
    });
    await render();
    expect(edit('a', 600)).toBe(true);
    await render(16000);
    const latest = ['총 10분 · 1일 공부', '총 10분 · 1일 공부'];
    expect([...posted.values()]).toEqual(latest);
    release();
    await jest.advanceTimersByTimeAsync(1);
    expect([...posted.values()]).toEqual(latest);
  });
});

async function phaseClock(seq) {
  const { deps, timer, records } = clock(seq, false, {
    phaseNotifRunId: ref(new Map()), scheduleWidgetRefresh: jest.fn(),
    notifOpChain: ref(new Map()), NOTIF_OP_TIMEOUT_MS: 15000,
  });
  const pending = new Map();
  const notify = deps.Notifications;
  notify.SchedulableTriggerInputTypes = { DATE: 'date' };
  notify.getAllScheduledNotificationsAsync = async () => [...pending.values()];
  notify.scheduleNotificationAsync = async r => {
    pending.set(r.identifier, r);
    await notify.wait;
    return r.identifier;
  };
  const cancelled = new Set();
  notify.cancelScheduledNotificationAsync = async id => {
    const delay = cancelled.has(id) ? 5 : 45;
    cancelled.add(id);
    await new Promise(resolve => setTimeout(resolve, delay));
    pending.delete(id);
  };
  await deps.scheduleAllPhaseNotifs(timer());
  const last = () => [...pending.values()].filter(r => r.content.title === '연속 실행 완료!').map(r => +r.trigger.date);
  expect(last()).toHaveLength(1);
  const reschedule = async () => {
    effect('seqRescheduleQueue.current.splice', { ...deps, timers: [timer()] })();
    await jest.advanceTimersByTimeAsync(400);
  };
  return { deps, timer, records, notify, last, reschedule };
}

describe('2-9 연속모드 포그라운드 틱', () => {
  test.each([2, 3])('%i과목의 각 전환 직후 마지막 완료 예약은 한 개다', async n => {
    const { deps, timer, records, last, reschedule } = await phaseClock(sequence(n));
    for (let i = 1; i < n; i++) {
      at(i * 600 + 0.1);
      deps.tick();
      await reschedule();
      expect(last()).toEqual([start + n * 600000]);
      expect(timer()).toMatchObject({ seqPhase: 'work', seqIndex: i, startedAt: start + i * 600000 });
      expect(timer().seqSessionIds).toHaveLength(i);
    }
    at(n * 600);
    deps.tick();
    expect(timer().status).toBe('completed');
    expect(records).toHaveLength(n);
  });

  test('1분 휴식 진입 시 늦은 취소가 마지막 완료 예약을 지우지 않는다', async () => {
    const { deps, last, timer, reschedule } = await phaseClock(sequence(2, 60));
    at(600); deps.tick();
    expect(timer().seqPhase).toBe('break');
    await reschedule();
    expect(last()).toEqual([start + 1260000]);
  });

  test('OS가 반영한 배경 예약의 응답만 15초 넘게 늦어도 같은 경계의 새 예약은 남는다', async () => {
    const { deps, notify, last, reschedule } = await phaseClock(sequence(2));
    let release;
    notify.wait = new Promise(resolve => { release = resolve; });
    at(580); deps.change('background');
    await jest.advanceTimersByTimeAsync(20000);
    notify.wait = null;
    deps.change('active');
    await reschedule();
    expect(last()).toEqual([start + 1200000]);
    release();
    await jest.advanceTimersByTimeAsync(100);
    expect(last()).toEqual([start + 1200000]);
  });

  test('양수 휴식과 명시적 휴식 항목을 건너뛰거나 기록하지 않는다', () => {
    const seq = sequence(3, 60);
    seq.seqItems[1].isBreak = true;
    const { deps, timer, records } = clock(seq, false);
    at(600); deps.tick();
    expect(timer().seqPhase).toBe('break');
    at(660); deps.tick();
    expect(timer().seqIndex).toBe(1);
    expect(timers.inStudyBreak(timer())).toBe(true);
    at(1260); deps.tick();
    expect(records).toHaveLength(1);
    expect(timer().seqPhase).toBe('break');
  });
});
