// 뽀모도로 시작 시각 · 「오늘 공부」 · 연속모드 합계 · 플래너 주 (2026-12-14 점검).
// 화면·훅에서 실제 식과 함수만 AST로 꺼내 돌린다.
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const {
  pomoFlipCore, calcTimerResult, inStudyBreak, isStudying, recordStartedAt, restoreTimerCore, settleElapsed, spanEndFields, studyEndAt, freshHeldSets, staleHeldStop,
} = require('../timerCore');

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
// 선언의 값을 그 자리의 이름들(bindings)로 계산한다. useCallback이면 안쪽 함수를 꺼낸다.
const pick = (file, name, bindings = {}) => {
  const { source, ast } = parse(file);
  let { init } = findDeclarator(ast.program, name);
  if (init.type === 'CallExpression' && init.callee.name === 'useCallback') init = init.arguments[0];
  return new Function(...Object.keys(bindings), `return (${source.slice(init.start, init.end)});`)(...Object.values(bindings));
};

const MIN = 60 * 1000;
const T0 = Date.parse('2026-12-14T10:00:00');
const pomo = {
  id: 'p1', type: 'pomodoro', status: 'running', label: '수학', startedAt: T0, resumedAt: T0,
  elapsedSecAtResume: 0, elapsedSec: 0, pauseCount: 0, pomoPhase: 'work', pomoSet: 0,
  pomoWorkMin: 25, pomoBreakMin: 5,
};

describe('뽀모도로 2세트의 시작 시각', () => {
  const inBreak = pomoFlipCore(pomo, T0 + 25 * MIN).next;
  const second = pomoFlipCore(inBreak, T0 + 30 * MIN).next;

  test('타이머의 startedAt은 그대로 두고 세트 시작을 따로 적는다', () => {
    expect(second.startedAt).toBe(T0);
    expect(second.setStartedAt).toBe(T0 + 30 * MIN);
    expect(recordStartedAt(second)).toBe(T0 + 30 * MIN);
  });

  test('업데이트 전에 시작해 세트 시작이 없으면 지금 페이즈에서 역산한다', () => {
    const old = { ...second, setStartedAt: undefined, resumedAt: T0 + 40 * MIN, elapsedSecAtResume: 600 };
    expect(recordStartedAt(old)).toBe(T0 + 30 * MIN);
  });

  test('그 값은 복원할 때 한 번 적어 두어, 다시 일시정지해도 밀리지 않는다', () => {
    const old = { ...second, setStartedAt: undefined, resumedAt: T0 + 40 * MIN, elapsedSecAtResume: 600, elapsedSec: 600 };
    const restored = restoreTimerCore(old, 0, T0 + 41 * MIN).timer;
    expect(restored.setStartedAt).toBe(T0 + 30 * MIN);
    expect(recordStartedAt({ ...restored, resumedAt: T0 + 70 * MIN, elapsedSecAtResume: 660 })).toBe(T0 + 30 * MIN);
  });

  test('1세트와 리셋 뒤에는 startedAt을 쓴다', () => {
    expect(recordStartedAt(pomo)).toBe(T0);
    expect(recordStartedAt({ ...second, pomoSet: 0, startedAt: T0 + 90 * MIN })).toBe(T0 + 90 * MIN);
    expect(recordStartedAt({ type: 'free', startedAt: T0, setStartedAt: 1, pomoSet: 1 })).toBe(T0);
  });

  test('2세트를 중간에 끝내면 그 세트가 시작한 때로 기록하고, 중복 방지 열쇠는 전과 같다', () => {
    const record = jest.fn(() => 's1');
    const running = { ...second, elapsedSec: 600 };
    let updater;
    const stopTimer = pick('hooks/useAppState.js', 'stopTimer', {
      timersRef: { current: [running] }, lounge: { endWork: jest.fn() }, cancelTimerNotif: jest.fn(),
      stopFeedbackToast: jest.fn(), setTimers: fn => { updater = fn; }, inStudyBreak, recordStartedAt, settleElapsed, spanEndFields, studyEndAt, freshHeldSets, staleHeldStop,
      recordSessionInternal: record, focusModeRef: { current: 'screen_off' }, ultraRef: { current: {} },
      calcResult: calcTimerResult, RESULT_MODAL_MIN_SEC: 300, setCompletedResultData: jest.fn(),
      planResultExtras: () => ({}),
    });
    // 누른 시각 = 세트 시작 + 600초 (종료는 그 시각까지 경과를 확정한다, 점검 1-6)
    jest.spyOn(Date, 'now').mockReturnValue(T0 + 40 * MIN);
    stopTimer('p1');
    updater([running]);
    jest.restoreAllMocks();
    expect(record.mock.calls[0][0]).toMatchObject({
      startedAt: T0 + 30 * MIN, durationSec: 600, dedupeKey: `complete|p1|${T0}`,
    });
  });
});

