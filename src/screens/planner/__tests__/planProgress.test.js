// 계획 진행도 — 실제 플래너 화면을 그려 사람이 누르는 순서대로 눌러 보고, 화면에 적힌 숫자를 읽는다.
// 대역은 작은 React · RN 부품 이름 · 앱 상태뿐이다. 진행도를 세는 함수는 useAppState·FocusScreen의 실제 코드를 AST로 꺼내 쓴다.
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');

// 작은 React — 훅의 칸을 「나무에서의 자리」마다 둔다. 사라진 부품의 칸은 버린다
const mockR = { slots: new Map(), at: '', i: 0, dirty: false, effects: [] };
jest.mock('react', () => {
  const slot = () => {
    const key = `${mockR.at}#${mockR.i++}`;
    if (!mockR.slots.has(key)) mockR.slots.set(key, {});
    return mockR.slots.get(key);
  };
  const same = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const memo = (make, deps) => { const s = slot(); if (!same(s.deps, deps)) Object.assign(s, { v: make(), deps }); return s.v; };
  const react = {
    ...jest.requireActual('react'),
    useState: (init) => {
      const s = slot();
      if (!s.set) {
        s.v = typeof init === 'function' ? init() : init;
        s.set = (next) => {
          const v = typeof next === 'function' ? next(s.v) : next;
          if (!Object.is(v, s.v)) { s.v = v; mockR.dirty = true; }
        };
      }
      return [s.v, s.set];
    },
    useRef: (init) => { const s = slot(); s.ref = s.ref || { current: init }; return s.ref; },
    useMemo: memo,
    useCallback: (fn, deps) => memo(() => fn, deps),
    useEffect: (fn, deps) => { const s = slot(); if (!same(s.deps, deps)) { s.deps = deps; mockR.effects.push(fn); } },
  };
  return { __esModule: true, ...react, default: react };
});
const mockAlerts = [];
const mockWindow = { width: 400, height: 800, fontScale: 1 };
jest.mock('react-native', () => new Proxy({
  Platform: { OS: 'android' },
  Dimensions: { get: () => ({ width: 400, height: 800 }) },
  useWindowDimensions: () => mockWindow,
  StyleSheet: { create: s => s, hairlineWidth: 1 },
  Alert: { alert: (title, message, buttons) => { mockAlerts.push(buttons); } },
  Modal: ({ visible, children }) => (visible ? children : null),
}, { get: (rn, name) => (name in rn ? rn[name] : name) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => {} } }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: () => {} }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('../../../components/RunningTimersBar', () => 'RunningTimersBar');
jest.mock('../../../components/TimeField', () => 'TimeField');
jest.mock('../../../components/KeyboardRoom', () => 'KeyboardRoom');
jest.mock('../../ScheduleEditorScreen', () => 'ScheduleEditorScreen');
const mockApp = { current: null };
jest.mock('../../../hooks/useAppState', () => ({ useApp: () => mockApp.current }));

const React = require('react');
const format = require('../../../utils/format');
const planner = require('../helpers');
const { I, setLanguage } = require('../../../i18n/runtime');
const { tablesFor } = require('../../../i18n/tables');
const { calcWeekPlanRate } = require('../../stats/helpers');
const PlannerScreen = require('../../PlannerScreen').default;

// 앱 파일에서 이름으로 선언 하나를 찾아 그 값(함수나 식)을 주어진 이름들로 계산한다
const declared = (node, name) => {
  if (!node || typeof node !== 'object') return null;
  if (node.type === 'VariableDeclarator' && node.id.name === name) return node.init;
  for (const child of Object.values(node)) { const init = declared(child, name); if (init) return init; }
  return null;
};
const from = (file) => {
  const source = fs.readFileSync(path.join(__dirname, '../../..', file), 'utf8');
  const { program } = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] });
  const code = {};
  return (name, vars) => {
    if (!code[name]) {
      const init = declared(program, name);
      const { start, end } = init.callee?.name === 'useCallback' ? init.arguments[0] : init;
      code[name] = source.slice(start, end);
    }
    return new Function(...Object.keys(vars), `return (${code[name]});`)(...Object.values(vars));
  };
};
const fromHook = from('hooks/useAppState.js');
const fromFocus = from('screens/FocusScreen.js');
const fromEditor = from('screens/ScheduleEditorScreen.js');

