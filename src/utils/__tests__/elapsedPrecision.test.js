// 점검 1-6(초 미만 소실) · 1-4(뽀모도로 세트 시작) · 5-2(「0분 기록」 안내) — 2026-12-19
// 순수 함수는 그대로, 훅 콜백(일시정지·재개·종료·안내)은 AST로 꺼내 실제 식을 돌린다.
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const {
  wallElapsedSec, preciseElapsedSec, settleElapsed, spanEndFields, studyEndAt, freshHeldSets, staleHeldStop, pauseCarrySec, reachedPhaseTarget, restoreTimerCore,
  pomoFlipCore, shouldHoldPomoSet, buildSessionRecord, inStudyBreak, recordStartedAt, calcTimerResult,
  restartsFresh, freshStartPatch, POMO_ASK_AFTER_MS, runAlreadyEnded,
} = require('../timerCore');
const { validateManualEntry, liveStudySpans, durationEditClash, durationEditMessage } = require('../manualSession');
const { heldSetsReady } = require('../timerCore');
const { formatDuration } = require('../format');
const { activeRunningInfo } = require('../../widgets/widgetData');
const { cleanBackupSessions } = require('../backupCheck');
const { phaseEndAtMs, buildPhaseNotifSpecs, sessionSpans } = require('../timerCore');
const { pomoPhaseTargetSec } = require('../pomo');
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
      cancelTimerNotif: jest.fn(), setTimers, settleElapsed, spanEndFields, studyEndAt, freshHeldSets, staleHeldStop, pauseCarrySec, timersRef, reachedPhaseTarget,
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

describe('1-6 종료 안내와 기록이 같은 값을 쓴다 (실제 기준 RESULT_MODAL_MIN_SEC 300)', () => {
  const harness = (timer) => {
    const records = [];
    const timersRef = { current: [timer] };
    const toast = jest.fn();
    const modal = jest.fn();
    const stopFeedbackToast = callback('stopFeedbackToast', {
      inStudyBreak, settleElapsed, spanEndFields, studyEndAt, freshHeldSets, staleHeldStop, formatRecordedDuration, showToastCustom: toast, RESULT_MODAL_MIN_SEC: 300,
    });
    const bindings = {
      lounge: { endWork: jest.fn() }, timersRef, setTimers: update => { timersRef.current = update(timersRef.current); },
      recordSessionInternal: spec => { const r = buildSessionRecord(spec); records.push(r); return r.id; },
      setCompletedResultData: modal, calcResult: calcTimerResult, inStudyBreak, recordStartedAt, settleElapsed, spanEndFields, studyEndAt, freshHeldSets, staleHeldStop,
      focusModeRef: { current: 'screen_off' }, ultraRef: { current: {} },
      RESULT_MODAL_MIN_SEC: 300, cancelTimerNotif: jest.fn(), stopFeedbackToast, planResultExtras: () => ({}),
    };
    return { records, toast, modal, bindings, timersRef };
  };
  const run = (name, timer, nowMs) => {
    const h = harness(timer);
    const now = jest.spyOn(Date, 'now').mockReturnValue(nowMs);
    callback(name, h.bindings)(timer.id);
    now.mockRestore();
    return h;
  };

  // 마지막 틱은 299초였지만 누른 순간은 300.5초 — 예전에는 기록이 299초라 빠졌다
  test.each(['stopTimer', 'removeTimer'])('자유 타이머 %s: 300초로 기록하고 결과 창을 연다', (name) => {
    // T0-200초에 시작해 149초 공부 → 52초 멈춤 → T0+1초 재개
    const timer = { id: 'a', type: 'free', status: 'running', label: '수학', startedAt: T0 - 200 * S, resumedAt: T0 + 1 * S, elapsedSecAtResume: 149, elapsedSec: 299, pauseCount: 1 };
    const h = run(name, timer, T0 + 152.5 * S); // 149 + 151.5 = 300.5
    expect(h.records.map(r => r.durationSec)).toEqual([300]);
    expect(h.records[0].spanEndAt).toBe(T0 + 152.5 * S); // 실제 끝(멈춘 시간 포함)
    expect(h.toast).not.toHaveBeenCalled();
    if (name === 'stopTimer') expect(h.modal).toHaveBeenCalledTimes(1);
  });

  // 할 일 타이머: 안내 문구와 저장이 언제나 같은 값을 말한다 (29·30·45초, 마지막 틱은 1초 전)
  test.each([
    [29.6, [], '29초 · 30초 미만이라 기록되지 않았어요'],
    [30.2, [30], '30초 기록했어요'],
    [45.3, [45], '45초 기록했어요'],
  ])('할 일 %s초', (sec, recorded, message) => {
    for (const name of ['stopTimer', 'removeTimer']) {
      const timer = { id: 'b', type: 'free', status: 'running', label: '영어', todoId: 'todo', startedAt: T0, resumedAt: T0, elapsedSecAtResume: 0, elapsedSec: Math.floor(sec) - 1, pauseCount: 0 };
      const h = run(name, timer, T0 + sec * S);
      expect(h.records.map(r => r.durationSec)).toEqual(recorded);
      // 삭제는 남길 것이 있을 때만 안내한다(남지 않는 삭제는 조용하다)
      if (name === 'removeTimer' && !recorded.length) expect(h.toast).not.toHaveBeenCalled();
      else expect(h.toast).toHaveBeenCalledWith(message, recorded.length ? 'toru' : 'paengi');
    }
  });
});

