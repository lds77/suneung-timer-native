// 연속모드의 휴식 항목과 즐겨찾기 (2026-12-14 점검).
// 화면 파일에서 실제 함수만 AST로 꺼내 돌린다 — 화면을 그리지 않고, 계산을 다시 적지도 않는다.
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const { seqFlipCore, inStudyBreak, buildPhaseNotifSpecs, breakEndsAtMs, restoreTimerCore } = require('../timerCore');
const { seqFavFields, seqStartFromFav, isRestItem } = require('../seqFav');
const { favNameField, privateNameField } = require('../privateName');

const parse = (file) => {
  const source = fs.readFileSync(path.join(__dirname, '../../', file), 'utf8');
  return { source, ast: parser.parse(source, { sourceType: 'module', plugins: ['jsx'] }) };
};
const findDeclarator = (node, name) => {
  if (!node || typeof node.type !== 'string') return null;
  if (node.type === 'VariableDeclarator' && node.id?.name === name) return node;
  for (const value of Object.values(node)) {
    for (const child of Array.isArray(value) ? value : [value]) {
      if (child && typeof child.type === 'string') {
        const found = findDeclarator(child, name);
        if (found) return found;
      }
    }
  }
  return null;
};
const pick = (file, name, bindings = {}) => {
  const { source, ast } = parse(file);
  const { init } = findDeclarator(ast.program, name);
  return new Function(...Object.keys(bindings), `return (${source.slice(init.start, init.end)});`)(...Object.values(bindings));
};

const METHODS = pick('screens/SubjectsScreen.js', 'STUDY_METHODS');
const method = (id) => Object.values(METHODS).flat().find(m => m.id === id);
const startedBy = (name, id) => {
  const app = { startSequence: jest.fn(() => true) };
  pick('screens/SubjectsScreen.js', name, { app, navigation: { navigate: jest.fn() } })(method(id));
  return app.startSequence.mock.calls[0][0];
};
const runningSeq = (opts, extra = {}) => ({
  id: 't1', type: 'sequence', status: 'running', label: opts.items[0].label, startedAt: 1000,
  resumedAt: 1000, elapsedSecAtResume: 0, elapsedSec: 0, pauseCount: 0, seqPhase: 'work',
  seqIndex: 0, seqItems: opts.items, seqTotal: opts.items.length, seqBreakSec: opts.breakSec,
  totalSec: opts.items[0].totalSec, seqName: opts.seqName, seqColor: opts.seqColor, ...extra,
});

describe('학습법의 「완전 휴식」', () => {
  test.each(['sm2', 'sh1', 'sh2'])('%s — 휴식으로 시작되고 끝까지 쉬어도 공부로 남지 않는다', (id) => {
    const opts = startedBy('startMethod', id);
    const rest = opts.items[1];
    expect(rest.isBreak).toBe(true);
    const t = runningSeq(opts, { seqIndex: 1, totalSec: rest.totalSec, elapsedSec: rest.totalSec, label: rest.label });
    expect(inStudyBreak(t)).toBe(true);
    expect(seqFlipCore(t, 1000000).session).toBeNull();
  });

  test('휴식이 시작될 때 알림이 「집중!」이라고 하지 않는다', () => {
    const opts = startedBy('startMethod', 'sm2');
    const specs = buildPhaseNotifSpecs(runningSeq(opts), 1000);
    expect(specs.find(s => s.title.includes('완전 휴식')).body).toBe('잠깐 쉬어요');
  });
});

