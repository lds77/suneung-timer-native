// 백업/복원 안전성 테스트
// 핵심: 손상된 백업(비배열 SESSIONS 등)을 복원해도 로드 경로가 크래시하지 않도록
// 형태가 안 맞는 키는 복원에서 제외한다.

const mockPlatform = { OS: 'android' };
jest.mock('react-native', () => ({ Platform: mockPlatform }));
let mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn((k) => Promise.resolve(mockStore[k] ?? null)),
    setItem: jest.fn((k, v) => { mockStore[k] = v; return Promise.resolve(); }),
    removeItem: jest.fn((k) => { delete mockStore[k]; return Promise.resolve(); }),
    multiRemove: jest.fn((keys) => { keys.forEach(k => delete mockStore[k]); return Promise.resolve(); }),
  },
}));

const { exportBackupData, importBackupData, loadSessions, saveSessions, clearTimerSnapshot, saveTimerSnapshot, loadTimerSnapshot, saveTodos, loadTodos, loadWeeklySchedule } = require('../storage');

beforeEach(() => { mockStore = {}; });

test('세부 체크리스트는 저장·재로드 및 백업·복원 왕복에서 유지된다', async () => {
  const todos = [{ id: 'math', text: '수학 공부', done: false, subtasks: [
    { id: 'pages', text: '문제집 풀기', done: true },
    { id: 'review', text: '오답 복습', done: false },
  ] }];
  await saveTodos(todos);
  expect(await loadTodos()).toEqual(todos);
  const backup = JSON.parse(JSON.stringify(await exportBackupData()));
  mockStore = {};
  await importBackupData(backup);
  expect(await loadTodos()).toEqual(todos);
});

test('평가 대기와 세션은 함께 저장되고 다음 평가 상태가 마지막으로 남는다', async () => {
  const first = saveSessions([{ id: 's', pendingResult: { sessionId: 's' } }]);
  const second = saveSessions([{ id: 's', reviewResolved: true }]);
  await Promise.all([first, second]);
  expect(await loadSessions()).toEqual([{ id: 's', reviewResolved: true }]);
});

test('완료 스냅샷은 세션/평가 대기 쓰기가 끝난 뒤 삭제한다', async () => {
  const storage = require('@react-native-async-storage/async-storage').default;
  let finishWrite;
  storage.setItem.mockImplementationOnce(() => new Promise(resolve => { finishWrite = resolve; }));
  const saving = saveSessions([{ id: 's', pendingResult: { sessionId: 's' } }]);
  await Promise.resolve();
  storage.removeItem.mockClear();
  const clearing = clearTimerSnapshot();
  await Promise.resolve();
  expect(storage.removeItem).not.toHaveBeenCalled();
  finishWrite();
  await Promise.all([saving, clearing]);
  expect(storage.removeItem).toHaveBeenCalledWith('@yeolgong/timerSnapshot');
});

test('기록 쓰기 실패 시 완료 스냅샷을 보존하고 다음 저장은 재시도한다', async () => {
  const storage = require('@react-native-async-storage/async-storage').default;
  storage.setItem.mockRejectedValueOnce(new Error('disk unavailable'));
  expect(await saveSessions([{ id: 's' }])).toBe(false);
  storage.removeItem.mockClear();
  await clearTimerSnapshot();
  expect(storage.removeItem).not.toHaveBeenCalled();
  expect(await saveSessions([{ id: 's', pendingResult: { sessionId: 's' } }])).toBe(true);
  await clearTimerSnapshot();
  expect(storage.removeItem).toHaveBeenCalledWith('@yeolgong/timerSnapshot');
});

