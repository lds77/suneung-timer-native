// src/utils/storage.js
// AsyncStorage 래퍼 — 안전한 읽기/쓰기

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { cleanBackupSessions, tidyPendingResults } from './backupCheck';
import { withUltraStops } from './timerCore';

const KEYS = {
  SETTINGS: '@yeolgong/settings',
  SUBJECTS: '@yeolgong/subjects',
  SESSIONS: '@yeolgong/sessions',
  SESSIONS_PARTS: '@yeolgong/sessions_parts',
  DDAYS: '@yeolgong/ddays',
  TODOS: '@yeolgong/todos',
  TODO_LOG: '@yeolgong/todoLog',
  TODO_MISSED: '@yeolgong/todoMissed',
  DAILY_RECORDS: '@yeolgong/dailyRecords',
  TIMER_SNAPSHOT: '@yeolgong/timerSnapshot',
  COUNTUP_FAVS: '@yeolgong/countupFavs',
  FAVS: '@yeolgong/favs',
  WEEKLY_SCHEDULE: '@yeolgong/weeklySchedule',
  REVIEW_NOTES: '@yeolgong/reviewNotes',
};

// ── 읽기 실패 ──
// 읽지 못한 키에는 저장하지 않는다. 읽기 실패를 「비어 있음」으로 알고 시작한 화면 상태가
// 디스크에 남아 있는 기록을 덮어써 지우기 때문이다. 한 번 제대로 읽어 화면이 값을 쥔 키는,
// 나중의 읽기(백업 내보내기 등)가 실패해도 막지 않는다.
const readOk = new Set();
const unreadable = new Set();
const markReadFailure = (key) => {
  // 타이머 스냅샷은 지나가는 상태라 막지 않는다 — 막으면 강제종료 복원이 끊긴다
  if (key !== KEYS.TIMER_SNAPSHOT && !readOk.has(key)) unreadable.add(key);
};
export const getUnreadableKeys = () => [...unreadable];
export const isUnreadable = (name) => unreadable.has(KEYS[name]);
// 전부 다시 읽어 화면 상태를 통째로 바꾸기 직전에만 부른다
export const resetReadState = () => {
  readOk.clear();
  unreadable.clear();
  knownParts = null;
};

/**
 * 안전하게 JSON 저장
 */
const saveJSON = async (key, data) => {
  if (unreadable.has(key)) return false;
  try {
    await AsyncStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
};

/**
 * 안전하게 JSON 로드
 */
const loadJSON = async (key, fallback = null) => {
  try {
    const raw = await AsyncStorage.getItem(key);
    const value = raw === null ? fallback : JSON.parse(raw);
    readOk.add(key);
    return value;
  } catch {
    markReadFailure(key);
    return fallback;
  }
};

// ── 설정 ──
export const saveSettings = (settings) => saveJSON(KEYS.SETTINGS, settings);
export const loadSettings = () => loadJSON(KEYS.SETTINGS, null);

// ── 과목 ──
export const saveSubjects = (subjects) => saveJSON(KEYS.SUBJECTS, subjects);
export const loadSubjects = () => loadJSON(KEYS.SUBJECTS, []);

// ── 세션 ──
// ★안드로이드는 값 하나를 약 2MB까지만 읽는다(쓰기는 된다). 넘기면 기록을 통째로 못 읽으므로,
// 넘기 전에 오래된 기록을 조각 키로 옮긴다. 원래 키에는 늘 최근 기록이 남는다 — 위젯·라운지와,
// 조각을 모르는 이전 번들(스토어 업데이트 직후의 첫 실행)이 그대로 읽는다.
// 1.5MB를 넘기 전까지는 저장 형식이 예전과 같다(원래 키 하나).
const SESSION_MAIN_MAX = 1500000; // 원래 키의 상한 (바이트)
const SESSION_PART_MAX = 1000000; // 조각 하나의 상한 — 원래 키에는 최소 둘의 차이만큼 최근 기록이 남는다
const partKey = (i) => `@yeolgong/sessions_part_${i}`;
let knownParts = null; // 디스크의 조각 수. null = 아직 모름, -1 = 조각 수 값이 깨짐

// UTF-8 바이트 어림 (짝 문자는 넉넉하게 잡힌다)
const utf8Bytes = (text) => {
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : 3;
  }
  return n;
};

