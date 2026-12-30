// getWidgetData의 과목 합산 로직 테스트
// 핵심: subjectId가 없어도 라벨이 과목명과 일치하면 그 과목으로 합산 (연속모드 세션 대응)

let mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: jest.fn((k) => Promise.resolve(mockStore[k] ?? null)) },
}));

const mockWritten = {}; // 아이폰 위젯이 읽는 자리
jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
jest.mock('@bacons/apple-targets', () => ({ ExtensionStorage: class { set(key, value) { mockWritten[key] = value; } static reloadWidget() {} } }));

const { getWidgetData, activeRunningInfo } = require('../widgetData');

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const seed = ({ sessions = [], subjects = [], settings = {}, ddays = [], weekly = null, timerSnap = null, todos = [] }) => {
  mockStore = {
    '@yeolgong/sessions': JSON.stringify(sessions),
    '@yeolgong/subjects': JSON.stringify(subjects),
    '@yeolgong/settings': JSON.stringify(settings),
    '@yeolgong/ddays': JSON.stringify(ddays),
    '@yeolgong/weeklySchedule': weekly === null ? null : JSON.stringify(weekly),
    '@yeolgong/timerSnapshot': timerSnap === null ? null : JSON.stringify(timerSnap),
    '@yeolgong/todos': JSON.stringify(todos),
  };
};

const SUBJECTS = [
  { id: 's-kor', name: '국어', color: '#E74C3C' },
  { id: 's-math', name: '수학', color: '#4A90D9' },
];

describe('getWidgetData 연속 일수', () => {
  const dayAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const streakOf = async (settings) => { seed({ settings }); return (await getWidgetData()).streak; };

  test('오늘·어제 공부한 사람만 이어지고 있다 — 쉬는 날이 끼면 0', async () => {
    expect(await streakOf({ streak: 13, lastStudyDate: dayAgo(0) })).toBe(13);
    expect(await streakOf({ streak: 13, lastStudyDate: dayAgo(1) })).toBe(13);
    expect(await streakOf({ streak: 13, lastStudyDate: dayAgo(2) })).toBe(0);
    expect(await streakOf({ streak: 13, lastStudyDate: dayAgo(4) })).toBe(0);
    expect(await streakOf({})).toBe(0);
  });
});

describe('getWidgetData 과목 합산', () => {
  const today = todayStr();

  test('subjectId 있는 세션은 그대로 합산된다', async () => {
    seed({
      subjects: SUBJECTS,
      sessions: [{ id: '1', date: today, subjectId: 's-kor', label: '아무거나', durationSec: 1500 }],
    });
    const d = await getWidgetData();
    expect(d.totalSec).toBe(1500);
    expect(d.subjects).toEqual([expect.objectContaining({ name: '국어', sec: 1500 })]);
    expect(d.launcherSubjects.find(s => s.id === 's-kor').weekSec).toBe(1500);
  });

  test('subjectId 없어도 라벨=과목명이면 그 과목으로 합산된다 (연속모드 세션)', async () => {
    seed({
      subjects: SUBJECTS,
      sessions: [
        { id: '1', date: today, subjectId: 's-math', label: '수학', durationSec: 600 },
        { id: '2', date: today, subjectId: null, label: '수학', durationSec: 900 },   // 연속모드 항목
        { id: '3', date: today, label: ' 국어 ', durationSec: 300 },                   // 공백 트림 매칭
      ],
    });
    const d = await getWidgetData();
    expect(d.totalSec).toBe(1800);
    expect(d.subjects.find(s => s.name === '수학').sec).toBe(1500);
    expect(d.subjects.find(s => s.name === '국어').sec).toBe(300);
    expect(d.launcherSubjects.find(s => s.id === 's-math').weekSec).toBe(1500);
    expect(d.launcherSubjects.find(s => s.id === 's-kor').weekSec).toBe(300);
  });

  test('라벨이 어떤 과목명과도 다르면 과목별에서는 빠지고 총합에는 포함된다', async () => {
    seed({
      subjects: SUBJECTS,
      sessions: [{ id: '1', date: today, label: '자유공부', durationSec: 500 }],
    });
    const d = await getWidgetData();
    expect(d.totalSec).toBe(500);
    expect(d.subjects).toEqual([]);
  });

  test('스냅샷 기준일(date)이 오늘로 포함된다 — iOS 자정 리셋 감지용', async () => {
    seed({ subjects: SUBJECTS });
    const d = await getWidgetData();
    expect(d.date).toBe(today);
  });
});

