// RN 렌더러 없이 실제 AppProvider 콜백을 실행한다. 계산 함수를 재구현하지 않고
// AST로 콜백만 가져와 네이티브/React 상태 경계에 테스트 대역을 주입한다.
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
const { seqFlipCore, pomoFlipCore, restoreTimerCore, calcTimerResult, buildSessionRecord, inStudyBreak, recordStartedAt, shouldHoldPomoSet, heldSetsReady, restartsFresh, freshStartPatch, snapshotShape, runAlreadyEnded, settleElapsed, spanEndFields, studyEndAt, freshHeldSets, staleHeldStop, preciseElapsedSec, phaseEndAtMs } = require('../timerCore');
const { sequenceResultData, nextPendingResult, resultSessionId, updatePendingResult } = require('../pendingResults');
const { durationEditClash } = require('../manualSession');

test.each([true, false])('실제 seqFlip: 짧은 항목 완료 결과 보존 (skipNotif=%s)', skipNotif => {
  const record = jest.fn();
  const enqueue = jest.fn();
  const vibrate = jest.fn();
  const flip = callback('seqFlip', {
    seqFlipCore, sequenceResultData, AppState: { currentState: 'active' },
    focusModeRef: { current: 'screen_off' }, ultraRef: { current: {} },
    calcResult: calcTimerResult, recordSessionInternal: record, setCompletedResultData: enqueue,
    phaseNotifMap: { current: new Map() },
    settingsRef: { current: { notifEnabled: true } }, Vibration: { vibrate },
  });
  const timer = { id: 'seq', type: 'sequence', startedAt: 100, resumedAt: 100,
    elapsedSecAtResume: 0, elapsedSec: 60, seqPhase: 'work', seqIndex: 1,
    seqTotal: 2, totalSec: 60, seqBreakSec: 0, seqSessionIds: [],
    seqItems: [{ label: 'A', totalSec: 60 }, { label: 'B', totalSec: 60 }] };
  const completed = flip(timer, skipNotif);
  expect(vibrate).toHaveBeenCalledTimes(skipNotif ? 0 : 1);
  expect(record).not.toHaveBeenCalled();
  expect(enqueue).not.toHaveBeenCalled();
  expect(completed.status).toBe('completed');
  const timers = JSON.parse(JSON.stringify([completed]));
  const payload = nextPendingResult([], timers);
  expect(resultSessionId(payload)).toBeTruthy();
  expect(payload.seqSessionIds).toEqual([]);
  expect(nextPendingResult([], updatePendingResult(timers, resultSessionId(payload), null))).toBeNull();
});

// payload의 ID가 단지 truthy인 데서 그치지 않고 실제 생성된 기록을 가리키는지 확인.
const completionBindings = timer => {
  const records = [];
  const enqueue = jest.fn();
  const timersRef = { current: [timer] };
  return {
    records, enqueue, timersRef,
    bindings: {
      lounge: { endWork: jest.fn() }, timersRef, setTimers: update => { timersRef.current = update(timersRef.current); },
      recordSessionInternal: spec => {
        const record = buildSessionRecord(spec);
        records.push(record);
        return record.id;
      },
      setCompletedResultData: enqueue, calcResult: calcTimerResult, inStudyBreak, recordStartedAt, settleElapsed, spanEndFields, studyEndAt, freshHeldSets, staleHeldStop,
      focusModeRef: { current: 'screen_off' }, ultraRef: { current: {} },
      RESULT_MODAL_MIN_SEC: 300, cancelTimerNotif: jest.fn(), stopFeedbackToast: jest.fn(),
      planResultExtras: () => ({}), sessionsRef: { current: [] },
    },
  };
};
const expectLinkedResult = harness => {
  expect(harness.enqueue).toHaveBeenCalledTimes(1);
  const payload = harness.enqueue.mock.calls[0][0];
  const id = resultSessionId(payload);
  expect(id).toBeTruthy();
  expect(harness.records.some(s => s.id === id)).toBe(true);
  return payload;
};

test('실제 pomoFlip: 공부 구간의 기록 ID와 종료까지 보류 조건이 연결된다', () => {
  const startedAt = Date.now() - 25 * 60 * 1000; // 방금 끝난 세트 (오래 지난 세트는 물어본다)
  const timer = { id: 'pomo', type: 'pomodoro', startedAt, resumedAt: startedAt,
    pomoPhase: 'work', pomoWorkMin: 25, pomoBreakMin: 5, pomoSet: 0, pauseCount: 0 };
  const harness = completionBindings(timer);
  const vibrate = jest.fn();
  const next = callback('pomoFlip', { ...harness.bindings, pomoFlipCore, shouldHoldPomoSet,
    recordPomoSet: callback('recordPomoSet', harness.bindings),
    settingsRef: { current: { notifEnabled: true } }, Vibration: { vibrate } })(timer, false);
  const payload = expectLinkedResult(harness);
  expect(payload.deferUntilTimerStops).toBe(true);
  expect(payload.timerStartedAt).toBe(timer.startedAt);
  expect(next.pomoPhase).toBe('break');
  expect(vibrate).toHaveBeenCalledTimes(1);
});