// items: 세션 하나씩의 JSON. 앞(오래된 것)에서부터 조각을 떼어 앞 조각의 경계가 바뀌지 않게 한다
const splitSessionItems = (items) => {
  const sizes = items.map(x => utf8Bytes(x) + 1); // 쉼표 몫
  let rest = sizes.reduce((a, b) => a + b, 1);
  const parts = [];
  let start = 0;
  while (rest > SESSION_MAIN_MAX) {
    let end = start;
    let size = 0;
    while (end < items.length - 1 && (end === start || size + sizes[end] <= SESSION_PART_MAX)) {
      size += sizes[end];
      end++;
    }
    if (end === start) break; // 남은 것이 한 건
    parts.push(items.slice(start, end));
    rest -= size;
    start = end;
  }
  return { parts, main: items.slice(start) };
};

// 값이 깨졌으면 던진다 — 0으로 치면 조각에 있는 기록이 조용히 빠진다
const readPartCount = async () => {
  const raw = await AsyncStorage.getItem(KEYS.SESSIONS_PARTS);
  if (raw === null) return 0;
  if (!/^\d{1,3}$/.test(raw)) throw new Error('bad_session_parts');
  return Number(raw);
};

const readSessions = async () => {
  const raw = await AsyncStorage.getItem(KEYS.SESSIONS);
  const count = await readPartCount();
  knownParts = count;
  // 원래 키가 통째로 없으면 조각을 모르는 이전 번들에서 전체 삭제한 흔적이다 — 남은 조각은 옛것
  if (raw === null) return null;
  const main = JSON.parse(raw);
  if (!count) return main;
  if (!Array.isArray(main)) throw new Error('bad_session_main');
  const older = [];
  for (let i = 0; i < count; i++) {
    const part = await AsyncStorage.getItem(partKey(i));
    if (part === null) throw new Error('missing_session_part');
    const list = JSON.parse(part);
    if (!Array.isArray(list)) throw new Error('bad_session_part');
    for (const s of list) older.push(s);
  }
  // ★원래 키가 비어 있기만 하면 조각을 살린다 — 이전 번들은 읽기에 실패하면 빈 목록을 저장한다.
  //   남는 것이 지워지는 것보다 낫다. 이전 번들의 백업 복원으로 옛 기록이 다시 보일 수는 있다.
  // 이전 번들은 전체를 원래 키에 다시 쓸 수 있다 — 같은 id는 원래 키 것만 남긴다
  const inMain = new Set(main.map(s => s?.id).filter(Boolean));
  return [...older.filter(s => !inMain.has(s?.id)), ...main];
};

// force = 백업 복원. 못 읽던 저장소도 덮어쓰되, 읽기 보호는 다시 읽을 때까지 풀지 않는다
const writeSessions = async (sessions, force = false) => {
  if (unreadable.has(KEYS.SESSIONS) && !force) return false;
  try {
    const items = sessions.map(s => JSON.stringify(s) ?? 'null');
    // ★나눠 쓰는 것은 안드로이드만 — 아이폰은 항목 읽기 제한이 없고, multiSet이 한 번에 반영되지 않아
    //   쓰는 도중 앱이 죽으면 기록이 빠질 수 있다
    const { parts, main } = Platform.OS === 'android' ? splitSessionItems(items) : { parts: [], main: items };
    const mainValue = `[${main.join(',')}]`;
    if (knownParts === null) knownParts = await readPartCount().catch(() => -1);
    if (!parts.length && knownParts === 0) {
      await AsyncStorage.setItem(KEYS.SESSIONS, mainValue);
      return true;
    }
    // 한 번에 쓴다(안드로이드 multiSet은 한 트랜잭션) — 조각과 원래 키가 어긋난 채 남지 않게
    await AsyncStorage.multiSet([
      ...parts.map((p, i) => [partKey(i), `[${p.join(',')}]`]),
      [KEYS.SESSIONS, mainValue],
      [KEYS.SESSIONS_PARTS, String(parts.length)],
    ]);
    const stale = [];
    for (let i = parts.length; i < knownParts; i++) stale.push(partKey(i));
    knownParts = parts.length;
    if (stale.length) await AsyncStorage.multiRemove(stale).catch(() => {});
    return true;
  } catch {
    return false;
  }
};