describe('아스트라 검토 반영 (점검 묶음 2)', () => {
  const pauseResume = (timersRef) => {
    const setTimers = update => { timersRef.current = update(timersRef.current); };
    return {
      pause: callback('pauseTimer', {
        settingsRef: { current: {} }, focusModeRef: { current: 'screen_off' }, showToastCustom: jest.fn(),
        cancelTimerNotif: jest.fn(), setTimers, settleElapsed, spanEndFields, studyEndAt, freshHeldSets, staleHeldStop, pauseCarrySec, timersRef, reachedPhaseTarget,
      }),
      resume: callback('resumeTimer', {
        timersRef, setTimers, scheduleTimerNotif: jest.fn(), getRealRemainingSec: () => 0,
        scheduleAllPhaseNotifs: jest.fn(), scheduleCapNotif: jest.fn(), restartsFresh, freshStartPatch, preciseElapsedSec,
      }),
    };
  };

  test('P1-1 0.8초에 멈췄다 재개해 299.3초 더 하면 300초 — 새 시작으로 보지 않는다', () => {
    const timersRef = { current: [{ id: 'a', type: 'free', status: 'running', label: '수학', startedAt: T0, resumedAt: T0, elapsedSecAtResume: 0, elapsedSec: 0, pauseCount: 0 }] };
    const { pause, resume } = pauseResume(timersRef);
    const now = jest.spyOn(Date, 'now');
    now.mockReturnValue(T0 + 800); pause('a');
    expect(restartsFresh(timersRef.current[0])).toBe(false);
    now.mockReturnValue(T0 + 60 * S); resume('a');
    expect(timersRef.current[0]).toMatchObject({ startedAt: T0, elapsedSecAtResume: 0.8 });
    expect(wallElapsedSec(timersRef.current[0], T0 + 60 * S + 299_300)).toBe(300);
    now.mockRestore();
    // 리셋한 타이머(누적 0)는 그대로 새 시작이다
    expect(restartsFresh({ status: 'paused', resumedAt: null, elapsedSec: 0, elapsedSecAtResume: 0 })).toBe(true);
    expect(restartsFresh({ status: 'paused', resumedAt: null, elapsedSec: 0 })).toBe(true);
  });

  test('P2-1 세 구간 합이 정확히 30초·300초면 기록 기준에 닿는다, 29.999·299.999초는 아니다', () => {
    const sum = (segs) => {
      let t = { type: 'free', status: 'running', resumedAt: T0, elapsedSecAtResume: 0, elapsedSec: 0 };
      let at = T0;
      for (const seg of segs.slice(0, -1)) {
        at += Math.round(seg * 1000);
        const carry = pauseCarrySec(t, at);
        t = { ...t, status: 'paused', resumedAt: null, elapsedSec: Math.floor(carry), elapsedSecAtResume: carry };
        at += 5000;
        t = { ...t, status: 'running', resumedAt: at, elapsedSecAtResume: preciseElapsedSec(t, at) };
      }
      return wallElapsedSec(t, at + Math.round(segs[segs.length - 1] * 1000));
    };
    expect(sum([1.005, 8.040, 20.955])).toBe(30);
    expect(sum([86.115, 149.896, 63.989])).toBe(300);
    expect(sum([1.005, 8.040, 20.954])).toBe(29);
    expect(sum([86.115, 149.896, 63.988])).toBe(299);
  });

  test('P2-4 목표에 닿은 순간의 일시정지는 멈추지 않는다 — 틱이 완료한다', () => {
    const t = { id: 'c', type: 'countdown', status: 'running', label: '국어', totalSec: 300, startedAt: T0, resumedAt: T0, elapsedSecAtResume: 0, elapsedSec: 299, pauseCount: 0 };
    expect(reachedPhaseTarget(t, T0 + 300_050)).toBe(true);
    expect(reachedPhaseTarget(t, T0 + 299_950)).toBe(false);
    const timersRef = { current: [t] };
    const { pause } = pauseResume(timersRef);
    const now = jest.spyOn(Date, 'now').mockReturnValue(T0 + 300_050);
    pause('c');
    now.mockRestore();
    expect(timersRef.current[0]).toBe(t);
    // 혹시 멈춰도 목표를 넘는 누적은 남기지 않는다
    expect(pauseCarrySec(t, T0 + 300_050)).toBe(300);
  });

  test('P1-3 이미 기록한 세트·항목의 뒤처진 스냅샷은 끝난 실행으로 본다', () => {
    const pomo = { id: 'p', type: 'pomodoro', status: 'paused', startedAt: T0, resumedAt: null, elapsedSec: 300, elapsedSecAtResume: 300, pomoPhase: 'work', pomoSet: 0 };
    expect(runAlreadyEnded(pomo, [])).toBe(false);
    expect(runAlreadyEnded(pomo, [{ dedupeKey: `pomo|p|${T0}|0` }])).toBe(true);
    expect(runAlreadyEnded({ ...pomo, pomoPhase: 'break', pomoSet: 1 }, [{ dedupeKey: `pomo|p|${T0}|0` }])).toBe(false);
    // ★달리던 스냅샷은 끝난 실행이 아니다 — 전진하며 이미 기록한 세트는 건너뛰고 그 뒤 세트를 기록한다 (재검토 P1-1)
    expect(runAlreadyEnded({ ...pomo, status: 'running', resumedAt: T0, elapsedSecAtResume: 0 }, [{ dedupeKey: `pomo|p|${T0}|0` }])).toBe(false);
    const seq = { id: 's', type: 'sequence', status: 'paused', startedAt: T0, resumedAt: null, elapsedSec: 600, seqPhase: 'work', seqIndex: 1 };
    expect(runAlreadyEnded(seq, [{ dedupeKey: `seq|s|1|${T0}` }])).toBe(true);
    expect(runAlreadyEnded({ ...seq, status: 'running', resumedAt: T0 }, [{ dedupeKey: `seq|s|1|${T0}` }])).toBe(false);
    expect(runAlreadyEnded(seq, [{ dedupeKey: `seq|s|0|${T0 - 600_000}` }])).toBe(false);
    // 리셋해 0초로 멈춘 타이머는 옛 실행의 열쇠가 있어도 끝난 실행이 아니다
    const reset = { id: 'r', type: 'countdown', status: 'paused', startedAt: T0, resumedAt: null, elapsedSec: 0, elapsedSecAtResume: 0 };
    expect(runAlreadyEnded(reset, [{ dedupeKey: `complete|r|${T0}` }])).toBe(false);
  });

  test('P1-2 멈췄다 자동 완료한 뽀모도로 세트 뒤 다시 공부한 구간에는 직접 입력을 넣을 수 없다', () => {
    const at = (h, m) => new Date(2026, 11, 18, h, m).getTime();
    // 09:00 시작 → 09:10 멈춤 → 09:30 재개 → 09:45 자동 완료
    const t = { id: 'p', type: 'pomodoro', status: 'running', label: '수학', startedAt: at(9, 0), resumedAt: at(9, 30), elapsedSecAtResume: 600, elapsedSec: 1500, pomoPhase: 'work', pomoSet: 0, pomoWorkMin: 25, pomoBreakMin: 5, pauseCount: 1 };
    const record = buildSessionRecord(pomoFlipCore(t, at(9, 46)).workSession);
    expect(record).toMatchObject({ startedAt: at(9, 0), endedAt: at(9, 25), spanEndAt: at(9, 45), durationSec: 1500 });
    const check = (start, end) => validateManualEntry({ date: '2026-12-18', start, end, sessions: [record], now: at(12, 0) });
    expect(check('09:30', '09:45').ok).toBe(false);
    expect(check('09:46', '10:00').ok).toBe(true);
    // 멈춰 있던 09:10~09:30도 막는다 — 여러 번 멈췄어도 공부한 시간은 [시작, 실제 끝] 안에 있다 (넉넉히 막는다)
    expect(check('09:12', '09:28').ok).toBe(false);
    // 보류 세트도 같은 구간으로 막는다
    expect(liveStudySpans([{ ...t, pomoPhase: 'break', heldSets: [pomoFlipCore(t, at(9, 46)).workSession] }], at(12, 0)))
      .toEqual([{ startedAt: at(9, 0), endedAt: at(9, 45) }]);
  });

  test('P2-3 위젯은 앱과 같은 식으로 완료를 본다 (누적 149.8초 + 150.3초 = 300초)', () => {
    const t = { type: 'countdown', status: 'running', totalSec: 300, label: '국어', startedAt: T0, resumedAt: T0, elapsedSecAtResume: 149.8, elapsedSec: 299 };
    expect(wallElapsedSec(t, T0 + 150_300)).toBe(300);
    expect(activeRunningInfo(t, T0 + 150_300)).toBeNull();
    expect(activeRunningInfo(t, T0 + 150_100)).toEqual({ sec: 299, label: '국어' });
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
      inStudyBreak, settleElapsed, spanEndFields, studyEndAt, freshHeldSets, staleHeldStop, formatRecordedDuration, showToastCustom: toast, RESULT_MODAL_MIN_SEC: 300,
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
    expect(workSession.spanEndAt).toBe(at('2026-12-19T00:35:00'));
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
    expect(shouldHoldPomoSet(t, workSession, workSession.spanEndAt + POMO_ASK_AFTER_MS + 1)).toBe(true);
  });
});