test.each(['stopTimer', 'removeTimer'])('실제 %s: 종료 기록에 유효한 평가 ID를 연결한다', name => {
  const timer = { id: 'timer', type: 'countdown', status: 'running', startedAt: 100,
    elapsedSec: 600, totalSec: 1200, pauseCount: 0, todoId: 'todo' };
  const harness = completionBindings(timer);
  callback(name, harness.bindings)(timer.id);
  const payload = expectLinkedResult(harness);
  expect(payload.todoId).toBe('todo');
  expect(payload.result.durationSec).toBe(600);
});

test('실제 stopTimer: 30초 이상 5분 미만 할 일은 기록만 저장한다', () => {
  const timer = { id: 'timer', type: 'countdown', status: 'running', startedAt: 100,
    elapsedSec: 120, totalSec: 600, pauseCount: 0, todoId: 'todo' };
  const harness = completionBindings(timer);
  callback('stopTimer', harness.bindings)(timer.id);
  expect(harness.records).toHaveLength(1);
  expect(harness.enqueue).not.toHaveBeenCalled();
});

test('실제 콜드스타트 restored.map 콜백: 완료 복원 기록에 평가 ID를 연결한다', () => {
  // 초기 로드 effect 안의 실제 map 콜백을 추출한다. 경로가 없어지면 명시적으로 실패한다.
  const findRestored = node => {
    if (!node || typeof node !== 'object') return null;
    if (node.type === 'VariableDeclarator' && node.id.name === 'restored') return node;
    for (const value of Object.values(node)) {
      if (!value || typeof value !== 'object') continue;
      for (const child of Array.isArray(value) ? value : [value]) {
        const found = findRestored(child);
        if (found) return found;
      }
    }
    return null;
  };
  const declaration = findRestored(provider);
  expect(declaration).not.toBeNull();
  const fn = declaration.init.callee.object.arguments[0]; // activeTimers.map(callback).filter(Boolean)
  expect(fn.type).toBe('ArrowFunctionExpression');
  const timer = { id: 'timer', type: 'countdown', status: 'running', startedAt: 100,
    elapsedSec: 100, totalSec: 600, pauseCount: 0, todoId: 'todo' };
  const harness = completionBindings(timer);
  const bindings = { ...harness.bindings, restoreTimerCore, calcTimerResult, runAlreadyEnded, phaseEndAtMs,
    sessionsRef: { current: [] },
    gap: 600, now: 700100, mergedSettings: { schoolLevel: 'high' }, showToastCustom: jest.fn() };
  const restore = new Function(...Object.keys(bindings), `return (${source.slice(fn.start, fn.end)});`)(...Object.values(bindings));
  expect(restore(timer)).toBeNull();
  expect(expectLinkedResult(harness).result.durationSec).toBe(600);

  // 재검토 P1-2 — 멈췄다 재개한 카운트다운이 앱이 꺼진 동안 끝나도 실제로 끝난 시각(목표 도달)을 남긴다
  // 0초에 시작해 300초 공부 → 700초 멈춤 → 1,000초에 재개 → 1,300초에 목표, 앱은 그 뒤(2,000초)에 켜진다
  const resumedCd = { ...timer, id: 'cd2', startedAt: 0, resumedAt: 1_000_000, elapsedSecAtResume: 300, elapsedSec: 400 };
  const cdHarness = completionBindings(resumedCd);
  const cdBindings = { ...bindings, ...cdHarness.bindings, now: 2_000_000 };
  const cdRestore = new Function(...Object.keys(cdBindings), `return (${source.slice(fn.start, fn.end)});`)(...Object.values(cdBindings));
  expect(cdRestore(resumedCd)).toBeNull();
  expect(cdHarness.records[0]).toMatchObject({ durationSec: 600, spanEndAt: 1_300_000 });

  // 점검 3-2 — 10분에 손으로 끝내 기록했는데 스냅샷이 그보다 뒤처져 남아 있었다. 되살리면 25분이 또 들어간다
  const ended = { id: 'pomo', type: 'pomodoro', status: 'running', startedAt: 500, resumedAt: 500,
    elapsedSecAtResume: 0, elapsedSec: 480, pomoPhase: 'work', pomoSet: 0, pauseCount: 0 };
  const record = jest.fn();
  const afterEnd = { ...bindings, recordSessionInternal: record,
    sessionsRef: { current: [{ id: 's10', durationSec: 600, dedupeKey: 'complete|pomo|500' }] } };
  const restoreAfterEnd = new Function(...Object.keys(afterEnd), `return (${source.slice(fn.start, fn.end)});`)(...Object.values(afterEnd));
  expect(restoreAfterEnd(ended)).toBeNull();
  expect(restoreAfterEnd({ ...ended, status: 'paused', resumedAt: null })).toBeNull();
  expect(record).not.toHaveBeenCalled();
  // 다시 시작한 실행(시작 시각이 다르다)은 그대로 되살린다
  expect(restoreAfterEnd({ ...ended, startedAt: 900, resumedAt: 900, status: 'paused' })).not.toBeNull();
});

test('콜드스타트 screen_off 복원은 exam 설정이어도 저장/모달 밀도가 일치한다', () => {
  const timer = { type: 'countdown', totalSec: 600, elapsedSec: 600, pauseCount: 0 };
  const session = buildSessionRecord({ durationSec: 600, timerType: 'countdown',
    completionRatio: 1, focusMode: 'screen_off' }, { schoolLevel: 'high', ultraFocusLevel: 'exam' });
  const result = calcTimerResult(timer, 600, { focusMode: 'screen_off', schoolLevel: 'high' });
  expect(result.density).toBe(session.focusDensity);
});

