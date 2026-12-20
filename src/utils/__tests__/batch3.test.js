// 묶음 3 — 네이티브 호출만 대역으로 두고 실제 틱·AppState·예약 effect를 순서대로 실행한다.
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const timers = require('../timerCore');
const format = require('../format');
const away = require('../focusAway');
const { pomoPhaseTargetSec } = require('../pomo');
const { sequenceResultData } = require('../pendingResults');
const mockDisk = new Map();
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
const mockPin = {};
jest.mock('../../../modules/screen-pin', () => ({ default: mockPin }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async k => mockDisk.get(k) ?? null,
    setItem: jest.fn(async (k, v) => { mockDisk.set(k, v); }),
    removeItem: jest.fn(async k => { mockDisk.delete(k); }),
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
  // 주입부도 실제 선언에서 읽는다. 테스트가 직접 큐를 만들어 넘기면 Provider에서 연결을 빼도 통과한다.
  const provider = fn('AppProvider')?.body.body;
  const queue = deps => {
    const decl = name => provider.find(n => n.declarations?.some(d => d.id.name === name));
    const statements = source.slice(decl('saveQueueRef').start, decl('saveQueue').end);
    return new Function(...Object.keys(deps), statements + '\nreturn saveQueue;')(...Object.values(deps));
  };
  const contextActions = deps => {
    const value = provider.find(n => n.type === 'ReturnStatement').argument.openingElement.attributes
      .find(a => a.name.name === 'value').value.expression;
    return Object.fromEntries(value.properties.filter(p => Object.hasOwn(deps, p.key?.name))
      .map(p => [p.key.name, evaluate(p.value, deps)]));
  };
  const callback = (name, deps) => {
    const n = init(name);
    return evaluate(n.type === 'CallExpression' ? n.arguments[0] : n, deps);
  };
  // 같은 ref를 유지하면서 컴포넌트가 렌더할 때 실제로 실행하는 대입만 반영한다.
  const renderAppRef = (owner, deps, mount) => {
    if (mount) deps.appRef = evaluate(init('appRef', owner), deps);
    const update = fn(owner).body.body.find(n => n.expression?.left && code(n.expression.left) === 'appRef.current');
    if (update) evaluate(update.expression, deps);
  };
  return { fn, evaluate, effect, init, callback, queue, contextActions, renderAppRef };
}
const hook = read('../../hooks/useAppState.js');
const app = read('../../../App.js');
const { callback } = hook;
const effect = (marker, deps) => hook.evaluate(hook.effect('AppProvider', marker).arguments[0], deps);
const ref = current => ({ current });
const setter = target => update => { target.current = typeof update === 'function' ? update(target.current) : update; };
// 의존성이 바뀌어야 effect를 다시 실행한다. Root 재생성 때만 이전 상태를 버린다.
function renderer(module, node) {
  let previous, cleanup;
  return (deps, mount = false) => {
    const inputs = module.evaluate(node.arguments[1], deps);
    if (mount || !previous || inputs.some((v, i) => !Object.is(v, previous[i]))) {
      cleanup?.();
      cleanup = module.evaluate(node.arguments[0], deps)();
      previous = inputs;
    }
  };
}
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
    scheduleWeeklyReport: noop, scheduleMonthlyReport: noop,
    scheduleCapNotif: jest.fn(), scheduleTimerNotif: jest.fn(), cancelTimerNotif: jest.fn(),
    getRealRemainingSec: timers.realRemainingSec, scheduleAllPhaseNotifs: jest.fn(),
    lounge: { beginPhase: jest.fn() }, phaseNotifMap: ref(new Map()), seqRescheduleQueue: ref([]),
    Vibration: { vibrate: jest.fn() }, fireNotif: jest.fn(), showToastCustom: noop,
    Notifications: { dismissNotificationAsync: async () => {}, cancelScheduledNotificationAsync: async () => {} },
    calcResult: timers.calcTimerResult, RESULT_MODAL_MIN_SEC: 300, setCompletedResultData: noop,
    recordSessionInternal: spec => { records.push(spec); return 's' + records.length; },
    AppState: { currentState: 'active', addEventListener: (_, fn) => {
      deps.change = state => { deps.AppState.currentState = state; return fn(state); };
    } },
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

describe('울트라 복귀 대조 (65e3815)', () => {
  test('두 번 잠금을 풀고 다른 앱에서 돌아와도 10분 완주로 기록하지 않는다', () => {
    // 중간에 앱에 돌아오지 않으면 네이티브에는 마지막 화면 켬·잠금 해제 시각만 남는다.
    const screen = { deviceSecure: true, interactive: false };
    mockPin.screenState = () => screen;
    const { isScreenOff, awayMsSinceScreenOn } = require('../screenPin');
    const { deps, records, timer } = clock({ type: 'countdown', totalSec: 600 }, true,
      { isScreenOff, awayMsSinceScreenOn });
    at(120); deps.tick(); deps.change('background');
    const unlock = sec => Object.assign(screen, { interactive: true, keyguardLocked: false,
      lastOnAt: start + (sec - 1) * 1000, lastUnlockAt: start + sec * 1000 });
    unlock(180);
    Object.assign(screen, { interactive: false, keyguardLocked: true, lastOffAt: start + 570000 });
    unlock(610);
    at(630); deps.change('active'); deps.tick();
    expect(records).toEqual([]);
    expect(timer()).toMatchObject({ status: 'paused', elapsedSec: 120, pausedByUltra: true });
    expect(deps.ultraRef.current).toMatchObject({ exitCount: 1, totalAwayMs: 20000, showChallenge: true });
  });

  test('자유 타이머는 화면 끄기 전 마지막 틱에서 멈추고 챌린지를 풀면 거기서 재개한다', () => {
    const { deps, timer } = clock({});
    at(120); deps.tick(); deps.change('background');
    at(1640); deps.change('active');
    expect(timer()).toMatchObject({ status: 'paused', elapsedSec: 120, pausedByUltra: true, pauseCount: 1 });
    expect(deps.scheduleCapNotif).not.toHaveBeenCalled();
    at(1650); deps.dismissChallenge();
    at(1651); deps.tick();
    expect(timer()).toMatchObject({ status: 'running', elapsedSec: 121, elapsedSecAtResume: 120 });
  });

  test('안드로이드에서 복귀 직전 틱을 반영하고 잠금 해제 직후 복귀하면 정지하지 않는다', () => {
    const { timer, deps } = clock({}, true, { awayMsSinceScreenOn: () => 500 });
    at(120); deps.tick(); deps.change('background');
    at(1620); deps.tick();
    expect(timer().elapsedSec).toBe(1620);
    deps.change('active');
    expect(timer()).toMatchObject({ status: 'running', elapsedSec: 1620 });
    expect(deps.scheduleCapNotif).toHaveBeenCalledTimes(1);
  });

  test('카운트다운 복귀는 실행 중일 때만 남은 시간으로 재예약한다', () => {
    const countdown = { type: 'countdown', totalSec: 600 };
    const live = clock(countdown, false);
    at(120); live.deps.change('background');
    at(180); live.deps.change('active');
    expect(live.deps.scheduleTimerNotif).toHaveBeenCalledWith('t', 'A', 420);
    const stopped = clock(countdown);
    at(120); stopped.deps.tick(); stopped.deps.change('background');
    at(200); stopped.deps.change('active');
    expect(stopped.timer()).toMatchObject({ status: 'paused', elapsedSec: 120 });
    expect(stopped.deps.scheduleTimerNotif).not.toHaveBeenCalled();
  });

  test('iOS 잠금 전 이탈은 배경 진입부터 정지한다', () => {
    const { timer, deps } = clock({}, true, {
      Platform: { OS: 'ios' }, AWAY_MIN_MS: away.awayMinMs('ios'),
      isInCallIOS: () => false, callDetectSupported: () => false, consumeCallHeldIOS: () => false,
      consumeScreenLock: () => start + 180000, lockDetectSupported: () => true, isScreenOff: () => false,
      wasIdleBeforeBackground: () => false, scheduleAwayNudges: jest.fn(), screenWentOffAround: () => false,
    });
    at(120); deps.tick(); deps.change('background');
    at(1620); deps.change('active'); deps.tick();
    expect(timer()).toMatchObject({ status: 'paused', elapsedSec: 120, pausedByUltra: true });
    expect(timer().pausedAt).toBeUndefined();
  });

  test.each([
    [120, 1202, 1202.1],    // 재검토 3: 두 틱 모두 배경
    [600.07, 600.01, 1202], // 재검토 4: 첫 과목 완료 직후 화면 끄기
  ])('%s초에 화면을 끄면 위젯 틱·복귀·재실행 뒤 첫 과목 600초만 기록하고 둘째는 0초 정지다', async (off, first, second) => {
    mockDisk.clear();
    const h = diskClock(sequence(2), [], require('../storage'));
    at(120); h.deps.tick();
    if (off < first) {
      at(off); h.deps.change('background');
      await h.save();
    }
    at(first); h.deps.tick();
    expect(h.timer()).toMatchObject({ seqPhase: 'break', seqIndex: 0 });
    if (off > first) { at(off); h.deps.change('background'); }
    await h.save();
    at(second); h.deps.tick();
    await h.save();
    at(1220); h.deps.change('active');
    await h.save();
    const paused = { seqIndex: 1, seqPhase: 'work', status: 'paused', pausedByUltra: true, elapsedSec: 0 };
    expect(h.timer()).toMatchObject(paused);
    jest.resetModules();
    at(1260);
    const storage = require('../storage');
    const fresh = diskClock({}, [], storage);
    expect(await fresh.load()).toMatchObject([paused]);
    await fresh.save();
    expect((await storage.loadSessions()).map(s => s.durationSec)).toEqual([600]);
  });

  test.each(['background', 'inactive', null])('일반 모드도 앱 상태 %s에서는 첫 틱에 0초 휴식까지만 진행한다', state => {
    const h = clock(sequence(2), false);
    h.deps.AppState.currentState = state;
    at(600); h.deps.tick();
    expect(h.timer()).toMatchObject({ seqPhase: 'break', seqIndex: 0 });
  });

  test('기존 스냅샷 읽기가 500ms 걸려도 복귀 250ms 후 종료하면 첫 과목 120초 정지로 복원한다', async () => {
    mockDisk.clear();
    const h = diskClock(sequence(2), [], require('../storage'));
    await h.save();
    at(120); h.deps.tick(); h.deps.change('background');
    await jest.advanceTimersByTimeAsync(1);
    const io = require('@react-native-async-storage/async-storage').default;
    const read = io.getItem;
    const key = '@yeolgong/timerSnapshot';
    const before = JSON.parse(mockDisk.get(key)).timers[0];
    expect(before).toMatchObject({ status: 'running', seqIndex: 0, elapsedSec: 120 });
    io.getItem = async k => {
      if (k === key) await new Promise(resolve => setTimeout(resolve, 500));
      return read(k);
    };
    at(740); h.deps.change('active');
    await h.save(); // 1ms
    await jest.advanceTimersByTimeAsync(249);
    const onDisk = JSON.parse(mockDisk.get(key)).timers[0];
    jest.clearAllTimers();
    jest.resetModules();
    at(1260);
    const fresh = diskClock({}, [], require('../storage'));
    const restored = await fresh.load();
    await fresh.save();
    expect((await require('../storage').loadSessions()).map(s => s.durationSec)).toEqual([]);
    const paused = { status: 'paused', seqIndex: 0, elapsedSec: 120, pausedByUltra: true };
    expect(onDisk).toMatchObject(paused);
    expect(restored).toMatchObject([paused]);
  });
});

// 실제 저장 큐, 렌더별 저장 effect, 초기 로드(설정 → 기록 → 타이머 복원)를 연결한다.
function diskClock(timer, sessions, storage) {
  const saveQueue = hook.queue({ ...storage, ...require('../saveQueue'), useRef: ref });
  const sessionsRef = ref(sessions);
  const settingsRef = ref({ ultraFocusLevel: 'exam' });
  const lounge = { hydrate: jest.fn(), beginPhase: jest.fn(), endWork: jest.fn(),
    ledger: { seconds: () => 0, participated: () => false }, recorded: jest.fn() };
  const state = { ...format, ...timers, settingsRef, lounge, sessionsRef,
    sessionDedupeRef: ref(new Map()), setSessions: setter(sessionsRef), setSettings: setter(settingsRef) };
  const recordSessionInternal = callback('recordSessionInternal', {
    ...state, timersRef: ref([]), updateStreak: callback('updateStreak', state),
    updateUltraStreak: callback('updateUltraStreak', state),
  });
  const h = clock(timer, true, { ...state, saveQueue, recordSessionInternal });
  const persist = renderer(hook, hook.effect('AppProvider', 'saveQueue.persistSessions(sessions)'));
  const snapshot = renderer(hook, hook.effect('AppProvider', 'lastSnapshotShapeRef'));
  const lastSnapshotShapeRef = ref('[]');
  const save = () => {
    const deps = { ...h.deps, sessions: sessionsRef.current, timers: h.deps.timersRef.current,
      lastSnapshotShapeRef, focusMode: h.deps.focusModeRef.current, loading: false, restoring: false,
      SESSION_SAVE_RETRY_MS: [2000, 5000, 15000] };
    persist(deps);
    snapshot(deps);
    return jest.advanceTimersByTimeAsync(1);
  };
  const load = async () => {
    h.deps.focusModeRef.current = null;
    h.deps.timersRef.current = [];
    const init = hook.effect('AppProvider', 'await loadTimerSnapshot()').arguments[0];
    await hook.evaluate(init.body.body[0].expression.callee, {
      ...h.deps, ...storage, DEFAULT_SETTINGS: {}, migrateSoundSettings: s => s, currentTodoDay: format.getToday,
      loadTodos: async () => null, setSubjects: jest.fn(), setDDays: jest.fn(), setTodoLog: jest.fn(),
      setReviewNotes: jest.fn(), setTodoMissed: jest.fn(), setFavs: jest.fn(), staleNotifCleanupDone: true,
      initLiveActivity: jest.fn(), setLoading: jest.fn(), warnUnreadable: jest.fn(),
    })();
    return h.deps.timersRef.current;
  };
  return { ...h, save, load };
}

function linkRoot(url, state, native = false) {
  const getInitialURL = jest.fn(async () => url);
  let intent = {};
  const consumed = new WeakSet();
  delete mockPin.consumeInitialWidgetIntent;
  if (native) mockPin.consumeInitialWidgetIntent = value => {
    if (value !== url || consumed.has(intent)) return false;
    consumed.add(intent);
    return true;
  };
  let consumeInitialWidgetIntent;
  jest.isolateModules(() => { ({ consumeInitialWidgetIntent } = require('../screenPin')); });
  let receive;
  const deps = { useRef: ref, consumeInitialWidgetIntent, loadedFont: 'default',
    parseDeepLink: app.evaluate(app.fn('parseDeepLink'), require('../studyRoomCore')),
    navigationRef: { isReady: () => true, navigate: jest.fn() },
    Linking: { getInitialURL, addEventListener: (_, fn) => { receive = fn; return { remove: () => { receive = null; } }; } } };
  const root = app.effect('Root', 'Linking.getInitialURL');
  const render = renderer(app, root);
  const mount = (newRoot = false) => {
    deps.app = { ...state };
    app.renderAppRef('Root', deps, newRoot);
    if (newRoot) deps.initialUrlRead = app.evaluate(app.init('initialUrlRead', 'Root'), deps);
    deps.linksReady = app.evaluate(app.init('linksReady', 'Root'), deps);
    render(deps, newRoot);
  };
  return { mount, getInitialURL, navigate: deps.navigationRef.navigate, tap: () => receive({ url }),
    changeFont: () => { deps.loadedFont = 'custom'; mount(); },
    newIntent: () => { intent = {}; } };
}

async function widget(native = false, plan = false) {
  const url = plan ? 'yeolgong://start?planId=p' : 'yeolgong://start?subjectId=m';
  const state = { settings: { onboardingDone: true, modeAutoStart: true, guideAutoStart: true },
    subjects: [{ id: 'm' }], getTodaySchedule: () => ({ plans: [{ id: 'p', targetMin: 30, label: '계획' }] }) };
  const timersRef = ref([]);
  const setPendingModeAction = update => { state.pendingModeAction = update(state.pendingModeAction); };
  const started = jest.fn(setter(timersRef));
  const addTimer = jest.fn(callback('addTimer', {
    ...format, timersRef, setTimers: started, setPendingModeAction, focusModeRef: ref(null),
    isUnreadable: () => false, askNotifThen: action => action(), showToast: jest.fn(),
    scheduleTimerNotif: jest.fn(), scheduleCapNotif: jest.fn(),
  }));
  const startFromPlan = callback('startFromPlan', { ...format, sessionsRef: ref([]), addTimer });
  const resolveModeSelect = callback('resolveModeSelect', { setPendingModeAction,
    updateSettings: jest.fn(), activateScreenOnMode: jest.fn(), activateScreenOffMode: jest.fn() });
  Object.assign(state, hook.contextActions({ addTimer, startFromPlan, resolveModeSelect }));
  const mode = renderer(app, app.effect('MainApp', 'a.settings.modeAutoStart'));
  const modeDeps = { useRef: ref };
  const renderMode = (mount = false) => {
    modeDeps.app = { ...state };
    app.renderAppRef('MainApp', modeDeps, mount);
    mode(modeDeps, mount);
  };
  renderMode(true); // 초기에는 대기 중인 동작이 없다.
  const autoStart = async () => {
    await jest.advanceTimersByTimeAsync(301);
    renderMode();
    await jest.advanceTimersByTimeAsync(50);
    renderMode();
    if (timersRef.current.length) {
      const expected = plan ? { type: 'countdown', planId: 'p', totalSec: 1800 } : { type: 'free', subjectId: 'm' };
      expect(timersRef.current).toMatchObject([{ ...expected, status: 'running' }]);
      timersRef.current = []; // 종료 후 같은 URL을 다시 받아도 단일 타이머 제약에 걸리지 않게 한다.
    }
  };
  const { mount, getInitialURL, changeFont, newIntent, tap } = linkRoot(url, state, native);
  state.loading = true;
  mount(true);
  expect(getInitialURL).not.toHaveBeenCalled();
  state.loading = false;
  state.settings.onboardingDone = false;
  mount();
  expect(getInitialURL).not.toHaveBeenCalled();
  state.settings.onboardingDone = true;
  mount();
  await autoStart();
  expect(addTimer).toHaveBeenCalledTimes(1);
  expect(started).toHaveBeenCalledTimes(1);
  addTimer.mockClear();
  changeFont();
  await autoStart();
  state.settings.onboardingDone = false;
  mount();
  state.settings.onboardingDone = true;
  mount(); // Root의 같은 ref로 effect를 재실행해도 초기 URL 재조회 금지
  await autoStart();
  expect(getInitialURL).toHaveBeenCalledTimes(1);
  expect(started).toHaveBeenCalledTimes(1);
  const remount = async (fresh = false) => {
    if (fresh) newIntent();
    mount(true);
    await autoStart();
  };
  return { addTimer, getInitialURL, remount, autoStart, started, tap };
}

describe('3-5 위젯', () => {
  test('Root가 URL을 다시 읽지 않아도 새로 추가한 과목을 탭하면 시작한다', async () => {
    const state = { settings: { onboardingDone: true }, subjects: [], addTimer: jest.fn() };
    const { mount, tap, getInitialURL } = linkRoot('yeolgong://start?subjectId=m', state);
    mount(true);
    await jest.advanceTimersByTimeAsync(301);
    expect(state.addTimer).not.toHaveBeenCalled();
    state.subjects = [{ id: 'm', name: '수학' }];
    mount();
    tap();
    await jest.advanceTimersByTimeAsync(301);
    expect(getInitialURL).toHaveBeenCalledTimes(1);
    expect(state.addTimer).toHaveBeenCalledWith(expect.objectContaining({ subjectId: 'm', label: '수학' }));
  });

  test.each([
    ['open?tab=planner&view=monthly', ['Planner', { tab: 'monthly' }]],
    ['open?tab=focus&section=todos', ['Focus', { section: 'todos' }]],
    ['join?code=ABC234', ['Stats']],
  ])('폰트 로딩으로 MainApp이 다시 열려도 %s 목적지와 인자를 복구한다', async (link, destination) => {
    const state = { settings: { onboardingDone: true }, setPendingStudyRoomCode: jest.fn(), addTimer: jest.fn() };
    const { mount, changeFont, navigate, tap } = linkRoot('yeolgong://' + link, state);
    for (const action of [() => mount(true), changeFont, tap]) {
      navigate.mockClear();
      state.setPendingStudyRoomCode.mockClear();
      action();
      await jest.advanceTimersByTimeAsync(301);
      expect(navigate.mock.calls).toEqual([destination]);
      if (link.startsWith('join')) expect(state.setPendingStudyRoomCode).toHaveBeenCalledWith('ABC234');
      expect(state.addTimer).not.toHaveBeenCalled();
    }
  });
  test('MainApp 재마운트에도 초기 URL은 한 번만 읽는다', async () => {
    expect((await widget()).getInitialURL).toHaveBeenCalledTimes(1);
  });
  test('자동 시작 중 폰트만 바꾸면 새 타이머가 생기지 않는다', async () => {
    expect((await widget()).addTimer).not.toHaveBeenCalled();
  });
  test('폰트 변경 후 같은 과목의 새 탭은 처리한다', async () => {
    const { tap, addTimer, autoStart, started } = await widget();
    tap();
    await autoStart();
    expect(started).toHaveBeenCalledTimes(2);
    expect(addTimer).toHaveBeenCalledTimes(1);
    expect(addTimer).toHaveBeenCalledWith(expect.objectContaining({ subjectId: 'm' }));
  });
  test.each([false, true])('구 네이티브는 같은 URL의 새 최초 Intent를 허용한다 (계획 %s)', async plan => {
    const { remount, started } = await widget(false, plan);
    await remount(true);
    expect(started).toHaveBeenCalledTimes(2);
  });
  test.each([false, true])('새 네이티브는 기존 Intent만 거르고 새 탭은 실행한다 (계획 %s)', async plan => {
    const { remount, started, tap, autoStart } = await widget(true, plan);
    await remount();
    expect(started).toHaveBeenCalledTimes(1);
    tap();
    await autoStart();
    expect(started).toHaveBeenCalledTimes(2);
    await remount(true);
    expect(started).toHaveBeenCalledTimes(3);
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
  notify.scheduleNotificationAsync = jest.fn(async r => {
    pending.set(r.identifier, r);
    await notify.wait;
    return r.identifier;
  });
  const cancelled = new Set();
  notify.cancelScheduledNotificationAsync = async id => {
    const delay = cancelled.has(id) ? 5 : 45;
    cancelled.add(id);
    await new Promise(resolve => setTimeout(resolve, delay));
    pending.delete(id);
  };
  await deps.scheduleAllPhaseNotifs(timer());
  const completions = list => list.filter(r => r.content.title === '연속 실행 완료!').map(r => +r.trigger.date);
  const last = () => completions([...pending.values()]);
  expect(last()).toHaveLength(1);
  // 고정 ID가 처음 예약한 채로 남아 있어도, 실제로 다시 보낸 완료 예약이 있어야 한다.
  const posted = () => completions(notify.scheduleNotificationAsync.mock.calls.map(([r]) => r));
  notify.scheduleNotificationAsync.mockClear();
  const render = renderer(hook, hook.effect('AppProvider', 'seqRescheduleQueue.current.splice'));
  render({ ...deps, timers: deps.timersRef.current });
  const reschedule = async () => {
    notify.scheduleNotificationAsync.mockClear();
    render({ ...deps, timers: deps.timersRef.current });
    await jest.advanceTimersByTimeAsync(400);
    expect(posted()).toEqual(last());
  };
  return { deps, timer, records, notify, last, posted, reschedule };
}

describe('2-9 연속모드 포그라운드 틱', () => {
  test.each(['normal', 'focus'])('%s에서 0초 휴식 전환 즉시 알림과 다음 라운지 페이즈를 한 번씩 시작한다', level => {
    const { deps, timer } = clock(sequence(2), false);
    deps.settingsRef.current.ultraFocusLevel = level;
    deps.focusModeRef.current = level === 'focus' ? 'screen_on' : 'screen_off';
    at(600.1); deps.tick();
    expect(timer()).toMatchObject({ seqPhase: 'work', seqIndex: 1, startedAt: start + 600000 });
    at(600.2); deps.tick();
    expect(deps.fireNotif.mock.calls).toEqual([['A 완료!', '다음: 1', 'phase-t-' + (start + 600000)]]);
    expect(deps.lounge.beginPhase.mock.calls).toEqual([[timer()]]);
  });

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

  test.each([0, 60])('배경에서 보낸 취소가 15초를 넘겨도 마지막 예약은 남는다 (휴식 %i초)', async rest => {
    const { deps, notify, last, posted, reschedule } = await phaseClock(sequence(2, rest));
    const end = start + (1200 + rest) * 1000;
    const cancel = notify.cancelScheduledNotificationAsync;
    let release;
    const wait = new Promise(resolve => { release = resolve; });
    let held = false;
    notify.cancelScheduledNotificationAsync = async id => {
      if (!held && id === 'phase-t-' + end) { held = true; await wait; }
      await cancel(id);
    };
    at(580); deps.change('background');
    await jest.advanceTimersByTimeAsync(20000);
    expect(posted()).toEqual([end]);
    deps.change('active');
    await reschedule();
    expect(last()).toEqual([end]);
    release();
    await jest.advanceTimersByTimeAsync(100);
    expect(last()).toEqual([end]);
  });

  test('OS가 반영한 배경 예약의 응답만 15초 넘게 늦어도 같은 경계의 새 예약은 남는다', async () => {
    const { deps, notify, last, posted, reschedule } = await phaseClock(sequence(2));
    let release;
    notify.wait = new Promise(resolve => { release = resolve; });
    at(580); deps.change('background');
    await jest.advanceTimersByTimeAsync(20000);
    expect(posted()).toEqual([start + 1200000]);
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