// 앱 하나를 켠다. 저장된 시간표·기록에서 시작하고, 플래너 화면이 부르는 앱 함수는 실제 것이다
const SUBJECTS = [{ id: 's1', name: '수학', color: '#111111' }, { id: 's2', name: '영어', color: '#222222' }];
function open({ weeklySchedule, sessions = [], timers = [], tab = 'today', subjects = SUBJECTS }) {
  mockR.slots.clear();
  mockAlerts.length = 0;
  const state = { weeklySchedule: { enabled: true, ...weeklySchedule }, sessions, timers };
  const started = [];
  const toasts = [];
  const refresh = () => {
    const vars = {
      ...format, ...planner, ...state,
      sessionsRef: { current: state.sessions }, weeklyScheduleRef: { current: state.weeklySchedule },
      addTimer: t => started.push(t), showToastCustom: m => toasts.push(m),
      settings: {}, subjects,
      ddays: [], getExamTodos: () => [],
      // 저장했다가 다시 읽은 모양으로 둔다
      setWeeklySchedule: (next) => { state.weeklySchedule = JSON.parse(JSON.stringify(typeof next === 'function' ? next(state.weeklySchedule) : next)); mockR.dirty = true; },
    };
    for (const name of ['getDayKey', 'getTodaySchedule', 'getPlanCompletedSec', 'getTodayPlanRate', 'findTodayPlanIdForSubject', 'startFromPlan',
      'PLAN_ACHIEVED_RATIO', 'planResultExtras']) vars[name] = fromHook(name, vars);
    mockApp.current = vars;
  };

  let tree;
  const seen = new Set();
  const draw = (el, at) => {
    if (el == null || typeof el === 'boolean') return [];
    if (Array.isArray(el)) return el.flatMap((c, i) => draw(c, `${at}/${c?.key ?? i}`));
    if (typeof el !== 'object') return [String(el)];
    const { type, props } = el;
    if (typeof type === 'function') {
      const me = `${at}<${type.name}>`;
      seen.add(me);
      Object.assign(mockR, { at: me, i: 0 });
      return [{ type: type.name, props, children: draw(type(props), me) }];
    }
    return [{ type: String(type), props, children: draw(props.children, at) }];
  };
  const render = () => {
    let turns = 0;
    do {
      if (++turns > 20) throw new Error('다시 그리기가 끝나지 않음');
      mockR.dirty = false;
      refresh();
      seen.clear();
      tree = draw(React.createElement(PlannerScreen, { navigation: { navigate: () => {}, setParams: () => {} }, route: { params: { tab } } }), '');
      for (const key of mockR.slots.keys()) if (!seen.has(key.slice(0, key.lastIndexOf('#')))) mockR.slots.delete(key);
      mockR.effects.splice(0).forEach(fn => fn());
    } while (mockR.dirty);
  };
  render();

  const all = (nodes = tree) => nodes.flatMap(n => (typeof n === 'string' ? [] : [n, ...all(n.children)]));
  const text = n => (typeof n === 'string' ? n : n.children.map(text).join(''));
  const act = (fn) => { fn(); render(); };
  const one = (list, what) => { if (!list.length) throw new Error(`화면에 없음: ${what}`); return list[0]; };
  // 그 글자가 든 누를 수 있는 것 가운데 가장 안쪽 것
  const button = label => one(all().filter(n => n.props?.onPress && text(n).includes(label)).sort((a, b) => text(a).length - text(b).length), label);
  const icon = name => one(all().filter(n => n.props?.onPress && n.children.some(c => c.props?.name === name)), name);
  return {
    app: () => mockApp.current, schedule: () => state.weeklySchedule, started, toasts,
    find: type => one(all().filter(n => n.type === type), type),
    all, text: (n = null) => (n ? text(n) : tree.map(text).join('')),
    tap: label => act(() => button(label).props.onPress({ stopPropagation: () => {} })),
    tapIcon: name => act(() => icon(name).props.onPress()),
    set: (label, value) => act(() => one(all().filter(n => n.props?.label === label && n.props.onChange), label).props.onChange(value)),
    answer: label => act(() => mockAlerts.pop().find(b => b.text === label).onPress()),
    pick: (type, prop, ...args) => act(() => one(all().filter(n => n.type === type), type).props[prop](...args)),
    study: (planId, min, date = format.getToday()) => act(() => { state.sessions = [...state.sessions, { date, planId, durationSec: min * 60 }]; }),
    timers: next => act(() => { state.timers = next; }),
    // 앱을 켜 둔 채 그날이 됐다 — 화면의 1분 시계가 한 번 돈다
    sleepUntil: date => act(() => { jest.setSystemTime(new Date(`${date}T15:00:00`)); jest.advanceTimersByTime(60000); }),
  };
}
const did = (date, planId, min) => ({ date, planId, durationSec: min * 60 });
const plan = (id, extra) => ({ id, label: '수학', subjectId: 's1', targetMin: 60, start: '16:00', end: '17:00', ...extra });
const [LAST_MON, MON, WED] = ['2026-12-14', '2026-12-21', '2026-12-23'];
const week = ['2026-12-20', MON, '2026-12-22', WED, '2026-12-24', '2026-12-25', '2026-12-26'];
const at = date => jest.useFakeTimers({ now: new Date(`${date}T15:00:00`), doNotFake: ['nextTick', 'setImmediate'] });
afterEach(() => jest.useRealTimers());

