// 시험 타이머 칸의 동작 — 훅을 화면 없이 불러, 무엇으로 시작하고 무엇을 기억하는지 본다
jest.mock('react', () => {
  const slots = []; let at = 0;
  const api = {
    __begin: () => { at = 0; }, __reset: () => { slots.length = 0; at = 0; },
    useState: (init) => {
      const i = at++;
      if (!(i in slots)) slots[i] = typeof init === 'function' ? init() : init;
      return [slots[i], (v) => { slots[i] = typeof v === 'function' ? v(slots[i]) : v; }];
    },
    useMemo: (f) => f(), createElement: () => null, Fragment: 'Fragment',
  };
  return { __esModule: true, default: api, ...api };
});
jest.mock('react-native', () => ({ View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity', TextInput: 'TextInput', StyleSheet: { create: (o) => o } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }), { virtual: true });

const React = require('react');
const fs = require('fs');
const path = require('path');
const { useExamTimer, savedMin } = require('../../screens/subjects/ExamTimerTab');
const { pickItems, runParts, splitItems, sequenceName, examGroups, examModes } = require('../examTimer');

const setup = (school, settings = {}, started = true) => {
  React.__reset();
  const app = {
    settings: { ...settings }, favs: [], showToastCustom: jest.fn(),
    addTimer: jest.fn(() => started), startSequence: jest.fn(() => started),
    updateSettings: jest.fn((u) => { app.settings = { ...app.settings, ...u }; }),
  };
  const navigation = { navigate: jest.fn() };
  const use = (s = school) => { React.__begin(); return useExamTimer({ app, school: s, navigation }); };
  return { app, navigation, use };
};

describe('수능을 쓰던 분이 하던 일', () => {
  it('열면 수능이 펼쳐져 있고 실제 시간표가 먼저다', () => {
    const { use } = setup('high');
    expect(use().exam.id).toBe('suneung');
    expect(use().modes.map(m => m.name)).toEqual(['실제 시간표', '과목 고르기']);
    expect(use().mode.id).toBe('day');
  });
  it('과목을 골라 이어서 잰다', () => {
    const { app, navigation, use } = setup('nsuneung');
    use().toggle('국어'); use().toggle('수학');
    const x = use();
    x.begin(pickItems(x.exam, x.mode, x.picked, x.gap), sequenceName(x.exam, x.mode));
    const opts = app.startSequence.mock.calls[0][0];
    expect(opts).toMatchObject({ breakSec: 0, seqName: '수능 시뮬레이션 (실제 시간표)', seqIcon: 'flag-outline', seqColor: '#E8575A' });
    expect(opts.items.map(it => it.label)).toEqual(['1교시 국어', '쉬는시간', '2교시 수학']);
    expect(navigation.navigate).toHaveBeenCalledWith('Focus');
    expect(use().picked).toEqual([]);
  });
  it('한 과목만 재면 카운트다운이고 기록 이름은 「수능 국어」다', () => {
    const { app, use } = setup('high');
    use().startOne(use().mode.subjects[0]);
    expect(app.addTimer).toHaveBeenCalledWith({ type: 'countdown', label: '수능 국어', color: '#E8575A', totalSec: 4800 });
    expect(app.startSequence).not.toHaveBeenCalled();
  });
  it('아무것도 안 고르면 시작하지 않고 알린다', () => {
    const { app, use } = setup('high');
    use().begin([], '');
    expect(app.showToastCustom).toHaveBeenCalledWith('과목을 선택하세요!', 'paengi');
    expect(app.startSequence).not.toHaveBeenCalled();
  });
  it('모두 고르고 모두 푼다. 재는 방법을 바꾸면 고른 것을 비운다', () => {
    const { use } = setup('high');
    use().setAll(); expect(use().picked).toHaveLength(7);
    use().setAll(); expect(use().picked).toHaveLength(0);
    use().setAll(); use().setMode(use().modes[1]);
    expect(use().mode.id).toBe('pick');
    expect(use().picked).toEqual([]);
  });
});

describe('시작과 기억', () => {
  it('시작되지 않았으면(이미 재는 중) 화면을 넘기지도 기억하지도 않는다', () => {
    const { app, navigation, use } = setup('high', {}, false);
    use().startOne(use().mode.subjects[0]);
    expect(navigation.navigate).not.toHaveBeenCalled();
    expect(app.updateSettings).not.toHaveBeenCalled();
  });
  it('9급을 통으로 재면 110분 카운트다운', () => {
    const { app, use } = setup('exam_prep');
    const x = use();
    x.begin(runParts(x.exam, x.mode)[0], sequenceName(x.exam, x.mode));
    expect(app.addTimer).toHaveBeenCalledWith(expect.objectContaining({ label: '9급 필기', totalSec: 6600 }));
    expect(app.settings.examTimer).toMatchObject({ school: 'exam_prep', exam: 'gong9', gap: 20 });
  });
  it('나눈 시간과 차례를 기억했다가 앱을 다시 켜도 그대로 연다', () => {
    const { app, use } = setup('exam_prep');
    use().setMode(use().modes[1]);
    use().setPlan([...use().plan].reverse());
    const x = use();
    x.begin(splitItems(x.exam, x.mode, x.plan), sequenceName(x.exam, x.mode));
    expect(app.startSequence.mock.calls[0][0].items.map(it => it.label)).toEqual(
      ['9급 전문과목 2', '9급 전문과목 1', '9급 영어', '9급 국어', '9급 마킹과 확인']);
    const later = setup('exam_prep', JSON.parse(JSON.stringify(app.settings)));
    later.use().setMode(later.use().modes[1]);
    expect(later.use().plan.map(p => p.name)).toEqual(['전문과목 2', '전문과목 1', '영어', '국어']);
  });
  it('다른 시험을 재도 나눠 둔 시간은 남는다', () => {
    const split = { gong9: [{ name: '국어', min: 20 }] };
    const { app, use } = setup('exam_prep', { examTimer: { school: 'exam_prep', exam: 'gong9', split } });
    use().openGroup(use().group); use().startOne(use().mode.steps[0]);
    expect(app.settings.examTimer.split).toEqual(split);
  });
  it('학교급을 바꾸면 고른 시험을 놓고 새 학교급에 맞는 시험을 연다', () => {
    const { use } = setup('high');
    use('high').openGroup({ id: 'gong', exams: [{ id: 'gong9' }] });
    expect(use('high').exam.id).toBe('gong9');
    expect(use('nsuneung').exam.id).toBe('suneung');
  });
});

// 「나눠서」가 둘 이상인 시험 — 법무사(1·2교시), 전산세무회계(회계·세무), 군무원(9급·7급) 따위
describe('나눠서 재는 방법이 둘인 시험은 시간을 따로 기억한다', () => {
  const twins = examGroups().flatMap(g => g.exams.map(e => ({ g, e, splits: examModes(e).filter(m => m.type === 'split') }))).filter(x => x.splits.length > 1);
  it('그런 시험이 여섯이다', () => expect(twins.map(x => x.e.id)).toHaveLength(6));

  it.each(twins.map(x => [x.e.name, x]))('%s: 한쪽에서 고친 시간이 다른 쪽에 나오지 않는다 — 재고 나서 앱을 다시 켜도', (_, { g, e, splits }) => {
    const { app, use } = setup('university');
    use().openGroup(g); if (use().exam?.id !== e.id) use().toggleExam(e);
    const [a, b] = splits;
    use().setMode(a);
    use().setPlan([...use().plan].reverse().map((p, i) => ({ ...p, min: i + 3 })));
    use().setMode(b);
    expect(use().plan).toEqual(b.parts); // 고치기 전: 한쪽의 과목 이름과 시간이 그대로 나왔다
    use().setMode(a);
    const x = use();
    expect(x.plan.map(p => p.min)).toEqual(a.parts.map((_p, i) => i + 3));
    x.begin(splitItems(x.exam, x.mode, x.plan), sequenceName(x.exam, x.mode));
    const later = setup('university', JSON.parse(JSON.stringify(app.settings)));
    later.use().openGroup(g); if (later.use().exam?.id !== e.id) later.use().toggleExam(e);
    later.use().setMode(b);
    expect(later.use().plan).toEqual(b.parts);
    later.use().setMode(a);
    expect(later.use().plan.map(p => p.min)).toEqual(a.parts.map((_p, i) => i + 3));
  });
});

it('저장해 둔 이어 재기의 시간에는 칸 사이의 휴식도 든다', () => {
  const work = (min) => ({ label: '1과목', color: '#4A90D9', min, isBreak: false });
  expect(savedMin({ seqItems: [work(30), work(30), work(30)], seqBreak: 10 })).toBe(110);
  expect(savedMin({ seqItems: [work(30), { label: '쉬는시간', color: '#27AE60', min: 5, isBreak: true }, work(30)], seqBreak: 0 })).toBe(65);
  expect(savedMin({ seqItems: [work(80)], seqBreak: 10 })).toBe(80);
  const src = fs.readFileSync(path.join(__dirname, '../../screens/subjects/ExamTimerTab.js'), 'utf8');
  expect(src).toContain('{minText(savedMin(f))}');
});

describe('직접 만들기', () => {
  it('초등·중등은 직접 만들기가, 대학생은 자격증 목록이 먼저 펼쳐진다', () => {
    const uni = setup('university').use();
    expect(uni.group.id).toBe('cert');
    expect(uni.exam).toBeNull(); // 목록만 열고 시험은 고르게 둔다
    ['elementary_lower', 'elementary_upper', 'middle'].forEach(s => {
      const x = setup(s).use();
      expect(x.group.id).toBe('custom');
      expect(x.exam).toBeNull();
    });
  });
  it('있던 커스텀 타이머 창을 연다 — 집중 탭이 그 이름을 받아 쓴다', () => {
    const { navigation, use } = setup('middle');
    use().openBuilder('sequence');
    expect(navigation.navigate).toHaveBeenCalledWith('Focus', { openAdd: 'sequence' });
    const src = fs.readFileSync(path.join(__dirname, '../../screens/FocusScreen.js'), 'utf8');
    expect(src).toContain('route?.params?.openAdd');
    expect(src).toContain('navigation.setParams({ openAdd: undefined })');
  });
  it('저장해 둔 이어 재기를 여기서도 시작한다', () => {
    const { app, navigation, use } = setup('university');
    app.favs = [{ id: 'f0', type: 'pomodoro', label: '뽀모' }, { id: 'f1', type: 'sequence', label: '기사 필기', icon: 'clipboard-outline', color: '#6C5CE7', seqBreak: 0,
      seqItems: [{ label: '1과목', color: '#4A90D9', min: 30, isBreak: false }, { label: '쉬는시간', color: '#27AE60', min: 5, isBreak: true }] }];
    expect(use().savedSets.map(f => f.id)).toEqual(['f1']);
    use().startSaved(app.favs[1]);
    expect(app.startSequence.mock.calls[0][0]).toMatchObject({ seqName: '기사 필기', breakSec: 0 });
    expect(navigation.navigate).toHaveBeenCalledWith('Focus');
  });
});

test('과목 탭은 학교급과 상관없이 시험 타이머 칸을 보여 준다', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../screens/SubjectsScreen.js'), 'utf8');
  expect(src).toContain("{ id: 'exam', icon: 'flag-outline', label: EXAM_TEXT.tab }");
  expect(src).not.toMatch(/isHigh|SUNEUNG_/);
  expect(src.match(/<ExamPicker /g)).toHaveLength(2); // 세로 · 가로 2단
});

test('아이콘을 투명색으로 숨기지 않는다 — 안드로이드는 투명색을 「색 없음」으로 읽어 검게 그린다', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../screens/subjects/ExamTimerTab.js'), 'utf8');
  const icons = src.match(/<Ionicons[^>]*>/g) ?? [];
  expect(icons.length).toBeGreaterThan(3);
  expect(icons.filter((t) => t.includes('transparent'))).toEqual([]);
  // 나눠 풀기의 첫 줄에는 올리기 화살표가 없다(자리는 단추가 지킨다)
  expect(src).toMatch(/\{i > 0 && <Ionicons name="arrow-up"/);
});

// 시험 이름은 과목 이름보다 길다(「공인중개사 1차」). 기본 카드의 머리 줄이 한 줄로 굳어 있으면 「1차」가 잘린다
test('타이머 카드의 머리 줄은 이름이 길면 보기 단추를 아랫줄로 내린다', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../screens/FocusScreen.js'), 'utf8').replace(/\r\n/g, '\n');
  const at = src.indexOf('testID="timer-head"');
  const head = src.slice(at, src.indexOf('연속모드 단계 표시', at));
  expect(at).toBeGreaterThan(0);
  expect(head).toMatch(/^testID="timer-head" style=\{\{[^}]*flexWrap: 'wrap'/);
  // 이름은 자기 길이만큼 자리를 달라고 해야 줄이 접힌다 — flex: 1이면 남는 자리에 맞춰 줄어들어 다시 잘린다
  const label = head.match(/<Text style=\{\{([^}]*)\}\}[^>]*>\{t\.label\}<\/Text>/)[1];
  expect(label).toMatch(/flexShrink: 1/);
  expect(label).not.toMatch(/flex: 1/);
  // 이름 묶음이 늘고 줄 수 있는 유일한 칸이면 Yoga가 길이를 0으로 쳐서 줄이 접히지 않는다(가상 폰에서 겪었다)
  const nameBox = head.match(/<View style=\{\{([^}]*flexGrow: 1[^}]*)\}\}>/)[1];
  expect(nameBox).toMatch(/maxWidth: '100%'/);
  expect(nameBox).not.toMatch(/flexShrink/);
  // 보기 단추 · 별 · 닫기는 한 묶음이라 함께 내려간다
  const tools = head.slice(head.indexOf("marginLeft: 'auto'"));
  for (const part of ["label: '시계'", 'handleToggleFav', 'removeTimer']) expect(tools).toContain(part);
});
