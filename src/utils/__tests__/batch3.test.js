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
  const evaluate = (node, given) => { const deps = { I: { ko: true }, ...given }; return new Function(...Object.keys(deps), 'return (' + code(node) + ')')(...Object.values(deps)); }; // I: 한국어로 쓰는 사람의 길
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
    for (const name of ['queueNotifOp', 'cancelTaggedNotifs', 'cancelTimerNotifNow', 'cancelTimerNotif',
      'scheduleAllPhaseNotifsNow', 'scheduleAllPhaseNotifs', 'pauseTimer', 'resumeTimer']) {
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

// 화면 하나의 저장 줄 — 「지금 화면만 저장한다」(mine · ifMine)까지 실제 선언에서 꺼낸다
function screenQueue(storage) {
  const screenRef = ref(null);
  const ifMine = callback('ifMine', { mine: callback('mine', { isOpenScreen: storage.isOpenScreen, screenRef }) });
  return { screenRef, saveQueue: hook.queue({ ...storage, ...require('../saveQueue'), useRef: ref, pendingWidgetStart: ref(null), ifMine }) };
}

// 실제 저장 큐, 렌더별 저장 effect, 초기 로드(설정 → 기록 → 타이머 복원)를 연결한다.
function diskClock(timer, sessions, storage, strict = true) {
  const { saveQueue, screenRef } = screenQueue(storage);
  storage.openScreen(screenRef.current = storage.newScreen());
  const sessionsRef = ref(sessions);
  const settingsRef = ref({ ultraFocusLevel: strict ? 'exam' : 'normal' });
  const lounge = { hydrate: jest.fn(), beginPhase: jest.fn(), endWork: jest.fn(),
    ledger: { seconds: () => 0, participated: () => false }, recorded: jest.fn() };
  const state = { ...format, ...timers, ...require('../streak'), settingsRef, lounge, sessionsRef,
    sessionDedupeRef: ref(new Map()), setSessions: setter(sessionsRef), setSettings: setter(settingsRef) };
  const recordSessionInternal = callback('recordSessionInternal', {
    ...state, timersRef: ref([]), updateStreak: callback('updateStreak', state),
    updateUltraStreak: callback('updateUltraStreak', state),
  });
  const h = clock(timer, strict, { ...state, saveQueue, recordSessionInternal });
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
    await hook.evaluate(init.body.body.find(n => n.expression?.callee).expression.callee, {
      ...h.deps, ...storage, ...require('../todoStore'), alive: true, no: storage.newScreen(), gone: () => false, screenRef, ...require('../../i18n/ownNames'), currentLanguage: () => 'ko', DEFAULT_SETTINGS: {}, migrateSoundSettings: s => s, currentTodoDay: format.getToday,
      loadTodos: async () => null, setSubjects: jest.fn(), setDDays: jest.fn(), setTodoLog: jest.fn(),
      setReviewNotes: jest.fn(), setTodoMissed: jest.fn(), setFavs: jest.fn(), staleNotifCleanupDone: true,
      initLiveActivity: jest.fn(), setLoading: jest.fn(), warnUnreadable: jest.fn(),
    })();
    return h.deps.timersRef.current;
  };
  return { ...h, save, load };
}