describe('주간 플래너와 통계가 같은 달성률을 말한다', () => {
  const weekly = (...sessions) => {
    at(WED);
    const eng = plan('p2', { label: '영어', subjectId: 's2', targetMin: 30, start: '18:00', end: '18:30' });
    const s = open({ tab: 'weekly', weeklySchedule: { mon: { fixed: [], plans: [plan('p1', { targetMin: 30, end: '16:30' }), eng] } }, sessions });
    return { screen: s.text(), stats: calcWeekPlanRate(week, s.schedule(), s.app().sessions) };
  };

  test('수학 30분·영어 30분 계획에 수학만 60분 — 둘 다 50%', () => {
    const { screen, stats } = weekly(did(MON, 'p1', 60));
    expect(screen).toContain('실행 30m · 50%');
    expect(stats).toBe(50);
  });
  test('계획만큼 했으면 둘 다 100%, 덜 했으면 한 만큼', () => {
    expect(weekly(did(MON, 'p1', 30), did(MON, 'p2', 30))).toEqual({ screen: expect.stringContaining('실행 1h · 100%'), stats: 100 });
    expect(weekly(did(MON, 'p1', 10), did(MON, 'p2', 5))).toEqual({ screen: expect.stringContaining('실행 15m · 25%'), stats: 25 });
  });
});

