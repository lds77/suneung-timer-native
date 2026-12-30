// 앱을 아직 열지 않은 아침의 「오늘 할 일」 위젯 (2026-12-30).
// 하루 정리는 앱을 열어야 돈다. 그 전에 위젯이 저장된 목록을 그대로 읽어, 어제 끝낸 매일 할 일은 아예 안 보이고
// 위젯에서 체크한 것은 앱을 여는 순간 풀리거나 사라졌다. 실제 위젯 자료·위젯 체크·앱의 하루 정리를 이어서 돌린다.

let mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn((k) => Promise.resolve(mockStore[k] ?? null)),
    setItem: jest.fn((k, v) => { mockStore[k] = v; return Promise.resolve(); }),
  },
}));
jest.mock('../StudyTimeWidget', () => ({ StudyTimeWidget: () => null }));
jest.mock('../DDayWidget', () => ({ DDayWidget: () => null }));
jest.mock('../SubjectLauncherWidget', () => ({ SubjectLauncherWidget: () => null }));
jest.mock('../TodayPlanWidget', () => ({ TodayPlanWidget: () => null }));
jest.mock('../TodayTodoWidget', () => ({ TodayTodoWidget: () => null }));
jest.mock('../../utils/studyRoom', () => ({ headlessHeartbeat: jest.fn() }));

const { toggleTodoInStorage } = require('../widgetTaskHandler');
const { getWidgetData } = require('../widgetData');
const { applyDailyTodoReset, currentTodoDay, todoDayStartHourOf } = require('../../utils/todoUtils');
const { todoDayOf } = require('../../utils/format');

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime(); // 2026-12-d (12/2 수 · 12/3 목 · 12/5 토 · 12/6 일)
const EVERY = [0, 1, 2, 3, 4, 5, 6];
const read = (k) => JSON.parse(mockStore[`@yeolgong/${k}`]);
const seed = (todos, last = '2026-12-02', more = {}) => {
  mockStore = {
    '@yeolgong/todos': JSON.stringify(todos),
    '@yeolgong/todoLog': '[]',
    '@yeolgong/settings': JSON.stringify({ todoDayStartHour: 4, lastTodoResetDate: last, ...more }),
  };
};
const now = (ms) => jest.useFakeTimers({ now: ms });
const shown = async () => (await getWidgetData()).todos.map(t => [t.text, t.done]);
const tap = async (text) => toggleTodoInStorage((await getWidgetData()).todos.find(t => t.text === text).id);
// 앱을 연다 — useAppState의 로드·복귀와 같은 부름
const openApp = () => {
  const s = read('settings');
  const today = currentTodoDay(s, Date.now());
  const r = applyDailyTodoReset(read('todos'), {
    today, needsReset: s.lastTodoResetDate !== today, endedDay: s.lastTodoResetDate, startHour: todoDayStartHourOf(s),
  });
  mockStore['@yeolgong/todos'] = JSON.stringify(r.todos);
  mockStore['@yeolgong/settings'] = JSON.stringify({ ...s, lastTodoResetDate: today });
  return r;
};
const plain = (todos) => todos.filter(t => !t.isTemplate).map(t => [t.text, t.done]).sort();
const missedOf = (r) => r.missed.map(m => [m.text, m.date, m.carried]).sort();
const logged = () => read('todoLog').map(e => [e.text, e.date]).sort();

// 어젯밤 그대로의 목록 — 매일 둘(하나는 끝냄), 수요일만 하나, 고정 둘(하나는 끝냄), 한 번 둘(하나는 끝냄), 목록 하나(기한 지남)
const lastNight = () => [
  { id: 'ta', isTemplate: true, repeatDays: EVERY, text: '매일 단어' },
  { id: 'tb', isTemplate: true, repeatDays: EVERY, text: '매일 수학' },
  { id: 'tw', isTemplate: true, repeatDays: [3], text: '수요일 과제' },
  { id: 'A0', text: '매일 단어', scope: 'today', done: false, templateId: 'ta', createdDate: '2026-12-02' },
  { id: 'B0', text: '매일 수학', scope: 'today', done: true, completedAt: at(2, 21), templateId: 'tb', createdDate: '2026-12-02' },
  { id: 'W0', text: '수요일 과제', scope: 'today', done: false, templateId: 'tw', createdDate: '2026-12-02' },
  { id: 'f1', text: '고정 못 함', scope: 'today', repeat: true, done: false },
  { id: 'f2', text: '고정 끝냄', scope: 'today', repeat: true, done: true, completedAt: at(2, 22) },
  { id: 'n1', text: '한 번 못 함', scope: 'today', done: false },
  { id: 'n2', text: '한 번 끝냄', scope: 'today', done: true, completedAt: at(2, 22) },
  { id: 'c1', text: '목록의 일', scope: 'list_x', done: false, dueDate: '2026-12-01' },
];

afterEach(() => jest.useRealTimers());