let sessionWrite = Promise.resolve();
export const saveSessions = (sessions, { force = false } = {}) => {
  // 연속 완료/평가 직후 저장 순서가 뒤집혀 오래된 평가 대기가 되살아나지 않게 직렬화.
  sessionWrite = sessionWrite.then(() => writeSessions(sessions, force));
  return sessionWrite;
};
// ★출시판에서 이미 시간을 줄인 세션은 다시 편집할 수 없어, 로드·백업 때도 같은 상한을 적용한다.
// ★평가 대기가 그 기록 자신을 가리키지 않으면 걷는다 — 옛 앱이 깨진 백업을 그대로 넣었을 수 있다.
//   그대로 두면 닫을 수 없는 평가 창이 앱 맨 위에 뜬다 (재검토 2 P1-A)
const clampLounge = (s) => Number.isFinite(s?.durationSec) && s.loungeTogetherSec > s.durationSec
  ? { ...s, loungeTogetherSec: s.durationSec } : s;
const clampSessions = (sessions) => !Array.isArray(sessions) ? sessions
  : tidyPendingResults(sessions.map(clampLounge)).sessions;
export const loadSessions = async (fallback = []) => {
  await sessionWrite;
  let sessions;
  try {
    sessions = (await readSessions()) ?? fallback;
    readOk.add(KEYS.SESSIONS);
  } catch {
    markReadFailure(KEYS.SESSIONS);
    return fallback;
  }
  return clampSessions(sessions);
};

// ── D-Day ──
export const saveDDays = (ddays) => saveJSON(KEYS.DDAYS, ddays);
export const loadDDays = () => loadJSON(KEYS.DDAYS, []);

// ── 할 일 ──
export const saveTodos = (todos) => saveJSON(KEYS.TODOS, todos);
export const loadTodos = (fallback = []) => loadJSON(KEYS.TODOS, fallback);

// ── 할 일 완료 로그 (통계용 — 리셋으로 삭제돼도 완료 이력 보존) ──
export const saveTodoLog = (log) => saveJSON(KEYS.TODO_LOG, log);
export const loadTodoLog = (fallback = []) => loadJSON(KEYS.TODO_LOG, fallback);

// ── 못 한 일 기록 (하루가 넘어갈 때 그날 체크하지 못한 할 일 — 통계 탭 날짜 상세용, 1.0.45~) ──
// ★완료 로그와 키를 나눈다★ — 옛 앱·위젯은 todoLog의 모든 항목을 「완료」로 읽는다
export const saveTodoMissed = (log) => saveJSON(KEYS.TODO_MISSED, log);
export const loadTodoMissed = () => loadJSON(KEYS.TODO_MISSED, []);

// ── 오답노트 (영구 학습 노트 — 일일 리셋과 독립, 삭제 전까지 보존) ──
export const saveReviewNotes = (notes) => saveJSON(KEYS.REVIEW_NOTES, notes);
export const loadReviewNotes = () => loadJSON(KEYS.REVIEW_NOTES, []);

// ── 위젯 할일 체크 dirty 플래그 ──
// 오늘할일 위젯의 체크는 헤드리스 핸들러가 storage에 직접 쓴다(widgetTaskHandler).
// 앱이 살아 있으면 복귀 시 이 플래그를 소비해 todos/todoLog를 재로드해야
// 다음 자동저장이 메모리 상태로 체크를 덮어쓰지 않는다.
const WIDGET_TODO_DIRTY = '@yeolgong/widgetTodoDirty'; // widgetTaskHandler와 동일 문자열
export const consumeWidgetTodoDirty = async () => {
  try {
    const v = await AsyncStorage.getItem(WIDGET_TODO_DIRTY);
    if (v) await AsyncStorage.removeItem(WIDGET_TODO_DIRTY);
    return !!v;
  } catch {
    return false;
  }
};