describe('아스트라 재검토 반영 (점검 묶음 2)', () => {
  test('P1-3 하루 넘게 멈췄다 끝낸 세트도 실제 끝까지 막고, 방금 끝난 세트를 보류하지 않는다', () => {
    const at = (d, h, m) => new Date(2026, 11, d, h, m).getTime();
    // 18일 09:00 시작 → 09:10 멈춤 → 19일 09:30 재개 → 09:45 자동 완료
    const t = { id: 'p', type: 'pomodoro', status: 'running', label: '수학', startedAt: at(18, 9, 0), resumedAt: at(19, 9, 30), elapsedSecAtResume: 600, elapsedSec: 1500, pomoPhase: 'work', pomoSet: 0, pomoWorkMin: 25, pomoBreakMin: 5, pauseCount: 1 };
    const { workSession } = pomoFlipCore(t, at(19, 9, 46));
    expect(shouldHoldPomoSet(t, workSession, at(19, 9, 46))).toBe(false);
    const record = buildSessionRecord(workSession);
    expect(record).toMatchObject({ date: '2026-12-18', spanEndAt: at(19, 9, 45) });
    expect(validateManualEntry({ date: '2026-12-19', start: '09:30', end: '09:45', sessions: [record], now: at(19, 12, 0) }).ok).toBe(false);
    // 실제 끝 뒤는 막지 않는다
    expect(validateManualEntry({ date: '2026-12-19', start: '09:46', end: '10:30', sessions: [record], now: at(19, 12, 0) }).ok).toBe(true);
  });

  test('P2-1 멈춘 적 없이 밀리초 늦게 끝낸 기록은 구간을 따로 남기지 않는다 — 다음 분의 직접 입력이 된다', () => {
    const at = (h, m, s = 0, ms = 0) => new Date(2026, 11, 19, h, m, s, ms).getTime();
    const t = { type: 'free', status: 'running', resumedAt: at(9, 0), elapsedSecAtResume: 0, elapsedSec: 3600 };
    const record = buildSessionRecord({ startedAt: at(9, 0), durationSec: 3600, ...spanEndFields(at(10, 0, 0, 150)) });
    void t;
    expect(record.spanEndAt).toBeUndefined();
    expect(validateManualEntry({ date: '2026-12-19', start: '10:00', end: '10:15', sessions: [record], now: at(12, 0) }).ok).toBe(true);
  });

  test('P2-1 잊고 켜 둔 타이머를 줄이면 줄인 만큼 실제 끝도 앞당겨, 그 뒤에 직접 입력을 넣을 수 있다', () => {
    const at = (h, m) => new Date(2026, 11, 19, h, m).getTime();
    // 09:00 시작 → 09:30 공부 끝났는데 잊고 있다가 10:00에 멈춤 없이 종료 → 결과 창에서 30분으로 줄임
    let sessions = [{ id: 's', startedAt: at(9, 0), endedAt: at(10, 0), durationSec: 3600, spanEndAt: at(10, 0) + 5000, tailSec: 3605 }];
    const sessionsRef = { current: sessions };
    const edit = callback('updateSessionDuration', {
      sessionsRef, durationEditClash, setSessions: fn => { sessions = fn(sessions); }, setSubjects: jest.fn(),
    });
    expect(edit('s', 1800)).toBe(true);
    expect(sessions[0].spanEndAt).toBe(at(9, 30) + 5000);
    expect(sessions[0].tailSec).toBeUndefined();
    expect(validateManualEntry({ date: '2026-12-19', start: '09:35', end: '09:50', sessions, now: at(12, 0) }).ok).toBe(true);
  });

  test('P2-3 연속모드 0초 휴식도 목표에 닿은 것으로 본다 — 일시정지가 끼어들지 않고 틱이 바로 전환한다', () => {
    const t = { type: 'sequence', status: 'running', seqPhase: 'break', seqBreakSec: 0, totalSec: 300, resumedAt: T0, elapsedSecAtResume: 0, elapsedSec: 0 };
    expect(reachedPhaseTarget(t, T0 + 150)).toBe(true);
    expect(pauseCarrySec(t, T0 + 150)).toBe(0);
  });
});