test('앱을 열기 전 아침에도 위젯은 새 하루의 목록이다 — 어제 끝낸 매일 할 일이 다시 나오고, 수요일 것은 목요일에 없다', async () => {
  seed(lastNight());
  now(at(3, 1, 30)); // 새벽 1시 반은 아직 어제
  expect((await shown()).sort()).toEqual([
    ['고정 끝냄', true], ['고정 못 함', false], ['매일 단어', false], ['매일 수학', true],
    ['목록의 일', false], ['수요일 과제', false], ['한 번 끝냄', true], ['한 번 못 함', false]].sort());
  now(at(3, 8));
  const morning = [['고정 끝냄', false], ['고정 못 함', false], ['매일 단어', false], ['매일 수학', false], ['목록의 일', false], ['한 번 못 함', false]].sort();
  expect((await shown()).sort()).toEqual(morning);
  expect(read('todos')).toEqual(lastNight()); // 그리기만 하고 저장은 하지 않는다
  openApp();
  expect((await shown()).sort()).toEqual(morning); // 앱을 연 뒤와 같다
});

test('위젯에서 먼저 체크하고 앱을 열어도, 앱을 열고 체크한 것과 같다', async () => {
  const picks = ['매일 단어', '매일 수학', '고정 끝냄', '한 번 못 함', '목록의 일'];
  now(at(3, 8));
  seed(lastNight());
  const appFirst = openApp();
  for (const p of picks) await tap(p);
  const want = { todos: plain(read('todos')), log: logged(), missed: missedOf(appFirst) };

  seed(lastNight());
  for (const p of picks) await tap(p);
  expect((await shown()).filter(([, done]) => done).map(([text]) => text).sort()).toEqual([...picks].sort()); // 위젯에 바로 체크로 보인다
  const widgetFirst = openApp();
  expect(plain(read('todos'))).toEqual(want.todos);
  expect(logged()).toEqual(want.log);
  expect(missedOf(widgetFirst)).toEqual(want.missed);
  expect(want.missed).toEqual([
    ['고정 못 함', '2026-12-02', false], ['매일 단어', '2026-12-02', false], ['목록의 일', '2026-12-02', true],
    ['수요일 과제', '2026-12-02', false], ['한 번 못 함', '2026-12-02', true]].sort());
  // 그 체크는 오늘 것이다 — 다음 날에는 다시 비어 있다
  now(at(4, 8));
  openApp();
  expect(plain(read('todos'))).toEqual([['고정 끝냄', false], ['고정 못 함', false], ['매일 단어', false], ['매일 수학', false], ['목록의 일', true]].sort());
});

test('위젯에서 체크했다가 풀면 처음과 같다', async () => {
  now(at(3, 8));
  seed(lastNight());
  const before = await shown();
  for (const p of ['매일 수학', '고정 끝냄', '한 번 못 함']) { await tap(p); await tap(p); }
  expect((await shown()).sort()).toEqual(before.sort());
  expect(logged()).toEqual([]);
  expect(plain(openApp().todos)).toEqual(plain((seed(lastNight()), openApp()).todos));
});

test('며칠 앱을 안 열고 위젯만 써도 날마다 새로 체크하고, 이력은 날마다 남는다', async () => {
  seed(lastNight());
  for (const d of [3, 4, 5]) { now(at(d, 8)); expect(await shown()).toContainEqual(['매일 단어', false]); await tap('매일 단어'); await tap('고정 끝냄'); }
  expect(logged()).toEqual([3, 4, 5].flatMap(d => [['고정 끝냄', `2026-12-0${d}`], ['매일 단어', `2026-12-0${d}`]]).sort());
  now(at(5, 9));
  expect(plain(openApp().todos)).toEqual([['고정 끝냄', true], ['고정 못 함', false], ['매일 단어', true], ['매일 수학', false], ['목록의 일', false], ['한 번 못 함', false]].sort());
});

test('어제 그려 둔 위젯을 눌러도 오늘 것이 체크된다. 오늘은 없는 할 일이면 아무것도 바꾸지 않는다', async () => {
  now(at(3, 8));
  seed(lastNight());
  await toggleTodoInStorage('A0'); // 어제의 매일 단어
  const made = read('todos').find(t => t.templateId === 'ta' && t.createdDate === '2026-12-03');
  expect(made).toMatchObject({ text: '매일 단어', done: true });
  expect(read('todos').find(t => t.id === 'A0').done).toBe(false); // 어제 것은 어제의 못 한 일로 남는다
  expect(read('todoLog')).toMatchObject([{ id: made.id, date: '2026-12-03' }]);

  seed(lastNight());
  await toggleTodoInStorage('W0'); // 수요일 과제 — 목요일에는 없다
  await toggleTodoInStorage('n2'); // 어제 끝낸 한 번짜리
  await toggleTodoInStorage('new:tw');
  await toggleTodoInStorage('없는 번호');
  expect(read('todos')).toEqual(lastNight());
  expect(read('todoLog')).toEqual([]);

  // 위젯을 그린 뒤 앱이 하루를 넘겼다 — 앱이 만든 오늘 것을 찾는다
  seed(lastNight());
  openApp();
  await toggleTodoInStorage('new:ta');
  expect(read('todos').filter(t => t.templateId === 'ta')).toMatchObject([{ createdDate: '2026-12-03', done: true }]);
});