// 위젯이 직접 고친 할 일을 다시 읽는다. 잠깐의 실패는 다시 읽고, 끝내 못 읽은 쪽은 null.
// ★표시를 되돌려 나중에 또 읽지 않는다 — 그 사이 앱에서 고친 것이 옛 목록으로 덮인다
export const reloadWidgetTodos = async () => {
  const read = async (key) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const raw = await AsyncStorage.getItem(key);
        const list = raw === null ? [] : JSON.parse(raw);
        return Array.isArray(list) ? list : null;
      } catch {}
    }
    return null;
  };
  const [todos, log] = await Promise.all([read(KEYS.TODOS), read(KEYS.TODO_LOG)]);
  return { todos, log };
};

// ── 공부량 즐겨찾기 ──
export const saveCountupFavs = (favs) => saveJSON(KEYS.COUNTUP_FAVS, favs);
export const loadCountupFavs = () => loadJSON(KEYS.COUNTUP_FAVS, null);

// ── 카운트다운 즐겨찾기 ──
export const saveFavs = (favs) => saveJSON(KEYS.FAVS, favs);
export const loadFavs = () => loadJSON(KEYS.FAVS, []);

// ── 일일 기록 ──
export const saveDailyRecords = (records) => saveJSON(KEYS.DAILY_RECORDS, records);
export const loadDailyRecords = () => loadJSON(KEYS.DAILY_RECORDS, {});

// ── 타이머 스냅샷 (자동 저장용) ──
// 디스크의 스냅샷을 아직 쓰지 못했다(못 읽었거나 복원을 미뤘다) — 새 타이머가 덮기 전에는 지우지 않는다.
// resetReadState에도 남는다 — 백업 복원 직후의 빈 타이머 목록이 지우면 안 된다
let snapshotHeld = false;
export const holdTimerSnapshot = () => { snapshotHeld = true; };
// 스냅샷 저장·정리의 차례 번호 — 기다리는 사이 더 새 요청이 오면 옛 요청은 쓰지 않는다.
// 늦게 끝난 옛 쓰기가 최신 스냅샷을 덮지 않게 (점검 3-3)
let snapshotOp = 0;
// 이탈 표시, 정상 저장, 삭제는 같은 키를 건드린다. 디스크 작업만 순서대로 하고
// 기록 쓰기를 기다리는 시간은 이 줄에 넣지 않는다.
let snapshotWrite = Promise.resolve();
const writeSnapshot = task => {
  snapshotWrite = snapshotWrite.then(task).catch(() => false);
  return snapshotWrite;
};
export const saveTimerSnapshot = async (snapshot) => {
  const op = ++snapshotOp;
  // 그만하기·재개가 뒤따라도 이탈 시각은 남긴다. 페이즈는 그대로 두고 복원 상한만 낮춘다.
  const paused = snapshot.timers?.filter(t => t.status === 'paused' && t.pausedByUltra && Number.isFinite(t.pausedAt));
  if (paused?.length && !snapshotHeld && !unreadable.has(KEYS.SESSIONS)) {
    await writeSnapshot(async () => {
      // 정리 요청이 오면 큐에는 재시도할 정지 요청이 남지 않는다. 일시적인 읽기·쓰기 실패는 여기서 다시 시도한다.
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const previous = JSON.parse(await AsyncStorage.getItem(KEYS.TIMER_SNAPSHOT));
          const marked = withUltraStops(previous, paused);
          if (!marked || await saveJSON(KEYS.TIMER_SNAPSHOT, marked)) return;
        } catch {}
      }
    });
  }
  // ★기록 저장이 끝나고 성공한 뒤에만 스냅샷을 앞으로 보낸다. 뽀모 세트를 기록하는 쓰기가 실패했는데
  //   스냅샷만 다음 휴식으로 넘어가면, 앱이 죽었을 때 그 세트를 다시 기록할 근거가 없어진다 (점검 3-3).
  //   이전 스냅샷을 남기면 복원이 그 세트를 다시 기록하고, 이미 저장된 것은 dedupeKey가 막는다
  if (await sessionWrite === false) return false;
  return writeSnapshot(async () => {
    if (op !== snapshotOp || unreadable.has(KEYS.SESSIONS)) return false;
    const ok = await saveJSON(KEYS.TIMER_SNAPSHOT, snapshot);
    if (ok) snapshotHeld = false;
    return ok;
  });
};
export const loadTimerSnapshot = async () => {
  await snapshotWrite;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const raw = await AsyncStorage.getItem(KEYS.TIMER_SNAPSHOT);
      const value = raw === null ? null : JSON.parse(raw);
      snapshotHeld = false;
      return value;
    } catch {
      snapshotHeld = true;
    }
  }
  return null;
};
// 돌려주는 값: 지웠거나 일부러 남겼으면 true, 기록 쓰기 실패·더 새 요청·삭제 실패로 못 했으면 false
export const clearTimerSnapshot = async () => {
  const op = ++snapshotOp;
  if (await sessionWrite === false) return false; // 기록 저장 실패 시 복구에 필요한 스냅샷 보존
  return writeSnapshot(async () => {
    if (op !== snapshotOp) return false;
    if (snapshotHeld || unreadable.has(KEYS.SESSIONS)) return true;
    await AsyncStorage.removeItem(KEYS.TIMER_SNAPSHOT);
    return true;
  });
};