describe('getWidgetData 오늘 할 일', () => {
  const today = todayStr();
  // 아래 세 검사는 자정 기준(0시)으로 고정 — 할 일의 하루 기본값(새벽 4시)이면 0~4시에 돌릴 때 하루가 갈린다.
  // 새벽 기준 동작은 맨 아래 「할 일의 하루」 검사가 시각을 고정해서 본다
  const MIDNIGHT = { todoDayStartHour: 0 };

  test('오늘 탭 판정(My Day)과 동일 — 오늘 목록 + 기한 도래분, 미래 기한/템플릿 제외, 미완료 먼저', async () => {
    seed({
      subjects: SUBJECTS,
      settings: MIDNIGHT,
      todos: [
        { id: 'a', text: '완료한 것', scope: 'today', done: true, completedAt: Date.now() },
        { id: 'b', text: '오늘 목록', scope: 'today', done: false },
        { id: 'c', text: '미래 기한', scope: 'today', done: false, dueDate: '2099-01-01' },     // 예정 → 제외
        { id: 'd', text: '기한 도래 커스텀', scope: 'list_x', done: false, dueDate: today },     // 오늘 등장
        { id: 'e', text: '기한 없는 커스텀', scope: 'list_x', done: false },                     // 제외
        { id: 'f', text: '템플릿', scope: 'today', done: false, isTemplate: true, repeatDays: [0,1,2,3,4,5,6] },
      ],
    });
    const d = await getWidgetData();
    expect(d.todos.map(t => t.id)).toEqual(['b', 'd', 'a']); // 미완료 먼저, 완료 뒤
    expect(d.todoDone).toBe(1);
    expect(d.todoTotal).toBe(3);
  });

  test('완료 항목은 완료한 그날만 표시 — 앱을 안 연 날 어제 체크가 위젯에 남지 않도록', async () => {
    const yesterday = Date.now() - 86400000 * 1;
    seed({
      subjects: SUBJECTS,
      settings: MIDNIGHT,
      todos: [
        { id: 'a', text: '어제 완료', scope: 'today', done: true, completedAt: yesterday },
        { id: 'b', text: '오늘 완료', scope: 'today', done: true, completedAt: Date.now() },
        { id: 'c', text: '완료시각 없는 완료(구데이터)', scope: 'today', done: true, completedAt: null },
        { id: 'd', text: '미완료', scope: 'today', done: false },
      ],
    });
    const d = await getWidgetData();
    expect(d.todos.map(t => t.id)).toEqual(['d', 'b']);
    expect(d.todoDone).toBe(1);
    expect(d.todoTotal).toBe(2);
  });

  test('8개 초과는 잘리지만 카운트는 전체 기준', async () => {
    const many = Array.from({ length: 11 }, (_, i) => ({ id: `t${i}`, text: `할일${i}`, scope: 'today', done: i < 2, completedAt: i < 2 ? Date.now() : null }));
    seed({ subjects: SUBJECTS, settings: MIDNIGHT, todos: many });
    const d = await getWidgetData();
    expect(d.todos.length).toBe(8);
    expect(d.todoTotal).toBe(11);
    expect(d.todoDone).toBe(2);
  });

  // 2026-12-02 Play 리뷰 — 새벽까지 공부하면 날짜가 넘어가 전날 할 일을 체크하지 못했다
  test('할 일의 하루: 새벽 4시 기준이면 새벽 1시 반에도 전날 할 일과 그 완료가 보이고, 공부 날짜는 자정 기준 그대로', async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 3, 1, 30) }); // 12/3 01:30 (로컬)
    try {
      seed({
        subjects: SUBJECTS,
        settings: { todoDayStartHour: 4, lastTodoResetDate: '2026-12-02' },
        todos: [
          { id: 'a', text: '밤 11시 완료', scope: 'today', done: true, completedAt: new Date(2026, 11, 2, 23, 0).getTime() },
          { id: 'b', text: '새벽 1시 완료', scope: 'today', done: true, completedAt: new Date(2026, 11, 3, 1, 0).getTime() },
          { id: 'c', text: '전날 완료', scope: 'today', done: true, completedAt: new Date(2026, 11, 1, 22, 0).getTime() }, // 12/1 → 제외
          { id: 'd', text: '12/2 기한 목록', scope: 'list_x', done: false, dueDate: '2026-12-02' },   // 오늘(12/2) 등장
          { id: 'e', text: '12/3 기한 목록', scope: 'list_x', done: false, dueDate: '2026-12-03' },   // 아직 내일 → 제외
          { id: 'f', text: '미완료', scope: 'today', done: false },
        ],
      });
      const d = await getWidgetData();
      expect(d.todos.map(t => t.id)).toEqual(['d', 'f', 'a', 'b']);
      expect(d.todoDone).toBe(2);
      expect(d.todoTotal).toBe(4);
      expect(d.date).toBe('2026-12-03'); // 공부 시간·iOS 위젯의 자정 판정은 달력 날짜 그대로
    } finally {
      jest.useRealTimers();
    }
  });

  test('할 일의 하루: 설정을 못 읽어도 기본 시각으로 계산한다', async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 3, 1, 30) });
    try {
      const { DEFAULT_TODO_DAY_START_HOUR } = require('../../utils/todoUtils');
      seed({ subjects: SUBJECTS, settings: null,
        todos: [{ id: 'e', text: '12/3 기한 목록', scope: 'list_x', done: false, dueDate: '2026-12-03' }] });
      mockStore['@yeolgong/settings'] = null;
      const d = await getWidgetData();
      // 기본 시각이 2시 이후면 새벽 1시 반은 아직 12/2 → 12/3 기한은 내일 것
      expect(d.todos.map(t => t.id)).toEqual(DEFAULT_TODO_DAY_START_HOUR >= 2 ? [] : ['e']);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('getWidgetData 오늘 계획', () => {
  const today = todayStr();
  const dayKey = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date().getDay()];
  // widgetData.js와 동일 규칙의 이번 주 시작(일요일)
  const wkStart = (() => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - d.getDay());
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  test('오늘 계획을 order 순으로 반환하고 planId 세션으로 달성률을 계산한다', async () => {
    seed({
      subjects: SUBJECTS,
      weekly: {
        enabled: true,
        [dayKey]: {
          plans: [
            { id: 'p2', label: '영어 단어', targetMin: 30, order: 2, color: '#27AE60' },
            { id: 'p1', label: '수학 문제집', targetMin: 60, order: 1, color: '#4A90D9' },
          ],
        },
      },
      sessions: [{ id: '1', date: today, planId: 'p1', durationSec: 1800 }], // 30분/60분
    });
    const d = await getWidgetData();
    expect(d.plans.map(p => p.id)).toEqual(['p1', 'p2']);
    expect(d.plans[0]).toEqual(expect.objectContaining({ doneSec: 1800, done: false, targetMin: 60 }));
    expect(d.plans[1]).toEqual(expect.objectContaining({ doneSec: 0, done: false }));
    // 전체: 30분 / 90분 = 33%
    expect(d.planPct).toBe(33);
  });

  test('「이번 주만」 고친 계획은 고치기 전에 한 공부도 센다 — 앱과 같은 셈 (점검 2-3)', async () => {
    const plans = [
      { id: 'p1', label: '수학', targetMin: 60, order: 1, skipWeeks: [wkStart] },
      { id: 'b1', label: '수학', targetMin: 70, order: 1, onlyWeek: wkStart, fromPlan: { id: 'p1', label: '수학' } },
    ];
    seed({ subjects: SUBJECTS, weekly: { enabled: true, [dayKey]: { plans } },
      sessions: [{ id: '1', date: today, planId: 'p1', durationSec: 1200 }, { id: '2', date: today, planId: 'b1', durationSec: 3000 }] });
    const d = await getWidgetData();
    expect(d.plans).toEqual([expect.objectContaining({ id: 'b1', doneSec: 4200, done: true })]);
    expect(d.planPct).toBe(100);
    // 다른 공부로 바꿨으면 이어받지 않는다
    seed({ subjects: SUBJECTS, weekly: { enabled: true, [dayKey]: { plans: [plans[0], { ...plans[1], label: '영어' }] } },
      sessions: [{ id: '1', date: today, planId: 'p1', durationSec: 1200 }] });
    expect((await getWidgetData()).plans[0].doneSec).toBe(0);
  });

  test('80% 이상이면 done — 집중탭 계획 카드와 동일 기준', async () => {
    seed({
      subjects: SUBJECTS,
      weekly: { enabled: true, [dayKey]: { plans: [{ id: 'p1', label: '국어', targetMin: 10, order: 1 }] } },
      sessions: [{ id: '1', date: today, planId: 'p1', durationSec: 8 * 60 }],
    });
    const d = await getWidgetData();
    expect(d.plans[0].done).toBe(true);
    expect(d.planPct).toBe(80);
  });

  test('onlyWeek가 다른 주면 제외, 이번 주면 포함된다', async () => {
    seed({
      subjects: SUBJECTS,
      weekly: {
        enabled: true,
        [dayKey]: {
          plans: [
            { id: 'p-old', label: '지난주 일회성', targetMin: 30, order: 1, onlyWeek: '2020-01-05' },
            { id: 'p-now', label: '이번주 일회성', targetMin: 30, order: 2, onlyWeek: wkStart },
            { id: 'p-skip', label: '이번주 휴무', targetMin: 30, order: 3, skipWeeks: [wkStart] },
          ],
        },
      },
    });
    const d = await getWidgetData();
    expect(d.plans.map(p => p.id)).toEqual(['p-now']);
  });

  test('플래너 미사용/계획 없음이면 plans 빈 배열 + planPct -1', async () => {
    seed({ subjects: SUBJECTS });
    const d = await getWidgetData();
    expect(d.plans).toEqual([]);
    expect(d.planPct).toBe(-1);

    seed({ subjects: SUBJECTS, weekly: { enabled: false, [dayKey]: { plans: [{ id: 'p1', label: 'x', targetMin: 30 }] } } });
    const d2 = await getWidgetData();
    expect(d2.plans).toEqual([]);
  });
});

