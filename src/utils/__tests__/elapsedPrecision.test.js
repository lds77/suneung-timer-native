// 점검 1-6(초 미만 소실) · 1-4(뽀모도로 세트 시작) · 5-2(「0분 기록」 안내) — 2026-12-19
// 순수 함수는 그대로, 훅 콜백(일시정지·재개·종료·안내)은 AST로 꺼내 실제 식을 돌린다.
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const {
  wallElapsedSec, preciseElapsedSec, settleElapsed, pauseCarrySec, restoreTimerCore,
  pomoFlipCore, shouldHoldPomoSet, buildSessionRecord, inStudyBreak, recordStartedAt, calcTimerResult,
  restartsFresh, freshStartPatch, POMO_ASK_AFTER_MS,
} = require('../timerCore');
const { formatRecordedDuration } = require('../format');

const source = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8');
const ast = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] });
const provider = ast.program.body.find(n => n.declaration?.id?.name === 'AppProvider').declaration;
const callback = (name, bindings) => {
  const declaration = provider.body.body.flatMap(n => n.declarations || []).find(n => n.id.name === name);
  const fn = declaration.init.type === 'CallExpression' ? declaration.init.arguments[0] : declaration.init;
  return new Function(...Object.keys(bindings), `return (${source.slice(fn.start, fn.end)});`)(...Object.values(bindings));
};

const T0 = 1_800_000_000_000;
const S = 1000;

describe('1-6 초 미만이 일시정지마다 사라지지 않는다', () => {
  test('누적(소수)과 이번 구간을 더한 뒤 한 번만 내린다', () => {
    const t = { status: 'running', resumedAt: T0, elapsedSecAtResume: 149.8, elapsedSec: 149 };
    expect(wallElapsedSec(t, T0 + 150.8 * S)).toBe(300); // 예전 식: 149.8 + 150 = 299.8
    // 누적이 정수면 예전과 같다
    expect(wallElapsedSec({ ...t, elapsedSecAtResume: 120 }, T0 + 90.5 * S)).toBe(210);
  });

  test('멈춘 타이머: 남긴 누적이 표시와 맞을 때만 쓰고, 어긋나면 표시를 믿는다', () => {
    expect(preciseElapsedSec({ status: 'paused', elapsedSec: 149, elapsedSecAtResume: 149.8 })).toBe(149.8);
    expect(preciseElapsedSec({ status: 'paused', elapsedSec: 0, elapsedSecAtResume: 149.8 })).toBe(0);
    // 옛 resumedAt을 든 채 멈춘 타이머(울트라 이탈 정지)는 달리는 것으로 보지 않는다
    expect(preciseElapsedSec({ status: 'paused', resumedAt: T0 - 600 * S, elapsedSec: 600, elapsedSecAtResume: 0 }, T0)).toBe(600);
  });

  test('지금까지 확정: 뒤로 가지 않고 페이즈 목표를 넘지 않는다', () => {
    const cd = { type: 'countdown', status: 'running', totalSec: 300, resumedAt: T0, elapsedSecAtResume: 0, elapsedSec: 299 };
    expect(settleElapsed(cd, T0 + 299.4 * S).elapsedSec).toBe(299);
    expect(settleElapsed(cd, T0 + 312 * S).elapsedSec).toBe(300);
    expect(settleElapsed({ ...cd, elapsedSec: 299 }, T0 + 10 * S).elapsedSec).toBe(299); // 뒤로 안 감
    const paused = { ...cd, status: 'paused', resumedAt: null };
    expect(settleElapsed(paused, T0 + 999 * S)).toBe(paused);
  });

  test('일시정지 → 재개 → 다시 일시정지가 실제 훅에서 300초를 남긴다 (149.8 + 150.8)', () => {
    const timersRef = { current: [{ id: 'a', type: 'free', status: 'running', label: '수학', startedAt: T0, resumedAt: T0, elapsedSecAtResume: 0, elapsedSec: 149, pauseCount: 0 }] };
    const setTimers = update => { timersRef.current = update(timersRef.current); };
    const pause = callback('pauseTimer', {
      settingsRef: { current: {} }, focusModeRef: { current: 'screen_off' }, showToastCustom: jest.fn(),
      cancelTimerNotif: jest.fn(), setTimers, settleElapsed, pauseCarrySec,
    });
    const resume = callback('resumeTimer', {
      timersRef, setTimers, scheduleTimerNotif: jest.fn(), getRealRemainingSec: () => 0,
      scheduleAllPhaseNotifs: jest.fn(), scheduleCapNotif: jest.fn(), restartsFresh, freshStartPatch, preciseElapsedSec,
    });
    const now = jest.spyOn(Date, 'now');
    now.mockReturnValue(T0 + 149.8 * S); pause('a');
    expect(timersRef.current[0]).toMatchObject({ status: 'paused', elapsedSec: 149, elapsedSecAtResume: 149.8 });
    now.mockReturnValue(T0 + 1000 * S); resume('a');
    expect(timersRef.current[0].elapsedSecAtResume).toBe(149.8);
    now.mockReturnValue(T0 + 1150.8 * S); pause('a');
    expect(timersRef.current[0].elapsedSec).toBe(300);
    now.mockRestore();
  });

  test('복원은 달리던 타이머를 resumedAt으로 다시 재서 초 미만을 두 번 버리지 않는다', () => {
    const t = { id: 'a', type: 'free', status: 'running', resumedAt: T0, elapsedSecAtResume: 0.6, elapsedSec: 200 };
    const plan = restoreTimerCore(t, 99, T0 + 299.5 * S);
    expect(plan.kind).toBe('resume');
    expect(plan.timer.elapsedSec).toBe(300);
    expect(plan.timer.elapsedSecAtResume).toBeCloseTo(300.1, 5);
    // 멈춘 타이머의 남은 초 미만은 그대로 잇는다
    const p = restoreTimerCore({ ...t, status: 'paused', resumedAt: null, elapsedSec: 149, elapsedSecAtResume: 149.8 }, 99, T0);
    expect(p.timer).toMatchObject({ elapsedSec: 149, elapsedSecAtResume: 149.8 });
  });

  test('299.999초는 5분이 아니다', () => {
    const t = { type: 'free', status: 'running', resumedAt: T0, elapsedSecAtResume: 0, elapsedSec: 299 };
    expect(settleElapsed(t, T0 + 299_999).elapsedSec).toBe(299);
  });
});