describe('반복 계획을 「이번 주만」 고쳐도 이미 공부한 시간이 남는다', () => {
  // 월요일 수학 60분(16:00~17:00) 가운데 20분을 한 뒤, 이번 주만 17:10까지(70분)로 늘린다
  const monday = (extra) => {
    at(MON);
    return open({ weeklySchedule: { mon: { fixed: [], plans: [plan('p1')] } }, sessions: [did(MON, 'p1', 20)], ...extra });
  };
  const editThisWeek = (s, change = () => s.set('종료 시간', '17:10')) => {
    s.tap('수학');
    s.tap('수정');
    change();
    s.tap('수정');
    s.answer('이번 주만');
    return s.schedule().mon.plans.find(p => p.onlyWeek);
  };

  test('오늘 화면과 상세는 20/70분이고, 시작하면 남은 50분만 돈다', () => {
    const s = monday();
    const copy = editThisWeek(s);
    expect(s.text()).toContain('20분 / 70분 · 남은 50분');
    s.tap('수학');
    expect(s.text(s.find('PlanActionSheet'))).toContain('완료 20분 / 70분29%');
    s.tap('지금 시작');
    expect(s.started).toEqual([expect.objectContaining({ planId: copy.id, totalSec: 50 * 60 })]);
  });
  test('남은 50분을 채우면 다 한 것이다 — 결과 창·달성률·할 일 연결', () => {
    const s = monday();
    const copy = editThisWeek(s);
    expect(s.app().planResultExtras({ planId: copy.id, label: '수학' }, 50 * 60)).toEqual({ label: '수학', planAchieved: true });
    expect(s.app().findTodayPlanIdForSubject('s1', '수학')).toBe(copy.id);
    s.study(copy.id, 50);
    expect(s.app().getTodayPlanRate()).toBe(100);
    expect(s.app().findTodayPlanIdForSubject('s1', '수학')).toBeNull();
    expect(s.text()).toContain('70분 완료');
  });
  test('주간 요약·격자 막대·통계도 같은 값', () => {
    const s = monday({ tab: 'weekly' });
    editThisWeek(s);
    expect(s.text()).toContain('실행 20m · 29%');
    const block = s.all().find(n => n.props?.onPress && s.text(n) === '16:00~17:10수학');
    expect(s.all([block]).some(n => n.props?.style?.width === '29%')).toBe(true);
    expect(calcWeekPlanRate(week, s.schedule(), s.app().sessions)).toBe(29);
  });
  test('고치기 전에 시작한 타이머도 이 계획에서 돈다 (플래너·집중 탭 카드)', () => {
    const s = monday({ timers: [{ id: 't1', planId: 'p1', status: 'running', elapsedSec: 600 }] });
    const copy = editThisWeek(s);
    expect(s.text()).toContain('30분 완료 · 70분 목표'); // 오늘 화면 머리
    expect(s.text()).toContain('실행 중수학');
    expect(s.text()).toContain('30분 / 70분 · 남은 40분');
    const card = name => fromFocus(name, { ...planner, app: s.app(), plans: [copy] });
    expect(card('getPlanStatus')(copy)).toMatchObject({ type: 'running', currentSec: 1800, targetSec: 4200 });
    expect(card('totalDoneSec')).toBe(1800);
  });
  test('시간을 빼서 「시간 미배치」로 내려가도 이어받는다', () => {
    const s = monday({ timers: [{ id: 't1', planId: 'p1', status: 'paused', elapsedSec: 600 }] });
    expect(editThisWeek(s, () => s.tap('특정 시간에 배치'))).toMatchObject({ start: null, targetMin: 60 });
    expect(s.text()).toContain('시간 미배치수학50%30분 / 60분 · 남은 30분');
  });
  test('다른 과목으로 바꾸면 0분부터 — 수학 20분이 영어의 진행으로 보이지 않는다', () => {
    const s = monday();
    expect(editThisWeek(s, () => s.tap('영어'))).toMatchObject({ label: '영어', subjectId: 's2', targetMin: 60 });
    expect(s.text()).toContain('0분 / 60분 · 남은 60분');
  });
  test('한 번 고친 계획을 다시 고쳐도 — 시간만 바꾸면 그대로, 과목을 바꾸면 0분부터', () => {
    const s = monday();
    editThisWeek(s);
    const again = (change) => { s.tap('16:0017:'); s.tap('수정'); change(); s.tap('수정'); };
    again(() => s.set('종료 시간', '17:20'));
    expect(s.text()).toContain('20분 / 80분 · 남은 60분');
    again(() => s.tap('영어'));
    expect(s.text()).toContain('0분 / 80분 · 남은 80분');
    expect(s.schedule().mon.plans).toHaveLength(2);
  });
  test('고친 계획을 다음 주 같은 요일로 미뤄도 그날 원래 계획의 공부를 두 번 세지 않는다', () => {
    const s = monday();
    editThisWeek(s);
    s.tap('수학');
    s.tap('다른 날로');
    s.tap('다음 주');
    const next = '2026-12-28';
    expect(planner.planTotals([next], s.schedule(), [did(next, 'p1', 30)])).toEqual({ targetSec: (60 + 70) * 60, doneSec: 30 * 60, pct: 23 });
  });
  test('그 요일을 다른 요일로 복사한 것은 새 계획이다 — 자정을 넘긴 월요일 타이머가 화요일 계획에 붙지 않는다', () => {
    const s = monday();
    editThisWeek(s);
    fromEditor('handleCopy', {
      ...format, ...planner, app: s.app(), selectedDay: 'mon', copyDays: { tue: true }, shownDay: day => day,
      emptyDay: fromEditor('emptyDay', {}), setCopyDays: () => {}, setShowCopy: () => {},
    })();
    at('2026-12-22');
    const tue = open({ weeklySchedule: s.schedule(), timers: [{ id: 't1', planId: 'p1', status: 'running', elapsedSec: 600 }] });
    expect(tue.text()).toContain('0분 / 70분 · 남은 70분');
  });
  test('휴무 표가 깨져 있어도(손상된 백업) 「이번 주만」 고치기·지우기와 다른 날로 미루기가 된다', () => {
    [5, {}, '2026-12-13'].forEach((skipWeeks) => {
      const start = () => monday({ weeklySchedule: { mon: { fixed: [], plans: [plan('p1', { skipWeeks })] } } });
      const skips = s => s.schedule().mon.plans.filter(p => p.id === 'p1').map(p => p.skipWeeks);
      const edited = start();
      editThisWeek(edited);
      expect(skips(edited)).toEqual([[week[0]]]);
      const removed = start();
      ['수학', '수정', '삭제'].forEach(removed.tap);
      removed.answer('이번 주만 삭제');
      expect(skips(removed)).toEqual([[week[0]]]);
      const later = start();
      ['수학', '다른 날로', '다음 주'].forEach(later.tap);
      expect(skips(later)).toEqual([[week[0]]]);
    });
  });
  test('전에 고쳐 둔 계획(원래 계획을 적지 않은 것)은 전처럼 보인다', () => {
    const once = plan('x', { end: '17:10', targetMin: 70, onlyWeek: week[0] });
    const s = monday({
      weeklySchedule: { mon: { fixed: [], plans: [plan('p1', { skipWeeks: [week[0]] }), once] } },
      sessions: [did(MON, 'p1', 20), did(MON, 'x', 35)],
    });
    expect(s.text()).toContain('35분 / 70분 · 남은 35분');
  });
});