// 점검 3-3 — 세트를 기록하는 쓰기가 실패했는데 스냅샷만 다음 휴식으로 넘어가면, 앱이 죽었을 때 그 세트가 사라진다
describe('스냅샷은 기록 쓰기가 성공한 뒤에만 앞으로 간다', () => {
  const storage = () => require('@react-native-async-storage/async-storage').default;
  const work = { savedAt: 1, timers: [{ id: 'p', status: 'running', pomoPhase: 'work', pomoSet: 0 }] };
  const rest = { savedAt: 2, timers: [{ id: 'p', status: 'running', pomoPhase: 'break', pomoSet: 1 }] };

  test('세션 쓰기 실패 시 다음 휴식 스냅샷으로 전진하지 않는다', async () => {
    expect(await saveTimerSnapshot(work)).toBe(true);
    storage().setItem.mockRejectedValueOnce(new Error('disk full'));
    const writing = saveSessions([{ id: 'set1', dedupeKey: 'pomo|p|1|0' }]);
    expect(await saveTimerSnapshot(rest)).toBe(false);
    expect(await writing).toBe(false);
    expect(await loadTimerSnapshot()).toEqual(work);
  });

  test('다시 써서 성공하면 그 뒤 스냅샷은 앞으로 간다', async () => {
    storage().setItem.mockRejectedValueOnce(new Error('disk full'));
    expect(await saveSessions([{ id: 'set1' }])).toBe(false);
    expect(await saveTimerSnapshot(rest)).toBe(false);
    expect(await saveSessions([{ id: 'set1' }])).toBe(true);
    expect(await saveTimerSnapshot(rest)).toBe(true);
    expect(await loadTimerSnapshot()).toEqual(rest);
  });

  test('기다리는 사이 더 새 요청이 오면 옛 스냅샷은 쓰지 않는다', async () => {
    let finishWrite;
    storage().setItem.mockImplementationOnce(() => new Promise(resolve => { finishWrite = resolve; }));
    const writing = saveSessions([{ id: 'set1' }]);
    const older = saveTimerSnapshot(work);
    const newer = saveTimerSnapshot(rest);
    for (let i = 0; i < 50 && !finishWrite; i++) await Promise.resolve(); // 기록 쓰기가 setItem까지 갈 때까지
    finishWrite();
    await writing;
    expect(await older).toBe(false);
    expect(await newer).toBe(true);
    expect(await loadTimerSnapshot()).toEqual(rest);
  });

  test('정리 뒤에 온 새 타이머의 저장이 이긴다', async () => {
    expect(await saveTimerSnapshot(work)).toBe(true);
    const clearing = clearTimerSnapshot();
    const saving = saveTimerSnapshot(rest);
    await Promise.all([clearing, saving]);
    expect(await loadTimerSnapshot()).toEqual(rest);
  });
});

describe('exportBackupData', () => {
  test('저장된 키만 포함하고 _meta를 붙인다', async () => {
    mockStore['@yeolgong/sessions'] = JSON.stringify([{ id: 's1' }]);
    mockStore['@yeolgong/settings'] = JSON.stringify({ darkMode: true });
    const data = await exportBackupData();
    expect(data.SESSIONS).toEqual([{ id: 's1' }]);
    expect(data.SETTINGS).toEqual({ darkMode: true });
    expect(data.SUBJECTS).toBeUndefined();
    expect(data._meta.app).toBe('yeolgong');
  });

  test('한 키가 손상(JSON 파싱 불가)돼도 나머지는 백업된다', async () => {
    mockStore['@yeolgong/sessions'] = '{corrupt!!';
    mockStore['@yeolgong/subjects'] = JSON.stringify([{ id: 'sub1' }]);
    const data = await exportBackupData();
    expect(data.SESSIONS).toBeUndefined();
    expect(data.SUBJECTS).toEqual([{ id: 'sub1' }]);
  });
});

describe('importBackupData', () => {
  const meta = { _meta: { version: 1, app: 'yeolgong' } };

  test('열공메이트 백업이 아니면 거부한다', async () => {
    await expect(importBackupData({ SESSIONS: [] })).rejects.toThrow('invalid_backup');
    await expect(importBackupData(null)).rejects.toThrow('invalid_backup');
  });

  test('정상 백업은 저장소에 기록된다', async () => {
    await importBackupData({ ...meta, SESSIONS: [{ id: 's1', durationSec: 60 }], SETTINGS: { streak: 3 } });
    expect(JSON.parse(mockStore['@yeolgong/sessions'])).toEqual([{ id: 's1', durationSec: 60 }]);
    expect(JSON.parse(mockStore['@yeolgong/settings'])).toEqual({ streak: 3 });
  });

  test('주간 시간표의 휴무 표가 깨진 백업도 받아들인다 — 그 칸만 버리고 나머지는 모두 복원한다', async () => {
    const good = { id: 'b', label: '수학', targetMin: 30, onlyWeek: '2026-12-27', skipWeeks: ['2026-12-20'] };
    const class_ = { id: 'f', label: '학원', start: '18:00', end: '20:00' };
    const tue = { fixed: [{ ...class_, skipWeeks: 5 }], plans: [{ id: 'a', label: '영어', targetMin: 60, skipWeeks: '2026-01-04' }, good] };
    await importBackupData({ ...meta, SUBJECTS: [{ id: 'sub1' }], WEEKLY_SCHEDULE: { enabled: true, tue } });
    expect(await loadWeeklySchedule()).toEqual({ enabled: true, tue: { fixed: [class_], plans: [{ id: 'a', label: '영어', targetMin: 60 }, good] } });
    expect(JSON.parse(mockStore['@yeolgong/subjects'])).toEqual([{ id: 'sub1' }]);
  });

  test('형태가 잘못된 키는 복원에서 제외된다 (앱 먹통 방지)', async () => {
    await importBackupData({
      ...meta,
      SESSIONS: { not: 'an array' },   // 배열이어야 함 → 제외
      SETTINGS: ['not', 'object'],     // 객체여야 함 → 제외
      SUBJECTS: [{ id: 'sub1' }],      // 정상 → 복원
    });
    expect(mockStore['@yeolgong/sessions']).toBeUndefined();
    expect(mockStore['@yeolgong/settings']).toBeUndefined();
    expect(JSON.parse(mockStore['@yeolgong/subjects'])).toEqual([{ id: 'sub1' }]);
    // 복원 후 로드 경로가 배열을 기대해도 안전
    expect(await loadSessions()).toEqual([]);
  });
});