test('실제 시간 수정 콜백: 중복 호출/복원 후 재수정과 삭제를 막는다', () => {
  let sessions = [{ id: 's', subjectId: 'sub', durationSec: 600 }];
  let subjects = [{ id: 'sub', totalElapsedSec: 600 }];
  const ref = { current: sessions };
  const bindings = { sessionsRef: ref, durationEditClash,
    setSessions: update => { sessions = update(sessions); ref.current = sessions; },
    setSubjects: update => { subjects = update(subjects); } };
  const edit = callback('updateSessionDuration', bindings);
  expect(edit('s', 1200)).toBe(true);
  expect(edit('s', 1800)).toBe(false);
  expect(subjects[0].totalElapsedSec).toBe(1200);
  sessions = JSON.parse(JSON.stringify(sessions));
  ref.current = sessions;
  expect(callback('updateSessionDuration', bindings)('s', 900)).toBe(false);
  callback('deleteSessions', bindings)(['s']);
  expect(sessions).toHaveLength(1);
});

// 복원 플래그는 loading과 분리돼 있어야 한다. loading을 쓰면 App.js의 app.loading 분기가
// 화면 전체를 언마운트해 보고 있던 탭이 초기화된다. setLoading을 바인딩에서 빼 두었으므로
// 콜백이 loading을 다시 건드리면 ReferenceError로 시끄럽게 실패한다.
const restoreCallbacks = timers => {
  const timersRef = { current: timers };
  const setRestoring = jest.fn();
  const saveRef = { current: 42 };
  const cleared = [];
  const restoringRef = { current: false };
  const canRestoreBackup = callback('canRestoreBackup', { timersRef });
  const begin = callback('beginBackupRestore', { canRestoreBackup, setRestoring, saveRef, restoringRef,
    clearTimeout: id => cleared.push(id) });
  const finish = callback('finishBackupRestore', { setRestoring, restoringRef });
  return { begin, finish, setRestoring, cleared, restoringRef };
};

test.each(['running', 'paused'])('실제 복원 시작 콜백: %s 타이머가 있으면 저장 변경 전에 거부한다', status => {
  const { begin, setRestoring, cleared } = restoreCallbacks([{ status }]);
  expect(begin()).toBe(false);
  expect(setRestoring).not.toHaveBeenCalled();
  expect(cleared).toEqual([]);
});

test('실제 복원 시작/종료 콜백: 화면이 아니라 복원 플래그만 세우고 성공·실패 모두 해제한다', () => {
  const { begin, finish, setRestoring, cleared, restoringRef } = restoreCallbacks([{ status: 'completed' }]);
  expect(begin()).toBe(true);
  expect(setRestoring).toHaveBeenCalledWith(true);
  // 렌더를 기다리지 않고 바로 막는다 — 그 사이 백그라운드가 옛 기록을 다시 쓰지 않게 (재검토 2 P2-B)
  expect(restoringRef.current).toBe(true);
  expect(cleared).toEqual([42]); // 예약된 자동 저장 디바운스를 먼저 취소한다
  finish();
  expect(setRestoring).toHaveBeenLastCalledWith(false);
  expect(restoringRef.current).toBe(false);
});

test('실제 reloadAllData: 복원 전 dedupe id를 폐기하고 복원 세션을 ref에도 반영한다', async () => {
  const restored = [{ id: 'restored', date: '2026-12-19', startedAt: { toString: 0 }, durationSec: 600 }];
  const saved = { focusMixId: 'night-train', soundVolume: 40, lastStudyDate: '2026-12-20', streak: 2 };
  const sessionDedupeRef = { current: new Map([['key', 'old-session']]) };
  const sessionsRef = { current: [{ id: 'old-session' }] };
  const bindings = {
    sessionDedupeRef, sessionsRef, DEFAULT_SETTINGS: {}, isUnreadable: () => false, ...require('../studyDayCore'),
    lounge: { reset: jest.fn() }, soundPlayer: { pause: jest.fn() },
    migrateSoundSettings: jest.fn(() => saved),
    resetReadState: jest.fn(), warnUnreadable: jest.fn(),
  };
  for (const name of ['Settings', 'Subjects', 'Sessions', 'DDays', 'Todos', 'CountupFavs', 'Favs',
    'TodoLog', 'TodoMissed', 'WeeklySchedule', 'ReviewNotes']) {
    bindings[`load${name}`] = async () => name === 'Sessions' ? restored : [];
    bindings[`set${name}`] = jest.fn();
  }
  bindings.setTimers = jest.fn();
  bindings.loadSettings = async () => ({ soundId: 'train', soundVolume: 40 });
  await callback('reloadAllData', bindings)();
  expect(bindings.soundPlayer.pause).toHaveBeenCalledTimes(1);
  expect(bindings.migrateSoundSettings).toHaveBeenCalledWith({ soundId: 'train', soundVolume: 40 });
  expect(bindings.setSettings).toHaveBeenCalledWith(saved);
  expect(sessionDedupeRef.current.size).toBe(0);
  expect(sessionsRef.current).toBe(restored);
  expect(bindings.setSessions).toHaveBeenCalledWith(restored);
  expect(bindings.setTimers).toHaveBeenCalledWith([]);
  expect(bindings.setFavs).toHaveBeenCalledWith([]); // 비어 있는 백업도 기존 즐겨찾기를 지운다.
  expect(bindings.resetReadState).toHaveBeenCalledTimes(1); // 상태를 통째로 바꾸기 전에 읽기 보호를 푼다
  expect(bindings.warnUnreadable).toHaveBeenCalledTimes(1);
});