describe('아스트라 재검토 2 반영 (점검 묶음 2) — [시작, 실제 끝]을 통째로 막는다', () => {
  const at = (h, m) => new Date(2026, 11, 18, h, m).getTime();
  const blocked = (record, start, end) => !validateManualEntry({ date: '2026-12-18', start, end, sessions: [record], now: at(12, 0) }).ok;

  test('P1-1 목표 전에 앱을 다시 열어 기준점이 바뀌어도 그 전 재개 구간을 막는다', () => {
    // 09:00 시작 → 09:10 멈춤 → 09:30 재개 → 09:40 앱 다시 열기(기준점 재설정) → 09:45 자동 완료
    const t = { id: 'c', type: 'countdown', status: 'running', totalSec: 1500, startedAt: at(9, 0), resumedAt: at(9, 30), elapsedSecAtResume: 600, elapsedSec: 1100 };
    const restored = restoreTimerCore(t, 0, at(9, 40)).timer;
    expect(restored.resumedAt).toBe(at(9, 40));
    const record = buildSessionRecord({ startedAt: restored.startedAt, durationSec: 1500, ...spanEndFields(phaseEndAtMs(restored, 1500)) });
    expect(record.spanEndAt).toBe(at(9, 45));
    expect(blocked(record, '09:30', '09:40')).toBe(true);
  });

  test('P1-2 두 번 멈춘 기록·이전 형식 기록도 중간 공부 구간을 막는다', () => {
    const twice = buildSessionRecord({ startedAt: at(9, 0), durationSec: 1500, spanEndAt: at(9, 55) });
    expect(blocked(twice, '09:30', '09:40')).toBe(true);
    expect(blocked(twice, '09:56', '10:10')).toBe(false);
  });

  test('P1-2 멈춘 채 그만하면 그만한 때까지 막는다', () => {
    const records = [];
    const timer = { id: 'f', type: 'free', status: 'paused', label: '수학', startedAt: at(9, 0), resumedAt: null, elapsedSecAtResume: 1500, elapsedSec: 1500, pauseCount: 2 };
    const timersRef = { current: [timer] };
    const stop = callback('stopTimer', {
      lounge: { endWork: jest.fn() }, timersRef, setTimers: update => { timersRef.current = update(timersRef.current); },
      recordSessionInternal: spec => { const r = buildSessionRecord(spec); records.push(r); return r.id; },
      setCompletedResultData: jest.fn(), calcResult: calcTimerResult, inStudyBreak, recordStartedAt, settleElapsed, spanEndFields, studyEndAt, freshHeldSets, staleHeldStop,
      focusModeRef: { current: 'screen_off' }, ultraRef: { current: {} },
      RESULT_MODAL_MIN_SEC: 300, cancelTimerNotif: jest.fn(), stopFeedbackToast: jest.fn(), planResultExtras: () => ({}),
    });
    const now = jest.spyOn(Date, 'now').mockReturnValue(at(10, 0));
    stop('f');
    now.mockRestore();
    expect(records[0]).toMatchObject({ durationSec: 1500, spanEndAt: at(10, 0) });
    expect(blocked(records[0], '09:30', '09:45')).toBe(true);
  });

  test('P2-1 일시정지는 상태가 반영되기 전에도 ref에서 바로 멈춘 것으로 보인다', () => {
    const t = { id: 'p', type: 'pomodoro', status: 'running', label: '수학', startedAt: T0, resumedAt: T0, elapsedSecAtResume: 0, elapsedSec: 200, pomoPhase: 'work', pomoSet: 0, pomoWorkMin: 5, pomoBreakMin: 1, pauseCount: 0 };
    const timersRef = { current: [t] };
    const pause = callback('pauseTimer', {
      settingsRef: { current: {} }, focusModeRef: { current: 'screen_off' }, showToastCustom: jest.fn(),
      cancelTimerNotif: jest.fn(), setTimers: jest.fn(), settleElapsed, pauseCarrySec, timersRef, reachedPhaseTarget,
    });
    const now = jest.spyOn(Date, 'now').mockReturnValue(T0 + 200_500);
    pause('p');
    now.mockRestore();
    expect(timersRef.current[0].status).toBe('paused'); // 백그라운드 재예약은 running만 고른다
  });

  test('P2-2 재개 알림은 재개 시각을 기준으로 건다', () => {
    const t = { id: 'p', type: 'pomodoro', status: 'paused', label: '수학', startedAt: T0, resumedAt: null, elapsedSecAtResume: 240, elapsedSec: 240, pomoPhase: 'work', pomoSet: 0, pomoWorkMin: 5, pomoBreakMin: 1, pauseCount: 1 };
    const timersRef = { current: [t] };
    const scheduled = [];
    const resume = callback('resumeTimer', {
      timersRef, setTimers: update => { timersRef.current = update(timersRef.current); },
      scheduleTimerNotif: jest.fn(), getRealRemainingSec: () => 0, scheduleAllPhaseNotifs: x => scheduled.push(x),
      scheduleCapNotif: jest.fn(), restartsFresh, freshStartPatch, preciseElapsedSec,
    });
    const now = jest.spyOn(Date, 'now').mockReturnValue(T0 + 600_000);
    resume('p');
    now.mockRestore();
    expect(scheduled[0]).toMatchObject({ status: 'running', resumedAt: T0 + 600_000, elapsedSecAtResume: 240 });
    expect(buildPhaseNotifSpecs(scheduled[0], T0 + 603_500)[0].absMs).toBe(T0 + 660_000); // 큐에서 3.5초 기다려도 그대로
  });

  test('재검토 3 P1-1 이미 기록한 첫 세트가 있어도 오래 비웠으면 뒤 세트를 확인 없이 기록하지 않는다', () => {
    // 09:00 시작 5분 공부·5분 휴식, 09:05 첫 세트는 이미 저장, 299초 스냅샷만 남은 채 12:06에 다시 연다
    const records = [];
    const t = { id: 'p', type: 'pomodoro', status: 'running', label: '수학', startedAt: T0, resumedAt: T0, elapsedSecAtResume: 0, elapsedSec: 299, pomoPhase: 'work', pomoSet: 0, pomoWorkMin: 5, pomoBreakMin: 5, pauseCount: 0 };
    const sessionsRef = { current: [{ dedupeKey: `pomo|p|${T0}|0` }] };
    const deps = {
      lounge: { beginPhase: jest.fn(), endWork: jest.fn() }, pomoFlipCore, shouldHoldPomoSet, pomoPhaseTargetSec,
      focusModeRef: { current: 'screen_off' }, ultraRef: { current: {} }, settingsRef: { current: {} },
      Vibration: { vibrate: jest.fn() }, seqFlip: jest.fn(), sessionsRef,
      recordPomoSet: (tt, w) => records.push(w),
    };
    deps.pomoFlip = callback('pomoFlip', deps);
    const reopenAt = T0 + (3 * 60 + 6) * 60 * 1000;
    const now = jest.spyOn(Date, 'now').mockReturnValue(reopenAt);
    const restored = restoreTimerCore(t, 0, reopenAt).timer;
    const after = callback('fastForwardPhases', deps)(restored);
    now.mockRestore();
    expect(records).toEqual([]); // 확인 없이 기록한 세트 없음
    expect(after.heldSets.length).toBe(16); // 모으는 것은 그대로 — 첫 세트 포함 (4세트마다 긴 휴식 15분)
    expect(freshHeldSets(after, sessionsRef.current)).toHaveLength(15); // 묻는 수는 이미 기록한 첫 세트를 뺀다
  });

  test('재검토 3 P1-2 배포본의 2세트 0초 멈춤 스냅샷은 이미 끝낸 실행이면 되살리지 않는다', () => {
    const snap = { id: 'p', type: 'pomodoro', status: 'paused', startedAt: T0, setStartedAt: T0 + 1800_000, resumedAt: null, elapsedSec: 0, elapsedSecAtResume: 0, pomoPhase: 'work', pomoSet: 1 };
    expect(restartsFresh(snap)).toBe(true);
    expect(runAlreadyEnded(snap, [{ dedupeKey: `complete|p|${T0}` }])).toBe(true);
    // 리셋해 1세트로 돌아간 것은 다시 시작하면 새 시각을 찍으니 그대로 둔다
    expect(runAlreadyEnded({ ...snap, pomoSet: 0, setStartedAt: undefined }, [{ dedupeKey: `complete|p|${T0}` }])).toBe(false);
  });

  test('재검토 3 P2-1 멈춰 둔 채 나중에 끝내면 멈춘 때까지만 막는다', () => {
    const records = [];
    const timersRef = { current: [{ id: 'f', type: 'free', status: 'running', label: '수학', todoId: 'todo', startedAt: at(9, 0), resumedAt: at(9, 0), elapsedSecAtResume: 0, elapsedSec: 59, pauseCount: 0 }] };
    const setTimers = update => { timersRef.current = update(timersRef.current); };
    const pause = callback('pauseTimer', {
      settingsRef: { current: {} }, focusModeRef: { current: 'screen_off' }, showToastCustom: jest.fn(),
      cancelTimerNotif: jest.fn(), setTimers, settleElapsed, pauseCarrySec, timersRef, reachedPhaseTarget,
    });
    const stop = callback('stopTimer', {
      lounge: { endWork: jest.fn() }, timersRef, setTimers,
      recordSessionInternal: spec => { const r = buildSessionRecord(spec); records.push(r); return r.id; },
      setCompletedResultData: jest.fn(), calcResult: calcTimerResult, inStudyBreak, recordStartedAt, settleElapsed, spanEndFields, studyEndAt,
      focusModeRef: { current: 'screen_off' }, ultraRef: { current: {} },
      RESULT_MODAL_MIN_SEC: 300, cancelTimerNotif: jest.fn(), stopFeedbackToast: jest.fn(), planResultExtras: () => ({}),
    });
    const now = jest.spyOn(Date, 'now');
    now.mockReturnValue(at(9, 1)); pause('f');
    // 멈춰 있는 동안은 지금까지 막는다 — 디스크에는 아직 달리는 스냅샷이 남아 있을 수 있다 (재검토 4 P1-2)
    expect(liveStudySpans(timersRef.current, at(11, 30))).toEqual([{ startedAt: at(9, 0), endedAt: at(11, 30) }]);
    now.mockReturnValue(at(12, 0)); stop('f');
    now.mockRestore();
    expect(records[0]).toMatchObject({ durationSec: 60 });
    expect(blocked(records[0], '10:00', '11:00')).toBe(false);
    expect(blocked(records[0], '09:00', '09:01')).toBe(true);
  });

  test('P2-4 손상된 백업의 실제 끝 칸은 버리고, 직접 입력 검사는 예외를 내지 않는다', () => {
    const bad = { id: 's', date: '2026-12-18', startedAt: at(9, 0), durationSec: 1500, spanEndAt: { toString: 1 } };
    const { sessions, repaired } = cleanBackupSessions([bad, { ...bad, id: 't', spanEndAt: at(8, 0) }]);
    expect(repaired).toBe(2);
    expect(sessions.every(s => s.spanEndAt === undefined)).toBe(true);
    expect(() => validateManualEntry({ date: '2026-12-18', start: '10:00', end: '10:30', sessions: [bad], now: at(12, 0) })).not.toThrow();
    expect(sessionSpans(bad)).toEqual([[at(9, 0), at(9, 25)]]);
  });
});