const restItem = {
  id: 'q', type: 'sequence', status: 'running', seqPhase: 'work', seqIndex: 1, elapsedSec: 900,
  seqItems: [{ totalSec: 2400 }, { totalSec: 600, isBreak: true }],
};
const lap = { id: 'l', type: 'lap', status: 'running', elapsedSec: 5000 };
const pomoRest = { ...pomo, id: 'r', pomoPhase: 'break', elapsedSec: 200 };
const free = { id: 'f', type: 'free', status: 'running', elapsedSec: 120 };

describe('「오늘 공부」에 더하는 초', () => {
  test('휴식과 타임어택은 공부가 아니다', () => {
    expect([restItem, lap, pomoRest].map(isStudying)).toEqual([false, false, false]);
    expect(isStudying(free)).toBe(true);
  });

  test('집중 탭', () => {
    const sec = active => pick('screens/FocusScreen.js', 'maxRunning', { active, isStudying });
    expect(sec([restItem, lap, pomoRest, free])).toBe(120);
    expect(sec([lap, pomoRest])).toBe(0);
    expect(sec([])).toBe(0);
  });

  test('캐릭터 기분을 정하는 합계', () => {
    const timers = [restItem, lap, pomoRest, free];
    expect(pick('hooks/useAppState.js', 'runningTimers', { timers, isStudying })).toEqual([free]);
  });
});

test('연속모드를 다 마친 결과의 시간에는 휴식 항목이 들지 않는다', () => {
  const done = {
    ...restItem, seqTotal: 2, pauseCount: 0,
    seqItems: [{ totalSec: 2400 }, { totalSec: 600, isBreak: true }],
  };
  expect(calcTimerResult(done, 600).durationSec).toBe(2400);
});

test('플래너의 주간 날짜는 오늘이 바뀌면 다시 계산된다', () => {
  const { source, ast } = parse('screens/PlannerScreen.js');
  const { init } = findDeclarator(ast.program, 'weekDates');
  const deps = init.arguments[1];
  expect(source.slice(deps.start, deps.end)).toBe('[weekOffset, today]');
  expect(source).toMatch(/setInterval\(\(\) => \{ setNowY\(getNowY\(\)\); setToday\(getToday\(\)\); \}/);
});

describe('기록을 못 읽은 실행에서의 타이머 시작', () => {
  const run = (name, arg) => {
    const app = { setTimers: jest.fn(), showToastCustom: jest.fn() };
    const start = pick('hooks/useAppState.js', name, {
      ...app, isUnreadable: () => true, UNREAD_START_MSG: '읽지 못함', timersRef: { current: [] },
    });
    return { out: start(arg), ...app };
  };

  test.each([
    ['addTimer', { type: 'free' }, null],
    ['startSequence', { items: [{ label: '수학', totalSec: 600 }] }, false],
  ])('%s — 시작하지 않고 알린다', (name, arg, out) => {
    const r = run(name, arg);
    expect(r.out).toBe(out);
    expect(r.setTimers).not.toHaveBeenCalled();
    expect(r.showToastCustom).toHaveBeenCalledWith('읽지 못함', 'paengi');
  });
});
