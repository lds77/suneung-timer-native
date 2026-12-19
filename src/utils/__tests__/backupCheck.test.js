// 백업 속 공부 기록 고르기 (점검 1-8 · 아스트라 재검토 P1-4 · P2-4)
const { cleanBackupSessions, validPendingResult, isRealDateStr } = require('../backupCheck');
const { resultSessionId, nextPendingResult } = require('../pendingResults');
const { runAlreadyEnded } = require('../timerCore');

const ok = { id: 'a', date: '2026-12-19', durationSec: 600 };

test('평가 대기 정보만 깨진 기록은 그 칸만 걷고 기록은 살린다 (P1-4)', () => {
  const broken = { ...ok, pendingResult: { seqSessionIds: {} } };
  const { sessions, dropped, repaired } = cleanBackupSessions([broken]);
  expect(dropped).toBe(0);
  expect(repaired).toBe(1);
  expect(sessions[0]).toEqual(ok);
  // 걷기 전에는 평가 대상 계산이 앱을 죽였다
  expect(() => resultSessionId(broken.pendingResult)).toThrow();
  expect(() => nextPendingResult(sessions, [])).not.toThrow();
});

test('정상 평가 대기·연속모드 평가는 그대로 둔다', () => {
  const pr = { sessionId: 'a', timerId: 't', result: { density: 80 } };
  const seq = { resultId: 'sequence|t|1', seqSessionIds: ['a', 'b'], isSeq: true };
  expect(validPendingResult(pr)).toBe(true);
  expect(validPendingResult(seq)).toBe(true);
  const { sessions, repaired } = cleanBackupSessions([{ ...ok, pendingResult: pr }, { ...ok, id: 'b', pendingResult: seq }]);
  expect(repaired).toBe(0);
  expect(sessions[1].pendingResult).toBe(seq);
});

test('메모·이름이 글자가 아니면 그 칸만 걷는다 — 통계의 .trim()이 죽지 않게', () => {
  const { sessions, repaired } = cleanBackupSessions([{ ...ok, memo: { x: 1 }, label: 7 }]);
  expect(repaired).toBe(2);
  expect(sessions[0]).toEqual(ok);
});

test('id가 글자·숫자가 아니면 뺀다', () => {
  const { sessions, dropped } = cleanBackupSessions([{ ...ok, id: { bad: 1 } }, ok]);
  expect(dropped).toBe(1);
  expect(sessions).toEqual([ok]);
});

test('앱이 만든 실행 열쇠는 시간이 달라도 한 번만 (P2-4 — 앱의 평소 규칙과 같다)', () => {
  const a = { ...ok, dedupeKey: 'complete|t|100', startedAt: 100, durationSec: 600 };
  const b = { ...a, id: 'b', durationSec: 900 };
  const { sessions, duplicates } = cleanBackupSessions([a, b]);
  expect(duplicates).toBe(1);
  expect(sessions).toEqual([a]);
});

test('모르는 모양의 열쇠는 시작·시간까지 같을 때만 겹침이다', () => {
  const a = { ...ok, dedupeKey: 'legacy-1', startedAt: 100 };
  expect(cleanBackupSessions([a, { ...a, id: 'b', durationSec: 900 }]).duplicates).toBe(0);
  expect(cleanBackupSessions([a, { ...a, id: 'b' }]).duplicates).toBe(1);
});

test('날짜 칸이 없는 옛 기록·0초 기록은 남긴다', () => {
  const { sessions, dropped } = cleanBackupSessions([{ id: 'x', durationSec: 0 }, { id: 'y', durationSec: 300 }]);
  expect(dropped).toBe(0);
  expect(sessions).toHaveLength(2);
  expect(isRealDateStr('2026-02-29')).toBe(false);
  expect(isRealDateStr('2028-02-29')).toBe(true);
});

// 재검토 P2-2 — 연속모드는 항목마다 시작 시각이 바뀐다. A 항목 때의 스냅샷으로 B에서 끝낸 실행을 알아봐야 한다
describe('runAlreadyEnded', () => {
  const t = { id: 'seq', startedAt: 1000 };
  test('같은 실행의 종료', () => {
    expect(runAlreadyEnded(t, [{ dedupeKey: 'complete|seq|1000' }])).toBe(true);
  });
  test('같은 타이머의 더 나중 항목에서 끝냈어도 끝난 것이다', () => {
    expect(runAlreadyEnded(t, [{ dedupeKey: 'complete|seq|2500' }])).toBe(true);
  });
  test('다시 시작하기 전 옛 실행의 종료는 새 실행을 끝내지 않는다', () => {
    expect(runAlreadyEnded({ id: 'seq', startedAt: 5000 }, [{ dedupeKey: 'complete|seq|1000' }])).toBe(false);
  });
  test('항목이 자연스럽게 끝난 기록(seq|)·다른 타이머는 끝이 아니다', () => {
    expect(runAlreadyEnded(t, [{ dedupeKey: 'seq|seq|0|1000' }, { dedupeKey: 'complete|seq2|3000' }])).toBe(false);
  });
});