describe('아스트라 재검토 4 반영 (점검 묶음 2)', () => {
  const at = (h, m) => new Date(2026, 11, 18, h, m).getTime();
  test('P1-1 시간을 같게 확정하거나 늘리면 실제 끝까지 계속 막고, 줄이면 줄인 만큼 실제 끝을 앞당긴다 (재검토 5 P1-1)', () => {
    const base = { id: 's', startedAt: at(9, 0), endedAt: at(9, 25), durationSec: 1500, spanEndAt: at(10, 20) };
    const editWith = (newSec) => {
      let sessions = [{ ...base }];
      const edit = callback('updateSessionDuration', {
        sessionsRef: { current: sessions }, durationEditClash, setSessions: fn => { sessions = fn(sessions); }, setSubjects: jest.fn(),
      });
      expect(edit('s', newSec)).toBe(true);
      return sessions[0];
    };
    const check = (s, start, end) => validateManualEntry({ date: '2026-12-18', start, end, sessions: [s], now: at(12, 0) }).ok;
    expect(editWith(1500).spanEndAt).toBe(at(10, 20));
    expect(check(editWith(1500), '10:00', '10:20')).toBe(false);
    expect(check(editWith(1560), '10:00', '10:20')).toBe(false);
    expect(editWith(1560).spanEndAt).toBe(at(10, 21));
    // 1분 줄이면 실제 끝도 1분 앞당긴다 — 10:00~10:19는 그대로 막고 10:19~10:20만 풀린다
    expect(editWith(1440).spanEndAt).toBe(at(10, 19));
    expect(check(editWith(1440), '10:00', '10:19')).toBe(false);
    expect(check(editWith(1440), '10:19', '10:20')).toBe(true);
  });

  test('P2-1 확인창에 보여 준 세트만 기록하고, 그 뒤 모인 새 세트는 남겨 다시 묻는다', () => {
    const recorded = [];
    const held = [1, 2, 3].map(n => ({ dedupeKey: `pomo|p|${T0}|${n}`, durationSec: 300 }));
    const timersRef = { current: [{ id: 'p', type: 'pomodoro', status: 'running', heldSets: [{ dedupeKey: `pomo|p|${T0}|0`, durationSec: 300 }, ...held] }] };
    const toast = jest.fn();
    const resolve = callback('resolveHeldSets', {
      askingHeldRef: { current: true }, timersRef, setTimers: fn => { timersRef.current = fn(timersRef.current); },
      showToastCustom: toast, lounge: { endWork: jest.fn() }, cancelTimerNotif: jest.fn(), freshHeldSets, staleHeldStop,
      sessionsRef: { current: [{ dedupeKey: `pomo|p|${T0}|0` }] }, recordPomoSet: (t, w) => recorded.push(w.dedupeKey),
    });
    resolve('p', true, held.slice(0, 2).map(w => w.dedupeKey)); // 창에는 1·2세트를 보여 줬고 3세트는 그 뒤에 모였다
    expect(recorded).toEqual(held.slice(0, 2).map(w => w.dedupeKey));
    expect(toast).toHaveBeenCalledWith('2세트를 기록했어요', 'toru');
    expect(timersRef.current[0].heldSets).toEqual([held[2]]); // 이미 기록한 0세트는 남기지 않는다
  });
});

