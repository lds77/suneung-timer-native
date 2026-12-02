// 안드 「오늘 할 일」 위젯의 체크(헤드리스) — 앱 체크(useAppState.toggleTodo)와 같은 완료 이력 규칙인지.
// 2026-12-02: 날짜는 할 일의 하루(설정한 시각 전이면 전날), 고정 반복 할 일의 어제 완료가 지워지지 않는다.

let mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn((k) => Promise.resolve(mockStore[k] ?? null)),
    setItem: jest.fn((k, v) => { mockStore[k] = v; return Promise.resolve(); }),
  },
}));
// 위젯 화면·스터디룸은 이 검사와 무관 — 네이티브 모듈을 끌고 오지 않게 막는다
jest.mock('../StudyTimeWidget', () => ({ StudyTimeWidget: () => null }));
jest.mock('../DDayWidget', () => ({ DDayWidget: () => null }));
jest.mock('../SubjectLauncherWidget', () => ({ SubjectLauncherWidget: () => null }));
jest.mock('../TodayPlanWidget', () => ({ TodayPlanWidget: () => null }));
jest.mock('../TodayTodoWidget', () => ({ TodayTodoWidget: () => null }));
jest.mock('../widgetData', () => ({ getWidgetData: jest.fn() }));
jest.mock('../../utils/studyRoom', () => ({ headlessHeartbeat: jest.fn() }));

const { toggleTodoInStorage } = require('../widgetTaskHandler');

const read = (k) => JSON.parse(mockStore[k]);

afterEach(() => jest.useRealTimers());

test('새벽 1시 반 위젯 체크는 전날(할 일의 하루) 한 일로 기록되고 dirty 표시를 남긴다', async () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 3, 1, 30) });
  mockStore = {
    '@yeolgong/todos': JSON.stringify([{ id: 'a', text: '수학 30쪽', scope: 'today', done: false }]),
    '@yeolgong/todoLog': JSON.stringify([]),
    '@yeolgong/settings': JSON.stringify({ todoDayStartHour: 4, lastTodoResetDate: '2026-12-02' }),
  };
  await toggleTodoInStorage('a');
  expect(read('@yeolgong/todos')[0]).toMatchObject({ id: 'a', done: true });
  expect(read('@yeolgong/todoLog')).toEqual([
    { id: 'a', date: '2026-12-02', text: '수학 30쪽', subjectLabel: null, subjectColor: null, scope: 'today' },
  ]);
  expect(mockStore['@yeolgong/widgetTodoDirty']).toBe('1');
});

test('고정 반복 할 일을 오늘 위젯에서 체크해도 어제 완료 기록은 남는다 · 해제는 오늘 것만 거둔다', async () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 3, 9, 0) });
  mockStore = {
    '@yeolgong/todos': JSON.stringify([{ id: 'f', text: '단어 30개', scope: 'today', repeat: true, done: false }]),
    '@yeolgong/todoLog': JSON.stringify([{ id: 'f', date: '2026-12-02', text: '단어 30개', scope: 'today' }]),
    '@yeolgong/settings': JSON.stringify({ todoDayStartHour: 4, lastTodoResetDate: '2026-12-03' }),
  };
  await toggleTodoInStorage('f');
  expect(read('@yeolgong/todoLog').map(e => e.date)).toEqual(['2026-12-02', '2026-12-03']);
  await toggleTodoInStorage('f');
  expect(read('@yeolgong/todoLog').map(e => e.date)).toEqual(['2026-12-02']);
});

test('설정이 없거나 깨져도 체크는 된다 (기본 시각)', async () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 3, 12, 0) });
  mockStore = {
    '@yeolgong/todos': JSON.stringify([{ id: 'a', text: 'x', scope: 'today', done: false }]),
    '@yeolgong/settings': '{깨진 값',
  };
  await toggleTodoInStorage('a');
  expect(read('@yeolgong/todoLog')).toEqual([
    { id: 'a', date: '2026-12-03', text: 'x', subjectLabel: null, subjectColor: null, scope: 'today' },
  ]);
});