// ── 주간 스케줄 ──
export const saveWeeklySchedule = (schedule) => saveJSON(KEYS.WEEKLY_SCHEDULE, schedule);
export const loadWeeklySchedule = () => loadJSON(KEYS.WEEKLY_SCHEDULE, null);

// ── 전체 초기화 ──
export const clearAllData = async () => {
  await sessionWrite;
  try {
    const count = await readPartCount().catch(() => 0);
    const keys = [...Object.values(KEYS), ...Array.from({ length: count }, (_, i) => partKey(i))];
    await AsyncStorage.multiRemove(keys);
    resetReadState();
    return true;
  } catch {
    return false;
  }
};

// ── 백업/복원 ──
const BACKUP_KEYS = [
  'SETTINGS', 'SUBJECTS', 'SESSIONS', 'DDAYS', 'TODOS', 'TODO_LOG', 'TODO_MISSED',
  'DAILY_RECORDS', 'COUNTUP_FAVS', 'FAVS', 'WEEKLY_SCHEDULE', 'REVIEW_NOTES',
];

// 키별 기대 타입 — 잘못된 형태를 복원하면 로드 경로(.filter/.map)가 매 실행마다
// 크래시해 앱이 재설치 전까지 먹통이 되므로, 형태가 안 맞는 키는 복원에서 제외한다.
const BACKUP_KEY_SHAPES = {
  SETTINGS: 'object', SUBJECTS: 'array', SESSIONS: 'array', DDAYS: 'array',
  TODOS: 'array', TODO_LOG: 'array', TODO_MISSED: 'array', DAILY_RECORDS: 'object', COUNTUP_FAVS: 'array', FAVS: 'array',
  WEEKLY_SCHEDULE: 'object', REVIEW_NOTES: 'array',
};

const matchesShape = (value, shape) => shape === 'array'
  ? Array.isArray(value)
  : (typeof value === 'object' && value !== null && !Array.isArray(value));

export const exportBackupData = async () => {
  const data = {};
  const unread = [];
  for (const k of BACKUP_KEYS) {
    try {
      // ★늦은 확인이 저장 큐에 있으면 마지막 쓰기까지 기다린 뒤 그 세션을 백업한다.
      if (k === 'SESSIONS') {
        await sessionWrite;
        const sessions = await readSessions();
        if (sessions !== null) data[k] = clampSessions(sessions);
        continue;
      }
      const raw = await AsyncStorage.getItem(KEYS[k]);
      if (raw !== null) data[k] = JSON.parse(raw);
    } catch {
      unread.push(k); // 한 키가 손상돼도 나머지는 백업하되, 빠졌다는 것은 알린다
    }
  }
  data._meta = { version: 1, exportedAt: new Date().toISOString(), app: 'yeolgong', ...(unread.length ? { unread } : {}) };
  return data;
};

