// 기록이 지워지지 않는가 — 읽기 실패 보호와 큰 기록 나눠 저장
// 안드로이드는 값 하나를 약 2MB까지만 읽는다. 여기서는 그 한계를 가짜 저장소가 흉내 낸다.

const WINDOW = 2 * 1024 * 1024;
const mockPlatform = { OS: 'android' };
jest.mock('react-native', () => ({ Platform: mockPlatform }));
let mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn((k) => {
      const v = mockStore[k] ?? null;
      if (v !== null && Buffer.byteLength(v, 'utf8') > 2 * 1024 * 1024) {
        return Promise.reject(new Error('Row too big to fit into CursorWindow'));
      }
      return Promise.resolve(v);
    }),
    setItem: jest.fn((k, v) => { mockStore[k] = v; return Promise.resolve(); }),
    multiSet: jest.fn((pairs) => { pairs.forEach(([k, v]) => { mockStore[k] = v; }); return Promise.resolve(); }),
    removeItem: jest.fn((k) => { delete mockStore[k]; return Promise.resolve(); }),
    multiRemove: jest.fn((keys) => { keys.forEach(k => delete mockStore[k]); return Promise.resolve(); }),
  },
}));

const AsyncStorage = require('@react-native-async-storage/async-storage').default;
const S = require('../storage');

const KEY = '@yeolgong/sessions';
const PARTS = '@yeolgong/sessions_parts';
const bytes = (v) => Buffer.byteLength(v, 'utf8');
// 한 건 약 10KB (한글 3바이트) — 400건이면 약 4MB
const make = (n, from = 0) => Array.from({ length: n }, (_, i) => ({ id: `s${from + i}`, durationSec: 600, memo: '가'.repeat(3300) }));
const ids = (list) => list.map(s => s.id);
const partKeys = () => Object.keys(mockStore).filter(k => k.startsWith('@yeolgong/sessions_part_'));

beforeEach(() => { mockPlatform.OS = 'android'; mockStore = {}; S.resetReadState(); jest.clearAllMocks(); });

describe('큰 기록 나눠 저장', () => {
  test('1.5MB 아래에서는 저장 형식이 예전과 글자까지 같다', async () => {
    const list = make(20);
    expect(await S.saveSessions(list)).toBe(true);
    expect(mockStore[KEY]).toBe(JSON.stringify(list));
    expect(mockStore[PARTS]).toBeUndefined();
    expect(AsyncStorage.multiSet).not.toHaveBeenCalled();
  });

  test('2MB를 넘겨도 다시 읽히고, 순서가 그대로이며, 어느 값도 한도를 넘지 않는다', async () => {
    const list = make(400);
    expect(await S.saveSessions(list)).toBe(true);
    Object.values(mockStore).forEach(v => expect(bytes(v)).toBeLessThanOrEqual(1500000));
    expect(Number(mockStore[PARTS])).toBeGreaterThan(1);
    expect(ids(await S.loadSessions())).toEqual(ids(list));
  });

  test('원래 키에는 늘 최근 기록이 남는다 — 위젯과 이전 번들이 읽는 자리', async () => {
    const list = make(400);
    await S.saveSessions(list);
    const main = JSON.parse(mockStore[KEY]);
    expect(main.at(-1).id).toBe('s399');
    expect(bytes(mockStore[KEY])).toBeGreaterThanOrEqual(400000);
    expect(ids(main)).toEqual(ids(list).slice(-main.length));
  });

  test('기록이 줄면 남는 조각을 지운다', async () => {
    await S.saveSessions(make(400));
    await S.saveSessions(make(20));
    expect(mockStore[PARTS]).toBe('0');
    expect(partKeys()).toEqual([]);
    expect(await S.loadSessions()).toHaveLength(20);
  });

  test('백업에는 조각까지 전부 담기고, 빈 저장소에 복원하면 다시 나눠진다', async () => {
    const list = make(400);
    await S.saveSessions(list);
    const backup = JSON.parse(JSON.stringify(await S.exportBackupData()));
    expect(ids(backup.SESSIONS)).toEqual(ids(list));
    mockStore = {}; S.resetReadState();
    await S.importBackupData(backup);
    expect(Number(mockStore[PARTS])).toBeGreaterThan(1);
    expect(ids(await S.loadSessions())).toEqual(ids(list));
  });

  test('이전 번들이 전체를 원래 키에 다시 써도 겹치지 않는다', async () => {
    const list = make(400);
    await S.saveSessions(list);
    S.resetReadState();
    const main = JSON.parse(mockStore[KEY]);
    mockStore[KEY] = JSON.stringify([...main, ...make(1, 900)]); // 이전 번들이 한 건 더함
    expect(ids(await S.loadSessions())).toEqual([...ids(list), 's900']);
  });

  test('이전 번들에서 전체 삭제한 뒤에는 옛 조각이 되살아나지 않는다', async () => {
    await S.saveSessions(make(400));
    S.resetReadState();
    delete mockStore[KEY]; // 조각 키를 모르는 삭제
    expect(await S.loadSessions()).toEqual([]);
    await S.saveSessions(make(1, 900));
    expect(partKeys()).toEqual([]);
    expect(ids(await S.loadSessions())).toEqual(['s900']);
  });

  test('전체 초기화는 조각까지 지운다', async () => {
    await S.saveSessions(make(400));
    expect(await S.clearAllData()).toBe(true);
    expect(mockStore).toEqual({});
  });
});

