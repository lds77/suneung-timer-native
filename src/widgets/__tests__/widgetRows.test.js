// 위젯 한 줄에서 뒤의 숫자(D-330 · 50분 · 1h 30m)가 잘리지 않게 하는 약속 (2026-12-23).
// 라이브러리는 FlexWidget의 flex만 weight로 바꾸고 TextWidget의 flex는 무시한다 — 이름·날짜 글자에 flex를
// 줘 봐야 제 폭을 다 써서, 「D-330」이 「D-3」으로 잘려 보였다. 그림은 기기에서만 보이므로 여기서는 짜임을 지킨다.
let mockScale = 1; // 시스템 글꼴 크기
jest.mock('react-native', () => ({ PixelRatio: { getFontScale: () => mockScale } }));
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

// ── 높이: 마지막 줄이 반쯤 잘리지 않는다 ──
// 여기서 다시 잰다 — 위젯이 쓰는 계산(fitRows)을 그대로 부르면 틀려도 함께 틀린다. 1.49 = 한글 한 줄 높이 ÷ 글자 크기(기기에서 잰 값)
const tall = (n) => {
  const s = n.style;
  const outer = (s.marginTop || 0) + (s.margin || 0) * 2;
  if (n.kind === 'text') return s.fontSize * mockScale * 1.49 + outer;
  if (typeof s.height === 'number') return s.height + outer;
  const kids = n.children.map(tall);
  const inner = s.flexDirection === 'row' ? Math.max(0, ...kids) : kids.reduce((a, b) => a + b, 0);
  return inner + (s.paddingVertical ?? s.padding ?? 0) * 2 + outer;
};
const many = {
  ...data,
  ddays: Array.from({ length: 6 }, (_, i) => ({ label: `시험 ${i}`, date: '2027-11-18', n: 300 + i })),
  plans: Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, label: `과목 ${i}`, targetMin: 50, doneSec: 0, done: false })),
  todos: Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, text: `할 일 ${i}`, done: i % 2 === 0, color: '#000' })), todoDone: 6, todoTotal: 12,
  launcherSubjects: Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, name: `과목 ${i}`, weekSec: 600, color: '#000' })),
};
const draw = (W, width, height, d = many) => expand(React.createElement(W, { data: d, width, height }))[0];
// 바탕의 자식 = 머리글 + 줄들. D-Day는 줄만, 오늘 공부는 머리글·시간·막대 다음이 요약
const LISTS = [['오늘 할 일', TodayTodoWidget, 2], ['오늘 계획', TodayPlanWidget, 2], ['과목 바로 시작', SubjectLauncherWidget, 2], ['D-Day', DDayWidget, 1], ['오늘 공부', StudyTimeWidget, 4]];

test.each(LISTS)('%s — 어떤 높이·글꼴에서도 줄이 위젯 밖으로 나가지 않는다', (_, W, least) => {
  let seen = 0;
  for (mockScale of [0.85, 1, 1.15, 1.3, 1.5, 2]) for (const width of [153, 240]) for (let height = 100; height <= 330; height++) {
    const root = draw(W, width, height);
    if (root.children.length < least + (W === StudyTimeWidget ? 0 : 1)) continue; // 한 줄뿐이면 더 뺄 것이 없다
    seen++;
    if (tall(root) > height + 0.01) throw new Error(`글꼴 ${mockScale} · ${width}x${height}: 내용 ${tall(root).toFixed(1)}dp`);
  }
  mockScale = 1;
  expect(seen).toBeGreaterThan(1000);
});

test('자리가 조금 모자라면 줄을 빼지 않고 여백을 줄인다 — 두 칸 위젯의 넷째 할 일', () => {
  const rows = (W, h) => draw(W, 153, h).children.length - 1;
  const pads = (W, h) => draw(W, 153, h).children.slice(1).map(r => r.style.paddingVertical ?? r.children[0].style.paddingVertical);
  expect([rows(TodayTodoWidget, 193), rows(TodayPlanWidget, 193), rows(TodayTodoWidget, 198), rows(SubjectLauncherWidget, 193)]).toEqual([4, 4, 4, 3]);
  expect(pads(TodayTodoWidget, 193)).toEqual([6, 6, 6, 6]);
  expect(pads(TodayTodoWidget, 205)).toEqual([8, 8, 8, 8]);       // 넉넉하면 그대로
  expect(pads(SubjectLauncherWidget, 193)).toEqual([9, 9, 9]);
  expect(draw(DDayWidget, 153, 193).children.map(c => c.style.marginTop)).toEqual([0, 5, 5]); // 시험 셋
  expect(draw(DDayWidget, 153, 193, data).children.map(c => c.style.marginTop)).toEqual([0, 11]); // 둘이면 그대로
});

test('높이를 모르면 세 줄, 오늘 공부는 좁으면 요약 없이', () => {
  for (const W of [TodayTodoWidget, TodayPlanWidget, SubjectLauncherWidget]) expect(draw(W, 0, 0).children.length - 1).toBe(3);
  expect(draw(DDayWidget, 0, 0).children.length).toBe(3);
  expect([draw(StudyTimeWidget, 0, 0).children.length, draw(StudyTimeWidget, 240, 0).children.length]).toEqual([3, 4]);
});

test('과목 바로 시작 — 오른쪽 안내는 다 들어갈 때만 길게', () => {
  const head = (w) => textsOf(draw(SubjectLauncherWidget, w, 193).children[0]);
  expect(head(153)).toEqual(['과목 바로 시작', '이번 주']);
  expect(head(168)).toEqual(['과목 바로 시작', '이번 주 공부량']);
  expect(head(0)).toEqual(['과목 바로 시작', '이번 주 공부량']);
  mockScale = 1.3;
  expect([head(153), head(168), head(240)]).toEqual([['과목 바로 시작'], ['과목 바로 시작', '이번 주'], ['과목 바로 시작', '이번 주 공부량']]);
  mockScale = 1;
});

test('D-Day 날짜는 두 칸 위젯에서 짧게, 넓으면 길게', () => {
  const dates = (width) => {
    const out = [];
    walk(expand(React.createElement(DDayWidget, { data, width, height: 220 })), n => { if (n.kind === 'text' && /[(]/.test(n.text)) out.push(n.text); });
    return out;
  };
  expect(dates(154)).toEqual(['3/2(화)', '11/18(목)']);
  expect(dates(330)).toEqual(['3월 2일 (화)', '11월 18일 (목)']);
});