describe('계획 상세는 누른 날의 공부 시간을 보여 준다', () => {
  const opened = () => open({
    tab: 'weekly', weeklySchedule: { mon: { fixed: [], plans: [plan('p1')] } },
    sessions: [did(LAST_MON, 'p1', 10), did(MON, 'p1', 40)],
  });
  const sheet = s => s.text(s.find('PlanActionSheet'));

  test('지난주로 넘겨 누르면 지난주 것 — 오늘 공부한 시간이 아니다', () => {
    at(MON);
    const s = opened();
    s.tapIcon('chevron-back');
    s.tap('수학');
    expect(sheet(s)).toContain('완료 10분 / 60분17%');
  });
  test('이번 주의 지난 요일을 눌러도 그날 것', () => {
    at(WED);
    const s = opened();
    s.tap('수학');
    expect(sheet(s)).toContain('완료 40분 / 60분67%');
  });
  test('오늘 것은 전과 같다', () => {
    at(MON);
    const s = opened();
    s.tap('수학');
    expect(sheet(s)).toContain('완료 40분 / 60분67%');
    expect(sheet(s)).toContain('지금 시작');
  });
  test('오늘 다 채웠어도 다음 주 것까지 「완료」로 보이지 않는다', () => {
    at(MON);
    const s = opened();
    s.study('p1', 20);
    s.tapIcon('chevron-forward');
    s.tap('수학');
    expect(sheet(s)).toContain('완료 0분 / 60분0%');
    expect(sheet(s)).toContain('오늘 일정만 실행 가능');
  });
});