describe('실행 중 타이머 (집중 중 표시)', () => {
  test('activeRunningInfo: 실행 중 work 페이즈만 벽시계 기준 경과 계산', () => {
    const NOW = 1_800_000_000_000;
    // 10분 전 재개 + 재개 시점까지 5분
    expect(activeRunningInfo({ status: 'running', type: 'free', resumedAt: NOW - 600_000, elapsedSecAtResume: 300 }, NOW))
      .toEqual({ sec: 900, label: '' });
    expect(activeRunningInfo({ status: 'paused', type: 'free', resumedAt: NOW }, NOW)).toBeNull();
    expect(activeRunningInfo({ status: 'running', type: 'lap', resumedAt: NOW }, NOW)).toBeNull();
    expect(activeRunningInfo({ status: 'running', type: 'pomodoro', pomoPhase: 'break', resumedAt: NOW }, NOW)).toBeNull();
    expect(activeRunningInfo({ status: 'running', type: 'sequence', seqPhase: 'work', seqIndex: 0, seqItems: [{ isBreak: true }], totalSec: 600, resumedAt: NOW }, NOW)).toBeNull();
    // 24시간 초과 좀비 스냅샷 방어
    expect(activeRunningInfo({ status: 'running', type: 'free', resumedAt: NOW - 25 * 3600 * 1000 }, NOW)).toBeNull();
  });

  test('getWidgetData: 타이머 스냅샷에서 runningSec/runningLabel 계산 (헤드리스 갱신용)', async () => {
    seed({
      subjects: SUBJECTS,
      timerSnap: {
        savedAt: Date.now(),
        timers: [{ id: 't1', type: 'free', status: 'running', label: '수학', resumedAt: Date.now() - 120_000, elapsedSecAtResume: 60 }],
      },
    });
    const d = await getWidgetData();
    expect(d.runningSec).toBeGreaterThanOrEqual(180);
    expect(d.runningSec).toBeLessThan(190);
    expect(d.runningLabel).toBe('수학');

    seed({ subjects: SUBJECTS });
    const d2 = await getWidgetData();
    expect(d2.runningSec).toBe(0);
    expect(d2.runningLabel).toBe('');
  });
});

