// 요일별 반복 편집 화면 — 실제 화면을 그려 사람이 누르는 순서대로 누른다 (2026-12-29)
// 한 주의 첫날이 바뀐 사람(말이나 폰의 지역을 바꾼 사람)의 「이번 주만」을 본다. 대역은 작은 React · RN 부품 이름 · 앱 상태뿐이다
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');

// 부품이 하나뿐인 화면이라 훅의 칸은 부른 차례로 둔다
const mockR = { slots: [], i: 0 };
jest.mock('react', () => {
  const slot = () => { const n = mockR.i++; mockR.slots[n] = mockR.slots[n] || {}; return mockR.slots[n]; };
  const memo = (make, deps) => { const s = slot(); if (!s.deps || s.deps.some((v, i) => !Object.is(v, deps[i]))) Object.assign(s, { v: make(), deps }); return s.v; };
  const react = {
    ...jest.requireActual('react'),
    useState: (init) => {
      const s = slot();
      if (!s.set) { s.v = typeof init === 'function' ? init() : init; s.set = (next) => { s.v = typeof next === 'function' ? next(s.v) : next; }; }
      return [s.v, s.set];
    },
    useRef: (init) => { const s = slot(); s.ref = s.ref || { current: init }; return s.ref; },
    useMemo: memo, useCallback: (fn, deps) => memo(() => fn, deps), useEffect: () => { slot(); },
  };
  return { __esModule: true, ...react, default: react };
});
const mockAlerts = [];
jest.mock('react-native', () => new Proxy({
  Platform: { OS: 'android' }, Dimensions: { get: () => ({ width: 400, height: 800 }) }, useWindowDimensions: () => ({ width: 400, height: 800 }),
  StyleSheet: { create: s => s, hairlineWidth: 1 }, Alert: { alert: (title, message) => { mockAlerts.push(message); } },
  Modal: ({ visible, children }) => (visible ? children : null),
}, { get: (rn, name) => (name in rn ? rn[name] : name) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('../../../components/TimeField', () => 'TimeField');
jest.mock('../../../components/KeyboardRoom', () => 'KeyboardRoom');
const mockApp = { current: null };
jest.mock('../../../hooks/useAppState', () => ({ useApp: () => mockApp.current }));

const React = require('react');
const { setLanguage } = require('../../../i18n/runtime');
const planner = require('../helpers');
const { DAY_KEYS, weekStartOf, isPlanInWeek } = planner;
const { toDateStr } = require('../../../utils/format');
const ScheduleEditorScreen = require('../../ScheduleEditorScreen').default;

const LABEL = { sun: '일', mon: '월', tue: '화', wed: '수', thu: '목', fri: '금', sat: '토' };
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return toDateStr(d); };
const plan = (id, label, extra) => ({ id, label, icon: 'book-outline', color: '#111111', subjectId: null, targetMin: 30, start: null, end: null, ...extra });
const event = (id, label, extra) => ({ id, label, type: 'custom', icon: 'calendar-outline', start: '09:00', end: '10:00', ...extra });
// 12/29는 화요일 — 화면은 오늘 요일로 열린다
beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-29T12:00:00'), doNotFake: ['nextTick', 'setImmediate'] }));
afterEach(() => { jest.useRealTimers(); setLanguage('ko'); });

// first: 한 주의 첫날(0 일요일 · 1 월요일). nameLang: 말을 바꿔 본 사람에게만 있다
const open = ({ tue, nameLang, first = 0 }) => {
  setLanguage(first ? 'en' : 'ko', {}, first);
  mockR.slots.length = 0; mockAlerts.length = 0;
  const state = { ws: { enabled: true, tue } };
  let tree;
  const draw = (el) => {
    if (el == null || typeof el === 'boolean') return [];
    if (Array.isArray(el)) return el.flatMap(draw);
    if (typeof el !== 'object') return [String(el)];
    return typeof el.type === 'function' ? draw(el.type(el.props)) : [{ type: String(el.type), props: el.props, children: draw(el.props.children) }];
  };
  const render = () => {
    mockApp.current = {
      settings: { nameLang }, subjects: [], weeklySchedule: state.ws, showToastCustom: () => {},
      setWeeklySchedule: (next) => { state.ws = typeof next === 'function' ? next(state.ws) : next; },
    };
    mockR.i = 0;
    tree = draw(ScheduleEditorScreen({ visible: true, onClose: () => {} }));
  };
  render();
  const all = (nodes = tree) => nodes.flatMap(n => (typeof n === 'string' ? [] : [n, ...all(n.children)]));
  const text = n => (typeof n === 'string' ? n : n.children.map(text).join(''));
  return {
    ws: () => state.ws, put: (days) => { state.ws = { ...state.ws, ...days }; render(); }, text: () => tree.map(text).join(' '),
    // 글자가 똑같은 단추 — 겹치면 나중에 그린 것(위에 뜬 창의 것)
    tap: (label, nth = -1) => { const hit = all().filter(n => n.props.onPress && text(n) === label).at(nth); if (!hit) throw new Error(`화면에 없음: ${label}`); hit.props.onPress(); render(); },
    order: (...labels) => labels.map(l => [tree.map(text).join(' ').indexOf(l), l]).sort((a, b) => a[0] - b[0]).map(x => x[1]),
  };
};
const LAST = '2026-12-20', THIS = '2026-12-27'; // 일요일부터 센 지난주와 이번 주
const mixed = () => ({
  fixed: [event('f0', '지난 병원', { onlyWeek: LAST }), event('f1', '학원'), event('f2', '이번 병원', { onlyWeek: THIS, start: '11:00', end: '12:00' })],
  plans: [plan('p1', '국어', { order: 0 }), plan('p0', '지난 모의고사', { order: 1, onlyWeek: LAST, targetMin: 45 }), plan('p2', '수학', { order: 2 }), plan('p3', '영어', { order: 3, onlyWeek: THIS })],
});

describe('더 남겨 둔 지난 「이번 주만」은 편집 화면에 나오지 않는다', () => {
  test('목록·합계·공부 가능 시간에 없고, 저장에는 남는다', () => {
    const tue = mixed(), s = open({ tue, nameLang: 'ko' });
    expect(s.text()).not.toContain('지난');
    ['학원', '이번 병원', '국어', '수학', '영어', '합계 1시간 30분', '공부 가능 시간: 22시간'].forEach(t => expect(s.text()).toContain(t));
    expect(s.ws().tue).toBe(tue);
  });
  test('순서를 한 번 누르면 보이는 것끼리 한 칸 바뀐다 — 안 보이는 것과 바뀌면 눌러도 그대로로 보인다', () => {
    const s = open({ tue: mixed(), nameLang: 'ko' });
    s.tap('▼', 0);
    expect(s.order('국어', '수학', '영어')).toEqual(['수학', '국어', '영어']);
    s.tap('▲', 2);
    expect(s.order('국어', '수학', '영어')).toEqual(['수학', '영어', '국어']);
    expect(s.ws().tue.plans.map(p => p.id).sort()).toEqual(['p0', 'p1', 'p2', 'p3']);
  });
  test('초기화와 학교급 바꾸기의 안내는 보이는 것만 센다', () => {
    const tue = mixed(), s = open({ tue, nameLang: 'ko' });
    s.tap('기본으로 초기화');
    expect(mockAlerts.pop()).toContain('고정 일정 2개와 반복 계획 3개가 모두 지워져요');
    // 설정 화면의 학교급 — 실제 함수를 꺼내 부른다
    const source = fs.readFileSync(path.join(__dirname, '../../SettingsScreen.js'), 'utf8');
    const find = (node) => { if (!node || typeof node !== 'object') return null; if (node.type === 'VariableDeclarator' && node.id.name === 'pickSchoolLevel') return node.init.arguments[0]; for (const c of Object.values(node)) { const hit = find(c); if (hit) return hit; } return null; };
    const { start, end } = find(parser.parse(source, { sourceType: 'module', plugins: ['jsx'] }).program);
    const pick = (ws) => {
      const vars = { ...planner, ...require('../../../utils/scheduleTemplate'), Alert: require('react-native').Alert, setShowSchoolPicker: () => {}, app: { settings: { schoolLevel: 'high', nameLang: 'ko' }, weeklySchedule: ws, updateSettings: () => {} } };
      new Function(...Object.keys(vars), `return (${source.slice(start, end)});`)(...Object.values(vars))({ id: 'middle', label: '중학생' });
      jest.advanceTimersByTime(1000);
      return mockAlerts.pop();
    };
    expect(pick({ enabled: true, tue })).toContain('고정 일정 2개와 반복 계획 3개가 모두 지워져요');
    expect(pick({ enabled: true, tue: { fixed: [], plans: [tue.plans[1]] } })).not.toContain('지워져요');
  });
  test('한국어로만 써 온 사람에게도 — 지난주 달성률을 지키려고 한 주 더 남겨 두었다', () => {
    const tue = mixed(), s = open({ tue });
    expect(s.text()).not.toContain('지난');
    expect(s.text()).toContain('합계 1시간 30분');
    expect(s.ws().tue).toBe(tue);
    s.tap('▼', 0);
    expect(s.order('국어', '수학', '영어')).toEqual(['수학', '국어', '영어']);
  });
});

describe('다른 요일에 복사해도 「이번 주만」과 「이번 주만 휴무」는 이번 주의 것이다', () => {
  const copyTo = (s, day) => { s.tap('다른 요일에 복사'); s.tap(LABEL[day]); s.tap('복사'); return s.ws()[day]; };
  const weekOf = (first) => { setLanguage('en', {}, first); return weekStartOf('2026-12-29'); };

  test.each([[0, 0], [1, 1], [0, 1], [1, 0]])('첫날이 %i일 때 화요일에 적은 것을 %i일 때 복사 — 여섯 요일 모두', (from, to) => {
    const written = weekOf(from), now = weekOf(to);
    for (const day of DAY_KEYS.filter(k => k !== 'tue')) {
      const s = open({ first: to, nameLang: 'ko', tue: { fixed: [event('f', '학원', { skipWeeks: [written] })], plans: [plan('p', '모의고사', { order: 0, onlyWeek: written })] } });
      const { fixed: [rest], plans: [once] } = copyTo(s, day);
      const weeks = [-7, 0, 7].map(n => addDays(now, n));
      expect([day, weeks.map(w => isPlanInWeek(once, w, day))]).toEqual([day, [false, true, false]]);
      expect([day, weeks.map(w => isPlanInWeek(rest, w, day))]).toEqual([day, [true, false, true]]);
    }
  });
  test('안 보이는 지난 것은 따라가지 않고, 매주 하는 것은 칸이 늘지 않는다', () => {
    const sun = copyTo(open({ tue: mixed(), nameLang: 'ko' }), 'sun');
    expect([sun.fixed.map(f => f.label), sun.plans.map(p => p.label)]).toEqual([['학원', '이번 병원'], ['국어', '수학', '영어']]);
    expect(Object.keys(sun.plans[0]).sort()).toEqual(Object.keys(plan('x', '', { order: 0 })).sort());
  });
  test('한국어로만 쓰면 적힌 열쇠를 그대로 베낀다', () => {
    const tue = mixed(); tue.fixed[1].skipWeeks = [LAST, THIS];
    const wed = copyTo(open({ tue }), 'wed'), bare = list => list.filter(b => b.onlyWeek !== LAST).map(({ id, ...b }) => b);
    expect([bare(wed.fixed), bare(wed.plans)]).toEqual([bare(tue.fixed), bare(tue.plans)]);
    expect([wed.fixed.length, wed.plans.length]).toEqual([2, 3]);
  });
});

test('켜 둔 채 새 주가 되면 지난 「이번 주만」은 빠지고, 그 줄의 순서 단추를 눌러도 옆 계획이 다치지 않는다', () => {
  const s = open({ tue: { fixed: [], plans: [plan('a', '이번 주 특강', { order: 0, onlyWeek: THIS }), plan('b', '국어', { order: 1 }), plan('c', '수학', { order: 2 })] } });
  jest.setSystemTime(new Date('2027-01-03T00:10:00')); // 일요일 — 화면은 아직 다시 그려지지 않았다
  s.tap('▼', 0);
  expect(s.ws().tue.plans).toEqual([plan('a', '이번 주 특강', { order: 0, onlyWeek: THIS }), plan('b', '국어', { order: 1 }), plan('c', '수학', { order: 2 })]);
  expect(s.text()).not.toContain('이번 주 특강');
  s.tap('▼', 0);
  expect(s.order('국어', '수학')).toEqual(['수학', '국어']);
  expect(s.ws().tue.plans.map(p => p.id).sort()).toEqual(['a', 'b', 'c']);
});
test('복사해 덮어써도 그 요일에 남겨 둔 지난주 것은 지우지 않는다 — 지난주 달성률이 그것으로 나온다', () => {
  const s = open({ tue: mixed() });
  ['다른 요일에 복사', '수', '복사'].forEach(l => s.tap(l)); // 수요일을 지금 화요일 것으로 채운다
  const wed = s.ws().wed;
  const last = [event('w0', '지난 치과', { onlyWeek: LAST }), plan('w1', '지난 수학', { onlyWeek: LAST, targetMin: 90 })];
  s.put({ wed: { fixed: [...wed.fixed, last[0]], plans: [...wed.plans, last[1]] } });
  ['다른 요일에 복사', '수', '복사'].forEach(l => s.tap(l));
  const { fixed, plans } = s.ws().wed;
  expect([fixed.map(f => f.label), plans.map(p => p.label)]).toEqual([['학원', '이번 병원', '지난 치과'], ['국어', '수학', '영어', '지난 수학']]);
  expect(planner.planTotals(['2026-12-23'], s.ws(), [{ date: '2026-12-23', planId: 'w1', durationSec: 45 * 60 }]).pct).toBeGreaterThan(0);
});