describe('다른 주를 보다 오늘 화면으로 돌아와 고쳐도 오늘 것이 바뀐다', () => {
  // 주간 화면에서 넘겨 둔 주는 오늘 화면으로 돌아와도 남는다 — 창이 가리키는 날짜의 주에 적어야 한다.
  // 전에는 다음 주의 월요일이 바뀌고 오늘은 그대로였다 (주가 월요일부터인 나라에서도 같다)
  const cases = [0, 1].flatMap(first => [['다음 주', 'chevron-forward'], ['지난주', 'chevron-back']].map(([name, arrow]) => [name, first, arrow]));
  const backToToday = (first, arrow, day) => {
    at(MON);
    I.week0 = first;
    const s = open({ weeklySchedule: { mon: { fixed: [], plans: [], ...day } } });
    s.tap('주간');
    s.tapIcon(arrow);
    s.tap('오늘');
    return s;
  };
  const addDays = (date, n) => { const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() + n); return format.toDateStr(d); };
  afterEach(() => { I.week0 = 0; });

  test.each(cases)('%s를 보다 와서 「이번 주만」 고치기·지우기 (첫날 %i)', (_, first, arrow) => {
    const s = backToToday(first, arrow, { plans: [plan('p1'), plan('p2', { label: '영어', subjectId: 's2', start: '18:00', end: '18:30', targetMin: 30 })] });
    const thisWeek = planner.weekStartOf(MON);
    s.tap('수학');
    s.tap('수정');
    s.set('종료 시간', '17:10');
    s.tap('수정');
    s.answer('이번 주만');
    s.tap('영어');
    s.tap('수정');
    s.tap('삭제');
    s.answer('이번 주만 삭제');
    expect(s.schedule().mon.plans.map(p => [p.label, p.skipWeeks, p.onlyWeek])).toEqual([['수학', [thisWeek], undefined], ['영어', [thisWeek], undefined], ['수학', undefined, thisWeek]]);
    expect(s.text()).toContain('0분 / 70분 · 남은 70분');
    expect(s.text()).not.toContain('영어');
  });
  test.each(cases)('%s를 보다 와서 「직접 시간 설정하기」 (첫날 %i) — 지금부터로 열리고, 정한 시간이 오늘에 선다', (_, first, arrow) => {
    const s = backToToday(first, arrow, { plans: [plan('p1', { start: null, end: null })] });
    s.tap('배치');
    s.tap('직접 시간 설정하기');
    expect(s.all().filter(n => n.type === 'TimeField').map(n => n.props.value)).toEqual(['15:00', '16:00']);
    s.set('종료 시간', '16:20');
    s.tap('수정');
    expect(s.text()).not.toContain('시간 미배치');
    expect(s.text()).toContain('15:0016:20수학');
    // 그 자리를 다시 옮겨도 오늘 것이다
    s.tap('15:0016:');
    s.tap('시간 변경');
    s.tap('직접 시간 설정하기');
    s.set('종료 시간', '16:40');
    s.tap('수정');
    expect(s.text()).toContain('15:0016:40수학');
  });
  test.each(cases)('%s를 보다 와서 고르는 빈 시간은 오늘의 빈 시간이다 (첫날 %i)', (_, first, arrow) => {
    const thisWeek = (() => { I.week0 = first; return planner.weekStartOf(MON); })();
    const once = (id, week, start, end) => ({ id, type: 'etc', label: '약속', start, end, onlyWeek: week });
    const s = backToToday(first, arrow, {
      plans: [plan('p1', { start: null, end: null })],
      fixed: [once('f0', addDays(thisWeek, -7), '20:00', '21:00'), once('f1', thisWeek, '16:00', '17:00'), once('f2', addDays(thisWeek, 7), '18:00', '19:00')],
    });
    s.tap('배치');
    expect(s.text(s.find('QuickAssignSheet')).match(/빈 시간 [\d시간분 ]+/g)).toEqual(['빈 시간 1시간  ', '빈 시간 7시간  ']);
  });
  test('다음 주 칸에서 연 창은 전처럼 다음 주에 적는다', () => {
    at(MON);
    const s = open({ tab: 'weekly', weeklySchedule: { mon: { fixed: [], plans: [plan('p1')] } } });
    s.tapIcon('chevron-forward');
    s.tap('수학');
    s.tap('수정');
    s.set('종료 시간', '17:10');
    s.tap('수정');
    s.answer('이번 주만');
    expect(s.schedule().mon.plans.map(p => [p.skipWeeks, p.onlyWeek])).toEqual([[['2026-12-27'], undefined], [undefined, '2026-12-27']]);
  });
});

// 「Tiếng Anh」과 「Tiếng Hàn」이 둘 다 「Tiếng…」으로 보였다 (2026-12-29)
describe('주간의 좁은 칸에서는 앞말이 같은 두 과목의 뒷말이 보이고, 낭독기에는 온전한 이름을 준다', () => {
  afterEach(() => { setLanguage('ko'); Object.assign(mockWindow, { width: 400, fontScale: 1 }); });
  const blocks = (width, fontScale, time = { end: '16:40' }) => {
    at(WED);
    Object.assign(mockWindow, { width, fontScale });
    setLanguage('vi', tablesFor('vi'));
    const day = (id, label) => ({ fixed: [], plans: [plan(id, { label, ...time })] });
    const s = open({ tab: 'weekly', weeklySchedule: { mon: day('p1', 'Tiếng Hàn'), thu: day('p2', 'Tiếng Anh') }, subjects: [{ id: 's1', name: 'Tiếng Hàn' }, { id: 's2', name: 'Tiếng Anh' }] });
    return s.all().filter(n => /^Tiếng/.test(n.props.accessibilityLabel)).map(n => [n.props.accessibilityLabel, s.text(n)]);
  };
  const FULL = [['Tiếng Hàn', 'Tiếng Hàn'], ['Tiếng Anh', 'Tiếng Anh']], TAIL = [['Tiếng Hàn', 'Hàn'], ['Tiếng Anh', 'Anh']];

  test('폰 — 40분 칸은 한 줄이라 뒷말만, 한 시간 칸은 두 줄이라 온전히', () => {
    expect(blocks(360, 1)).toEqual(TAIL);
    expect(blocks(360, 1, { end: '17:00' })).toEqual(FULL);
  });
  test('시간을 안 정한 계획의 줄도 — 지난 요일과 남은 요일 모두', () => {
    const later = { start: undefined, end: undefined };
    expect(blocks(360, 1, later)).toEqual(TAIL);
    expect(blocks(600, 1, later)).toEqual(FULL);
    expect(blocks(600, 1.3, later)).toEqual(TAIL);
  });
  test('태블릿 — 다 들어가면 온전히, 폰의 글자를 키워 안 들어가면 뒷말만', () => {
    expect(blocks(600, 1)).toEqual(FULL);
    expect(blocks(600, 1.3)).toEqual(TAIL);
  });
});