describe('1-6 종료 안내와 기록이 같은 값을 쓴다', () => {
  const harness = (timer) => {
    const records = [];
    const timersRef = { current: [timer] };
    const toast = jest.fn();
    const stopFeedbackToast = callback('stopFeedbackToast', {
      inStudyBreak, settleElapsed, formatRecordedDuration, showToastCustom: toast, RESULT_MODAL_MIN_SEC: 1500,
    });
    const bindings = {
      lounge: { endWork: jest.fn() }, timersRef, setTimers: update => { timersRef.current = update(timersRef.current); },
      recordSessionInternal: spec => { const r = buildSessionRecord(spec); records.push(r); return r.id; },
      setCompletedResultData: jest.fn(), calcResult: calcTimerResult, inStudyBreak, recordStartedAt, settleElapsed,
      focusModeRef: { current: 'screen_off' }, ultraRef: { current: {} },
      RESULT_MODAL_MIN_SEC: 1500, cancelTimerNotif: jest.fn(), stopFeedbackToast, planResultExtras: () => ({}),
    };
    return { records, toast, bindings, timersRef };
  };

  // 마지막 틱은 299초였지만 누른 순간은 300.x초 — 예전에는 안내 「5분 기록했어요」, 기록은 299초라 빠졌다
  const timer = { id: 'a', type: 'free', status: 'running', label: '수학', startedAt: T0, resumedAt: T0 + 1 * S, elapsedSecAtResume: 149, elapsedSec: 299, pauseCount: 1 };

  test.each(['stopTimer', 'removeTimer'])('%s', (name) => {
    const h = harness(timer);
    const now = jest.spyOn(Date, 'now').mockReturnValue(T0 + 152.5 * S); // 149 + 151.5 = 300.5
    callback(name, h.bindings)('a');
    now.mockRestore();
    expect(h.records.map(r => r.durationSec)).toEqual([300]);
    expect(h.toast).toHaveBeenCalledWith('5분 기록했어요', 'toru');
  });
});