test('실제 addTodo 편집 경로: 반복 실행 항목의 ID를 템플릿으로 바꾸지 않는다', () => {
  const { editTodoInPlace, currentTodoDay } = require('../todoUtils');
  const fields = { text: '복습', isTemplate: true, repeatDays: [0, 1, 2, 3, 4, 5, 6] };
  let todos = [{ ...fields, id: 'template' }, { ...fields, id: 'instance',
    isTemplate: false, templateId: 'template', done: true }];
  const add = callback('addTodo', { editTodoInPlace, currentTodoDay, settingsRef: { current: {} },
    setTodos: fn => { todos = fn(todos); } });
  add({ ...fields, memo: '수정', replaceId: 'instance' });
  expect(todos).toHaveLength(2);
  expect(todos.find(t => t.id === 'instance')).toMatchObject({ isTemplate: false, done: true, memo: '수정' });
});

test('실제 리마인더 effect: 전체 알림 OFF→ON만 변경해도 예약이 돌아온다', async () => {
  jest.useFakeTimers();
  try {
    const { getToday, toDateStr } = require('../format');
    let settings = { notifEnabled: true, dailyReminderEnabled: true, dailyReminderHour: 20,
      dailyReminderMin: 0, streakReminderEnabled: false, streak: 0 };
    const settingsRef = { current: settings };
    const Notifications = { cancelScheduledNotificationAsync: jest.fn(async () => {}),
      scheduleNotificationAsync: jest.fn(async () => {}), SchedulableTriggerInputTypes: { DATE: 'date' } };
    const scheduleStudyReminders = callback('scheduleStudyReminders', { settingsRef, ...require('../studyDayCore'),
      sessionsRef: { current: [] }, Notifications, getToday, toDateStr, Platform: { OS: 'android' } });
    const node = provider.body.body.find(n => n.type === 'ExpressionStatement'
      && n.expression.callee?.name === 'useEffect'
      && source.slice(n.start, n.end).includes('scheduleStudyReminders();')).expression;
    const fn = node.arguments[0];
    const deps = node.arguments[1];
    const effect = new Function('loading', 'studyReminderDebounceRef', 'scheduleStudyReminders',
      `return (${source.slice(fn.start, fn.end)});`)(false, { current: null }, scheduleStudyReminders);
    const dependencies = new Function('settings', 'sessions', 'loading', `return (${source.slice(deps.start, deps.end)});`);
    let previous;
    let cleanup;
    const renderEffect = () => {
      const current = dependencies(settings, [], false);
      if (!previous || current.some((value, i) => !Object.is(value, previous[i]))) {
        cleanup?.(); cleanup = effect(); previous = current;
      }
    };
    renderEffect();
    await jest.advanceTimersByTimeAsync(2000);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    settings = { ...settings, notifEnabled: false }; settingsRef.current = settings;
    renderEffect();
    await jest.advanceTimersByTimeAsync(2000);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    settings = { ...settings, notifEnabled: true }; settingsRef.current = settings;
    renderEffect();
    await jest.advanceTimersByTimeAsync(2000);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
    expect(Notifications.scheduleNotificationAsync.mock.calls[1][0].identifier).toBe('reminder-daily');
    cleanup?.();
  } finally {
    jest.useRealTimers();
  }
});

// 2026-12-02 아스트라 검증 — 뽀모도로 리셋 뒤 다시 완주한 세트가 앞 실행과 같은 dedupeKey를 받아 버려지던 것
test('실제 resumeTimer: 리셋된 타이머를 시작하면 시작 시각을 새로 찍고, 일시정지했다 재개한 타이머는 그대로 둔다', () => {
  const timersRef = { current: [
    { id: 'reset', type: 'pomodoro', status: 'paused', startedAt: 100, resumedAt: null, elapsedSec: 0, pomoSet: 0, pomoPhase: 'work' },
    { id: 'paused', type: 'pomodoro', status: 'paused', startedAt: 200, resumedAt: 250, elapsedSec: 600, pomoSet: 1, pomoPhase: 'work' },
    // 2세트가 시작된 그 순간 0초로 멈춘 것 — 첫 세트의 열쇠(startedAt)는 두고 그 세트의 시작을 새로 찍는다 (재검토 2 P1)
    { id: 'set2', type: 'pomodoro', status: 'paused', startedAt: 300, setStartedAt: 400, resumedAt: null, elapsedSec: 0, pomoSet: 1, pomoPhase: 'work' },
  ] };
  const resume = callback('resumeTimer', {
    timersRef, setTimers: update => { timersRef.current = update(timersRef.current); },
    scheduleTimerNotif: jest.fn(), getRealRemainingSec: () => 0, scheduleAllPhaseNotifs: jest.fn(), scheduleCapNotif: jest.fn(),
    restartsFresh, freshStartPatch, preciseElapsedSec,
  });
  const before = Date.now();
  resume('reset');
  resume('paused');
  resume('set2');
  const [reset, paused, set2] = timersRef.current;
  expect(set2.startedAt).toBe(300);
  expect(set2.setStartedAt).toBeGreaterThanOrEqual(before);
  expect(recordStartedAt(set2)).toBe(set2.resumedAt);
  expect(reset.startedAt).toBeGreaterThanOrEqual(before);
  expect(reset.resumedAt).toBe(reset.startedAt);
  expect(paused.startedAt).toBe(200);
  expect(paused.elapsedSecAtResume).toBe(600);
  expect([reset.status, paused.status]).toEqual(['running', 'running']);
});