describe('임시로 배치하는 창에서 지울 때도 「이번 주만」과 「매주」를 묻는다', () => {
  // 묻지 않고 매주 계획을 통째로 지웠다 — 이번 주에만 시간을 정하던 창이라 그럴 줄 알 수 없다 (2026-12-30)
  const unplaced = () => { at(MON); return open({ weeklySchedule: { mon: { fixed: [], plans: [plan('p1', { start: null, end: null })] } } }); };

  test('시간을 정하기 전에 — 이번 주만 지우면 다음 주에는 그대로 있다', () => {
    const s = unplaced();
    ['배치', '직접 시간 설정하기', '삭제'].forEach(l => s.tap(l));
    s.answer('이번 주만 삭제');
    expect(s.schedule().mon.plans).toMatchObject([{ id: 'p1', skipWeeks: [week[0]] }]);
    expect(s.text()).not.toContain('수학');
    s.sleepUntil('2026-12-28');
    expect(s.text()).toContain('시간 미배치수학');
  });
  test('배치해 둔 것을 — 이번 주만 지우면 그 자리도 비고, 매주를 고르면 계획이 없어진다', () => {
    const place = () => {
      const s = unplaced();
      ['배치', '직접 시간 설정하기', '수정'].forEach(l => s.tap(l));
      expect(s.text()).toContain('15:0016:00수학');
      ['15:0016:', '시간 변경', '직접 시간 설정하기', '삭제'].forEach(l => s.tap(l));
      return s;
    };
    const once = place();
    once.answer('이번 주만 삭제');
    expect(once.text()).not.toContain('수학');
    expect(once.schedule().mon.plans).toHaveLength(1);
    const all = place();
    all.answer('매주 삭제');
    expect(all.schedule().mon.plans).toEqual([]);
  });
  test('이번 주에만 있는 계획은 전처럼 한 번만 묻는다', () => {
    at(MON);
    const s = open({ weeklySchedule: { mon: { fixed: [], plans: [plan('p1', { start: null, end: null, onlyWeek: week[0] })] } } });
    ['배치', '직접 시간 설정하기', '삭제'].forEach(l => s.tap(l));
    s.answer('삭제');
    expect(s.schedule().mon.plans).toEqual([]);
  });
});