describe('읽지 못한 것은 덮어쓰지 않는다', () => {
  const broken = '{broken';

  test('기록을 못 읽으면 빈 목록을 저장하지 않고, 타이머 스냅샷도 남긴다', async () => {
    mockStore[KEY] = broken;
    mockStore['@yeolgong/timerSnapshot'] = '{}';
    expect(await S.loadSessions()).toEqual([]);
    expect(S.isUnreadable('SESSIONS')).toBe(true);
    expect(await S.saveSessions([])).toBe(false);
    await S.clearTimerSnapshot();
    expect(mockStore[KEY]).toBe(broken);
    expect(mockStore['@yeolgong/timerSnapshot']).toBe('{}');
  });

  test('이미 2MB를 넘긴 값(읽기 거절)도 그대로 둔다', async () => {
    const big = JSON.stringify(make(400));
    expect(bytes(big)).toBeGreaterThan(WINDOW);
    mockStore[KEY] = big;
    expect(await S.loadSessions()).toEqual([]);
    expect(await S.saveSessions(make(1))).toBe(false);
    expect(mockStore[KEY]).toBe(big);
  });

  test('할 일·과목 같은 다른 항목도 같다', async () => {
    mockStore['@yeolgong/todos'] = broken;
    mockStore['@yeolgong/subjects'] = broken;
    await S.loadTodos();
    await S.loadSubjects();
    expect(await S.saveTodos([])).toBe(false);
    expect(await S.saveSubjects([])).toBe(false);
    expect(mockStore['@yeolgong/todos']).toBe(broken);
    expect(S.getUnreadableKeys().sort()).toEqual(['@yeolgong/subjects', '@yeolgong/todos']);
    expect(await S.saveDDays([{ id: 'd' }])).toBe(true); // 읽기에 문제 없는 것은 저장한다
  });

  test('다시 읽는 경로가 빈 목록 대신 null을 받을 수 있다', async () => {
    mockStore['@yeolgong/todos'] = broken;
    expect(await S.loadTodos(null)).toBeNull();
    expect(await S.loadTodoLog(null)).toEqual(null);
  });

  test('한 번 제대로 읽은 항목은 나중 읽기가 실패해도 저장을 막지 않는다', async () => {
    mockStore[KEY] = JSON.stringify(make(2));
    await S.loadSessions();
    AsyncStorage.getItem.mockRejectedValueOnce(new Error('busy'));
    await S.loadSessions(null); // 백업 내보내기 도중의 일시적 실패
    expect(S.isUnreadable('SESSIONS')).toBe(false);
    expect(await S.saveSessions(make(3))).toBe(true);
  });

  test('백업 복원은 못 읽던 항목도 덮어쓴다 — 되돌릴 수 없다는 것을 확인받은 뒤에', async () => {
    mockStore[KEY] = broken;
    await S.loadSessions();
    // 확인받기 전에는 아무것도 바꾸지 않는다 (재검토 2 P1-C)
    await expect(S.importBackupData({ _meta: { app: 'yeolgong' }, SESSIONS: make(2) }))
      .rejects.toThrow('restore_cannot_backup_current');
    expect(mockStore[KEY]).toBe(broken);
    await S.importBackupData({ _meta: { app: 'yeolgong' }, SESSIONS: make(2) }, { allowUnrecoverable: true });
    // 화면이 다시 읽기 전까지는 메모리의 빈 목록이 덮지 못한다
    expect(await S.saveSessions([])).toBe(false);
    S.resetReadState(); // reloadAllData가 하는 일
    expect(await S.loadSessions()).toHaveLength(2);
    expect(await S.saveSessions(make(3))).toBe(true);
  });

  test('복원이 중간에 실패하면 읽기 보호가 남는다', async () => {
    mockStore[KEY] = broken;
    await S.loadSessions();
    AsyncStorage.setItem.mockRejectedValueOnce(new Error('full'));
    await expect(S.importBackupData({ _meta: { app: 'yeolgong' }, SESSIONS: make(1) }, { allowUnrecoverable: true }))
      .rejects.toThrow('restore_sessions_failed');
    expect(S.isUnreadable('SESSIONS')).toBe(true);
    expect(await S.saveSessions([])).toBe(false);
    expect(mockStore[KEY]).toBe(broken);
  });

  test('복원 때 기록 쓰기가 실패하면 성공으로 넘기지 않는다', async () => {
    AsyncStorage.setItem.mockRejectedValueOnce(new Error('full'));
    await expect(S.importBackupData({ _meta: { app: 'yeolgong' }, SESSIONS: make(1) }))
      .rejects.toThrow('restore_sessions_failed');
  });
});

