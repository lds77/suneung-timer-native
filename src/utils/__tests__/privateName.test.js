// 할 일·계획에 적은 글이 스터디룸·라운지로 나가지 않는가 (2026-12-24)
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const { todoTimerName, hasPrivateName, privateNameField, favNameField } = require('../privateName');
const { buildPresence } = require('../studyRoomCore');

const NOW = 1_800_000_000_000;
const SECRET = '엄마 몰래 산 문제집';
const subjects = [{ id: 's0', name: '국어' }, { id: 's1', name: '수학' }];
const running = (over) => ({ type: 'countdown', status: 'running', totalSec: 3600, startedAt: NOW, resumedAt: NOW, elapsedSecAtResume: 0, ...over });
const shown = (t, subj = subjects) => buildPresence(t, { nowMs: NOW, today: '2027-01-15', subjects: subj }).subjectLabel;

describe('다른 사람 화면에 보일 이름', () => {
  test('계획으로 시작한 타이머 — 직접 적은 이름은 보내지 않고, 과목을 골랐으면 과목 이름', () => {
    expect(shown(running({ planId: 'p1', label: SECRET }))).toBe('');
    expect(shown(running({ planId: 'p1', label: '수학', subjectId: 's1' }))).toBe('수학');
    expect(shown(running({ planId: 'p1', label: '옛 이름', subjectId: 'gone' }))).toBe('');
  });

  test('과목을 안 골랐어도 적은 글이 과목 이름 그대로면 그 이름을 보낸다', () => {
    expect(shown(running({ planId: 'p1', label: '국어' }))).toBe('국어');
    expect(shown(running({ todoId: 'd1', label: '국어' }))).toBe('국어');
    expect(shown(running({ planId: 'p1', label: '국어 비문학' }))).toBe('');
  });

  test('표시가 있는 즐겨찾기에서 시작한 타이머도 글을 보내지 않는다', () => {
    expect(shown(running({ privateName: true, label: SECRET }))).toBe('');
    expect(shown(running({ privateName: true, label: SECRET, subjectId: 's1' }))).toBe('수학');
  });

  test('과목 목록을 못 받았거나 빈 칸이 섞여도 글이 새지 않고 멈추지 않는다', () => {
    [undefined, null, [], [null, { id: 's9' }]].forEach(list => {
      expect(shown(running({ planId: 'p1', label: SECRET }), list)).toBe('');
      expect(shown(running({ planId: 'p1', label: '' }), list)).toBe('');
    });
  });

  test('할 일·계획과 상관없는 타이머는 전처럼 그 이름', () => {
    ['수학', '30분', '뽀모 25+5', '다같이 집중', '수능 국어'].forEach(label => expect(shown(running({ label }))).toBe(label));
    const seq = running({ type: 'sequence', label: '영어 단어', seqPhase: 'work', seqIndex: 0, seqItems: [{ label: '영어 단어', totalSec: 3600 }] });
    expect(shown(seq)).toBe('영어 단어');
  });
});

describe('즐겨찾기에 넣고 다시 시작하기', () => {
  test('할 일·계획 타이머를 넣으면 표시가 남고, 다른 타이머에는 아무 칸도 생기지 않는다', () => {
    expect(privateNameField({ todoId: 'd1' })).toEqual({ privateName: true });
    expect(privateNameField({ planId: 'p1' })).toEqual({ privateName: true });
    expect(privateNameField({ privateName: true })).toEqual({ privateName: true });
    expect(privateNameField({ label: '수학', todoId: null, planId: null })).toEqual({});
    expect(hasPrivateName(null)).toBe(false);
  });

  test('표시가 없는 옛 즐겨찾기 — 남아 있는 할 일·완료 이력·계획의 글과 같으면 가린다', () => {
    const long = '아주 길게 적어서 열여덟 자를 넘기는 할 일 하나';
    const app = {
      todos: [{ id: 'd1', text: long }], todoLog: [{ id: 'd0', text: SECRET }],
      weeklySchedule: { enabled: true, mon: { plans: [{ id: 'p1', label: '학원 숙제' }] } },
    };
    expect(favNameField({ label: todoTimerName(long) }, app)).toEqual({ privateName: true });
    expect(favNameField({ label: SECRET }, app)).toEqual({ privateName: true });
    expect(favNameField({ label: '학원 숙제' }, app)).toEqual({ privateName: true });
    expect(favNameField({ label: '45분' }, app)).toEqual({});
  });

  test('화면 상태가 비었거나 깨져 있어도 멈추지 않는다', () => {
    expect(favNameField({ label: '45분' })).toEqual({});
    expect(favNameField({ label: '45분' }, { todos: null, todoLog: [null, {}], weeklySchedule: { mon: { plans: [null] }, tue: null } })).toEqual({});
    expect(favNameField({}, { todos: [{ id: 'd1' }] })).toEqual({});
    expect(favNameField(null)).toEqual({});
  });

  test('할 일 이름은 18자까지', () => {
    expect(todoTimerName('가'.repeat(18))).toBe('가'.repeat(18));
    expect(todoTimerName('가'.repeat(19))).toBe(`${'가'.repeat(18)}…`);
    expect(todoTimerName(undefined)).toBe('');
  });
});

