// src/utils/storage.js
// AsyncStorage 래퍼 — 안전한 읽기/쓰기

import AsyncStorage from '@react-native-async-storage/async-storage';

const KEYS = {
  SETTINGS: '@yeolgong/settings',
  SUBJECTS: '@yeolgong/subjects',
  SESSIONS: '@yeolgong/sessions',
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

/**
 * 안전하게 JSON 저장
 */
const saveJSON = async (key, data) => {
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
    if (raw === null) return fallback;
    return JSON.parse(raw);
  } catch {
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
let sessionWrite = Promise.resolve();
export const saveSessions = (sessions) => {
  // 연속 완료/평가 직후 저장 순서가 뒤집혀 오래된 평가 대기가 되살아나지 않게 직렬화.
  sessionWrite = sessionWrite.then(() => saveJSON(KEYS.SESSIONS, sessions));
  return sessionWrite;
};
export const loadSessions = async (fallback = []) => {
  await sessionWrite;
  const sessions = await loadJSON(KEYS.SESSIONS, fallback);
  // ★출시판에서 이미 시간을 줄인 세션은 다시 편집할 수 없어, 로드·백업 때도 같은 상한을 적용한다.
  if (!Array.isArray(sessions)) return sessions;
  return sessions.map(s => Number.isFinite(s?.durationSec) && s.loungeTogetherSec > s.durationSec
    ? { ...s, loungeTogetherSec: s.durationSec } : s);
};

// ── D-Day ──
export const saveDDays = (ddays) => saveJSON(KEYS.DDAYS, ddays);
export const loadDDays = () => loadJSON(KEYS.DDAYS, []);

// ── 할 일 ──
export const saveTodos = (todos) => saveJSON(KEYS.TODOS, todos);
export const loadTodos = () => loadJSON(KEYS.TODOS, []);

// ── 할 일 완료 로그 (통계용 — 리셋으로 삭제돼도 완료 이력 보존) ──
export const saveTodoLog = (log) => saveJSON(KEYS.TODO_LOG, log);
export const loadTodoLog = () => loadJSON(KEYS.TODO_LOG, []);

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
export const saveTimerSnapshot = (snapshot) => saveJSON(KEYS.TIMER_SNAPSHOT, snapshot);
export const loadTimerSnapshot = () => loadJSON(KEYS.TIMER_SNAPSHOT, null);
export const clearTimerSnapshot = async () => {
  if (await sessionWrite === false) return; // 기록 저장 실패 시 복구에 필요한 스냅샷 보존
  try { await AsyncStorage.removeItem(KEYS.TIMER_SNAPSHOT); } catch {}
};

// ── 주간 스케줄 ──
export const saveWeeklySchedule = (schedule) => saveJSON(KEYS.WEEKLY_SCHEDULE, schedule);
export const loadWeeklySchedule = () => loadJSON(KEYS.WEEKLY_SCHEDULE, null);

// ── 전체 초기화 ──
export const clearAllData = async () => {
  await sessionWrite;
  try {
    const keys = Object.values(KEYS);
    await AsyncStorage.multiRemove(keys);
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
  for (const k of BACKUP_KEYS) {
    // ★늦은 확인이 저장 큐에 있으면 마지막 쓰기까지 기다린 뒤 그 세션을 백업한다.
    if (k === 'SESSIONS') {
      const sessions = await loadSessions(null);
      if (sessions !== null) data[k] = sessions;
      continue;
    }
    try {
      const raw = await AsyncStorage.getItem(KEYS[k]);
      if (raw !== null) data[k] = JSON.parse(raw);
    } catch {
      // 한 키가 손상돼도 나머지는 백업 (손상 키는 제외)
    }
  }
  data._meta = { version: 1, exportedAt: new Date().toISOString(), app: 'yeolgong' };
  return data;
};

export const importBackupData = async (data) => {
  if (!data || data._meta?.app !== 'yeolgong') throw new Error('invalid_backup');
  await sessionWrite;
  for (const k of BACKUP_KEYS) {
    if (data[k] !== undefined && matchesShape(data[k], BACKUP_KEY_SHAPES[k])) {
      await AsyncStorage.setItem(KEYS[k], JSON.stringify(data[k]));
    }
  }
  return true;
};