describe('검토에서 나온 구멍', () => {
  test('이전 번들이 읽기에 실패해 빈 목록을 써도 조각의 기록은 남는다', async () => {
    const list = make(400);
    await S.saveSessions(list);
    const kept = JSON.parse(mockStore[KEY]).length;
    mockStore[KEY] = '[]';
    S.resetReadState();
    const after = await S.loadSessions();
    expect(ids(after)).toEqual(ids(list).slice(0, list.length - kept));
    expect(await S.saveSessions(after)).toBe(true);
    expect(await S.loadSessions()).toHaveLength(after.length);
  });

  test('조각 수 값이 깨졌으면 일부만 읽지 않고 실패로 친다', async () => {
    await S.saveSessions(make(400));
    const disk = { ...mockStore, [PARTS]: 'x' };
    mockStore = { ...disk };
    S.resetReadState();
    expect(await S.loadSessions()).toEqual([]);
    expect(S.isUnreadable('SESSIONS')).toBe(true);
    expect(await S.saveSessions(make(1))).toBe(false);
    expect(mockStore).toEqual(disk);
  });

  test('아이폰은 나눠 저장하지 않는다', async () => {
    mockPlatform.OS = 'ios';
    const list = make(400);
    expect(await S.saveSessions(list)).toBe(true);
    expect(mockStore[PARTS]).toBeUndefined();
    expect(mockStore[KEY]).toBe(JSON.stringify(list));
    expect(AsyncStorage.multiSet).not.toHaveBeenCalled();
  });

  test('기록을 못 읽은 백업은 빠졌다고 표시한다', async () => {
    mockStore[KEY] = '{broken';
    mockStore['@yeolgong/subjects'] = '[{"id":"sub1"}]';
    const data = await S.exportBackupData();
    expect(data.SESSIONS).toBeUndefined();
    expect(data.SUBJECTS).toEqual([{ id: 'sub1' }]);
    expect(data._meta.unread).toEqual(['SESSIONS']);
    mockStore[KEY] = '[]';
    expect((await S.exportBackupData())._meta.unread).toBeUndefined();
  });

  test('기록을 못 읽은 실행에서는 타이머 스냅샷을 덮지 않는다', async () => {
    mockStore[KEY] = '{broken';
    mockStore['@yeolgong/timerSnapshot'] = '{"savedAt":1}';
    await S.loadSessions();
    expect(await S.saveTimerSnapshot({ savedAt: 2 })).toBe(false);
    expect(mockStore['@yeolgong/timerSnapshot']).toBe('{"savedAt":1}');
  });

  test('스냅샷을 못 읽었으면 새 타이머가 덮기 전에는 지우지 않는다', async () => {
    mockStore['@yeolgong/timerSnapshot'] = '{broken';
    expect(await S.loadTimerSnapshot()).toBeNull();
    await S.clearTimerSnapshot();
    expect(mockStore['@yeolgong/timerSnapshot']).toBe('{broken');
    await S.saveTimerSnapshot({ savedAt: 3 });
    await S.clearTimerSnapshot();
    expect(mockStore['@yeolgong/timerSnapshot']).toBeUndefined();
  });

  test('위젯이 고친 할 일은 잠깐 실패해도 다시 읽는다', async () => {
    mockStore['@yeolgong/todos'] = '[{"id":"a","done":true}]';
    AsyncStorage.getItem.mockRejectedValueOnce(new Error('busy'));
    expect(await S.reloadWidgetTodos()).toEqual({ todos: [{ id: 'a', done: true }], log: [] });
  });

  test('끝내 못 읽은 쪽만 null이고, 나중에 다시 읽으라는 표시는 남기지 않는다', async () => {
    mockStore['@yeolgong/todos'] = '[{"id":"a"}]';
    mockStore['@yeolgong/todoLog'] = '{broken';
    expect(await S.reloadWidgetTodos()).toEqual({ todos: [{ id: 'a' }], log: null });
    expect(await S.consumeWidgetTodoDirty()).toBe(false);
  });

  test('목록이 아닌 값은 읽지 못한 것으로 친다', async () => {
    mockStore['@yeolgong/todos'] = 'null';
    mockStore['@yeolgong/todoLog'] = '{}';
    expect(await S.reloadWidgetTodos()).toEqual({ todos: null, log: null });
  });

  test('복원을 미룬 타이머는 백업 복원 뒤의 빈 타이머 목록이 지우지 않는다', async () => {
    mockStore['@yeolgong/timerSnapshot'] = '{"savedAt":1}';
    S.holdTimerSnapshot();
    S.resetReadState(); // reloadAllData
    await S.clearTimerSnapshot();
    expect(mockStore['@yeolgong/timerSnapshot']).toBe('{"savedAt":1}');
    await S.saveTimerSnapshot({ savedAt: 2 }); // 새 타이머가 덮는다
    await S.clearTimerSnapshot();
    expect(mockStore['@yeolgong/timerSnapshot']).toBeUndefined();
  });
});