describe('아스트라 재검토 5 반영 (점검 묶음 2)', () => {
  const at = (h, m) => new Date(2026, 11, 18, h, m).getTime();
  test('P1-2 시간을 늘리는 구간은 실제 끝 뒤로 검사한다 — 휴식 중에 넣은 직접 입력과 겹치면 막는다', () => {
    // 09:00 시작 → 09:05 멈춤 → 10:00 재개 → 10:20 완료, 휴식 중 10:20~10:24 직접 입력
    const target = { id: 's', startedAt: at(9, 0), durationSec: 1500, spanEndAt: at(10, 20) };
    const manual = { id: 'm', manual: true, startedAt: at(10, 20), durationSec: 240 };
    expect(durationEditClash(target, 1740, [target, manual])).toBe(manual);
    expect(durationEditMessage(target, 1740, [target, manual])).toBe('직접 입력한 기록과 시간이 겹쳐서 더 늘릴 수 없어요');
    // 실제 끝이 없는 기록은 전과 같다
    expect(durationEditClash({ ...target, spanEndAt: undefined }, 1740, [manual])).toBeNull();
  });

  test('P1-3 이미 기록한 보류 목록을 든 끝난 타이머가 다른 타이머의 새 세트 확인을 막지 않는다', () => {
    const recorded = [0, 1].map(n => ({ dedupeKey: `pomo|a|${T0}|${n}`, durationSec: 300 }));
    const freshB = [0, 1].map(n => ({ dedupeKey: `pomo|b|${T0 + 1}|${n}`, durationSec: 300 }));
    const timers = [
      { id: 'a', status: 'completed', heldSets: recorded },
      { id: 'b', status: 'paused', heldSets: freshB },
    ];
    const alert = jest.fn();
    const source = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8');
    const node = provider.body.body.find(n => n.expression?.callee?.name === 'useEffect'
      && source.slice(n.start, n.end).includes('heldSetsReady'));
    const fx = node.expression.arguments[0];
    const bindings = { loading: false, askingHeldRef: { current: false }, isUnreadable: () => false, timers, heldSetsReady,
      formatDuration: s => `${s}초`, Alert: { alert }, resolveHeldSets: jest.fn(), freshHeldSets, staleHeldStop,
      sessionsRef: { current: recorded }, setTimers: jest.fn() };
    new Function(...Object.keys(bindings), `return (${source.slice(fx.start, fx.end)});`)(...Object.values(bindings))();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0][1]).toContain('2세트');
    alert.mock.calls[0][2][1].onPress();
    expect(bindings.resolveHeldSets).toHaveBeenCalledWith('b', true, freshB.map(w => w.dedupeKey));
  });
});