test('늦은 확인 직후 시작한 백업은 대기 중인 마지막 세션 쓰기까지 담는다', async () => {
  const storage = require('@react-native-async-storage/async-storage').default;
  const session = { id: 's', durationSec: 1200, loungeTogetherSec: 0 };
  await saveSessions([session]);
  let finishWrite;
  storage.setItem.mockImplementationOnce((key, value) => new Promise(resolve => {
    finishWrite = () => { mockStore[key] = value; resolve(); };
  }));
  saveSessions([{ ...session, loungeTogetherSec: 120 }]);
  const latest = [{ ...session, loungeTogetherSec: 600 }];
  const saving = saveSessions(latest);
  const backup = exportBackupData();
  await new Promise(resolve => setImmediate(resolve));
  finishWrite();
  await saving;
  expect((await backup).SESSIONS).toEqual(latest);
});

test('출시판에서 이미 줄인 세션은 다시 열 때와 백업할 때 같은 공부 시간 상한을 쓴다', async () => {
  const old = { id: 's', edited: true, durationSec: 300, loungeTogetherSec: 600 };
  const solo = { id: 'solo', durationSec: 1200 };
  mockStore['@yeolgong/sessions'] = JSON.stringify([old, solo]);
  const expected = [{ ...old, loungeTogetherSec: 300 }, solo];
  expect(await loadSessions()).toEqual(expected);
  expect((await exportBackupData()).SESSIONS).toEqual(expected);
});

// 점검 1-8 — 손상·중복이 든 백업이 정상 기록을 덮어쓰고, 같은 기록이 두 번 합산됐다
describe('백업 복원은 먼저 고르고, 중간에 실패하면 되돌린다', () => {
  const storage = () => require('@react-native-async-storage/async-storage').default;
  const ok = { id: 'a', date: '2026-12-01', durationSec: 600, dedupeKey: 'complete|t|1', startedAt: 1 };

  test('빈 항목·숫자가 아닌 시간·없는 날짜·같은 id는 빼고, 몇 건 뺐는지 돌려준다', async () => {
    const report = await importBackupData({ _meta: { app: 'yeolgong' }, SESSIONS: [
      ok, null, { ...ok, id: 'b', durationSec: 'x' }, { ...ok, id: 'c', date: '2026-02-30' },
      { ...ok }, { ...ok, id: 'd' }, { id: 'old', durationSec: 300 },
    ] });
    expect(report).toEqual({ dropped: 3, duplicates: 2, repaired: 0 });
    expect((await loadSessions()).map(s => s.id)).toEqual(['a', 'old']);
  });

  test('정상 옛 백업과 직접 입력 기록은 그대로 복원된다', async () => {
    const manual = { id: 'm', date: '2026-12-02', durationSec: 1800, manual: true };
    const report = await importBackupData({ _meta: { app: 'yeolgong' }, SESSIONS: [ok, manual, { id: 'z', durationSec: 0 }] });
    expect(report).toEqual({ dropped: 0, duplicates: 0, repaired: 0 });
    expect(await loadSessions()).toHaveLength(3);
  });

  test('기록을 쓴 뒤 설정 쓰기가 실패하면 기록과 앞서 쓴 키를 복원 전 값으로 돌린다', async () => {
    await saveSessions([{ id: 'mine', date: '2026-12-03', durationSec: 900 }]);
    mockStore['@yeolgong/settings'] = JSON.stringify({ theme: 'mine' });
    const real = storage().setItem.getMockImplementation();
    storage().setItem.mockImplementation((k, v) => k === '@yeolgong/subjects'
      ? Promise.reject(new Error('full')) : real(k, v));
    try {
      await expect(importBackupData({ _meta: { app: 'yeolgong' }, SETTINGS: { theme: 'backup' },
        SUBJECTS: [{ id: 's' }], SESSIONS: [ok] })).rejects.toThrow('restore_failed');
    } finally {
      storage().setItem.mockImplementation(real);
    }
    expect(JSON.parse(mockStore['@yeolgong/settings'])).toEqual({ theme: 'mine' });
    expect((await loadSessions()).map(s => s.id)).toEqual(['mine']);
  });
});