describe('실제 화면 코드의 연결', () => {
  const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');
  // 이름이 맞는 호출의 첫 인자(객체) 글을 모은다
  const calls = (source, names) => {
    const found = [];
    const visit = (n) => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) { n.forEach(visit); return; }
      if (/CallExpression$/.test(n.type || '')) {
        const callee = n.callee.property?.name || n.callee.name;
        if (names.includes(callee) && n.arguments[0]?.type === 'ObjectExpression') found.push(source.slice(n.arguments[0].start, n.arguments[0].end));
      }
      Object.values(n).forEach(v => { if (v && typeof v === 'object') visit(v); });
    };
    visit(parser.parse(source, { sourceType: 'module', plugins: ['jsx'] }).program);
    return found;
  };
  const files = ['../../screens/FocusScreen.js', '../../screens/focus/FavoritesCard.js', '../../screens/focus/TodoSection.js',
    '../../screens/SubjectsScreen.js', '../../screens/PlannerScreen.js'].map(read);

  test('타이머 이름을 그대로 즐겨찾기에 넣는 자리는 모두 표시를 함께 넣는다', () => {
    const saves = files.flatMap(s => calls(s, ['addFav', 'addCountupFav', 'addToFav'])).filter(c => c.includes('label: t.label'));
    expect(saves).toHaveLength(4);
    saves.forEach(c => expect(c).toContain('...privateNameField(t)'));
  });

  test('즐겨찾기 이름으로 타이머를 시작하는 자리는 모두 표시를 넘긴다', () => {
    const starts = files.flatMap(s => calls(s, ['addTimer'])).filter(c => c.includes('label: fav.label'));
    expect(starts).toHaveLength(3);
    starts.forEach(c => expect(c).toContain('...favNameField(fav, app)'));
  });

  test('실제 addTimer가 만든 타이머에 표시가 남는다', () => {
    const source = read('../../hooks/useAppState.js');
    const code = n => source.slice(n.start, n.end);
    const addTimer = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] }).program.body
      .find(n => n.declaration?.id?.name === 'AppProvider').declaration.body.body
      .flatMap(n => n.declarations || []).find(d => d.id.name === 'addTimer').init.arguments[0];
    const start = (opts) => {
      let made = [];
      const noop = () => {};
      const deps = {
        isUnreadable: () => false, showToastCustom: noop, UNREAD_START_MSG: '', timersRef: { current: [] }, generateId: () => 'tmr_1',
        scheduleTimerNotif: noop, scheduleAllPhaseNotifs: noop, scheduleCapNotif: noop, pendingWidgetStart: { current: null },
        setTimers: fn => { made = fn([]); }, showToast: noop, askNotifThen: go => { go(); return true; },
        focusModeRef: { current: 'screen_off' }, setPendingModeAction: noop,
      };
      new Function(...Object.keys(deps), `return (${code(addTimer)});`)(...Object.values(deps))(opts);
      return made[0];
    };
    expect(shown(start({ type: 'countdown', totalSec: 3600, label: SECRET, privateName: true }))).toBe('');
    expect(start({ type: 'countdown', totalSec: 3600, label: '45분' })).not.toHaveProperty('privateName');
    expect(shown(start({ type: 'countdown', totalSec: 3600, label: SECRET, planId: 'p1' }))).toBe('');
  });
});