jest.mock('../studyRoom', () => ({ getCachedRoomId: () => 'STUDY2', getMyUid: () => 'me' }));
jest.mock('@react-native-async-storage/async-storage', () => ({}));

describe('12/9 라운지 세션', () => {
  const useLoungeSeats = require('../../hooks/useLoungeSeats').default;
  const { workKey } = require('../loungeOverlap');
  const { pomoPhaseTargetSec } = require('../pomo');
  const { isLoungeCode } = require('../studyRoomCore');
  const start = 1800000000000, min = 60000;
  const free = { id: 't', type: 'free', status: 'running', startedAt: start, resumedAt: start };
  const windowOf = (from, until) => ({ workWindow: { from: start + from * min, until: start + until * min, closed: true } });
  const at = minutes => jest.setSystemTime(start + minutes * min);
  beforeEach(() => {
    jest.useFakeTimers({ now: start });
    const react = require('react');
    jest.spyOn(react, 'useRef').mockImplementation(current => ({ current }));
    jest.spyOn(react, 'useMemo').mockImplementation(make => make());
    jest.spyOn(react, 'useCallback').mockImplementation(fn => fn);
    jest.spyOn(react, 'useSyncExternalStore').mockImplementation((_, read) => read());
    jest.spyOn(react, 'useState').mockImplementation(initial => [initial, jest.fn()]);
    jest.spyOn(react, 'useEffect').mockImplementation(() => {});
  });
  afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

  const setup = (timer = free, hidden = []) => {
    const { bindings, timersRef } = completionBindings(timer);
    const lounge = useLoungeSeats(timersRef, hidden);
    const sessionsRef = { current: [] };
    const setSessions = update => { sessionsRef.current = update(sessionsRef.current); };
    const deps = { ...bindings, lounge, sessionsRef, setSessions, buildSessionRecord, workKey,
      sessionDedupeRef: { current: new Map() }, settingsRef: { current: {} }, updateStreak: jest.fn(),
      getCachedStudyRoomId: () => 'STUDY2', isStudyLoungeCode: isLoungeCode,
      pomoFlipCore, seqFlipCore, AppState: { currentState: 'active' }, sequenceResultData, pomoPhaseTargetSec, shouldHoldPomoSet,
      phaseNotifMap: { current: new Map() }, seqRescheduleQueue: { current: [] } };
    deps.recordSessionInternal = callback('recordSessionInternal', deps);
    deps.recordPomoSet = callback('recordPomoSet', deps);
    // ★결과 창·저장이 읽는 실제 세션까지 늦은 확인을 전달한다.
    const late = provider.body.body.find(n => n.expression?.left &&
      source.slice(n.expression.left.start, n.expression.left.end) === 'lounge.lateRef.current').expression.right;
    lounge.lateRef.current = new Function('setSessions', `return (${source.slice(late.start, late.end)})`)(setSessions);
    return { deps, timersRef, lounge, sessionsRef };
  };

  test.each(['pomodoro', 'sequence'])('%s 잠금 복귀 후 닫힌 구간을 공부 세션마다 나눈다', type => {
    const timer = { ...free, type, pomoPhase: 'work', pomoWorkMin: 25, pomoBreakMin: 5, pomoSet: 0,
      seqPhase: 'work', seqIndex: 0, seqTotal: 2, totalSec: 1500, seqBreakSec: 300,
      seqItems: [{ label: '국어', totalSec: 1500 }, { label: '수학', totalSec: 900 }] };
    const { deps, timersRef, lounge, sessionsRef } = setup(timer);
    lounge.receive('STUDY2', {});
    at(55);
    const forward = callback('fastForwardPhases', { ...deps,
      pomoFlip: callback('pomoFlip', deps), seqFlip: callback('seqFlip', deps) });
    timersRef.current = [forward({ ...timer, elapsedSec: 55 * 60 })];
    lounge.sample();
    const seconds = () => sessionsRef.current.map(s => s.loungeTogetherSec || 0);
    expect(seconds()).toEqual([0, 0]);
    lounge.receive('STUDY2', { peer: windowOf(25, 30) });
    expect(seconds()).toEqual([0, 0]);
    lounge.receive('STUDY2', { peer: windowOf(30, 34) });
    expect(seconds()).toEqual([0, 240]);
    for (let i = 0; i < 2; i++) lounge.receive('STUDY2', { peer: windowOf(0, 55) });
    expect(seconds()).toEqual([1500, type === 'pomodoro' ? 1500 : 900]);
  });

  test('중도 종료 뒤에만 공부한 상대는 완료 상태를 늦게 받아도 0초다', () => {
    const { deps, lounge, sessionsRef } = setup({ ...free, elapsedSec: 600 });
    lounge.receive('STUDY2', {});
    at(10);
    callback('stopTimer', deps)(free.id);
    at(15);
    lounge.receive('STUDY2', { peer: windowOf(10, 15) });
    expect(sessionsRef.current[0].loungeTogetherSec).toBe(0);
    lounge.receive('STUDY2', { peer: windowOf(8, 15) });
    expect(sessionsRef.current[0].loungeTogetherSec).toBe(120);
  });

  test('종료를 누른 뒤 타이머 상태 갱신이 밀려도 이전 실행 표본이 구간을 다시 열지 않는다', () => {
    const { deps, lounge, sessionsRef } = setup({ ...free, elapsedSec: 600 });
    let finish;
    lounge.receive('STUDY2', {});
    at(10);
    callback('stopTimer', { ...deps, setTimers: update => { finish = () => deps.setTimers(update); } })(free.id);
    at(11);
    lounge.receive('STUDY2', { peer: windowOf(10, 11) });
    at(15);
    finish();
    lounge.receive('STUDY2', { peer: windowOf(10, 15) });
    expect(sessionsRef.current[0].loungeTogetherSec).toBe(0);
  });

  test('시간을 줄인 같은 갱신에서 세션과 ref의 함께한 시간도 자른다', () => {
    const sessionsRef = { current: [{ id: 's', durationSec: 1200, loungeTogetherSec: 600 }] };
    let sessions = sessionsRef.current;
    const edit = callback('updateSessionDuration', { sessionsRef, durationEditClash, setSessions: fn => { sessions = fn(sessions); } });
    expect(edit('s', 300)).toBe(true);
    expect([sessions[0], sessionsRef.current[0]]).toEqual(Array(2).fill({
      id: 's', edited: true, durationSec: 300, loungeTogetherSec: 300 }));
  });

  test('늦은 확인은 현재 공부 시간으로 자르고 그 안에서는 저장값을 보존한다', () => {
    const { lounge, sessionsRef } = setup();
    sessionsRef.current = [{ id: 's', durationSec: 300, loungeTogetherSec: 600 }];
    for (const evidence of [120, 660, 60]) {
      lounge.lateRef.current('s', evidence);
      expect(sessionsRef.current[0].loungeTogetherSec).toBe(300);
    }
  });

  test.each(['실시간', '닫힌 구간'])('숨긴 UID는 %s 집계에서 빼고 보이는 상대만 센다', kind => {
    const { lounge } = setup(free, ['hidden']);
    const studying = { state: 'studying', startedAt: start, updatedAt: start };
    lounge.receive('STUDY2', { hidden: studying });
    if (kind === '실시간') {
      at(0.25);
      lounge.receive('STUDY2', { hidden: studying, visible: studying });
      at(0.5);
      lounge.sample();
      expect(lounge.ledger.seconds(workKey(free), 600, Date.now())).toBe(15);
    } else {
      at(10);
      lounge.receive('STUDY2', { hidden: windowOf(0, 10), visible: windowOf(3, 5) });
      expect(lounge.ledger.seconds(workKey(free), 600, Date.now())).toBe(120);
    }
  });
});