describe.each(['screens/FocusScreen.js', 'screens/focus/FavoritesCard.js'])('%s — 즐겨찾기 실행', (file) => {
  const run = (name, fav) => {
    const app = { startSequence: jest.fn(), addTimer: jest.fn() };
    pick(file, name, { app, checkCanStart: () => true, onStarted: undefined, seqStartFromFav, favNameField })(fav);
    return app;
  };

  test('사이 휴식 0과 휴식 표시가 그대로 넘어간다', () => {
    const fav = { type: 'sequence', label: '40-10', seqBreak: 0, seqItems: [
      { label: '집중', color: '#00B894', min: 40, isBreak: false },
      { label: '완전 휴식', color: '#B2BEC3', min: 10, isBreak: true },
    ] };
    const opts = run('runFav', fav).startSequence.mock.calls[0][0];
    expect(opts.breakSec).toBe(0);
    expect(opts.items.map(it => it.isBreak)).toEqual([false, true]);
  });

  test('표시 없이 저장돼 있던 옛 즐겨찾기도 휴식은 휴식이고, 끼어든 5분은 빠진다', () => {
    const fav = { type: 'sequence', label: '40-10', seqBreak: 5, seqItems: [
      { label: '집중', color: '#00B894', min: 40 },
      { label: '완전 휴식', color: '#B2BEC3', min: 10 },
    ] };
    const opts = run('runFav', fav).startSequence.mock.calls[0][0];
    expect(opts.breakSec).toBe(0);
    expect(opts.items.map(it => it.isBreak)).toEqual([false, true]);
  });

  test('휴식 항목이 없는 즐겨찾기의 사이 휴식은 저장된 대로다', () => {
    const fav = { type: 'sequence', label: '평일', seqBreak: 5, seqItems: [
      { label: '국어', color: '#E8575A', min: 20 }, { label: '수학', color: '#4A90D9', min: 20 },
    ] };
    expect(run('runFav', fav).startSequence.mock.calls[0][0].breakSec).toBe(300);
  });
});

test('공부량 즐겨찾기로 시작하면 과목이 따라간다', () => {
  const app = { addTimer: jest.fn() };
  pick('screens/focus/FavoritesCard.js', 'runCountupFav', { app, checkCanStart: () => true, onStarted: undefined, favNameField })(
    { label: '수학', color: '#000', subjectId: 's1' });
  expect(app.addTimer.mock.calls[0][0].subjectId).toBe('s1');
});

describe('실행 중인 타이머를 즐겨찾기에 저장', () => {
  const bindings = () => {
    const saved = [];
    const app = { showToastCustom: jest.fn(), addCountupFav: jest.fn(f => saved.push(f)), removeCountupFav: jest.fn() };
    return { saved, app, favs: [], countupFavs: [], addToFav: f => saved.push(f), removeFav: jest.fn(), seqFavFields, privateNameField };
  };
  const star = (t) => {
    const b = bindings();
    const { saved, ...rest } = b;
    pick('screens/FocusScreen.js', 'handleToggleFav', rest)(t);
    return saved[0];
  };
  const longPress = (t, text) => {
    const b = bindings();
    const { saved, ...rest } = b;
    const Alert = { alert: jest.fn() };
    pick('screens/FocusScreen.js', 'handleTimerLongPress', { ...rest, Alert, confirmReset: jest.fn() })(t);
    Alert.alert.mock.calls[0][2].find(o => o.text.includes(text)).onPress();
    return saved[0];
  };

  test.each([
    ['★', star],
    ['길게 누르기', t => longPress(t, '세트 저장')],
  ])('%s — 연속모드의 휴식 표시와 사이 휴식 0이 남는다', (_, save) => {
    const fav = save(runningSeq(startedBy('startMethod', 'sh1')));
    expect(fav.seqBreak).toBe(0);
    expect(fav.seqItems.map(it => it.isBreak)).toEqual([false, true]);
    const again = seqStartFromFav(fav);
    expect(again.breakSec).toBe(0);
    expect(again.items.map(it => it.isBreak)).toEqual([false, true]);
  });

  const single = (type) => ({ type, status: 'running', label: '수학', color: '#000', subjectId: 's1', totalSec: 600 });
  test.each(['free', 'countdown', 'pomodoro'])('★ %s — 과목이 남는다', (type) => {
    expect(star(single(type)).subjectId).toBe('s1');
  });
  test.each(['free', 'countdown', 'pomodoro'])('길게 누르기 %s — 과목이 남는다', (type) => {
    expect(longPress(single(type), '즐겨찾기 추가').subjectId).toBe('s1');
  });
});

test('앱이 만든 이름·색이 아니면 「휴식」이라는 이름만으로 휴식이 되지 않는다', () => {
  expect(isRestItem({ label: '쉬는시간', color: '#4A90D9' })).toBe(false);
  expect(isRestItem({ label: '점심시간', color: '#27AE60' })).toBe(true);
});