// 돌려주는 값: { dropped, duplicates, repaired } — 빼고 복원한 기록 수 (화면이 알린다)
// allowUnrecoverable: 지금 값을 읽을 수 없어 실패해도 되돌릴 수 없다는 것을 사용자가 확인했다 (재검토 2 P1-C)
export const importBackupData = async (data, { allowUnrecoverable = false } = {}) => {
  if (!data || data._meta?.app !== 'yeolgong') throw new Error('invalid_backup');
  await sessionWrite;
  const keys = BACKUP_KEYS.filter(k => data[k] !== undefined && matchesShape(data[k], BACKUP_KEY_SHAPES[k]));
  // ★쓰기 전에 먼저 고른다 (점검 1-8) — 빈 항목(null)은 기록 목록을 도는 곳에서 앱을 죽이고,
  //   같은 기록이 두 번 들어 있으면 합계가 부푼다. 옛 기록을 새 기준으로 지우지는 않는다(backupCheck)
  const checked = keys.includes('SESSIONS') ? cleanBackupSessions(data.SESSIONS) : null;
  // ★기록이 한 건 이상 있는 백업인데 성한 것이 하나도 없으면 멈춘다 — 빈 목록으로 지금 기록을 지우지 않는다 (재검토 P1-2)
  if (checked && data.SESSIONS.length > 0 && checked.sessions.length === 0) throw new Error('restore_no_valid_sessions');
  // 되돌릴 값 — 기록 다음 키를 쓰다 실패하면, 이미 쓴 키를 복원 전 값으로 돌린다.
  // 잠깐의 읽기 실패일 수 있어 한 번 더 읽는다. 끝내 못 읽은 키(undefined)는 되돌리지 못하고, 그때는
  // 실패를 「일부만 복원됨」으로 알린다(재검토 P1-3). 못 읽던 저장소를 백업으로 바로잡는 복원 자체는 막지 않는다
  const readTwice = async (read) => {
    try { return await read(); } catch {}
    try { return await read(); } catch { return undefined; }
  };
  const before = {};
  for (const k of keys) {
    if (k === 'SESSIONS') continue;
    before[k] = await readTwice(() => AsyncStorage.getItem(KEYS[k]));
  }
  const beforeSessions = checked ? await readTwice(readSessions) : undefined;
  // ★끝내 못 읽은 값이 있으면, 따로 확인받기 전에는 아무것도 바꾸지 않는다 — 실패하면 되돌릴 근거가 없다
  const cantUndo = keys.filter(k => (k === 'SESSIONS' ? beforeSessions : before[k]) === undefined);
  if (cantUndo.length && !allowUnrecoverable) {
    throw Object.assign(new Error('restore_cannot_backup_current'), { keys: cantUndo });
  }
  // 복원은 덮어쓰겠다는 선택이라 못 읽던 키에도 쓴다. 보호는 여기서 풀지 않는다 — 복원이 중간에
  // 실패하면 화면의 빈 목록이 남은 기록을 덮는다. 성공하면 reloadAllData가 다시 읽으며 푼다.
  // ★기록부터 쓴다 — 가장 크고 실패하기 쉬운 쓰기라, 여기서 실패하면 아무것도 바뀌지 않은 채 멈춘다
  if (checked && !(await saveSessions(checked.sessions, { force: true }))) throw new Error('restore_sessions_failed');
  const written = [];
  try {
    for (const k of keys) {
      if (k === 'SESSIONS') continue;
      await AsyncStorage.setItem(KEYS[k], JSON.stringify(data[k]));
      written.push(k);
    }
  } catch {
    const notUndone = []; // 백업 값이 남은 키 — 화면이 「무엇이」 남았는지 말한다
    for (const k of written) {
      try {
        if (before[k] === null) await AsyncStorage.removeItem(KEYS[k]);
        else if (before[k] !== undefined) await AsyncStorage.setItem(KEYS[k], before[k]);
        else notUndone.push(k);
      } catch { notUndone.push(k); }
    }
    if (checked) {
      if (beforeSessions === undefined) notUndone.push('SESSIONS');
      else if (!(await saveSessions(beforeSessions ?? [], { force: true }))) notUndone.push('SESSIONS');
    }
    if (notUndone.length) throw Object.assign(new Error('restore_partial'), { notUndone });
    throw new Error('restore_failed');
  }
  return { dropped: checked?.dropped || 0, duplicates: checked?.duplicates || 0, repaired: checked?.repaired || 0 };
};