// 안드로이드는 앱이 살아 있는 채 화면만 새로 만들 수 있다. 기록을 못 읽은 앞 화면은 「타이머 없음 → 스냅샷 정리」를 못 하고 2·5·15초 뒤에 다시 하는데,
// 그사이 새 화면이 멈춘 타이머를 되살리면 그 재시도가 되살린 스냅샷을 지웠다 — 멈춘 타이머는 다시 저장될 일이 없어, 앱이 꺼지면 사라진다 (2026-12-28)
test('화면이 새로 만들어진 뒤에는 앞 화면의 스냅샷 정리 재시도가 되살린 타이머를 지우지 않는다', async () => {
  jest.resetModules();
  mockDisk.clear();
  const storage = require('../storage'), device = require('@react-native-async-storage/async-storage').default, get = device.getItem;
  const snapshot = { savedAt: start, timers: [{ id: 't', type: 'free', status: 'paused', elapsedSec: 600 }], focusMode: null };
  mockDisk.set('@yeolgong/sessions', '[]');
  mockDisk.set('@yeolgong/timerSnapshot', JSON.stringify(snapshot));
  const open = async () => {
    const screen = screenQueue(storage);
    storage.openScreen(screen.screenRef.current = storage.newScreen());
    storage.resetReadState({ remount: true });
    screen.sessions = await storage.loadSessions();
    return screen.saveQueue;
  };
  device.getItem = async k => { if (k === '@yeolgong/sessions') throw new Error('busy'); return get(k); };
  const old = await open();
  expect(await old.persistSessions([])).toBe(false);
  expect(await old.requestSnapshot({ clear: true })).toBe(false); // 2초 뒤에 다시 하기로 한다
  device.getItem = get;
  await jest.advanceTimersByTimeAsync(1000);
  const next = await open();
  const restored = await storage.loadTimerSnapshot();
  expect(restored).toEqual(snapshot);
  expect(await next.persistSessions([])).toBe(true);
  expect(await next.requestSnapshot({ snapshot: restored })).toBe(true);
  await jest.advanceTimersByTimeAsync(60000);
  expect(JSON.parse(mockDisk.get('@yeolgong/timerSnapshot'))).toEqual(snapshot);
  expect(await next.requestSnapshot({ clear: true })).toBe(true); // 새 화면이 끝낸 타이머는 전처럼 정리한다
  expect(mockDisk.has('@yeolgong/timerSnapshot')).toBe(false);
});