// 2026-12-14 사용자 결정 — ① 삭제도 ■ 종료와 같은 기준으로 기록 ② 오래 안 본 뽀모도로 세트는 묻고 기록
const effectWith = (marker, bindings) => {
  const node = provider.body.body.find(n => n.expression?.callee?.name === 'useEffect'
    && source.slice(n.start, n.end).includes(marker));
  const fn = node.expression.arguments[0];
  return new Function(...Object.keys(bindings), `return (${source.slice(fn.start, fn.end)});`)(...Object.values(bindings));
};

describe('삭제도 종료와 같은 기준으로 기록한다', () => {
  const run = (name, extra) => {
    const timer = { id: 'timer', type: 'countdown', status: 'running', startedAt: 100,
      totalSec: 600, pauseCount: 0, ...extra };
    const harness = completionBindings(timer);
    callback(name, harness.bindings)(timer.id);
    return harness;
  };

  test.each([['할 일', { todoId: 'todo' }], ['계획', { planId: 'plan' }]])(
    '%s 타이머는 30초부터 남고, 5분 미만이면 결과 창 대신 안내만 한다', (_, link) => {
      for (const name of ['stopTimer', 'removeTimer']) {
        const harness = run(name, { ...link, elapsedSec: 120 });
        expect(harness.records.map(r => r.durationSec)).toEqual([120]);
        expect(harness.enqueue).not.toHaveBeenCalled();
        expect(harness.bindings.stopFeedbackToast).toHaveBeenCalledTimes(1);
      }
      const gone = run('removeTimer', { ...link, elapsedSec: 120 });
      expect(gone.timersRef.current).toEqual([]);
      expect(run('removeTimer', { ...link, elapsedSec: 29 }).records).toEqual([]);
    });

  test('연결이 없는 타이머는 5분 미만이면 남기지 않고 안내도 하지 않는다', () => {
    const harness = run('removeTimer', { elapsedSec: 299 });
    expect(harness.records).toEqual([]);
    expect(harness.bindings.stopFeedbackToast).not.toHaveBeenCalled();
    expect(harness.timersRef.current).toEqual([]);
    expect(run('removeTimer', { elapsedSec: 300 }).records).toHaveLength(1);
  });

  test('휴식 중이거나 이미 끝난 타이머는 지워도 남기지 않는다', () => {
    const rest = run('removeTimer', { type: 'pomodoro', pomoPhase: 'break', todoId: 'todo', elapsedSec: 120 });
    expect(rest.records).toEqual([]);
    const done = run('removeTimer', { status: 'completed', todoId: 'todo', elapsedSec: 600 });
    expect(done.records).toEqual([]);
  });
});