describe('토요일과 일요일 사이', () => {
  const [SAT, SUN] = ['2026-12-26', '2026-12-27'];
  const sleep = (extra) => ({ id: 'z', type: 'sleep', label: '취침', start: '23:00', end: '07:00', ...extra });

  test.each([['이번 주만 휴무', s => s.schedule().sat.fixed[0].skipWeeks], ['수정', (s) => {
    s.set('종료 시간', '17:30'); s.tap('수정'); s.answer('이번 주만'); return [s.schedule().sat.fixed.find(f => f.onlyWeek).onlyWeek];
  }]])('토요일 밤에 연 창의 「%s」을 자정 넘어 눌러도 그 토요일이다', (label, weekOf) => {
    at(SAT);
    const s = open({ weeklySchedule: { sat: { plans: [], fixed: [{ id: 'f1', type: 'etc', label: '학원', start: '16:00', end: '17:00' }] } } });
    s.tap('학원');
    jest.setSystemTime(new Date(`${SUN}T00:10:00`));
    s.answer(label);
    expect(weekOf(s)).toEqual([week[0]]);
  });
  test('일요일 새벽으로 넘어온 토요일 밤 일정은 지난주의 것으로 본다 — 격자와 빈 시간', () => {
    const sunday = (fixed) => {
      at(SUN);
      const s = open({ tab: 'weekly', weeklySchedule: { sun: { fixed: [], plans: [plan('p1', { start: null, end: null })] }, sat: { plans: [], fixed } } });
      const carried = [s.text().includes('↪~07:00'), s.text().includes('↪~09:00')];
      s.tap('오늘');
      s.tap('배치');
      return [...carried, s.find('QuickAssignSheet').props.freeSlots.map(x => x.start)[0]];
    };
    expect(sunday([sleep()])).toEqual([true, false, '07:00']);
    // 지난 토요일만 쉬었으면 일요일 새벽은 비어 있고, 지난 토요일만 9시까지로 고쳤으면 9시까지다. 전에는 거꾸로였다
    expect(sunday([sleep({ skipWeeks: [week[0]] })])).toEqual([false, false, '06:00']);
    expect(sunday([sleep({ skipWeeks: [week[0]] }), sleep({ id: 'y', end: '09:00', onlyWeek: week[0] })])).toEqual([false, true, '09:00']);
    // 이번 토요일(1월 2일)만 쉬는 것은 오늘 새벽과 상관이 없다
    expect(sunday([sleep({ skipWeeks: [SUN] })])).toEqual([true, false, '07:00']);
  });
});

test('매주 계획을 다음 주 같은 요일로 미루면, 그날의 원래 계획과 겹치지 않게 옆 시간에 선다', () => {
  at(MON);
  const s = open({ weeklySchedule: { mon: { fixed: [], plans: [plan('p1')] } } });
  ['수학', '다른 날로', '다음 주'].forEach(l => s.tap(l));
  const [origin, moved] = s.schedule().mon.plans;
  expect([origin.start, origin.skipWeeks, moved.onlyWeek]).toEqual(['16:00', [week[0]], '2026-12-27']);
  expect([moved.start, moved.end]).toEqual(['15:00', '16:00']);
  expect(s.toasts.pop()).toBe('12월 28일로 미뤘어요 15:00로 조정');
  // 이번 주의 다른 요일로 미루면 전처럼 같은 시간이다
  const t = open({ weeklySchedule: { mon: { fixed: [], plans: [plan('p1')] } } });
  ['수학', '다른 날로', '내일'].forEach(l => t.tap(l));
  expect(t.schedule().tue.plans).toMatchObject([{ start: '16:00', end: '17:00', onlyWeek: week[0] }]);
});

test.each(['2026-12-31', '2027-01-29', '2027-01-31'])('%s에 연 디데이 달력도 한 달씩 넘어간다 — 2월을 건너뛰지 않는다', (day) => {
  at(day);
  const s = open({ tab: 'monthly', weeklySchedule: {} });
  s.tap('추가');
  const months = [];
  for (let i = 0; i < 4; i++) { months.push(s.text().match(/◀(\d{4}\.\d{2})▶/)[1]); s.tap('▶'); }
  const first = day.startsWith('2026') ? ['2026.12'] : [];
  expect(months).toEqual([...first, '2027.01', '2027.02', '2027.03', '2027.04'].slice(0, 4));
});

describe('앱을 켜 둔 채 날이 바뀌면 플래너도 새 날짜로 그린다', () => {
  test('딱 한 주 뒤 같은 요일에 깨어나도 「이번 주만」 일정은 그 주의 것이다', () => {
    at(MON);
    const once = (id, label, onlyWeek) => ({ id, type: 'etc', label, start: '17:00', end: '18:00', onlyWeek });
    const s = open({ weeklySchedule: { mon: { plans: [], fixed: [once('f1', '치과', week[0]), once('f2', '보충 수업', '2026-12-27')] } } });
    expect(s.text()).toContain('치과');
    s.sleepUntil('2026-12-28');
    expect(s.text()).not.toContain('치과');
    expect(s.text()).toContain('보충 수업');
  });
  test('달이 바뀌면 월간 화면의 제목도 격자와 같은 달이다', () => {
    at('2026-12-31');
    const s = open({ tab: 'monthly', weeklySchedule: {} });
    expect(s.text()).toContain('2026년 12월');
    s.sleepUntil('2027-01-01');
    expect(s.text()).toContain('2027년 1월');
    expect(s.text()).not.toContain('2026년 12월');
  });
});