// 아이폰 위젯은 스스로 다시 셈하지 못한다 — 앱이 앞으로 이레치를 미리 적어 둔다(next). 맞는지는 「앱을 안 연 그날 아침에 새로 셈한 값」과 견준다
describe('아이폰 위젯에 미리 적어 두는 앞으로 이레', () => {
  const plan = (id, more) => ({ id, label: id, targetMin: 60, order: 1, ...more });
  const save = (ms, more = {}) => {
    now(ms);
    const day = currentTodoDay({ todoDayStartHour: 4 }, ms);
    seed(lastNight(), day, { streak: 13, lastStudyDate: '2026-12-02', ...more });
    const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    mockStore['@yeolgong/weeklySchedule'] = JSON.stringify({
      enabled: true,
      ...Object.fromEntries(days.map((k) => [k, { plans: [plan(`매주 ${k}`), plan(`${k}마다`, { order: 0, targetMin: 30 })] }])),
      thu: { plans: [plan('이번 주만', { onlyWeek: '2026-11-29' }), plan('다음 주만', { onlyWeek: '2026-12-06' }), plan('다음 주는 쉼', { skipWeeks: ['2026-12-06'] })] },
      mon: { plans: [] },
    });
    mockStore['@yeolgong/sessions'] = JSON.stringify([
      { id: 's1', date: '2026-12-02', durationSec: 3000, planId: '매주 wed' }, { id: 's2', date: '2026-12-03', durationSec: 1500, planId: '이번 주만' }, { id: 's3', date: '2026-12-01', durationSec: 7200 },
    ].filter((s) => s.date <= todoDayOf(ms))); // 그때까지 한 공부만 — 새벽 1시 반이면 자정 뒤에 한 것도 있다
  };
  test.each([
    ['수요일 밤', at(2, 21)], ['목요일 새벽 1시 반 — 할 일은 아직 어제', at(3, 1, 30)], ['목요일 낮', at(3, 13)], ['토요일 밤 — 내일부터 새 주', at(5, 23)], ['일요일 아침 — 새 주의 첫날', at(6, 9)],
  ])('%s에 적은 것이 그날그날 아침의 값과 같다', async (_, ms) => {
    save(ms);
    const { next, todoDay } = await getWidgetData({ ahead: 7 });
    const first = new Date(`${todoDay}T12:00:00`).getTime();
    for (const [i, { day, ...values }] of next.entries()) {
      now(first + (i + 1) * 86400000 - 4 * 3600000); // 그날 아침 8시, 앱은 열지 않았다
      const fresh = await getWidgetData();
      expect(fresh.date).toBe(day);
      expect(values).toEqual(Object.fromEntries(Object.keys(values).map((k) => [k, fresh[k]])));
    }
    expect(next).toHaveLength(new Date(ms).getHours() < 4 ? 8 : 7); // 새벽에는 「내일부터 이레」에 오늘이 더 있다
    expect(Object.keys(next[0]).sort()).toEqual(['day', 'planPct', 'plans', 'streak', 'todoDone', 'todoTotal', 'todos', 'weekAvgSec']);
  });

  test('목요일 아침에 보일 것 — 어제 끝낸 매일 할 일이 다시 있고, 이번 주 목요일의 계획이 있고, 금요일에는 연속이 끊긴다', async () => {
    save(at(2, 21));
    const { next } = await getWidgetData({ ahead: 7 });
    expect(next[0].day).toBe('2026-12-03');
    expect(next[0].plans.map((p) => [p.label, p.doneSec])).toEqual([['이번 주만', 0], ['다음 주는 쉼', 0]]);
    expect(next[0].todos.map((t) => [t.text, t.done])).toContainEqual(['매일 수학', false]);
    expect(next[0]).toMatchObject({ planPct: 0, streak: 13, todoDone: 0 });
    expect(next[1].streak).toBe(0);
    expect(next[5]).toMatchObject({ day: '2026-12-08', weekAvgSec: 0 });
    expect(next[6].day).toBe('2026-12-09');
    expect(next[4]).toMatchObject({ day: '2026-12-07', plans: [], planPct: -1 }); // 계획이 없는 월요일
  });

  test('아이폰만 적는다 — 안드로이드 위젯은 그때그때 셈한다', async () => {
    save(at(2, 21));
    expect(await getWidgetData()).not.toHaveProperty('next');
  });
});

test('마지막으로 넘긴 날을 모르면 저장된 그대로 그리고 그대로 체크한다', async () => {
  now(at(3, 8));
  seed([{ id: 'n1', text: '한 번 못 함', scope: 'today', done: false }], '');
  expect(await shown()).toEqual([['한 번 못 함', false]]);
  await tap('한 번 못 함');
  expect(read('todos')[0]).toMatchObject({ id: 'n1', done: true });
});
