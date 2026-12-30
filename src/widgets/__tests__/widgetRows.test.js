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

test('남는 폭을 쓰는 칸이 있는 줄은 양끝으로 벌리지 않는다 — 끼워 넣은 빈칸이 줄어들 몫을 반 가져간다', () => {
  for (const W of [DDayWidget, StudyTimeWidget, TodayPlanWidget, TodayTodoWidget, SubjectLauncherWidget]) {
    each(W, (tree, at) => walk(tree, n => {
      if (n.kind === 'flex' && /^space-/.test(n.style.justifyContent || '')) expect(`${W.name} ${at} ${textsOf(n).join(' | ')} ${n.children.some(c => c.style.flex)}`).toBe(`${W.name} ${at} ${textsOf(n).join(' | ')} false`);
    }));
  }
});

test('D-Day — D-330이 날짜에 밀려 잘리지 않는다', () => checkRow(DDayWidget, t => /^D[-+]/.test(t)));
test('D-Day — 날짜는 다 나오거나 아예 없다. 「11/1…」은 다른 날로 읽힌다', () => {
  const { textWidth } = require('../fitText');
  const dates = (width) => { const out = []; walk([draw(DDayWidget, width, 193)], (n) => { if (n.kind === 'flex' && n.style.flexDirection === 'row' && n.style.marginTop === 2) out.push(n); }); return out; };
  const seen = {};
  for (const scale of [1, 1.15, 1.3, 1.5, 2]) for (const width of [124, 152, 231, 310]) {
    mockScale = scale;
    const rows = dates(width); expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const texts = textsOf(row), days = texts[texts.length - 1], date = texts.length > 1 ? texts[0] : '';
      expect(days).toMatch(/^D-30\d$/);
      expect(`${scale} ${width} ${date} ${textWidth(date, 12) + 8 + textWidth(days, 19) <= width - 28 || date === ''}`).toBe(`${scale} ${width} ${date} true`);
      seen[`${scale}/${width}`] = date;
    }
  }
  mockScale = 1;
  expect([seen['1/152'], seen['1.3/152'], seen['1/231'], seen['2/231'], seen['2/124']]).toEqual(['11/18(목)', '11/18', '11월 18일 (목)', '11/18', '']);
});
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

test('오늘 공부 — 낮은 한 칸에서도 목표 막대가 제 두께로 보인다. 못 넣을 만큼 낮으면 눌러 넣지 않고 뺀다', () => {
  const barOf = (root) => { let h = null; walk([root], n => { if (n.kind === 'flex' && n.children.length === 2 && n.children.every(c => c.style.flex > 0 && c.style.height)) h = n.style.height; }); return h; };
  const at = (height, d = data) => draw(StudyTimeWidget, 153, height, d);
  let gone = 0;
  for (mockScale of [0.85, 1, 1.15, 1.3, 1.5, 2]) for (let height = 70; height <= 130; height++) for (const d of [data, { ...data, goalSec: 0 }]) {
    const root = at(height, d), bar = barOf(root);
    if (tall(root) > height + 0.01) throw new Error(`글꼴 ${mockScale} · 높이 ${height}${d === data ? '' : ' · 목표 없음'}: 내용 ${tall(root).toFixed(1)}dp`);
    if (bar === null) { if (d === data) gone++; continue; } // 막대를 뺀 자리 — 아래에서 언제 빠지는지 못박는다
    expect(bar).toBeGreaterThanOrEqual(4);
  }
  mockScale = 1;
  expect(gone).toBeGreaterThan(0);
  expect([88, 84, 80, 72].map(h => barOf(at(h)))).toEqual([5, 5, 5, 4]);          // 보통 글꼴이면 낮은 칸에서도 늘 보인다
  mockScale = 1.3; expect(barOf(at(88))).toBe(4); mockScale = 1;                     // 글꼴을 한 단계 키운 폰도
  const time = (h) => { let s = 0; walk([at(h)], n => { if (n.kind === 'text') s = Math.max(s, n.style.fontSize); }); return s; };
  expect([110, 101, 88, 80].map(time)).toEqual([26, 26, 26, 22]);                    // 시간 글자는 맨 나중에 줄인다
  expect(at(110).style.paddingVertical).toBe(12);                                    // 넉넉하면 그대로
  // 글꼴을 두 배로 키운 폰의 낮은 칸 — 머리글과 시간이 함께 못 서면 시간만 크게 남긴다. 함께 설 수 있으면 머리글을 빼지 않는다
  const words = (h, d) => textsOf(at(h, d)), none = { ...data, goalSec: 0 };
  mockScale = 2;
  expect([words(80, none), words(80), words(100, none)]).toEqual([['2h 30m'], ['2h 30m'], ['오늘 공부', '2h 30m']]);
  expect(time(80)).toBeGreaterThanOrEqual(18); // 폭이 정한다
  mockScale = 1;
});