describe('백업 복원 — 아스트라 재검토 P1-2·P1-3', () => {
  const storage = () => require('@react-native-async-storage/async-storage').default;
  const mine = [{ id: 'mine', date: '2026-12-03', durationSec: 900 }];

  test('기록이 있는 백업인데 성한 것이 하나도 없으면 멈추고 지금 기록을 지우지 않는다', async () => {
    await saveSessions(mine);
    await expect(importBackupData({ _meta: { app: 'yeolgong' }, SESSIONS: [null] }))
      .rejects.toThrow('restore_no_valid_sessions');
    expect((await loadSessions()).map(s => s.id)).toEqual(['mine']);
  });

  test('빈 기록으로 만든 정상 백업은 그대로 복원된다(멈추지 않는다)', async () => {
    await saveSessions(mine);
    await importBackupData({ _meta: { app: 'yeolgong' }, SESSIONS: [] });
    expect(await loadSessions()).toEqual([]);
  });

  test('원래 값을 끝내 못 읽으면 확인받기 전에는 바꾸지 않고, 확인 뒤 실패하면 무엇이 남았는지 알린다', async () => {
    await saveSessions(mine);
    mockStore['@yeolgong/settings'] = JSON.stringify({ theme: 'mine' });
    const realGet = storage().getItem.getMockImplementation();
    const realSet = storage().setItem.getMockImplementation();
    storage().getItem.mockImplementation((k) => k === '@yeolgong/settings'
      ? Promise.reject(new Error('read')) : realGet(k));
    storage().setItem.mockImplementation((k, v) => k === '@yeolgong/subjects'
      ? Promise.reject(new Error('full')) : realSet(k, v));
    const backup = { _meta: { app: 'yeolgong' }, SETTINGS: { theme: 'backup' },
      SUBJECTS: [{ id: 's' }], SESSIONS: [{ id: 'b', date: '2026-12-04', durationSec: 60 }] };
    try {
      await expect(importBackupData(backup)).rejects.toThrow('restore_cannot_backup_current');
      expect((await loadSessions()).map(s => s.id)).toEqual(['mine']); // 아무것도 안 바뀌었다
      const err = await importBackupData(backup, { allowUnrecoverable: true }).catch(e => e);
      expect(err.message).toBe('restore_partial');
      expect(err.notUndone).toEqual(['SETTINGS']); // 기록은 되돌렸고, 못 읽은 설정만 백업 값이 남았다
    } finally {
      storage().getItem.mockImplementation(realGet);
      storage().setItem.mockImplementation(realSet);
    }
    // 기록은 원래대로 되돌렸다 — 못 되돌린 것은 설정 하나뿐이다
    expect((await loadSessions()).map(s => s.id)).toEqual(['mine']);
  });

  test('잠깐 한 번 못 읽은 원래 값은 다시 읽어 되돌린다', async () => {
    await saveSessions(mine);
    mockStore['@yeolgong/settings'] = JSON.stringify({ theme: 'mine' });
    const realSet = storage().setItem.getMockImplementation();
    storage().getItem.mockRejectedValueOnce(new Error('blip'));
    storage().setItem.mockImplementation((k, v) => k === '@yeolgong/subjects'
      ? Promise.reject(new Error('full')) : realSet(k, v));
    try {
      await expect(importBackupData({ _meta: { app: 'yeolgong' }, SETTINGS: { theme: 'backup' },
        SUBJECTS: [{ id: 's' }], SESSIONS: mine })).rejects.toThrow('restore_failed');
    } finally {
      storage().setItem.mockImplementation(realSet);
    }
    expect(JSON.parse(mockStore['@yeolgong/settings'])).toEqual({ theme: 'mine' });
  });
});

test('불러온 기록에서도 그 기록을 가리키지 않는 평가 대기는 걷는다 (재검토 2 P1-A — 옛 앱이 넣은 깨진 백업)', async () => {
  mockStore['@yeolgong/sessions'] = JSON.stringify([
    { id: 'a', durationSec: 60, pendingResult: {} },
    { id: 'b', durationSec: 60, pendingResult: { sessionId: 'a' } },
    { id: 'c', durationSec: 60, pendingResult: { sessionId: 'c' } },
  ]);
  const list = await loadSessions();
  expect(list.map(s => !!s.pendingResult)).toEqual([false, false, true]);
});