// 점검 4-1 · 재검토 P2-3·P3-2 — 앱이 꺼진 채 끝난 카운트다운의 잠정 가산과 「집중 중」 시간이,
// 이미 저장된 같은 실행을 한 번 더 셌다. 시각을 고정해 자정 근처에서도 검사가 비지 않게 한다
describe('getWidgetData 끝난 실행은 한 번만', () => {
  const NOW = new Date(2026, 11, 19, 12, 0, 0).getTime();
  const today = '2026-12-19';
  beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(NOW); });
  afterEach(() => { jest.useRealTimers(); });
  const cd = (extra = {}) => ({ id: 'cd', type: 'countdown', status: 'running', startedAt: NOW - 1500 * 1000,
    resumedAt: NOW - 1500 * 1000, elapsedSecAtResume: 0, elapsedSec: 0, totalSec: 600, ...extra });
  const snap = (t) => ({ savedAt: NOW - 1500 * 1000, timers: [t] });

  test('저장된 10분 세션과 같은 실행 스냅샷이 남아 있어도 위젯은 10분이다', async () => {
    const t = cd();
    seed({ sessions: [{ id: 's', date: today, durationSec: 600, dedupeKey: `complete|cd|${t.startedAt}` }], timerSnap: snap(t) });
    expect((await getWidgetData()).totalSec).toBe(600);
  });

  test('아직 저장되지 않은 완료 타이머는 한 번만 잠정 가산한다', async () => {
    seed({ timerSnap: snap(cd()) });
    expect((await getWidgetData()).totalSec).toBe(600);
  });

  test('앱이 꺼진 채 끝난 타이머는 이번 주·과목·계획·연속 일수에도 있다 — 앱이 기록한 뒤와 같은 숫자다', async () => {
    const day = { settings: { streak: 5, lastStudyDate: '2026-12-18', dailyGoalMin: 20 }, subjects: SUBJECTS,
      weekly: { enabled: true, sat: { plans: [{ id: 'p', label: '수학', targetMin: 10 }] } } }; // 12/19는 토요일
    const t = cd({ subjectId: 's-math', planId: 'p' });
    const nums = (d) => [d.totalSec, d.goalPct, d.weekTotalSec, d.weekAvgSec, d.streak, d.subjects, d.launcherSubjects, d.plans, d.planPct];
    seed({ ...day, timerSnap: snap(t) });
    const closed = await getWidgetData();
    seed({ ...day, settings: { ...day.settings, streak: 6, lastStudyDate: today },
      sessions: [{ id: 's', date: today, subjectId: 's-math', planId: 'p', durationSec: 600, dedupeKey: `complete|cd|${t.startedAt}` }] });
    expect(nums(closed)).toEqual(nums(await getWidgetData()));
    expect(closed).toMatchObject({ totalSec: 600, goalPct: 50, weekTotalSec: 600, streak: 6, planPct: 100 });
  });

  test('어제 켜 둔 채 끝난 타이머는 어제 공부다 — 오늘 합계에는 없고 이번 주와 연속 일수에 있다', async () => {
    const start = new Date(2026, 11, 18, 21).getTime();
    seed({ settings: { streak: 5, lastStudyDate: '2026-12-17' }, timerSnap: snap(cd({ startedAt: start, resumedAt: start, totalSec: 3600 })) });
    expect(await getWidgetData()).toMatchObject({ totalSec: 0, weekTotalSec: 3600, streak: 6, runningSec: 0 });
  });

  test('5시간을 채운 자유 타이머도 끝난 공부다', async () => {
    const start = NOW - 6 * 3600 * 1000;
    const t = cd({ type: 'free', startedAt: start, resumedAt: start, totalSec: 0 });
    seed({ timerSnap: snap(t) });
    expect(await getWidgetData()).toMatchObject({ totalSec: 18000, runningSec: 0 });
    seed({ timerSnap: snap({ ...t, resumedAt: NOW - 3600 * 1000 }) }); // 아직이면 도는 중이다
    expect(await getWidgetData()).toMatchObject({ totalSec: 0, runningSec: 3600 });
  });

  test('할 일에 이은 타이머는 30초부터, 29초는 빼고 — 할 일이 없으면 5분 기준', async () => {
    seed({ timerSnap: snap(cd({ totalSec: 30, todoId: 'todo' })) });
    expect((await getWidgetData()).totalSec).toBe(30);
    seed({ timerSnap: snap(cd({ totalSec: 29, todoId: 'todo' })) });
    expect((await getWidgetData()).totalSec).toBe(0);
    seed({ timerSnap: snap(cd({ totalSec: 60 })) });
    expect((await getWidgetData()).totalSec).toBe(0);
  });

  test('10분에 손으로 끝낸 25분 카운트다운의 남은 스냅샷은 「집중 중」으로 더하지 않는다', async () => {
    const t = cd({ totalSec: 1500, startedAt: NOW - 600 * 1000, resumedAt: NOW - 600 * 1000 });
    seed({ sessions: [{ id: 's', date: today, durationSec: 600, dedupeKey: `complete|cd|${t.startedAt}` }], timerSnap: snap(t) });
    const d = await getWidgetData();
    expect(d.totalSec).toBe(600);
    expect(d.runningSec).toBe(0);
    seed({ timerSnap: snap(t) }); // 아직 안 끝낸 실행이면 집중 중으로 보인다
    expect((await getWidgetData()).runningSec).toBe(600);
  });
});