test('오늘 공부 — 글꼴을 키운 폰에서 열 시간을 넘긴 날의 시간이 옆으로 잘리지 않는다', () => {
  for (mockScale of [1, 1.15, 1.3, 1.5, 2]) for (const width of [124, 153, 240]) for (const height of [80, 101, 193]) for (const totalSec of [540, 9000, 38100, 86340]) {
    const root = draw(StudyTimeWidget, width, height, { ...data, totalSec }); let big = null;
    walk([root], (n) => { if (n.kind === 'text' && /^\d+(h \d+)?[hm]/.test(n.text) && (!big || n.style.fontSize > big.style.fontSize)) big = n; });
    if (textWidth(big.text, big.style.fontSize) > width - 24) throw new Error(`글꼴 ${mockScale} · ${width}x${height}: 「${big.text}」 ${textWidth(big.text, big.style.fontSize).toFixed(0)}dp`);
  }
  mockScale = 1;
  expect(draw(StudyTimeWidget, 153, 101, { ...data, totalSec: 38100 }).children[1].style.fontSize).toBe(26); // 보통 글꼴이면 그대로
});

test('오늘 공부 — 한 칸(1x1)으로 줄여도 시간이 한 줄에 다 보이고, 밖으로 나가지 않는다', () => {
  for (mockScale of [0.85, 1, 1.15, 1.3, 1.5, 2]) for (let width = 57; width < 110; width += 4) for (let height = 57; height <= 110; height += 4) for (const totalSec of [0, 540, 9000, 38100, 86340]) for (const goalSec of [18000, 0]) {
    const root = draw(StudyTimeWidget, width, height, { ...data, totalSec, goalSec }), at = `글꼴 ${mockScale} · ${width}x${height} · ${textsOf(root).join(' / ')}`;
    for (const c of root.children) if (textWidth(c.text, c.style.fontSize) > width - 24 + 0.5) throw new Error(`${at}: 「${c.text}」 ${textWidth(c.text, c.style.fontSize).toFixed(0)}dp`);
    if (tall(root) > height + 0.01) throw new Error(`${at}: 내용 ${tall(root).toFixed(1)}dp`);
  }
  mockScale = 1;
  const at = (totalSec, h = 80) => draw(StudyTimeWidget, 80, h, { ...data, totalSec }).children.map((c) => [c.text, c.style.fontSize]);
  expect(at(2700)).toEqual([['45m', 22], ['목표 15%', 11]]); // 넉넉하면 그대로
  expect(at(9000)).toEqual([['2h 30m', 16], ['목표 50%', 11]]);
  expect(at(2700, 57)).toEqual([['45m', 22]]);              // 둘 다 못 서면 시간만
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

// ── 폭: 이름이 잘리지 않게 (2026-12-26) ──
// 안드로이드 기본 글꼴의 굵은 글씨에서 잰 진짜 폭 ÷ 글자 크기(크롬으로 Roboto·Noto를 읽어 쟀다). 위젯이 쓰는 어림(fitText)과 따로 둔다
const REAL = {"생활과 윤리":4.85,"3h":1.13,"5h":1.13,"2h":1.13,"Deutsch":3.68,"Mathe":2.85,"Englisch":3.82,"Physik":3.02,"English":3.3,"Math":2.31,"Spanish":3.61,"Physics":3.52,"Lengua":3.31,"Mat.":2.04,"Inglés":2.74,"Física":2.66,"Français":3.82,"Maths":2.82,"Anglais":3.37,"Physique":4.15,"हिंदी":1.72,"मैथ्स":1.84,"इंग्लिश":2.61,"फ़िज़िक्स":3.55,"B. Indo":3.16,"MTK":2.12,"B. Ing":2.6,"Fisika":2.66,"Italiano":3.36,"Mate":2.29,"Inglese":3.28,"Fisica":2.65,"現代文":3,"数学":2,"英語":2,"物理":2,"BM":1.51,"Add Math":4.36,"BI":0.93,"Fizik":2.12,"Ned.":2.1,"Wiskunde":4.41,"Engels":3.01,"Natuurk.":3.89,"Polski":2.78,"Matma":3.15,"Ang.":2.08,"Fizyka":2.9,"Português":4.68,"Inglês":2.74,"Русский":3.89,"Алгебра":3.86,"Англ.":2.48,"Физика":3.56,"ภาษาไทย":4.31,"คณิต":2.36,"อังกฤษ":3.17,"ฟิสิกส์":2.65,"Türkçe":3.09,"İng.":1.71,"Văn":1.73,"Toán":2.2,"Anh":1.78,"Lý":0.98,"华文":2,"英文":2,"國文":2,"數學":2,"Mathematics":5.89,"Computer Science":8.26,"국어":1.84,"수학":1.84,"영어":1.84,"과학":1.84,"생명과학":3.68,"확률과 통계":4.85,"50m":2.01,"50 min":3.09,"3h 20m":3.4,"5h 41m":3.4,"4h":1.13,"2h 21m":3.4,"50분":2.07,"▶":1,"완료":1.84,"50 мин":3.29,"50м":1.91,"3ч 20м":3.28};
const { textWidth } = require('../fitText');
const loadInLanguage = require('../../i18n/__tests__/loadInLanguage');
const PLACES = [['두 칸', 152], ['세 칸', 236], ['네 칸', 330]];
const realWidth = (n) => {
  const s = n.style, side = (s.marginLeft || 0) + (s.paddingRight || 0);
  if (n.kind === 'flex') return s.width + side; // 점
  if (REAL[n.text] == null) throw new Error(`「${n.text}」의 폭을 재어 두지 않았다`);
  return REAL[n.text] * s.fontSize * mockScale + side;
};
/** 줄마다: 이름과 그 크기, 이름에 남는 폭, 이름이 차지하는 폭 */
const names = (W, d, width) => {
  const out = [];
  draw(W, width, 193, d).children.slice(1).forEach((line) => {
    const grid = line.children.some((c) => c.kind === 'flex' && c.style.backgroundColor === '#F2F2F5'), cells = grid ? line.children : [line];
    cells.filter((c) => c.children.length).forEach((c) => {
      const cell = (width - 22) / cells.length - (c.style.margin || 0) * 2, at = c.children.findIndex((x) => x.kind === 'flex' && x.style.flex === 1 && x.children.length), name = c.children[at].children[0];
      const rest = c.children.filter((_, i) => i !== at).reduce((a, x) => a + realWidth(x), 0);
      out.push({ text: name.text, size: name.style.fontSize, room: cell - c.style.paddingHorizontal * 2 - c.children[at].style.marginLeft - rest, need: REAL[name.text] * name.style.fontSize * mockScale, cells });
    });
  });
  return out;
};
const four = (labels) => ({
  ...data,
  plans: labels.map((label, i) => ({ id: `p${i}`, label, targetMin: 50, doneSec: 0, done: false })),
  launcherSubjects: labels.map((name, i) => ({ id: `s${i}`, name, weekSec: [12000, 20460, 14400, 8460][i], color: '#000' })),
});
/** 그 언어로 묶인 앱의 위젯 */
const widgetsIn = (lang) => {
  const { load } = loadInLanguage(lang, { 'react-native': require('react-native'), 'react-native-android-widget': { FlexWidget, TextWidget }, '@react-native-async-storage/async-storage': require('@react-native-async-storage/async-storage') });
  return { Launcher: load('src/widgets/SubjectLauncherWidget.js').SubjectLauncherWidget, Plan: load('src/widgets/TodayPlanWidget.js').TodayPlanWidget };
};

test('글자 폭 어림이 진짜 폭과 크게 다르지 않다', () => {
  for (const [text, em] of Object.entries(REAL)) {
    const guess = textWidth(text, 10) / 10.3; // 3%는 일부러 둔 여유
    if (guess < em - Math.max(0.37, em * 0.08) || guess > em + Math.max(0.4, em * 0.16)) throw new Error(`「${text}」 어림 ${guess.toFixed(2)} · 진짜 ${em}`);
  }
});

test('세 칸 위젯에서 과목 이름이 통째로 사라지지 않는다 — 전에는 「… 3h 20m」이었다', () => {
  for (const W of [SubjectLauncherWidget, TodayPlanWidget]) for (const [place, width] of PLACES) {
    const rows = names(W, four(['국어', '수학', '생명과학', '과학']), width);
    expect(rows.length).toBeGreaterThanOrEqual(place === '두 칸' ? 3 : 4);
    for (const r of rows) if (r.need > r.room) throw new Error(`${W.name} ${place}: 「${r.text}」 자리 ${r.room.toFixed(0)}dp, 이름 ${r.need.toFixed(0)}dp`);
  }
});

test('한국어의 두 칸·네 칸 위젯은 글자 크기가 그대로다', () => {
  for (const W of [SubjectLauncherWidget, TodayPlanWidget]) for (const width of [152, 330]) expect(names(W, four(['국어', '수학', '영어', '과학']), width).map((r) => r.size)).toEqual(Array(width === 152 ? names(W, four(['국어', '수학', '영어', '과학']), 152).length : 4).fill(13));
  expect(textsOf(draw(TodayPlanWidget, 152, 193, four(['국어'])))).toContain('50분');
});

test('영어 — 이름이 안 들어가면 시간을 짧게, 글자는 11까지만 줄인다', () => {
  const { Launcher, Plan } = widgetsIn('en');
  const plan = (label, width) => textsOf(draw(Plan, width, 193, four([label])).children[1]);
  expect(plan('Math', 152)).toEqual(['Math', '50 min', '▶']);
  expect(plan('English', 152)).toEqual(['English', '50m', '▶']);
  expect(plan('English', 330)[1]).toBe('50 min');
  const cut = [];
  for (const W of [Launcher, Plan]) for (const [place, width] of PLACES) for (const r of names(W, four(['English', 'Math', 'Spanish', 'Physics']), width)) {
    expect(r.size).toBeGreaterThanOrEqual(11); expect(r.size).toBeLessThanOrEqual(13);
    if (r.need > r.room) cut.push(`${W.name} ${place} ${r.text}`);
  }
  expect(cut).toEqual([]);
  // 줄여도 안 들어가는 긴 이름은 작게 만들지 않고 끝을 자른다
  expect(names(Plan, four(['Environmental Science and Society']), 152)[0].size).toBe(13);
});

test('두 칸 위젯 — 긴 과목 이름은 분을 빼고라도 다 보인다', () => {
  const rows = (labels) => names(SubjectLauncherWidget, four(labels), 152).map((r) => ({ text: r.text, ok: r.need <= r.room, size: r.size }));
  const times = (labels) => draw(SubjectLauncherWidget, 152, 193, four(labels)).children.slice(1).map((l) => textsOf(l)[1]);
  expect(rows(['생활과 윤리', '확률과 통계', '국어'])).toEqual([{ text: '생활과 윤리', ok: true, size: 13 }, { text: '확률과 통계', ok: true, size: 13 }, { text: '국어', ok: true, size: 13 }]);
  expect(times(['생활과 윤리', '확률과 통계', '국어'])).toEqual(['3h', '5h', '4h']);
  expect(times(['국어', '수학', '생명과학'])).toEqual(['3h 20m', '5h 41m', '4h']); // 들어가면 분까지
});

test('글꼴을 키운 폰 — 계획 이름이 「…」만 남지 않게 재생 표시와 「목표」를 뺀다', () => {
  const at = (scale, W, d, i) => { mockScale = scale; try { return textsOf(draw(W, 152, 193, d).children[i]); } finally { mockScale = 1; } };
  expect(at(1, TodayPlanWidget, four(['국어']), 1)).toEqual(['국어', '50분', '▶']);
  expect(at(1, TodayPlanWidget, four(['생활과 윤리']), 1)).toEqual(['생활과 윤리', '50분']);
  expect(at(1.5, TodayPlanWidget, four(['국어']), 1)).toEqual(['국어', '50분']);
  expect([1, 1.15, 1.5].map((s) => at(s, StudyTimeWidget, data, 0))).toEqual([['오늘 공부', '목표 50%'], ['오늘 공부', '목표 50%'], ['오늘 공부', '50%']]);
});

test('두 줄로 서면 두 칸의 폭이 같다', () => {
  for (const W of [SubjectLauncherWidget, TodayPlanWidget, TodayTodoWidget]) walk([draw(W, 330, 193)], (n, parent) => {
    if (n.kind === 'flex' && n.style.margin === 3) expect({ W: W.name, width: n.style.width, flex: n.style.flex }).toEqual({ W: W.name, width: 0, flex: 1 });
  });
});

// ── 열 수: 공부하는 동안 누르는 자리가 바뀌지 않는다 (2026-12-27) ──
// 세 칸 폭에서 그 순간의 시간 글자로 열 수를 정했더니 「1h 9m」에는 두 줄, 「1h 10m」부터 한 줄이 되어,
// 늘 「수학」을 누르던 오른쪽 위가 「국어」가 되었다(다른 과목의 타이머가 시작된다)
const grid = (W, d, width, height = 193) => draw(W, width, height, d).children.slice(1).map((line) => {
  const cells = line.children.some((c) => c.kind === 'flex' && c.style.backgroundColor === '#F2F2F5') ? line.children : [line];
  return cells.filter((c) => c.children.length).map((c) => textsOf(c)[0]);
});
const SETS = [['국어', '수학', '영어', '과학', '사회', '한자'], ['국어', '수학', '영어', '한국사', '물리', '화학'], ['국어', '수학', '영어', '한국사', '사회문화', '생활과 윤리']];
const WIDTHS = [152, 200, 207, 214, 220, 229, 236, 243, 250, 260, 269, 270, 330];

test('과목 바로 시작 — 이번 주에 얼마를 했든 과목의 자리가 같다', () => {
  const HOURS = [0, 59, 540, 3540, 3600, 4140, 4200, 7140, 7200, 7740, 7800, 35940, 36000, 36540, 36600, 90000, 93540];
  for (mockScale of [1, 1.15, 1.3, 1.5, 2]) for (const set of SETS) for (const width of WIDTHS) {
    const at = (i) => grid(SubjectLauncherWidget, { ...data, launcherSubjects: set.map((name, k) => ({ id: `s${k}`, name, weekSec: HOURS[(i + k * 5) % HOURS.length], color: '#000' })) }, width);
    for (let i = 1; i < HOURS.length; i++) expect({ mockScale, width, i, 자리: at(i) }).toEqual({ mockScale, width, i, 자리: at(0) });
  }
  mockScale = 1;
});

test('오늘 계획 — 시작하고 진행하는 동안 계획의 자리가 같다', () => {
  for (mockScale of [1, 1.3, 2]) for (const set of SETS) for (const width of WIDTHS) for (const targetMin of [20, 50, 90, 120]) {
    const at = (min) => grid(TodayPlanWidget, { ...data, plans: set.map((label, k) => ({ id: `p${k}`, label, targetMin, doneSec: k === 0 ? min * 60 : 0, done: false })) }, width);
    for (const min of [1, 9, 10, targetMin - 1]) expect({ mockScale, width, targetMin, min, 자리: at(min) }).toEqual({ mockScale, width, targetMin, min, 자리: at(0) });
  }
  mockScale = 1;
});

test('세 칸 위젯 — 두 글자 과목은 여섯을 다 누를 수 있고, 이름도 시간도 잘리지 않는다', () => {
  for (const sec of [0, 540, 4140, 4200, 36600]) {
    const d = { ...data, launcherSubjects: SETS[0].map((name, k) => ({ id: `s${k}`, name, weekSec: sec, color: '#000' })) };
    expect(grid(SubjectLauncherWidget, d, 236)).toEqual([['국어', '수학'], ['영어', '과학'], ['사회', '한자']]);
    walk([draw(SubjectLauncherWidget, 236, 193, d)], (n) => {
      if (n.kind !== 'flex' || n.style.backgroundColor !== '#F2F2F5') return;
      const [, name, time] = n.children, label = name.children[0]; // 점 · 이름 · 시간
      const room = (236 - 22) / 2 - 6 - 41 - textWidth(time.text, 12);
      if (textWidth(label.text, label.style.fontSize) > room) throw new Error(`${label.text} ${time.text}: 자리 ${room.toFixed(0)}dp`);
    });
  }
  const plan = (doneSec) => ({ ...data, plans: SETS[0].map((label, k) => ({ id: `p${k}`, label, targetMin: 50, doneSec: k ? 0 : doneSec, done: false })) });
  for (const doneSec of [0, 60, 1200, 2940]) expect(grid(TodayPlanWidget, plan(doneSec), 236)).toEqual([['국어', '수학'], ['영어', '과학'], ['사회', '한자']]);
});

test('과목 바로 시작 — 두 줄에 보이지 않는 일곱째 과목의 긴 이름은 열 수를 바꾸지 않는다', () => {
  const d = (names7) => ({ ...data, launcherSubjects: names7.map((name, k) => ({ id: `s${k}`, name, weekSec: 600, color: '#000' })) });
  expect(grid(SubjectLauncherWidget, d([...SETS[0], '제2외국어 아랍어']), 236)).toEqual(grid(SubjectLauncherWidget, d(SETS[0]), 236));
  // 긴 이름이 여섯 안에 있으면 한 줄로 서고, 위젯이 높으면 여섯까지 다 보인다
  expect(grid(SubjectLauncherWidget, d(SETS[2]), 236, 300).flat()).toEqual(SETS[2]);
});

test('진행 중인 계획의 긴 이름은 「분」을 빼고라도 보인다', () => {
  const at = (label, width) => textsOf(draw(TodayPlanWidget, width, 193, { ...data, plans: [{ id: 'p', label, targetMin: 50, doneSec: 1200, done: false }] }).children[1]);
  expect(at('생활과 윤리', 152)).toEqual(['생활과 윤리', '20/50']);
  expect(at('국어', 152)).toEqual(['국어', '20/50분', '▶']);
  expect(at('생활과 윤리', 330)).toEqual(['생활과 윤리', '20/50분']);
});

test('위젯의 제목은 어느 말에서도 끊기지 않는다 — 두 칸, 보통 글꼴', () => {
  const cut = [], langs = ['ko', ...require('fs').readdirSync(require('path').resolve(__dirname, '../../i18n/locales')).map((f) => f.replace('.json', ''))];
  for (const lang of langs) {
    const { load } = loadInLanguage(lang, { 'react-native': require('react-native'), 'react-native-android-widget': { FlexWidget, TextWidget }, '@react-native-async-storage/async-storage': require('@react-native-async-storage/async-storage') });
    for (const [name, outer] of [['TodayPlanWidget', 25], ['TodayTodoWidget', 25], ['StudyTimeWidget', 24]]) {
      const texts = []; walk([draw(load(`src/widgets/${name}.js`)[name], 152, 193, { ...data, planPct: 75, todoDone: 2, todoTotal: 6, totalSec: 12000, goalSec: 18000 }).children[0]], (n) => { if (n.kind === 'text') texts.push(n); });
      const [title, side] = texts, room = 152 - outer - 9 - textWidth(side.text, 12);
      if (textWidth(title.text, title.style.fontSize) > room || title.style.fontSize < 9.5) cut.push(`${lang} ${name} ${title.text}`);
      if (lang === 'ko') expect(title.style.fontSize).toBe(name === 'StudyTimeWidget' ? 13 : 12);
    }
  }
  expect(cut).toEqual([]);
});

// 다른 언어의 남은 날은 「24 days」·「Còn 324 ngày」처럼 길다 — 끝이 잘리면 다른 날수로 읽힌다 (2026-12-27)
test('시험 위젯의 남은 날은 어느 말에서도, 어느 폭에서도 잘리지 않는다', () => {
  const cut = [], langs = ['ko', ...require('fs').readdirSync(require('path').resolve(__dirname, '../../i18n/locales')).map((f) => f.replace('.json', ''))];
  for (const lang of langs) {
    const { load } = loadInLanguage(lang, { 'react-native': require('react-native'), 'react-native-android-widget': { FlexWidget, TextWidget }, '@react-native-async-storage/async-storage': require('@react-native-async-storage/async-storage') });
    const W = load('src/widgets/DDayWidget.js').DDayWidget, label = load('src/widgets/widgetData.js').ddayLabel;
    for (const scale of [1, 1.3, 1.8]) for (const width of [66, 74, 96, 130, 152, 180, 236, 330]) for (const n of [324, 24, 1, 0, -3, -45]) {
      mockScale = scale;
      const texts = []; walk([draw(W, width, 193, { ...data, ddays: [{ label: '시험', date: '2027-11-18', n }] })], (x) => { if (x.kind === 'text') texts.push(x); });
      const it = texts.find((x) => x.text === label(n)), small = width < 110, room = small ? width - 12 : width - 28 - (it.style.marginLeft || 0);
      const parts = it.style && small && textWidth(it.text, it.style.fontSize) > room ? it.text.split(' ') : [it.text]; // 가장 작은 위젯은 낱말에서 두 줄로 나뉜다
      if (parts.length > 3 || parts.some((p) => textWidth(p, it.style.fontSize) > room) || it.style.fontSize * scale < 10) cut.push(`${lang} ${width}dp ×${scale} 「${it.text}」 ${it.style.fontSize}`);
      if (lang === 'ko') expect([width, it.style.fontSize]).toEqual([width, small ? 15 : 19]);
    }
  }
  mockScale = 1;
  expect(cut.filter((x) => !x.startsWith('ko '))).toEqual([]); // 한국어는 글자 크기를 바꾸지 않는다(D-330은 늘 짧다)
});

test('이모지가 낀 이름도 제 폭으로 센다', () => {
  expect(textWidth('📚', 10) / 10.2).toBeCloseTo(1.25, 2);
  expect(textWidth('👨‍👩‍👧', 10)).toBeCloseTo(textWidth('👨👩👧', 10), 5); // 잇는 글자는 폭이 없다
  expect(textWidth('▶', 10) / 10.2).toBeCloseTo(1, 2);
});

test('홈 화면이 다섯 칸인 폰의 두 칸 위젯(폭 124dp) — 시간을 빼고라도 이름이 다 보인다', () => {
  const lines = (W, d) => draw(W, 124, 193, d).children.slice(1).map(textsOf), set = ['생활과 윤리', '국어', '생명과학'];
  expect(lines(SubjectLauncherWidget, four(set))).toEqual([['생활과 윤리'], ['국어', '5h'], ['생명과학']]);
  expect(lines(TodayPlanWidget, four(set))).toEqual([['생활과 윤리'], ['국어', '50분'], ['생명과학']]);
  for (const W of [SubjectLauncherWidget, TodayPlanWidget]) for (const r of names(W, four(set), 124)) if (r.need > r.room) throw new Error(`${W.name}: 「${r.text}」 자리 ${r.room.toFixed(0)}dp, 이름 ${r.need.toFixed(0)}dp`);
  // 이번 주에 얼마를 했든 시간이 있다 없다 하지 않는다
  const week = (name, sec) => textsOf(draw(SubjectLauncherWidget, 124, 193, { ...data, launcherSubjects: [{ id: 's', name, weekSec: sec, color: '#000' }] }).children[1]).length;
  expect([0, 540, 3480, 7200, 41400, 90 * 3600].map((sec) => week('생명과학', sec))).toEqual([1, 1, 1, 1, 1, 1]);
  expect([0, 540, 3480, 7200, 41400, 90 * 3600].map((sec) => week('국어', sec))).toEqual([2, 2, 2, 2, 2, 2]);
  // 빼도 안 들어가는 긴 이름이면 시간을 남긴다
  expect(lines(SubjectLauncherWidget, data)[0]).toEqual([LONG, '1h']);
  expect(lines(TodayPlanWidget, data)[0]).toEqual([LONG, '120분']);
});

// 폭 몇 dp짜리 띠에서 「9m」은 들어가고 「10m」은 안 들어가, 공부를 시작하면 시간이 사라졌다가 한 시간 뒤에 돌아왔다 (2026-12-28 독립 검토)
test('어느 폭에서도 하던 중에 시간이 사라지지 않는다', () => {
  const lineOf = (W, d, width) => textsOf(draw(W, width, 193, d).children[1]);
  const labels = ['국어', '한국사', '생명과학', '생활과 윤리'], seen = { 있음: 0, 없음: 0 };
  for (mockScale of [1, 1.15, 1.3]) for (let width = 110; width <= 175; width++) for (const label of labels) {
    const week = (sec) => lineOf(SubjectLauncherWidget, { ...data, launcherSubjects: [{ id: 's', name: label, weekSec: sec, color: '#000' }] }, width).length > 1;
    for (const sec of [60, 540, 600, 3540, 3600, 7200, 35940, 36000, 88 * 3600]) expect({ mockScale, width, label, sec, 시간: week(sec) }).toEqual({ mockScale, width, label, sec, 시간: week(0) });
    seen[week(0) ? '있음' : '없음'] += 1;
    for (const targetMin of [50, 120]) {
      const plan = (min) => lineOf(TodayPlanWidget, { ...data, plans: [{ id: 'p', label, targetMin, doneSec: min * 60, done: false }] }, width).filter((t) => t !== '▶').length > 1;
      if (plan(0)) for (const min of [1, 9, 10, targetMin - 1]) expect({ mockScale, width, label, targetMin, min, 시간: plan(min) }).toEqual({ mockScale, width, label, targetMin, min, 시간: true });
    }
  }
  mockScale = 1;
  expect(seen.있음).toBeGreaterThan(50); // 두 쪽을 다 지났다
  expect(seen.없음).toBeGreaterThan(50);
});

test('영어 — 좁은 두 칸 위젯에서도 과목 이름이 다 보인다', () => {
  const { Launcher, Plan } = widgetsIn('en');
  for (const W of [Launcher, Plan]) for (const r of names(W, four(['English', 'Math', 'Spanish', 'Physics']), 124)) if (r.need > r.room) throw new Error(`${W.name}: 「${r.text}」 자리 ${r.room.toFixed(0)}dp, 이름 ${r.need.toFixed(0)}dp`);
});
