// 계획 진행도 — 실제 플래너 화면을 그려 사람이 누르는 순서대로 눌러 보고, 화면에 적힌 숫자를 읽는다.
// 대역은 작은 React · RN 부품 이름 · 앱 상태뿐이다. 진행도를 세는 함수는 useAppState의 실제 코드를 AST로 꺼내 쓴다.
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
jest.mock('react-native', () => new Proxy({
  Platform: { OS: 'android' },
  Dimensions: { get: () => ({ width: 400, height: 800 }) },
  useWindowDimensions: () => ({ width: 400, height: 800 }),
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
jest.mock('../../ScheduleEditorScreen', () => 'ScheduleEditorScreen');
const mockApp = { current: null };
jest.mock('../../../hooks/useAppState', () => ({ useApp: () => mockApp.current }));

const React = require('react');
const format = require('../../../utils/format');
const planner = require('../helpers');
const { calcWeekPlanRate } = require('../../stats/helpers');
const PlannerScreen = require('../../PlannerScreen').default;

const hookSource = fs.readFileSync(path.join(__dirname, '../../../hooks/useAppState.js'), 'utf8');
const provider = parser.parse(hookSource, { sourceType: 'module', plugins: ['jsx'] }).program.body
  .find(n => n.declaration?.id?.name === 'AppProvider').declaration.body.body.flatMap(n => n.declarations || []);
const fromHook = (name, vars) => {
  const { init } = provider.find(d => d.id.name === name);
  const fn = init.type === 'CallExpression' ? init.arguments[0] : init;
  return new Function(...Object.keys(vars), `return (${hookSource.slice(fn.start, fn.end)});`)(...Object.values(vars));
};

// 앱 하나를 켠다. 저장된 시간표·기록에서 시작하고, 플래너 화면이 부르는 앱 함수는 실제 것이다
function open({ weeklySchedule, sessions = [], timers = [], tab = 'today' }) {
  mockR.slots.clear();
  mockAlerts.length = 0;
  const state = { weeklySchedule: { enabled: true, ...weeklySchedule }, sessions, timers };
  const started = [];
  const toasts = [];
  const refresh = () => {
    const vars = {
      ...format, ...planner, ...state,
      sessionsRef: { current: state.sessions },
      addTimer: t => started.push(t), showToastCustom: m => toasts.push(m),
      settings: {}, subjects: [{ id: 's1', name: '수학', color: '#111111' }, { id: 's2', name: '영어', color: '#222222' }],
      ddays: [], getExamTodos: () => [],
      setWeeklySchedule: (next) => { state.weeklySchedule = typeof next === 'function' ? next(state.weeklySchedule) : next; mockR.dirty = true; },
    };
    for (const name of ['getDayKey', 'getTodaySchedule', 'getPlanCompletedSec', 'getTodayPlanRate', 'findTodayPlanIdForSubject', 'startFromPlan']) vars[name] = fromHook(name, vars);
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
  };
}
const did = (date, planId, min) => ({ date, planId, durationSec: min * 60 });
const plan = (id, extra) => ({ id, label: '수학', subjectId: 's1', targetMin: 60, start: '16:00', end: '17:00', ...extra });
const [LAST_MON, MON, WED] = ['2026-12-14', '2026-12-21', '2026-12-23'];
const at = date => jest.useFakeTimers({ now: new Date(`${date}T15:00:00`), doNotFake: ['nextTick', 'setImmediate'] });
afterEach(() => jest.useRealTimers());

describe('주간 플래너와 통계가 같은 달성률을 말한다', () => {
  const week = ['2026-12-20', MON, '2026-12-22', WED, '2026-12-24', '2026-12-25', '2026-12-26'];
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