describe('5-2 1분 미만은 초로 말한다', () => {
  test('형식', () => {
    expect(formatRecordedDuration(45)).toBe('45초');
    expect(formatRecordedDuration(0)).toBe('0초');
    expect(formatRecordedDuration(59.9)).toBe('59초');
    expect(formatRecordedDuration(60)).toBe('1분');
    expect(formatRecordedDuration(3725)).toBe('1시간 2분');
  });

  test('할 일 타이머 45초: 「45초 기록했어요」, 20초: 「20초 · 30초 미만이라 기록되지 않았어요」', () => {
    const toast = jest.fn();
    const stopFeedbackToast = callback('stopFeedbackToast', {
      inStudyBreak, settleElapsed, formatRecordedDuration, showToastCustom: toast, RESULT_MODAL_MIN_SEC: 300,
    });
    const base = { type: 'free', status: 'running', todoId: 'todo', resumedAt: T0, elapsedSecAtResume: 0 };
    stopFeedbackToast({ ...base, elapsedSec: 45 }, T0 + 45.3 * S);
    stopFeedbackToast({ ...base, elapsedSec: 20 }, T0 + 20.2 * S);
    expect(toast.mock.calls).toEqual([
      ['45초 기록했어요', 'toru'],
      ['20초 · 30초 미만이라 기록되지 않았어요', 'paengi'],
    ]);
  });
});

describe('1-4 뽀모도로 세트는 실제로 시작한 날로 기록한다', () => {
  const at = (s) => new Date(s).getTime();
  test('23:50에 시작해 자정 넘어 20분 멈췄다 끝낸 첫 세트는 전날 기록이다', () => {
    const start = at('2026-12-18T23:50:00');
    // 23:50~00:00 10분 공부 → 20분 멈춤 → 00:20 재개, 15분 더 해서 00:35에 끝
    const t = {
      id: 'p', type: 'pomodoro', status: 'running', label: '수학', startedAt: start,
      resumedAt: at('2026-12-19T00:20:00'), elapsedSecAtResume: 600, elapsedSec: 1500,
      pomoPhase: 'work', pomoSet: 0, pomoWorkMin: 25, pomoBreakMin: 5, pauseCount: 1,
    };
    const { workSession } = pomoFlipCore(t, at('2026-12-19T00:36:00'));
    expect(workSession.startedAt).toBe(start);
    expect(workSession.phaseEndedAt).toBe(at('2026-12-19T00:35:00'));
    expect(workSession.dedupeKey).toBe(`pomo|p|${start}|0`);
    expect(buildSessionRecord(workSession).date).toBe('2026-12-18');
  });

  test('오래 묻기 판단은 실제 페이즈 종료로 한다 — 멈췄다 끝낸 세트를 방금 끝났는데 보류하지 않는다', () => {
    const start = T0 - 5 * 3600 * S; // 5시간 전 시작, 4시간 넘게 멈췄다가 방금 끝남
    const t = {
      id: 'p', type: 'pomodoro', status: 'running', startedAt: start,
      resumedAt: T0 - 60 * S - 24 * 60 * S, elapsedSecAtResume: 60, elapsedSec: 1500,
      pomoPhase: 'work', pomoSet: 0, pomoWorkMin: 25, pomoBreakMin: 5, pauseCount: 1,
    };
    const { workSession } = pomoFlipCore(t, T0 + 30 * S);
    expect(T0 - (workSession.startedAt + workSession.durationSec * S)).toBeGreaterThan(POMO_ASK_AFTER_MS);
    expect(shouldHoldPomoSet(t, workSession, T0 + 30 * S)).toBe(false);
    expect(shouldHoldPomoSet(t, workSession, workSession.phaseEndedAt + POMO_ASK_AFTER_MS + 1)).toBe(true);
  });
});