// 안드로이드는 앱(JS)이 살아 있는 채 화면만 새로 만들 수 있다 — 글자 크기를 바꾸거나, 안드로이드 11 이하에서 뒤로 가기로 나갔다 올 때.
// 그때 「아까 잘 읽었다」는 표가 남아 있으면, 이번 읽기가 실패해도 저장이 막히지 않아 빈 목록이 원래 기록을 덮었다 (2026-12-28)
describe('화면만 새로 만들어질 때', () => {
  // useAppState의 처음 읽기 줄을 그대로 꺼내 돌린다
  const src = require('fs').readFileSync(require('path').join(__dirname, '../../hooks/useAppState.js'), 'utf8').replace(/\r\n/g, '\n');
  const from = src.indexOf('      await lounge.hydrate();'), to = src.indexOf('loadReviewNotes()]);', from) + 'loadReviewNotes()]);'.length;
  const names = ['loadSettings', 'loadSubjects', 'loadSessions', 'loadDDays', 'loadTodos', 'loadCountupFavs', 'loadFavs', 'loadTodoLog', 'loadReviewNotes', 'resetReadState', 'openScreen'];
  const mount = () => new Function('lounge', 'withTodoStore', 'alive', 'no', 'screenRef', ...names, `return (async () => {${src.slice(from, to)}\n return { sess, td, rn }; })()`)(
    { hydrate: async () => {} }, require('../todoStore').withTodoStore, true, S.newScreen(), { current: null }, ...names.map((n) => S[n]));
  const failing = (key) => AsyncStorage.getItem.mockImplementation((k) => (k === key ? Promise.reject(new Error('busy')) : Promise.resolve(mockStore[k] ?? null)));
  const real = AsyncStorage.getItem.getMockImplementation();
  afterEach(() => AsyncStorage.getItem.mockImplementation(real));

  test('읽는 줄을 제대로 꺼냈다', async () => { mockStore[KEY] = JSON.stringify(make(2)); expect((await mount()).sess).toHaveLength(2); });

  test('공부 기록 읽기가 실패하면 빈 목록을 저장하지 않는다', async () => {
    const saved = JSON.stringify(make(3)); mockStore[KEY] = saved;
    expect((await mount()).sess).toHaveLength(3);
    failing(KEY);
    const again = await mount();
    expect(again.sess).toEqual([]);
    expect(await S.saveSessions(again.sess)).toBe(false); // 자동 저장
    expect(mockStore[KEY]).toBe(saved);
    AsyncStorage.getItem.mockImplementation(real);
    expect((await mount()).sess).toHaveLength(3); // 다시 만들어지면 되찾는다
    expect(await S.saveSessions(make(4))).toBe(true);
  });

  test('나눠 저장한 큰 기록의 한 조각만 못 읽어도 같다', async () => {
    const list = make(400); await S.saveSessions(list); const before = { ...mockStore };
    await mount();
    failing('@yeolgong/sessions_part_0');
    const again = await mount();
    expect(await S.saveSessions(again.sess)).toBe(false);
    expect(mockStore).toEqual(before);
  });

  // 앞 화면과 새 화면이 겹치는 순간 — 앞 화면이 시작한 읽기와 저장이 늦게 끝난다
  const TODOS = '@yeolgong/todos', later = () => new Promise((r) => setTimeout(r, 5));
  const heldOnce = () => { let held, first = true; const next = {}; AsyncStorage.getItem.mockImplementation((k) => {
    if (k !== TODOS) return Promise.resolve(mockStore[k] ?? null);
    if (first) { first = false; return new Promise((res, rej) => { held = { res, rej }; }); }
    return next.reject ? Promise.reject(new Error('busy')) : Promise.resolve(mockStore[k] ?? null);
  }); return { next, get held() { return held; } }; };

  test('앞 화면이 못 읽은 채 쥔 빈 목록은, 새 화면이 다시 읽기 전에 저장되지 않는다', async () => {
    mockStore[TODOS] = '[{"id":"t"}]';
    failing(TODOS); expect((await mount()).td).toEqual([]);
    AsyncStorage.getItem.mockImplementation(real);
    let late; const reset = S.resetReadState;
    S.resetReadState = (o) => { reset(o); late = S.saveTodos([]); }; // 새 화면이 막 읽기 시작할 때 앞 화면의 자동 저장이 돈다
    try { expect((await mount()).td).toHaveLength(1); } finally { S.resetReadState = reset; }
    expect(await late).toBe(false);
    expect(mockStore[TODOS]).toBe('[{"id":"t"}]');
    expect(await S.saveTodos([{ id: 't' }, { id: 'u' }])).toBe(true); // 새 화면이 읽은 뒤에는 저장된다
  });

  test('앞 화면의 늦은 읽기 실패가 새 화면의 저장을 막지 않는다', async () => {
    mockStore[TODOS] = '[{"id":"t"}]';
    const h = heldOnce(), old = mount(); await later();
    const reset = S.resetReadState;
    S.resetReadState = (o) => { reset(o); h.held.rej(new Error('busy')); }; // 새 화면이 읽기를 시작한 바로 뒤에 도착한다
    try { expect((await mount()).td).toHaveLength(1); } finally { S.resetReadState = reset; }
    await old;
    expect(S.getUnreadableKeys()).toEqual([]);
    expect(await S.saveTodos([{ id: 't' }, { id: 'u' }])).toBe(true);
  });

  test('앞 화면의 늦은 읽기 성공이 새 화면의 보호를 풀지 않는다', async () => {
    mockStore[TODOS] = '[{"id":"t"}]';
    const h = heldOnce(), old = mount(); await later();
    h.next.reject = true;
    let done; const reset = S.resetReadState;
    S.resetReadState = (o) => { reset(o); h.held.res('[{"id":"t"}]'); }; // 새 화면이 읽기를 시작한 바로 뒤에 앞 화면의 읽기가 성공으로 끝난다
    try { done = await mount(); } finally { S.resetReadState = reset; }
    await old;
    expect(done.td).toEqual([]);
    expect(await S.saveTodos([])).toBe(false);
    expect(mockStore[TODOS]).toBe('[{"id":"t"}]');
  });

  // 처음 읽기 전체를 그대로 돌린다 — 부르는 것마다 이름을 적어 두는 가짜를 끼운다. at이 답하기를 기다리는 사이에 화면이 새로 만들어진다.
  // how: 앞 화면이 이미 치워졌다(보통) · 아직 안 치워졌는데 새 화면이 먼저 읽기 시작했다
  const loadAll = async (at, how, resetDay = '어제') => {
    const start = src.indexOf('  // 초기 로드\n  useEffect(() => {'), code = src.slice(src.indexOf('() => {', start), src.indexOf('\n  }, []);', start) + 4);
    const did = []; let close, mark = null;
    const step = (name, value) => async () => {
      did.push(name); await later();
      if (name === at) { if (how === '치워짐') close(); else S.openScreen(S.newScreen()); mark = did.length; }
      return value;
    };
    const own = {
      newScreen: S.newScreen, openScreen: S.openScreen, isOpenScreen: S.isOpenScreen, screenRef: { current: null }, withTodoStore: step('withTodoStore'),
      saveTodos: step('saveTodos', true), saveTodoMissed: step('saveTodoMissed', true), Notifications: { cancelAllScheduledNotificationsAsync: step('cancelAll') },
      lounge: { hydrate: step('hydrate') }, isUnreadable: () => false, getUnreadableKeys: () => [], DEFAULT_SETTINGS: {}, sessionsRef: { current: [] }, staleNotifCleanupDone: false,
      loadSettings: step('loadSettings', { lastTodoResetDate: resetDay }), loadTodos: async () => [{ id: 't', done: true }], followNames: (x) => x, migrateSoundSettings: (x) => x, currentLanguage: () => 'ko',
      loadTodoMissed: step('loadTodoMissed', []), loadTimerSnapshot: step('loadTimerSnapshot', null), loadWeeklySchedule: step('loadWeeklySchedule', { mon: {} }), initLiveActivity: step('initLiveActivity'), currentTodoDay: () => '오늘', todoDayStartHourOf: () => 4,
      sweepOrphanExamTodos: (todos) => ({ todos, swept: false }), applyDailyTodoReset: () => ({ todos: [], changed: true, missed: [] }), mergeTodoMissed: (x) => [...x, '어제 못 한 일'],
    };
    const scope = new Proxy(own, { has: (_, k) => typeof k === 'string' && !(k in globalThis), get: (o, k) => (k === Symbol.unscopables ? undefined : k in o ? o[k] : () => { did.push(k); }) });
    close = new Function('scope', `with (scope) { return (${code}); }`)(scope)();
    for (let n = 0; n < 14; n += 1) await later();
    if (mark === null) expect(S.isOpenScreen(own.screenRef.current)).toBe(true); // 이 줄이 빠지면 앱이 아무것도 저장하지 않는다
    return mark === null ? did : did.slice(mark).filter((k) => !['withTodoStore', 'setSettings'].includes(k)); // 화면이 새로 만들어진 뒤에 앞 화면이 한 일(차례를 기다리거나 제 화면의 값만 바꾸는 것은 뺀다)
  };
  // 기다리는 자리 모두(하루 정리의 두 가지는 한꺼번에 맡기므로 첫째를 기다릴 때 둘째도 이미 맡겨져 있다) — 하나라도 그냥 지나가면 앞 화면이 이어서 읽고 저장한다. 읽기만 해도 해롭다: 실패가 새 화면의 표에 적혀 그 뒤의 저장이 막혔다
  const WAITS = ['hydrate', 'withTodoStore', 'loadSettings', 'loadTodoMissed', 'saveTodoMissed', 'saveTodos', 'loadWeeklySchedule', 'cancelAll', 'loadTimerSnapshot', 'initLiveActivity'];
  test('화면이 그대로면 끝까지 한다', async () => {
    const did = await loadAll();
    expect(did).toEqual(expect.arrayContaining([...WAITS, 'resetReadState', 'setSettings', 'setTodos', 'saveWeeklySchedule', 'setLoading']));
  });
  test.each(WAITS.flatMap((at) => [[at, '치워짐'], [at, '아직 안 치워짐']]))('%s를 기다리는 사이 화면이 새로 만들어졌으면(앞 화면은 %s) 앞 화면은 거기서 멈춘다', async (at, how) => {
    expect(await loadAll(at, how)).toEqual([]);
    if (at === 'saveTodos') expect(await loadAll(at, how, '오늘')).toEqual([]); // 같은 날 다시 켠 때의 정리도
  });
  test('앞 화면이 늦게 읽기 시작해도 새 화면의 자리를 빼앗지 못한다', () => {
    const [old, next] = [S.newScreen(), S.newScreen()];
    expect([S.openScreen(next), S.openScreen(old), S.isOpenScreen(old), S.isOpenScreen(next), S.isOpenScreen(null)]).toEqual([true, false, false, true, false]);
  });

  test('할 일과 오답노트도 같다', async () => {
    mockStore['@yeolgong/todos'] = '[{"id":"t"}]'; mockStore['@yeolgong/reviewNotes'] = '[{"id":"n"}]';
    await mount();
    failing('@yeolgong/todos'); await mount(); expect(await S.saveTodos([])).toBe(false);
    failing('@yeolgong/reviewNotes'); await mount(); expect(await S.saveReviewNotes([])).toBe(false);
    expect([mockStore['@yeolgong/todos'], mockStore['@yeolgong/reviewNotes']]).toEqual(['[{"id":"t"}]', '[{"id":"n"}]']);
  });
});
