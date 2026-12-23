// 위젯 한 줄에서 뒤의 숫자(D-330 · 50분 · 1h 30m)가 잘리지 않게 하는 약속 (2026-12-23).
// 라이브러리는 FlexWidget의 flex만 weight로 바꾸고 TextWidget의 flex는 무시한다 — 이름·날짜 글자에 flex를
// 줘 봐야 제 폭을 다 써서, 「D-330」이 「D-3」으로 잘려 보였다. 그림은 기기에서만 보이므로 여기서는 짜임을 지킨다.
jest.mock('react-native-android-widget', () => ({
  FlexWidget: () => null,
  TextWidget: () => null,
}));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: jest.fn() } }));

const React = require('react');
const { FlexWidget, TextWidget } = require('react-native-android-widget');
const { DDayWidget } = require('../DDayWidget');
const { StudyTimeWidget } = require('../StudyTimeWidget');
const { TodayPlanWidget } = require('../TodayPlanWidget');
const { TodayTodoWidget } = require('../TodayTodoWidget');
const { SubjectLauncherWidget } = require('../SubjectLauncherWidget');

// 함수 컴포넌트를 끝까지 풀어 FlexWidget/TextWidget만 남은 나무로 — 라이브러리가 하는 일과 같다
const expand = (el) => {
  if (el == null || el === false || el === true) return [];
  if (Array.isArray(el)) return el.flatMap(expand);
  if (el.type === React.Fragment) return expand(el.props.children);
  if (el.type === TextWidget) return [{ kind: 'text', text: String(el.props.text), style: el.props.style || {}, truncate: el.props.truncate }];
  if (el.type === FlexWidget) return [{ kind: 'flex', style: el.props.style || {}, children: expand(el.props.children) }];
  return expand(el.type(el.props));
};
const walk = (nodes, fn, parent = null) => nodes.forEach((n, i) => { fn(n, parent, i); if (n.children) walk(n.children, fn, n); });
const textsOf = (n) => n.kind === 'text' ? [n.text] : n.children.flatMap(textsOf);

const LONG = '생활과 윤리 · 사회문화 심화';
const data = {
  ddays: [{ label: '개학', date: '2027-03-02', n: 69 }, { label: '수능 2027', date: '2027-11-18', n: 330 }],
  subjects: [{ name: LONG, sec: 5400, color: '#000' }, { name: '수학', sec: 60, color: '#000' }],
  totalSec: 9000, goalSec: 18000, goalPct: 50, streak: 13, weekTotalSec: 90000, weekAvgSec: 9000,
  plans: [{ id: 'p1', label: LONG, targetMin: 120, doneSec: 0, done: false }, { id: 'p2', label: '수학', targetMin: 50, doneSec: 600, done: false }],
  planPct: 40,
  todos: [{ id: 't1', text: LONG, done: false, color: '#000' }], todoDone: 0, todoTotal: 1,
  launcherSubjects: [{ id: 's1', name: LONG, weekSec: 5400, color: '#000' }, { id: 's2', name: '수학', weekSec: 0, color: '#000' }],
};
const SIZES = [];
for (const width of [0, 120, 146, 154, 180, 240, 330]) for (const height of [0, 100, 160, 220]) SIZES.push([width, height]);
const each = (W, fn) => SIZES.forEach(([width, height]) => fn(expand(React.createElement(W, { data, width, height })), `${width}x${height}`));

// 숫자 글자 앞에 있는 글자들은 모두 「남는 폭을 쓰는 칸」(flex가 있는 FlexWidget) 안에 있어야 한다
const checkRow = (W, isNumber) => {
  let seen = 0;
  each(W, (tree, at) => walk(tree, (n, parent, i) => {
    if (n.kind !== 'text' || !isNumber(n.text) || parent?.style.flexDirection !== 'row') return;
    const before = parent.children.slice(0, i).filter(b => textsOf(b).length > 0);
    if (!before.length) return;
    seen++;
    before.forEach(b => {
      expect({ at, 줄: textsOf(parent).join(' | '), 앞칸: b.kind, flex: b.style.flex }).toEqual({ at, 줄: textsOf(parent).join(' | '), 앞칸: 'flex', flex: 1 });
      walk([b], t => { if (t.kind === 'text') expect(t.truncate).toBe('END'); });
    });
  }));
  expect(seen).toBeGreaterThan(0);
};

test('TextWidget에는 flex를 주지 않는다 — 라이브러리가 무시한다', () => {
  for (const W of [DDayWidget, StudyTimeWidget, TodayPlanWidget, TodayTodoWidget, SubjectLauncherWidget]) {
    each(W, (tree, at) => walk(tree, n => {
      if (n.kind === 'text') expect(`${at} ${n.text} ${n.style.flex}`).toBe(`${at} ${n.text} undefined`);
    }));
  }
});

test('D-Day — D-330이 날짜에 밀려 잘리지 않는다', () => checkRow(DDayWidget, t => /^D[-+]/.test(t)));
test('오늘 계획 — 긴 과목 이름이 분을 밀어내지 않는다', () => checkRow(TodayPlanWidget, t => /분$/.test(t) && t !== LONG));
test('과목 바로 시작 — 긴 과목 이름이 시간을 밀어내지 않는다', () => checkRow(SubjectLauncherWidget, t => /^\d+(h|m)/.test(t)));

test('D-Day 날짜는 두 칸 위젯에서 짧게, 넓으면 길게', () => {
  const dates = (width) => {
    const out = [];
    walk(expand(React.createElement(DDayWidget, { data, width, height: 220 })), n => { if (n.kind === 'text' && /[(]/.test(n.text)) out.push(n.text); });
    return out;
  };
  expect(dates(154)).toEqual(['3/2(화)', '11/18(목)']);
  expect(dates(330)).toEqual(['3월 2일 (화)', '11월 18일 (목)']);
});