// 앱을 안 연 동안 아이폰 위젯은 마지막 자료로 계속 그리고, 날이나 주가 바뀌면 미리 적어 둔 그날 것으로 바꾸거나 비운다(SharedData.swift의 parse 끝).
// 여기서는 스위프트를 돌릴 수 없어 그 토막을 자바스크립트로 옮겨 돌린다. 견주는 것은 그 시각에 앱이 새로 센 값이다 (2026-12-29)
describe('앱을 안 연 동안의 아이폰 위젯', () => {
  const { I } = require('../../i18n/runtime');
  const { toDateStr } = require('../../utils/format');
  const { diffDays } = require('../../utils/todoUtils');
  const swift = require('fs').readFileSync(require('path').join(__dirname, '../../../targets/widgets/SharedData.swift'), 'utf8').replace(/\r/g, '');
  const from = swift.indexOf('let snapshotDate = ');
  const js = swift.slice(from, swift.indexOf('\n        return data\n', from))
    .replace(/\/\/.*$/gm, '')
    .replace(/if let (\w+) = (daysUntil\(.+?, now\))(?:, (.+))? \{$/gm, (_, n, value, more) => `for (const ${n} of [${value}]) if (${n} != null && (${more || true})) {`)
    .replace(/^( *)if (?!\()(.+) \{$/gm, (_, pad, cond) => `${pad}if (${cond}) {`)
    .replace(/\.(filter|map) \{ (.+?) \}/g, (_, fn, body) => `.${fn}(($0) => (${body.replace(/LauncherItem\((.+)\)/, '({ $1 })')}))`)
    .replace(/(\w+)\.isEmpty/g, '(Object.keys($1).length === 0)').replace(/\bnil\b/g, 'null').replace(/\.count\b/g, '.length')
    .replace('Calendar.current.component(.hour, from: now)', 'now.getHours()')
    .replace('Calendar.current.date(byAdding: .day, value: -1, to: now)', 'new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, now.getHours())');
  const reset = new Function('data', 'obj', 'now', 'next', 'ahead', 'planItems', 'todoItems', 'strVal', 'intVal', 'daysUntil', 'localDateStr', js);

  const shown = (d, launcher) => ({
    today: d.totalSec, goal: d.goalPct, top: d.subjects, week: d.weekTotalSec, average: d.weekAvgSec, streak: d.streak, bySubject: launcher.map(s => s.weekSec),
    plans: d.plans.map(p => [p.id, p.doneSec]), planPct: d.planPct, done: d.todoDone, total: d.todoTotal, todos: d.todos.map(t => t.id),
  });
  const widgetAt = (raw, t) => {
    jest.setSystemTime(t);
    const obj = raw.after && raw.runningEndMs <= t ? { ...raw, ...raw.after, runningAnchorMs: 0 } : raw; // parse의 첫머리
    const data = { ...obj, launcher: obj.launcherSubjects, runningAnchor: obj.runningAnchorMs || null }, next = obj.next ?? [], items = v => v ?? [];
    reset(data, obj, t, next, day => next.find(n => n.day === day) ?? {}, items, items, v => v ?? '', v => v ?? 0, (s, now) => (s ? diffDays(toDateStr(now), s) : null), toDateStr);
    return shown(data, data.launcher);
  };
  const appAt = async (t) => { jest.setSystemTime(t); const d = await getWidgetData({ ahead: 7 }); return { raw: JSON.parse(JSON.stringify(d)), ...shown(d, d.launcherSubjects) }; };
  const at = (day, h, m = 0) => new Date(2026, 11, day, h, m); // 12월 (32일 = 1월 1일)
  const night = (settings = {}) => seed({
    subjects: SUBJECTS, settings: { streak: 5, lastStudyDate: '2026-12-27', lastTodoResetDate: '2026-12-27', ...settings },
    sessions: [{ id: 's', date: '2026-12-27', subjectId: 's-kor', durationSec: 3600, planId: 'sun1' }],
    weekly: { enabled: true, ...Object.fromEntries(['sun', 'mon', 'wed'].map(k => [k, { plans: [{ id: `${k}1`, label: k, targetMin: 90, order: 0 }] }])) },
    todos: [
      { id: 'a', text: '밤 10시 완료', scope: 'today', done: true, completedAt: at(27, 22).getTime() },
      { id: 'b', text: '미완료', scope: 'today', done: false },
    ],
  });
  const same = async (obj, times) => { for (const t of times) { const { raw, ...app } = await appAt(t); expect([t.toString(), widgetAt(obj, t)]).toEqual([t.toString(), app]); } };
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => { jest.useRealTimers(); I.week0 = 0; });

  test.each([['일요일', 0], ['월요일', 1]])('%s에 시작하는 주 — 새 주가 되면 주간 숫자를, 할 일의 하루(새벽 4시)가 지나면 완료를 비운다', async (_, week0) => {
    I.week0 = week0;
    night();
    const { raw } = await appAt(at(27, 22, 30)); // 12/27은 일요일
    await same(raw, [at(27, 23, 50), at(28, 0, 10), at(28, 3, 59), at(28, 4), at(29, 12), at(30, 9), at(33, 23, 59), at(34, 0), at(34, 12)]);
    expect(widgetAt(raw, at(28, 0, 10))).toMatchObject({ week: week0 ? 0 : 3600, bySubject: [week0 ? 0 : 3600, 0], done: 1, total: 2 });
    expect(widgetAt(raw, at(28, 4))).toMatchObject({ done: 0, total: 1, todos: ['b'] });
    expect(widgetAt(raw, at(34, 0))).toMatchObject({ week: 0, bySubject: [0, 0] }); // 1/3 일요일
    expect(widgetAt(raw, at(35, 12))).toMatchObject({ week: 0, average: 0, streak: 0, plans: [], planPct: -1, done: 0, total: 1, todos: ['b'] }); // 이레가 지나면 있는 것만
  });

  test('아침에 앱을 안 열어도 — 그 요일의 계획이 있고, 어제 끝낸 매일 할 일이 다시 있고, 하루를 쉬면 연속이 끊긴다', async () => {
    night();
    const todos = JSON.parse(mockStore['@yeolgong/todos']);
    mockStore['@yeolgong/todos'] = JSON.stringify([
      { id: 'every', isTemplate: true, repeatDays: [0, 1, 2, 3, 4, 5, 6], text: '매일 단어' }, { id: 'wed', isTemplate: true, repeatDays: [3], text: '수요일 과제' },
      { id: 'e27', text: '매일 단어', scope: 'today', done: true, completedAt: at(27, 21).getTime(), templateId: 'every', createdDate: '2026-12-27' }, ...todos,
    ]);
    const { raw } = await appAt(at(27, 22, 30));
    await same(raw, [at(27, 23, 50), at(28, 1, 30), at(28, 8), at(29, 1, 30), at(29, 8), at(30, 1, 30), at(30, 8), at(34, 8)]);
    expect(widgetAt(raw, at(28, 1, 30))).toMatchObject({ plans: [['mon1', 0]], planPct: 0, streak: 5, done: 2, total: 3 }); // 새벽 — 계획은 오늘, 할 일은 아직 어제
    expect(widgetAt(raw, at(28, 8))).toMatchObject({ plans: [['mon1', 0]], streak: 5, done: 0, total: 2, todos: ['b', 'new:every'] });
    expect(widgetAt(raw, at(29, 8))).toMatchObject({ plans: [], planPct: -1, streak: 0 });
    expect(widgetAt(raw, at(30, 8)).todos).toEqual(['b', 'new:every', 'new:wed']);
  });

  test('자정을 넘겨 새벽에 남긴 자료도 새벽 4시에 비운다 — 날짜는 그대로다', async () => {
    night();
    const { raw, done } = await appAt(at(28, 0, 10));
    expect(done).toBe(1);
    await same(raw, [at(28, 3, 59), at(28, 4), at(28, 12)]);
  });

  test.each([0, 6])('하루가 바뀌는 시각을 %i시로 정했으면 그때', async (todoDayStartHour) => {
    night({ todoDayStartHour });
    const { raw } = await appAt(at(27, 22, 30));
    await same(raw, [at(27, 23, 59), at(28, 0), at(28, 5, 59), at(28, 6), at(29, 0)]);
  });

  test('새 칸이 없는 옛 자료는 전처럼 — 완료는 자정에, 주간 숫자는 그대로', async () => {
    night();
    const { nextWeek, todoDay, todoHour, next, ...old } = (await appAt(at(27, 22, 30))).raw;
    expect(next).toHaveLength(7);
    expect(widgetAt(old, at(27, 23, 50))).toMatchObject({ week: 3600, done: 1, total: 2 });
    expect(widgetAt(old, at(28, 0, 10))).toMatchObject({ week: 3600, average: 3600, streak: 5, plans: [], planPct: -1, done: 0, total: 1, todos: ['b'] });
    expect(widgetAt(old, at(35, 12)).week).toBe(3600);
  });

  test('시차가 있는 나라로 가 날짜가 뒤로 가도 — 연속 일수와 하루 평균이 0이 되지 않는다', async () => {
    night();
    const { raw } = await appAt(at(28, 9));
    expect(raw.streak).toBe(5);
    expect(widgetAt(raw, at(27, 16))).toMatchObject({ streak: 5, average: raw.weekAvgSec, week: raw.weekTotalSec, plans: [], done: raw.todoDone });
  });

  test('새벽에 적은 자료에도 내일부터 이레가 있다', async () => {
    night();
    const { raw } = await appAt(at(28, 1));
    expect(raw.next.map((n) => n.day)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04']);
    await same(raw, [at(28, 8), at(35, 12)]); // 1월 4일 월요일의 계획도 있다
    expect(widgetAt(raw, at(35, 12)).plans).toEqual([['mon1', 0]]);
  });

  // 타이머를 켜고 앱을 떠나면 그 뒤로는 앱이 자료를 새로 적지 못한다. 위젯이 끝난 공부를 스스로 더하면 앱의 셈과 어긋난다 (2026-12-30)
  describe('앱이 잠든 채 끝난 타이머', () => {
    const { updateAllWidgets } = require('../updateStudyWidget');
    const day = (sessions, settings) => { night({ dailyGoalMin: 120, streak: 5, lastStudyDate: '2026-12-26', ...settings }); mockStore['@yeolgong/sessions'] = JSON.stringify(sessions); };
    const timer = (start, more = {}) => ({ id: 'cd', type: 'countdown', status: 'running', label: '수학', subjectId: 's-math', planId: 'sun1',
      startedAt: start.getTime(), resumedAt: start.getTime(), elapsedSecAtResume: 0, totalSec: 3600, ...more });
    const leave = async (t, run) => { jest.setSystemTime(t); await updateAllWidgets(run); return JSON.parse(mockWritten.widgetData); };
    const done = (start, sec = 3600, more = {}) => ({ id: 'n', date: toDateStr(start), startedAt: start.getTime(), durationSec: sec, subjectId: 's-math', planId: 'sun1', ...more });

    test('저녁에 켠 한 시간 — 끝난 뒤의 오늘·이번 주·계획·연속 일수가 앱이 기록한 것과 같고, 이튿날 아침에도 연속이 남는다', async () => {
      const start = at(27, 21);
      day([]);
      const raw = await leave(at(27, 21, 5), timer(start));
      expect(widgetAt(raw, at(27, 21, 59))).toMatchObject({ today: 0, week: 0, streak: 5, plans: [['sun1', 0]] }); // 도는 동안은 시계가 센다
      day([done(start)], { streak: 6, lastStudyDate: '2026-12-27' }); // 앱을 열면 이렇게 남는다
      await same(raw, [at(27, 22), at(27, 23, 50), at(28, 1), at(28, 8), at(29, 8), at(34, 12)]);
      expect(widgetAt(raw, at(27, 22))).toMatchObject({ today: 3600, goal: 50, week: 3600, streak: 6, planPct: 67 });
      expect(widgetAt(raw, at(28, 8))).toMatchObject({ today: 0, week: 3600, average: 1800, streak: 6 });
    });

    test('자정을 넘긴 타이머 — 자정이 지나 자료를 다시 적었어도 시작한 날의 공부다', async () => {
      const start = at(27, 23, 30);
      for (const left of [at(27, 23, 35), at(28, 0, 10)]) {
        day([]);
        const raw = await leave(left, timer(start));
        day([done(start)], { streak: 7, lastStudyDate: '2026-12-28' }); // 걸친 두 날을 모두 센다
        await same(raw, [at(28, 0, 30), at(28, 8), at(29, 8)]);
        expect(widgetAt(raw, at(28, 8))).toMatchObject({ today: 0, week: 3600, streak: 7 });
      }
    });

    test('기록되지 않을 짧은 타이머는 「집중 중」만 거둔다', async () => {
      day([done(at(27, 10))], { streak: 6, lastStudyDate: '2026-12-27' });
      const raw = await leave(at(27, 21), timer(at(27, 21), { totalSec: 180, planId: null }));
      expect(raw.runningAnchorMs).toBe(at(27, 20).getTime());
      expect(raw.after).toEqual({});
      await same(raw, [at(27, 21, 3), at(28, 8)]);
    });

    test('뽀모도로 세트·연속 항목·자유 타이머도 끝나는 때를 안다', async () => {
      const start = at(27, 14);
      const cases = [
        [{ type: 'pomodoro', pomoPhase: 'work', pomoSet: 0, pomoWorkMin: 25, pomoBreakMin: 5, totalSec: 0, planId: null }, 1500],
        [{ type: 'sequence', seqPhase: 'work', seqIndex: 0, seqTotal: 2, seqItems: [{ label: '수학', totalSec: 2400 }, { label: '국어', totalSec: 600 }], seqBreakSec: 60, totalSec: 2400, planId: null }, 2400],
        [{ type: 'free', totalSec: 0 }, 5 * 3600],
      ];
      for (const [more, sec] of cases) {
        day([]);
        const raw = await leave(at(27, 14, 1), timer(start, more));
        const end = new Date(start.getTime() + sec * 1000);
        expect(raw.runningEndMs).toBe(end.getTime());
        day([done(start, sec, more.planId === null ? { planId: null } : {})], { streak: 6, lastStudyDate: '2026-12-27' });
        await same(raw, [end, at(28, 8)]);
      }
    });

    test('돌아온 순간 정산하기 전의 끝난 타이머는 「집중 중」으로 적지 않고 두 번 세지 않는다', async () => {
      day([]);
      const t = timer(at(27, 21));
      mockStore['@yeolgong/timerSnapshot'] = JSON.stringify({ savedAt: at(27, 21).getTime(), timers: [t] });
      const raw = await leave(at(27, 22, 30), t);
      expect(raw).toMatchObject({ totalSec: 3600, weekTotalSec: 3600, streak: 6 });
      expect([raw.runningAnchorMs, raw.runningEndMs, raw.after]).toEqual([undefined, undefined, undefined]);
    });

    test('그리기 시작할 때는 돌고 있었는데 자료를 읽는 사이에 끝났어도 두 번 얹지 않는다', async () => {
      day([]);
      const t = timer(at(27, 21)), endMs = at(27, 22).getTime();
      mockStore['@yeolgong/timerSnapshot'] = JSON.stringify({ savedAt: at(27, 21).getTime(), timers: [t] });
      jest.setSystemTime(endMs + 20);
      const once = async () => { const d = await getWidgetData({ ahead: 7, run: t, endMs }); return [d.totalSec, d.weekTotalSec, d.streak, d.after]; };
      expect(await once()).toEqual([3600, 3600, 6, {}]);
      day([done(at(27, 21), 3600, { dedupeKey: `complete|cd|${t.startedAt}` })], { streak: 6, lastStudyDate: '2026-12-27' }); // 앱이 먼저 기록했을 때도
      expect(await once()).toEqual([3600, 3600, 6, {}]);
    });
  });

  test('시험이 일곱 개가 넘어도 아이폰에는 넉넉히 적는다 — 앞의 시험이 지나면 그다음 것이 올라온다', async () => {
    night();
    mockStore['@yeolgong/ddays'] = JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ id: `d${i}`, label: `시험${i}`, date: `2027-01-0${i + 1}` })));
    expect((await appAt(at(27, 22, 30))).raw.ddays.map((d) => d.label)).toEqual(Array.from({ length: 9 }, (_, i) => `시험${i}`));
    jest.setSystemTime(at(27, 22, 30)); expect((await getWidgetData()).ddays).toHaveLength(6); // 안드로이드는 그때그때 새로 센다
  });
});