function linkRoot(url, state, native = false) {
  const getInitialURL = jest.fn(async () => url);
  let intent = 1;
  const consumed = new Set();
  delete mockPin.initialWidgetIntentId;
  delete mockPin.consumeInitialWidgetIntent;
  if (native) {
    mockPin.initialWidgetIntentId = value => value !== url ? null : consumed.has(intent) ? 0 : intent;
    mockPin.consumeInitialWidgetIntent = id => consumed.add(id);
  }
  let pin;
  jest.isolateModules(() => { pin = require('../screenPin'); });
  let receive;
  const deps = { useRef: ref, ...pin, loadedFont: 'default', isStudyRoomAvailable: () => true,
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
  return { mount, getInitialURL, navigationRef: deps.navigationRef, navigate: deps.navigationRef.navigate, tap: () => receive({ url }),
    changeFont: () => { deps.loadedFont = 'custom'; mount(); },
    newIntent: () => { intent++; } };
}

async function widget(native = false, plan = false, restartAt, disk = { ok: true }) {
  const url = plan ? 'yeolgong://start?planId=p' : 'yeolgong://start?subjectId=m';
  const state = { settings: { onboardingDone: true, modeAutoStart: true, guideAutoStart: true },
    subjects: [{ id: 'm' }], getTodaySchedule: () => ({ plans: [{ id: 'p', targetMin: 30, label: '계획' }] }) };
  const timersRef = ref([]);
  const setPendingModeAction = update => { state.pendingModeAction = typeof update === 'function' ? update(state.pendingModeAction) : update; };
  const started = jest.fn(setter(timersRef));
  const pendingWidgetStart = ref(null);
  // 타이머가 화면에 뜬 것을 보는 effect와, 디스크에 저장된 순간 신호를 소비하는 저장 줄 — 둘 다 실제 코드다
  const consumeWidgetStart = callback('consumeWidgetStart', { ...require('../screenPin'), pendingWidgetStart });
  const widgetEffect = hook.effect('AppProvider', 'pending.shown');
  const seen = () => hook.evaluate(widgetEffect.arguments[0], { timers: timersRef.current, pendingWidgetStart, consumeWidgetStart })();
  let saveQueue;
  const newQueue = () => { // 앱(JS)이 새로 뜰 때마다 저장 줄도 새로 생긴다
    saveQueue = hook.queue({ ...require('../saveQueue'), useRef: ref, pendingWidgetStart, consumeWidgetStart,
      ifMine: save => save, saveSessions: async () => true, saveTimerSnapshot: async () => disk.ok, clearTimerSnapshot: async () => disk.ok });
    return saveQueue.persistSessions([]);
  };
  await newQueue();
  const pendingStart = ref(null), modeStarting = ref(false);
  const startDeps = { ...format, timersRef, pendingWidgetStart, pushTimer: t => started(prev => [...prev, t]), setPendingModeAction, focusModeRef: ref(null),
    pendingStart, modeStarting, settingsRef: ref(state.settings), startInNormal: jest.fn(),
    isUnreadable: () => false, askNotifThen: action => action(), showToast: jest.fn(),
    scheduleTimerNotif: jest.fn(), scheduleCapNotif: jest.fn() };
  for (const name of ['hasActiveTimer', 'askMode', 'beginStart']) startDeps[name] = callback(name, startDeps);
  const addTimer = jest.fn(callback('addTimer', startDeps));
  const startFromPlan = callback('startFromPlan', { ...format, ...require('../../screens/planner/helpers'), sessionsRef: ref([]), addTimer });
  const resolveModeSelect = callback('resolveModeSelect', { setPendingModeAction, pendingStart, modeStarting,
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
    seen();
    if (timersRef.current.length) {
      await saveQueue.requestSnapshot({ snapshot: { timers: timersRef.current } });
      const expected = plan ? { type: 'countdown', planId: 'p', totalSec: 1800 } : { type: 'free', subjectId: 'm' };
      expect(timersRef.current).toMatchObject([{ ...expected, status: 'running' }]);
      timersRef.current = []; // 종료 후 같은 URL을 다시 받아도 단일 타이머 제약에 걸리지 않게 한다.
    }
  };
  const { mount, getInitialURL, changeFont, newIntent, tap, navigationRef } = linkRoot(url, state, native);
  if (restartAt) navigationRef.isReady = () => false;
  state.loading = true;
  mount(true);
  expect(getInitialURL).not.toHaveBeenCalled();
  state.loading = false;
  state.settings.onboardingDone = false;
  mount();
  expect(getInitialURL).not.toHaveBeenCalled();
  state.settings.onboardingDone = true;
  mount();
  if (restartAt) {
    await jest.advanceTimersByTimeAsync(Math.min(restartAt, 300));
    renderMode();
    if (restartAt > 300) await jest.advanceTimersByTimeAsync(restartAt - 300);
    // 350ms에 setTimers를 불렀어도 렌더에 반영되기 전에 JS가 종료될 수 있다.
    expect(started).toHaveBeenCalledTimes(restartAt >= 350 ? 1 : 0);
    if (!disk.ok) { // 화면에는 떴는데 디스크에는 못 남긴 채 JS가 바뀐다
      seen();
      await saveQueue.requestSnapshot({ snapshot: { timers: timersRef.current } });
      disk.ok = true;
    }
    jest.clearAllTimers(); // JS만 교체하고 같은 네이티브 Intent를 유지한다.
    started.mockClear();
    timersRef.current = [];
    pendingWidgetStart.current = null; pendingStart.current = null; modeStarting.current = false; // ref는 JS와 함께 새로 생긴다
    await newQueue();
    state.pendingModeAction = null;
    renderMode(true);
    navigationRef.isReady = () => true;
    mount(true);
    await autoStart();
    expect(started).toHaveBeenCalledTimes(1);
    mount(true);
    await autoStart();
    expect(started).toHaveBeenCalledTimes(1);
    return;
  }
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
  // 앱(JS)만 다시 뜬다 — 네이티브의 신호는 그대로 남는다
  const restartJs = async () => {
    jest.clearAllTimers();
    timersRef.current = [];
    pendingWidgetStart.current = null; pendingStart.current = null; modeStarting.current = false; // ref는 JS와 함께 새로 생긴다
    await newQueue();
    await remount();
  };
  return { addTimer, getInitialURL, remount, autoStart, started, tap, seen, restartJs };
}

describe('3-5 위젯', () => {
  test.each([false, true])('시작한 타이머를 저장하지 못한 채 JS가 다시 뜨면 위젯을 누른 것이 되살아난다 (재검토 6 P2, 계획 %s)', async plan => {
    await widget(true, plan, 351, { ok: false });
  });

  test('저장된 뒤에 JS가 다시 뜨면 또 시작하지 않는다 — 스냅샷이 이어 준다', async () => {
    const w = await widget(true);
    await w.restartJs();
    expect(w.started).toHaveBeenCalledTimes(1);
  });

  test('저장되기 전에 사용자가 끝낸 타이머는 다시 시작하지 않는다', async () => {
    const w = await widget(true, false, undefined, { ok: false });
    w.seen(); // 목록에서 빠진 것을 본다
    await w.restartJs();
    expect(w.started).toHaveBeenCalledTimes(1);
  });

  test.each([[false, 100], [true, 100], [false, 310], [true, 310], [false, 351], [true, 351]])(
    '시작 전 JS 재생성 뒤 같은 Intent로 딱 한 번 시작한다 (계획 %s, %ims)', async (plan, ms) => {
      await widget(true, plan, ms);
    });

  test('폰트 변경 중 첫 URL 조회가 실패해도 다시 열린 내비게이터에서 목적지를 복구한다', async () => {
    const state = { settings: { onboardingDone: true } };
    const { mount, getInitialURL, changeFont, navigate } = linkRoot('yeolgong://open?tab=planner&view=monthly', state);
    let fail;
    getInitialURL.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
    mount(true);
    changeFont();
    fail(new Error('조회 실패'));
    await jest.advanceTimersByTimeAsync(301);
    expect(navigate.mock.calls).toEqual([['Planner', { tab: 'monthly' }]]);
  });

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
    ['open?tab=subjects&section=exam', ['Subjects', { section: 'exam' }]],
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
  // 앱스토어 이벤트의 「열기」로 온 사람은 시험 타이머 칸을 바로 본다. 없는 칸이면 보던 칸에 그대로 있는다
  test.each([['exam', [['exam']]], ['method', [['method']]], ['없는 칸', []], [undefined, []]])('과목 탭이 받은 칸 %s', (section, opened) => {
    const subjects = read('../../screens/SubjectsScreen.js'), changeTab = jest.fn(), navigation = { setParams: jest.fn() };
    const tabs = subjects.evaluate(subjects.init('tabs', 'SubjectsScreen'), { EXAM_TEXT: { tab: '시험 타이머' } });
    const run = subjects.evaluate(subjects.effect('SubjectsScreen', 'setParams({ section'), { useEffect: (fn, deps) => { expect(deps).toEqual([section]); return fn(); },
      section: subjects.evaluate(subjects.init('section', 'SubjectsScreen'), { route: { params: { section } } }), tabs, changeTab, navigation });
    expect(changeTab).not.toHaveBeenCalled(); // 한 박자 늦게 — 아래 시험의 까닭
    jest.advanceTimersByTime(1);
    expect(typeof run).toBe(section ? 'function' : 'undefined'); // 치울 때 부를 함수
    expect(changeTab.mock.calls).toEqual(opened);
    expect(navigation.setParams.mock.calls).toEqual(section ? [[{ section: undefined }]] : []);
  });
  // 과목 탭을 한 번 본 뒤 다른 탭에 있다가 오면, 화면의 effect(칸 열기)가 먼저 돌고 「탭에 들어오면 내 과목으로」가 나중에 돈다.
  // 처음 켠 때는 순서가 반대다. 어느 쪽이든 받은 칸이 열려 있어야 한다 (2026-12-28 독립 검토)
  test.each([['칸 열기 → 탭에 들어옴', [0, 1]], ['탭에 들어옴 → 칸 열기', [1, 0]]])('과목 탭이 받은 칸은 순서와 상관없이 열린다 (%s)', (_, order) => {
    const subjects = read('../../screens/SubjectsScreen.js'), section = 'exam', navigation = { setParams: jest.fn() };
    let tab = 'method'; const setTab = (t) => { tab = t; }, setEditMode = () => {};
    const changeTab = subjects.evaluate(subjects.init('changeTab', 'SubjectsScreen'), { setTab, setEditMode });
    const tabs = subjects.evaluate(subjects.init('tabs', 'SubjectsScreen'), { EXAM_TEXT: { tab: '시험 타이머' } });
    const enter = subjects.fn('SubjectsScreen').body.body.find(n => n.expression?.callee?.name === 'useFocusEffect').expression;
    const steps = [
      () => subjects.evaluate(subjects.effect('SubjectsScreen', 'setParams({ section'), { useEffect: (fn) => fn(), section, tabs, changeTab, navigation }),
      () => subjects.evaluate(enter, { useFocusEffect: (fn) => fn(), useCallback: (fn) => fn, setTab, setEditMode }),
    ];
    order.forEach((i) => steps[i]());
    jest.advanceTimersByTime(1);
    expect(tab).toBe('exam');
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

async function phaseClock(seq, cancelMs) {
  const { deps, timer } = clock(seq, false, {
    phaseNotifRunId: ref(new Map()), scheduleWidgetRefresh: jest.fn(),
    cancelWidgetRefresh: jest.fn(), lockAlarmIds: ref(new Map()), notifIdMap: ref(new Map()),
    notifOpChain: ref(new Map()), NOTIF_OP_TIMEOUT_MS: 15000,
  });
  const pending = new Map();
  const notify = deps.Notifications;
  notify.SchedulableTriggerInputTypes = { DATE: 'date' };
  notify.getAllScheduledNotificationsAsync = async () => [...pending.values()];
  notify.scheduleNotificationAsync = jest.fn(async r => {
    pending.set(r.identifier, r);
    return r.identifier;
  });
  notify.cancelScheduledNotificationAsync = async id => {
    await new Promise(resolve => setTimeout(resolve, cancelMs));
    pending.delete(id);
  };
  await deps.scheduleAllPhaseNotifs(timer());
  const completions = list => list.filter(r => seq.type === 'pomodoro'
    ? r.content.title.endsWith('집중 완료!') : r.content.title === '연속 실행 완료!').map(r => +r.trigger.date);
  const deliver = () => {
    const due = [...pending.values()].filter(r => +r.trigger.date <= Date.now());
    due.forEach(r => pending.delete(r.identifier));
    return completions(due);
  };
  return { deps, timer, notify, deliver, scheduled: () => completions([...pending.values()]) };
}

// 2-9의 전환·예약 변경은 제외했다. 재검토 5의 기록·발송 결과를 부모와 대조한다.
describe('연속모드 기록과 일시정지 알림 (65e3815)', () => {
  test('0초 휴식 직후 화면을 끄고 늦은 위젯 틱이 오면 재실행해도 10·4·10분 중 600초 두 건만 남는다', async () => {
    mockDisk.clear();
    const seq = sequence(3);
    seq.seqItems[1].totalSec = 240;
    const h = diskClock(seq, [], require('../storage'), false);
    at(600.01); h.deps.tick();
    at(600.07); h.deps.change('background');
    await h.save();
    at(1442); h.deps.tick();
    await h.save();
    at(1460); h.deps.change('active');
    await h.save();
    jest.resetModules();
    const storage = require('../storage');
    const fresh = diskClock({}, [], storage, false);
    await fresh.load();
    await fresh.save();
    expect((await storage.loadSessions()).map(s => [s.startedAt - start, s.durationSec]).sort())
      .toEqual([[0, 600], [840000, 600]]);
  });

  test.each([
    ['사이 휴식 0분', sequence(2), 1200, 45],
    ['사이 휴식 0분 · 취소 1초 지연', sequence(2), 1200, 1000],
    ['사이 휴식 1분', sequence(2, 60), 1260, 45],
    ['뽀모도로', { type: 'pomodoro', pomoPhase: 'work', pomoSet: 0, pomoWorkMin: 20, pomoBreakMin: 5 }, 1200, 45],
  ])('%s 예약 조회가 2.5초 걸려도 정지 중 발송 없이 재개 후 한 번만 울린다', async (_, seq, end, cancelMs) => {
    // 마지막 과목에서 시작해 완료 예약이 실제로 있는 상태로 배경에 들어간다.
    if (seq.type === 'sequence') {
      at(end - 600);
      Object.assign(seq, { seqIndex: 1, startedAt: Date.now(), resumedAt: Date.now() });
    }
    const { deps, timer, notify, deliver, scheduled } = await phaseClock(seq, cancelMs);
    expect(scheduled()[0]).toBe(start + end * 1000);
    const scan = notify.getAllScheduledNotificationsAsync;
    notify.getAllScheduledNotificationsAsync = async () => {
      notify.getAllScheduledNotificationsAsync = scan;
      await new Promise(resolve => setTimeout(resolve, 2500));
      return scan();
    };
    at(end - 2); deps.change('background');
    await jest.advanceTimersByTimeAsync(800);
    deps.change('active');
    await jest.advanceTimersByTimeAsync(300);
    deps.pauseTimer('t');
    expect(timer().status).toBe('paused');
    await jest.advanceTimersByTimeAsync(900);
    const sent = deliver();
    await jest.advanceTimersByTimeAsync(5000);
    deps.resumeTimer('t');
    await jest.advanceTimersByTimeAsync(900);
    expect([...sent, ...deliver()]).toEqual([start + end * 1000 + 5900]);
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

// 기록을 남기는 실제 콜백에서 연속 일수가 어떻게 바뀌는가 (점검 2-7)
describe('2-7 연속 공부일', () => {
  const record = (settings, spec, now) => {
    jest.setSystemTime(new Date(now).getTime());
    const sessionsRef = ref([]);
    const settingsRef = ref({ ultraFocusLevel: 'exam', ...settings });
    const state = { ...format, ...timers, ...require('../streak'), settingsRef, sessionsRef, sessionDedupeRef: ref(new Map()),
      setSessions: setter(sessionsRef), setSettings: setter(settingsRef), timersRef: ref([]),
      lounge: { ledger: { seconds: () => 0, participated: () => false }, recorded: jest.fn() } };
    callback('recordSessionInternal', { ...state, updateStreak: callback('updateStreak', state), updateUltraStreak: callback('updateUltraStreak', state) })(
      { focusMode: 'screen_on', ...spec, startedAt: new Date(spec.startedAt).getTime() });
    const s = settingsRef.current;
    return { streak: s.streak, last: s.lastStudyDate, ultra: s.ultraStreak, ultraBest: s.ultraStreakBest, ultraDate: s.ultraStreakDate };
  };
  const FRI = { streak: 5, lastStudyDate: '2026-12-25', ultraStreak: 5, ultraStreakDate: '2026-12-25', ultraStreakBest: 6 };

  test('금요일까지 이어 온 사람이 토요일 23:50~일요일 00:10에 공부하면 끊기지 않는다', () => {
    expect(record(FRI, { startedAt: '2026-12-26T23:50:00', durationSec: 1200 }, '2026-12-27T00:10:00'))
      .toEqual({ streak: 7, last: '2026-12-27', ultra: 7, ultraBest: 7, ultraDate: '2026-12-27' });
  });

  test('앱이 꺼진 채 끝난 토요일 공부를 화요일에 이어 받아도 화요일은 공부한 날이 아니다', () => {
    expect(record(FRI, { startedAt: '2026-12-26T20:00:00', durationSec: 1200 }, '2026-12-29T08:00:00'))
      .toEqual({ streak: 6, last: '2026-12-26', ultra: 6, ultraBest: 6, ultraDate: '2026-12-26' });
  });

  test('보통 하루는 전과 같다 — 하루에 한 번만 는다', () => {
    const once = record(FRI, { startedAt: '2026-12-26T20:00:00', durationSec: 1200 }, '2026-12-26T20:20:00');
    expect(once).toEqual({ streak: 6, last: '2026-12-26', ultra: 6, ultraBest: 6, ultraDate: '2026-12-26' });
    expect(record({ ...FRI, streak: 6, lastStudyDate: '2026-12-26' }, { startedAt: '2026-12-26T22:00:00', durationSec: 1200 }, '2026-12-26T22:20:00').streak).toBe(6);
  });
});

// 시간만 고치면 기록 수는 그대로다 — 그래도 토요일 밤 리포트를 다시 걸어야 한다 (점검 2-8)
describe('2-8 리포트 알림', () => {
  test('결과 창에서 시간을 고치면 주간·월간 리포트를 다시 건다', async () => {
    const run = renderer(hook, hook.effect('AppProvider', 'reportDebounceRef.current'));
    const deps = { loading: false, settings: { weeklyReportEnabled: true, monthlyReportEnabled: true, notifEnabled: true },
      reportDebounceRef: ref(null), scheduleWeeklyReport: jest.fn(), scheduleMonthlyReport: jest.fn(), setTimeout, clearTimeout };
    const sessions = [{ id: 's', durationSec: 3600 }];
    run({ ...deps, sessions }, true);
    await jest.advanceTimersByTimeAsync(3000);
    expect(deps.scheduleWeeklyReport).toHaveBeenCalledTimes(1);
    run({ ...deps, sessions }); // 바뀐 것이 없으면 다시 걸지 않는다
    await jest.advanceTimersByTimeAsync(3000);
    expect(deps.scheduleWeeklyReport).toHaveBeenCalledTimes(1);
    run({ ...deps, sessions: [{ id: 's', durationSec: 600, edited: true }] });
    await jest.advanceTimersByTimeAsync(3000);
    expect(deps.scheduleWeeklyReport).toHaveBeenCalledTimes(2);
    expect(deps.scheduleMonthlyReport).toHaveBeenCalledTimes(2);
  });
});