describe('휴식 항목 중에는 화면이 공부로 세지 않는다', () => {
  const rest = {
    type: 'sequence', status: 'running', seqPhase: 'work', seqIndex: 1, resumedAt: Date.now(), elapsedSecAtResume: 0,
    totalSec: 600, seqItems: [{ label: 'A', totalSec: 2400 }, { label: '쉬는시간', totalSec: 600, isBreak: true }],
  };

  test('집중 탭의 타이머 공부 시간', () => {
    const total = pick('screens/FocusScreen.js', 'getTotalElapsed', { getLivePhaseElapsed: () => 120, inStudyBreak });
    expect(total(rest)).toBe(2400);
  });

  test('리셋은 쉬는 중이면 묻지 않고 지운다', () => {
    const app = { resetTimer: jest.fn() };
    const Alert = { alert: jest.fn() };
    pick('screens/FocusScreen.js', 'confirmReset', { app, Alert, inStudyBreak, formatDuration: () => '' })(
      { ...rest, id: 't1', elapsedSec: 400 });
    expect(app.resetTimer).toHaveBeenCalledWith('t1');
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  test('잠금화면 표시', () => {
    jest.doMock('react-native', () => ({ Platform: { OS: 'ios' }, AppState: {} }), { virtual: true });
    jest.doMock('../../constants/colors', () => ({ getTheme: () => ({}) }));
    const { buildSubtitle } = require('../liveActivity');
    expect(buildSubtitle(rest)).toBe('쉬는 시간');
  });
});

describe('휴식 항목의 이탈 판정과 옛 타이머 복원', () => {
  const rest = (opts, extra = {}) => runningSeq(opts, { seqIndex: 1, totalSec: opts.items[1].totalSec, label: opts.items[1].label, ...extra });

  test('휴식 항목에 있는 동안 나간 것은 휴식이 끝난 뒤부터 센다', () => {
    const t = rest(startedBy('startMethod', 'sm2'));
    expect(breakEndsAtMs(t, 1000)).toBe(1000 + t.totalSec * 1000);
    expect(breakEndsAtMs(runningSeq(startedBy('startMethod', 'sm2')), 1000)).toBeNull();
  });

  test('업데이트 전에 시작한 연속모드를 복원해도 휴식 항목이 공부로 남지 않는다', () => {
    const opts = startedBy('startMethod', 'sm2');
    const old = { ...opts, items: opts.items.map(({ isBreak, ...it }) => it) };
    const t = rest(old, { elapsedSec: 0 });
    const r = restoreTimerCore(t, t.totalSec + 5, 1000000);
    expect(r.kind).toBe('fastforward');
    expect(inStudyBreak(r.timer)).toBe(true);
    expect(seqFlipCore({ ...r.timer, elapsedSec: t.totalSec }, 1000000).session).toBeNull();
  });
});

test('언어를 바꿔 이름이 옮겨진 옛 ★의 휴식도 휴식이다 (2026-12-27)', () => {
  const load = require('../../i18n/__tests__/loadInLanguage');
  const old = { id: 'f', label: '52/17', seqBreak: 5, seqItems: [{ label: '집중', color: '#E8575A', min: 52 }, { label: '완전 휴식', color: '#B2BEC3', min: 17 }, { label: '쉬는시간', color: '#27AE60', min: 10 }] };
  const ko = seqStartFromFav(old);
  for (const l of ['en', 'ja', 'de', 'vi']) {
    const [moved] = load(l).load('src/i18n/ownNames.js').followNames({ settings: {}, favs: [old] }).favs;
    expect(moved.seqItems[1].label).not.toBe('완전 휴식');
    const got = seqStartFromFav(moved);
    expect([l, got.breakSec, got.items.map(it => it.isBreak)]).toEqual([l, ko.breakSec, [false, true, true]]);
    expect(seqFavFields({ seqItems: moved.seqItems.map(it => ({ ...it, totalSec: it.min * 60 })), seqBreakSec: 0 }).seqItems.map(it => it.isBreak)).toEqual([false, true, true]);
  }
  expect(isRestItem({ label: 'Full rest', color: '#B2BEC3' })).toBe(false); // 손으로 지은 같은 이름은 아니다
});