describe('오래 안 본 뽀모도로 세트는 묻고 기록한다', () => {
  const { pomoPhaseTargetSec } = require('../pomo');
  const { formatDuration } = require('../format');
  const now = 1800000000000;
  beforeEach(() => jest.useFakeTimers({ now }));
  afterEach(() => jest.useRealTimers());

  // 앱이 hours시간 꺼져 있다가 다시 열린 상태 — 실제 fastForwardPhases·pomoFlip으로 따라잡는다
  const reopen = hours => {
    const from = now - hours * 3600 * 1000;
    const timer = { id: 'p', type: 'pomodoro', status: 'running', label: '국어', startedAt: from, resumedAt: from,
      elapsedSecAtResume: 0, elapsedSec: hours * 3600, pomoPhase: 'work', pomoWorkMin: 25, pomoBreakMin: 5,
      pomoSet: 0, pauseCount: 0 };
    const harness = completionBindings(timer);
    const lounge = { beginPhase: jest.fn(), endWork: jest.fn() };
    const deps = { ...harness.bindings, lounge, pomoFlipCore, shouldHoldPomoSet, pomoPhaseTargetSec,
      settingsRef: { current: {} }, Vibration: { vibrate: jest.fn() }, seqFlip: jest.fn(),
      askingHeldRef: { current: true }, showToastCustom: jest.fn() };
    deps.recordPomoSet = callback('recordPomoSet', deps);
    deps.pomoFlip = callback('pomoFlip', deps);
    harness.timersRef.current = [callback('fastForwardPhases', deps)(timer)];
    return { ...harness, deps, lounge, timer: () => harness.timersRef.current[0] };
  };

  test('13시간 뒤에 열면 바로 기록하지 않고 24세트를 모아 둔다', () => {
    const h = reopen(13);
    expect(h.records).toEqual([]);
    expect(h.enqueue).not.toHaveBeenCalled();
    expect(h.timer().heldSets).toHaveLength(24);
    expect(heldSetsReady(h.timer())).toBe(true);
  });

  test('2시간이면 전처럼 바로 기록한다', () => {
    const h = reopen(2);
    expect(h.records).toHaveLength(4);
    expect(h.timer().heldSets).toBeUndefined();
  });

  test('기록하기 — 모은 세트를 그때의 시각으로 남기고 타이머는 이어진다', () => {
    const h = reopen(13);
    const held = h.timer().heldSets;
    callback('resolveHeldSets', h.deps)('p', true);
    expect(h.records.map(r => r.durationSec)).toEqual(Array(24).fill(1500));
    expect(h.records.map(r => r.startedAt)).toEqual(held.map(w => w.startedAt));
    expect(new Set(h.records.map(r => r.dedupeKey)).size).toBe(24);
    expect(h.enqueue).toHaveBeenCalledTimes(24);
    expect(h.enqueue.mock.calls.every(c => c[0].deferUntilTimerStops)).toBe(true);
    expect(h.timer().heldSets).toBeUndefined();
    expect(h.timer().status).toBe('running');
    expect(h.deps.askingHeldRef.current).toBe(false);
  });

  test('기록 안 함 — 아무것도 남기지 않고 타이머를 끝낸다', () => {
    const h = reopen(13);
    callback('resolveHeldSets', h.deps)('p', false);
    expect(h.records).toEqual([]);
    expect(h.timersRef.current).toEqual([]);
    expect(h.deps.cancelTimerNotif).toHaveBeenCalledWith('p');
    expect(h.lounge.endWork).toHaveBeenCalledTimes(1);
  });

  const h0 = b => b.timers[0];
  const ask = (over = {}) => {
    const h = reopen(13);
    const bindings = { loading: false, askingHeldRef: { current: false }, isUnreadable: () => false,
      timers: h.timersRef.current, heldSetsReady, formatDuration, Alert: { alert: jest.fn() },
      resolveHeldSets: jest.fn(), freshHeldSets, staleHeldStop, sessionsRef: { current: [] }, setTimers: jest.fn(), ...over };
    effectWith('heldSetsReady', bindings)();
    return bindings;
  };

  test('알림은 세트 수와 시간을 말하고 두 버튼이 답을 넘긴다', () => {
    const b = ask();
    expect(b.Alert.alert).toHaveBeenCalledTimes(1);
    const [, message, buttons, options] = b.Alert.alert.mock.calls[0];
    expect(message).toContain('24세트(10시간)');
    expect(options).toEqual({ cancelable: false });
    buttons.forEach(button => button.onPress());
    // 「기록하기」는 보여 준 세트만 넘긴다 — 창을 열어 둔 동안 더 모인 세트는 다시 묻는다 (재검토 4 P2-1)
    const shown = h0(b).heldSets.map(w => w.dedupeKey);
    expect(b.resolveHeldSets.mock.calls).toEqual([['p', false], ['p', true, shown]]);
    effectWith('heldSetsReady', b)();
    expect(b.Alert.alert).toHaveBeenCalledTimes(1); // 답하기 전에는 다시 묻지 않는다
  });

  test('이미 기록한 세트는 묻는 수에서 빼고, 모두 기록돼 있으면 묻지도 비우지도 않는다 (재검토 2 P2-3 · 재검토 4 P1-3)', () => {
    const keys = reopen(13).timersRef.current[0].heldSets.map(w => ({ dedupeKey: w.dedupeKey }));
    const one = ask({ sessionsRef: { current: keys.slice(0, 1) } });
    expect(one.Alert.alert.mock.calls[0][1]).toContain('23세트');
    const all = ask({ sessionsRef: { current: keys } });
    expect(all.Alert.alert).not.toHaveBeenCalled();
    expect(all.setTimers).not.toHaveBeenCalled(); // 비우면 「오래 비웠다」가 끊겨 뒤 세트가 확인 없이 기록됐다
  });

  test.each([['불러오는 중', { loading: true }], ['기록을 못 읽은 실행', { isUnreadable: () => true }]])(
    '%s에는 묻지 않는다', (_, over) => {
      expect(ask(over).Alert.alert).not.toHaveBeenCalled();
    });

  test('지난 페이즈를 따라잡는 중에는 묻지 않는다', () => {
    const behind = { id: 'p', status: 'running', pomoPhase: 'work', pomoWorkMin: 25, pomoBreakMin: 5, pomoSet: 1,
      resumedAt: now - 3600 * 1000, elapsedSecAtResume: 0, heldSets: [{ durationSec: 1500 }] };
    expect(heldSetsReady(behind, now)).toBe(false);
    expect(heldSetsReady({ ...behind, status: 'paused' }, now)).toBe(true);
    expect(heldSetsReady({ ...behind, heldSets: undefined }, now)).toBe(false);
  });

  test('모아 둔 세트가 생기면 5초를 기다리지 않고 스냅샷에 남긴다', () => {
    const save = jest.fn();
    const bindings = { loading: false, timers: reopen(13).timersRef.current,
      lastSnapshotShapeRef: { current: '[]' }, lastSnapshotSaveRef: { current: now }, snapshotShape,
      saveQueue: { requestSnapshot: save }, focusMode: null, focusModeRef: { current: null } };
    effectWith('lastSnapshotShapeRef', bindings)();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].snapshot.timers[0].heldSets).toHaveLength(24);
  });

  // 점검 3-1 — 일시정지 직후 5초 안에 앱이 죽으면 달리던 스냅샷이 남아 멈춘 동안이 공부로 더해졌다
  describe('스냅샷은 틱이 아닌 변화를 바로 남긴다', () => {
    const running = { id: 'a', type: 'free', status: 'running', startedAt: 1, resumedAt: 1000, elapsedSecAtResume: 0, elapsedSec: 40 };
    const runEffect = (timers, lastShape, lastSave, focusMode = null) => {
      const save = jest.fn();
      effectWith('lastSnapshotShapeRef', { loading: false, timers, snapshotShape, focusMode,
        lastSnapshotShapeRef: { current: lastShape }, lastSnapshotSaveRef: { current: lastSave },
        saveQueue: { requestSnapshot: save }, focusModeRef: { current: focusMode } })();
      return save;
    };
    const shapeOf = (timers, focusMode = null) => `${snapshotShape(timers)}|${focusMode || ''}`;
    test('마지막 저장 1초 뒤 일시정지해도 바로 저장한다', () => {
      const paused = { ...running, status: 'paused', resumedAt: null, elapsedSecAtResume: 41, elapsedSec: 41 };
      const save = runEffect([paused], shapeOf([running]), Date.now() - 1000);
      expect(save).toHaveBeenCalledTimes(1);
      expect(save.mock.calls[0][0].snapshot.timers[0].status).toBe('paused');
    });
    test('틱만 바뀐 것은 5초 제한을 지킨다', () => {
      const save = runEffect([{ ...running, elapsedSec: 41 }], shapeOf([running]), Date.now() - 1000);
      expect(save).not.toHaveBeenCalled();
    });
    test('틱도 5초가 지나면 저장한다', () => {
      const save = runEffect([{ ...running, elapsedSec: 46 }], shapeOf([running]), Date.now() - 6000);
      expect(save).toHaveBeenCalledTimes(1);
    });
    test('타이머를 지우면 모양이 바뀌어 바로 반영한다', () => {
      const other = { ...running, id: 'b', status: 'paused', resumedAt: null };
      const save = runEffect([other], shapeOf([running, other]), Date.now() - 1000);
      expect(save).toHaveBeenCalledTimes(1);
      expect(save.mock.calls[0][0].snapshot.timers.map(t => t.id)).toEqual(['b']);
    });
    test('집중 모드만 바뀌어도 바로 저장한다', () => {
      const save = runEffect([{ ...running, elapsedSec: 41 }], shapeOf([running]), Date.now() - 1000, 'screen_on');
      expect(save).toHaveBeenCalledTimes(1);
      expect(save.mock.calls[0][0].snapshot.focusMode).toBe('screen_on');
    });
    test('달리는 타이머가 없으면 정리를 맡긴다', () => {
      const save = runEffect([], shapeOf([running]), Date.now() - 1000);
      expect(save).toHaveBeenCalledWith({ clear: true });
    });
  });

  test.each(['resetTimer', 'restartTimer'])('%s는 모아 둔 세트를 버린다', name => {
    const h = reopen(13);
    callback(name, { ...h.deps, seqResetFields: () => ({}), scheduleAllPhaseNotifs: jest.fn(),
      scheduleTimerNotif: jest.fn(), scheduleCapNotif: jest.fn(), showToast: jest.fn() })('p');
    expect(h.timer().heldSets).toBeUndefined();
  });
});