describe('아스트라 재검토 6 반영 (점검 묶음 2)', () => {
  const held = [1, 2, 3].map(n => ({ dedupeKey: `pomo|p|${T0}|${n}`, durationSec: 1500 }));
  const recorded = held.map(w => ({ id: `s${w.dedupeKey}`, dedupeKey: w.dedupeKey }));
  // 앞 세트 셋을 이미 기록한 채 뒤처진 스냅샷에서 되살아나 4세트 17분째 달리는 뽀모도로
  const revived = () => ({ id: 'p', type: 'pomodoro', status: 'running', label: '수학', startedAt: T0, setStartedAt: T0 + 5_400_000,
    resumedAt: T0 + 5_400_000, elapsedSecAtResume: 0, elapsedSec: 1020, pomoPhase: 'work', pomoSet: 3, pomoWorkMin: 25, pomoBreakMin: 5,
    pauseCount: 0, heldSets: held });
  const askAt = T0 + 5_400_000 + 1020 * S;

  test('P1-1 앞 세트를 다 기록한 채 되살아난 실행만, 기록될 시간만큼 묻는다', () => {
    expect(staleHeldStop(revived(), recorded, askAt)).toBe(1020);
    expect(staleHeldStop(revived(), recorded.slice(1), askAt)).toBe(0); // 아직 안 기록한 세트가 있으면 모은 세트 창이 묻는다
    expect(staleHeldStop({ ...revived(), heldSets: undefined }, recorded, askAt)).toBe(0); // 정상 실행
    expect(staleHeldStop({ ...revived(), pomoPhase: 'break' }, recorded, askAt)).toBe(0); // 휴식은 기록하지 않는다
    expect(staleHeldStop({ ...revived(), status: 'completed' }, recorded, askAt)).toBe(0);
    const short = { ...revived(), elapsedSec: 200 };
    expect(staleHeldStop(short, recorded, askAt - 820 * S)).toBe(0); // 5분 미만은 어차피 기록하지 않는다
    expect(staleHeldStop({ ...short, todoId: 't' }, recorded, askAt - 820 * S)).toBe(200); // 할 일은 30초부터
    expect(staleHeldStop({ ...revived(), type: 'countdown', totalSec: 3000 }, recorded, askAt)).toBe(0);
  });

  const stopHarness = () => {
    const records = [];
    const timersRef = { current: [revived()] };
    const alert = jest.fn();
    const toast = jest.fn();
    let stop;
    const b = {
      lounge: { endWork: jest.fn() }, timersRef, setTimers: update => { timersRef.current = update(timersRef.current); },
      recordSessionInternal: spec => { const r = buildSessionRecord(spec); records.push(r); return r.id; },
      setCompletedResultData: jest.fn(), calcResult: calcTimerResult, inStudyBreak, recordStartedAt, settleElapsed, spanEndFields, studyEndAt,
      freshHeldSets, staleHeldStop, reachedPhaseTarget, pauseCarrySec, sessionsRef: { current: recorded }, Alert: { alert },
      formatRecordedDuration, showToastCustom: toast, focusModeRef: { current: 'screen_off' }, ultraRef: { current: {} },
      stopTimer: (...a) => stop(...a),
      RESULT_MODAL_MIN_SEC: 300, cancelTimerNotif: jest.fn(), stopFeedbackToast: jest.fn(), planResultExtras: () => ({}),
    };
    stop = callback('stopTimer', b);
    return { stop, b, records, timersRef, alert, toast };
  };
  // 창을 띄운 뒤 시간이 흐르고 틱이 돈 것처럼 — 달리는 타이머만 경과를 올린다 (재검토 7: 시계만 돌리면 놓쳤다)
  const tickTo = (h, at) => {
    h.timersRef.current = h.timersRef.current.map(t => (t.status === 'running' ? settleElapsed(t, at) : t));
  };
  const askThen = (h, wait, pick) => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(askAt);
    h.stop('p');
    now.mockReturnValue(askAt + wait);
    tickTo(h, askAt + wait);
    if (pick != null) h.alert.mock.calls[0][2][pick].onPress();
    now.mockRestore();
  };

  test('P1-1 실제 stopTimer: 묻는 동안 멈춰 두고, 기록도 종료도 하지 않는다', () => {
    const h = stopHarness();
    askThen(h, 60 * S, null);
    expect(h.alert).toHaveBeenCalledTimes(1);
    expect(h.alert.mock.calls[0][1]).toContain('17분');
    expect(h.records).toEqual([]);
    const t = h.timersRef.current[0];
    expect(t.status).toBe('paused');
    expect(t.elapsedSec).toBe(1020); // 창을 보는 1분은 더하지 않는다 (재검토 7 P1-1)
    expect(t.pausedAt).toBe(askAt);
    expect(t.pauseCount).toBe(0); // 사용자가 누른 일시정지가 아니다
    expect(h.b.cancelTimerNotif).toHaveBeenCalledWith('p');
    expect(h.b.lounge.endWork).not.toHaveBeenCalled();
  });

  test('P1-1 「기록 안 함」: 기록 없이 끝내고 그렇게 알린다', () => {
    const h = stopHarness();
    askThen(h, 60 * S, 0);
    expect(h.records).toEqual([]);
    expect(h.timersRef.current[0].status).toBe('completed');
    expect(h.b.stopFeedbackToast).not.toHaveBeenCalled();
    expect(h.toast.mock.calls[0][0]).toContain('기록하지 않고');
    expect(h.b.lounge.endWork).toHaveBeenCalledTimes(1);
  });

  test('재검토 7 P1-1 「기록하기」: 창을 1분 띄워 두고 틱이 돌아도 물은 17분만 기록한다', () => {
    const h = stopHarness();
    askThen(h, 60 * S, 1);
    expect(h.alert).toHaveBeenCalledTimes(1); // 다시 묻지 않는다
    expect(h.records).toHaveLength(1);
    expect(h.records[0].durationSec).toBe(1020);
    expect(h.timersRef.current[0].status).toBe('completed');
    expect(h.b.stopFeedbackToast).toHaveBeenCalledTimes(1);
  });

  test('재검토 7 P1-2 창을 띄운 사이 다음 페이즈로 넘어갔으면 다른 세트를 기록하지 않는다', () => {
    const h = stopHarness();
    const now = jest.spyOn(Date, 'now').mockReturnValue(askAt);
    h.stop('p');
    // 멈춤이 걸리기 전에 다른 길(전환)이 세트를 바꿨다고 치자
    h.timersRef.current = h.timersRef.current.map(t => ({ ...t, status: 'running', pomoPhase: 'break', resumedAt: askAt, elapsedSecAtResume: 0, elapsedSec: 0 }));
    now.mockReturnValue(askAt + 320 * S);
    h.alert.mock.calls[0][2][1].onPress();
    now.mockRestore();
    expect(h.records).toEqual([]);
    expect(h.timersRef.current[0].status).toBe('running');
    expect(h.toast.mock.calls[0][0]).toContain('다시 눌러');
  });

  test('재검토 7 그사이 다른 길로 끝났으면 답해도 아무것도 하지 않는다 (「기록 안 함」 안내도 없다)', () => {
    for (const pick of [0, 1]) {
      const h = stopHarness();
      const now = jest.spyOn(Date, 'now').mockReturnValue(askAt);
      h.stop('p');
      h.timersRef.current = h.timersRef.current.map(t => ({ ...t, status: 'completed' }));
      h.alert.mock.calls[0][2][pick].onPress();
      now.mockRestore();
      expect(h.records).toEqual([]);
      expect(h.toast).not.toHaveBeenCalled();
      expect(h.b.lounge.endWork).not.toHaveBeenCalled();
    }
  });

  test('재검토 8 P2 창을 띄운 사이 다시 재개했으면 그 답은 쓰지 않는다', () => {
    for (const pick of [0, 1]) {
      const h = stopHarness();
      const now = jest.spyOn(Date, 'now').mockReturnValue(askAt);
      h.stop('p');
      // 다른 경로가 같은 세트를 재개하고 1분이 흘렀다
      h.timersRef.current = h.timersRef.current.map(t => ({ ...t, status: 'running', resumedAt: askAt + 5 * S, pausedAt: null }));
      now.mockReturnValue(askAt + 65 * S);
      tickTo(h, askAt + 65 * S);
      h.alert.mock.calls[0][2][pick].onPress();
      now.mockRestore();
      expect(h.records).toEqual([]);
      expect(h.timersRef.current[0].status).toBe('running');
      expect(h.toast.mock.calls[0][0]).toContain('다시 눌러');
    }
  });

  test('재검토 7 이미 멈춰 둔 타이머를 끝낼 때도 묻고, 답하면 멈춘 그대로 기록한다', () => {
    const h = stopHarness();
    h.timersRef.current = [{ ...revived(), status: 'paused', resumedAt: null, elapsedSecAtResume: 1020, pausedAt: askAt, pauseCount: 1 }];
    const now = jest.spyOn(Date, 'now').mockReturnValue(askAt + 600 * S);
    h.stop('p');
    expect(h.b.cancelTimerNotif).not.toHaveBeenCalled(); // 이미 멈춰 있다
    h.alert.mock.calls[0][2][1].onPress();
    now.mockRestore();
    expect(h.records).toHaveLength(1);
    expect(h.records[0].durationSec).toBe(1020);
  });

  test('P2-1 통계 화면의 끝 시각은 직접 입력이 막는 끝과 같다 (sessionSpanEnd)', () => {
    const read = p => fs.readFileSync(path.join(__dirname, '../../', p), 'utf8');
    const stats = read('screens/StatsScreen.js');
    const day = read('screens/stats/components/DayDetail.js');
    for (const src of [stats, day]) expect(src).not.toMatch(/formatHM\(sess\.startedAt \+ \(sess\.durationSec/);
    expect(stats.split('formatHM(sessionSpanEnd(sess))').length - 1).toBe(3);
    expect(day).toContain('formatHM(sessionSpanEnd(sess))');
  });
});
