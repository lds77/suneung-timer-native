// 복귀·재개 때 알림을 거는 순서. 실제 AppProvider의 코드를 AST로 꺼내 대역을 끼워 돌린다
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const source = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8');
const ast = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] });
const provider = ast.program.body.find(n => n.declaration?.id?.name === 'AppProvider').declaration;
const evaluate = (node, bindings) =>
  new Function(...Object.keys(bindings), `return (${source.slice(node.start, node.end)});`)(...Object.values(bindings));
const callback = (name, bindings) => {
  const declaration = provider.body.body.flatMap(n => n.declarations || []).find(n => n.id.name === name);
  const init = declaration.init;
  return evaluate(init.type === 'CallExpression' ? init.arguments[0] : init, bindings);
};
const effect = (marker, bindings) => {
  const node = provider.body.body.find(n => n.expression?.callee?.name === 'useEffect'
    && source.slice(n.start, n.end).includes(marker));
  return evaluate(node.expression.arguments[0], bindings);
};
const { realRemainingSec, buildPhaseNotifSpecs, preciseElapsedSec, restartsFresh, freshStartPatch } = require('../timerCore');

afterEach(() => jest.useRealTimers());

test('시험 강도에서 챌린지를 풀면 알림은 재개한 시각부터 남은 시간으로 걸린다', () => {
  jest.useFakeTimers();
  const start = 1_000_000_000_000;
  // 10분 타이머: 8분 공부하고 나갔다가 45초 뒤 복귀(멈춤), 5초 뒤 챌린지를 푼다
  jest.setSystemTime(start + 530 * 1000);
  const paused = { id: 'c', label: '수학', type: 'countdown', status: 'paused', pausedByUltra: true,
    totalSec: 600, elapsedSec: 480, elapsedSecAtResume: 0, resumedAt: start };
  const timersRef = { current: [paused] };
  const scheduled = [];
  const dismiss = callback('dismissChallenge', {
    restoringRef: { current: false }, saveQueue: { persistIfBehind: jest.fn() }, sessionsRef: { current: [] },
    setUltraFocus: jest.fn(), settingsRef: { current: { ultraFocusLevel: 'exam' } }, timersRef,
    getRealRemainingSec: t => realRemainingSec(t), preciseElapsedSec, restartsFresh, freshStartPatch,
    scheduleTimerNotif: (id, label, sec) => scheduled.push(sec),
    scheduleAllPhaseNotifs: jest.fn(), scheduleCapNotif: jest.fn(),
    setTimers: update => { timersRef.current = update(timersRef.current); },
    applyFocusBrightness: jest.fn(), showToastCustom: jest.fn(),
  });
  dismiss();
  expect(scheduled).toEqual([120]);
  expect(timersRef.current[0]).toMatchObject({ status: 'running', pausedByUltra: false,
    elapsedSecAtResume: 480, resumedAt: start + 530 * 1000 });
  expect(realRemainingSec(timersRef.current[0])).toBe(120);
});

test('연속모드 재예약은 전환 때 담아 둔 모습이 아니라 지금 타이머로 한다', () => {
  jest.useFakeTimers();
  const start = 1_000_000_000_000;
  const base = { id: 's', type: 'sequence', status: 'running', seqTotal: 3, seqBreakSec: 60, elapsedSecAtResume: 0,
    seqItems: [{ label: 'A', totalSec: 600 }, { label: 'B', totalSec: 600 }, { label: 'C', totalSec: 600 }] };
  // 배경에서 첫 과목(10분)과 휴식(1분)이 지나 둘째 과목 1분째에 돌아왔다
  jest.setSystemTime(start + (660 + 60) * 1000);
  const staleBreak = { ...base, seqPhase: 'break', seqIndex: 0, totalSec: 600, resumedAt: start + 600 * 1000 };
  const now = { ...base, seqPhase: 'work', seqIndex: 1, totalSec: 600, resumedAt: start + 660 * 1000, elapsedSec: 60 };
  // 담아 둔 모습으로도 지난 페이즈를 건너뛰어 지금 모습과 같은 알림을 만든다 (점검 묶음 2 재검토 P2-2)
  expect(buildPhaseNotifSpecs(staleBreak)).toEqual(buildPhaseNotifSpecs(now));
  const scheduled = [];
  effect('seqRescheduleQueue.current.splice', {
    seqRescheduleQueue: { current: [staleBreak] }, timers: [now],
    scheduleAllPhaseNotifs: t => scheduled.push(buildPhaseNotifSpecs(t).length),
  })();
  expect(scheduled).toHaveLength(1);
  expect(scheduled[0]).toBeGreaterThan(0);
});

test('이번 복귀에서 멈춘 타이머의 알림은 다시 걸지 않는다', () => {
  // 복귀 처리는 AppState 리스너 안의 긴 코드라 통째로 돌릴 수 없어 연결을 본다
  const paused = source.indexOf('pausedOnReturn = true;');
  const strict = source.lastIndexOf('if (isStrict) {', paused);
  const guard = source.indexOf('if (gap > 1 && !pausedOnReturn) {');
  const reschedule = source.indexOf('scheduleTimerNotif(t.id, t.label, remain)', guard);
  expect(strict).toBeGreaterThan(0);
  expect(paused - strict).toBeLessThan(80);
  expect(guard).toBeGreaterThan(paused);
  expect(reschedule).toBeGreaterThan(guard);
  expect(reschedule - guard).toBeLessThan(300);
});
