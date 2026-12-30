// 백업 속 공부 기록 고르기 (점검 1-8 · 아스트라 재검토 P1-4 · P2-4)
const { cleanBackupSessions, cleanBackupSchedule, validPendingResult, isRealDateStr } = require('../backupCheck');
const { resultSessionId, nextPendingResult } = require('../pendingResults');
const { runAlreadyEnded } = require('../timerCore');

const ok = { id: 'a', date: '2026-12-19', durationSec: 600 };

// 목록인 줄 알고 도는 곳(플래너·통계·위젯)이 모두 멈췄다 (2026-12-29)
describe('주간 시간표는 모양이 틀린 칸만 걷고 일정은 남긴다', () => {
  const block = { id: 'b', label: '영어', start: '09:00', end: '10:00' };
  const clean = (extra) => cleanBackupSchedule({ enabled: true, tue: { fixed: [{ ...block, ...extra }], plans: [{ ...block, ...extra }] } });
  const want = (extra) => ({ enabled: true, tue: { fixed: [{ ...block, ...extra }], plans: [{ ...block, ...extra }] } });

  test('휴무 표(skipWeeks)는 글자의 목록이다', () => {
    ['2026-01-04', '', 5, true, {}].forEach(skipWeeks => expect(clean({ skipWeeks })).toEqual(want()));
    expect(clean({ skipWeeks: ['2026-12-27', 5, null, {}, '2026-12-20'] })).toEqual(want({ skipWeeks: ['2026-12-27', '2026-12-20'] }));
  });
  test('「이번 주만」(onlyWeek)은 글자다', () => {
    [5, true, {}, ['2026-12-27']].forEach(onlyWeek => expect(clean({ onlyWeek, skipWeeks: ['2026-12-20'] })).toEqual(want({ skipWeeks: ['2026-12-20'] })));
  });
  test('시각은 HH:MM이다 — 계획은 시간 미배치로 남고, 놓을 자리가 없는 고정 일정은 뺀다', () => {
    const { start, end, ...noTime } = block;
    [{ start: 800 }, { end: 900 }, { start: '아침' }, { start: {}, end: [] }, { start: true }].forEach(bad =>
      expect(clean(bad)).toEqual({ enabled: true, tue: { fixed: [], plans: [noTime] } }));
    expect(clean({ end: '24:00' })).toEqual(want({ end: '24:00' }));
    expect(clean({ start: null, end: null }).tue.plans).toEqual([{ ...block, start: null, end: null }]); // 앱이 적는 「시간 미배치」
    // 그대로 두면 플래너가 그 요일을 읽다 멈춘다
    const { planTotals, occupiedIntervalsForDay } = require('../../screens/planner/helpers');
    expect(() => occupiedIntervalsForDay(want({ start: 800 }), 'tue', '2026-12-27')).toThrow();
    expect(() => [occupiedIntervalsForDay(clean({ start: 800 }), 'tue', '2026-12-27'), planTotals(['2026-12-29'], clean({ start: 800 }), [])]).not.toThrow();
  });
  test('성한 것은 글자까지 그대로고, 요일 칸이 비었거나 깨져 있어도 멈추지 않는다', () => {
    const good = { enabled: true, sun: null, mon: 'x', tue: { order: 1, plans: [{ ...block, onlyWeek: '2026-12-27' }, { id: 'c', skipWeeks: [] }, { id: 'd', onlyWeek: null, skipWeeks: null }], fixed: [null, 'x'] }, wed: { fixed: 'x' }, thu: {} };
    expect(JSON.stringify(cleanBackupSchedule(good))).toBe(JSON.stringify(good));
  });
});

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
  const seq = { timerId: 't', resultId: 'sequence|t|1', seqSessionIds: ['a', 'b'], isSeq: true };
  expect(validPendingResult(pr)).toBe(true);
  expect(validPendingResult(seq)).toBe(true);
  // 연속모드 평가는 같은 타이머의 기록(seq|t|… · 중간 종료 complete|t|…)만 가리킨다
  const { sessions, repaired } = cleanBackupSessions([
    { ...ok, dedupeKey: 'seq|t|0|1', pendingResult: pr },
    { ...ok, id: 'b', dedupeKey: 'complete|t|2', pendingResult: seq },
  ]);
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
  const t = { id: 'seq', type: 'sequence', startedAt: 1000 };
  test('같은 실행의 종료', () => {
    expect(runAlreadyEnded(t, [{ dedupeKey: 'complete|seq|1000' }])).toBe(true);
  });
  test('같은 타이머의 더 나중 항목에서 끝냈어도 끝난 것이다', () => {
    expect(runAlreadyEnded(t, [{ dedupeKey: 'complete|seq|2500' }])).toBe(true);
  });
  test('다시 시작하기 전 옛 실행의 종료는 새 실행을 끝내지 않는다', () => {
    expect(runAlreadyEnded({ id: 'seq', startedAt: 5000 }, [{ dedupeKey: 'complete|seq|1000' }])).toBe(false);
  });
  test('연속모드가 아니면 열쇠가 똑같을 때만 — 시계를 뒤로 돌린 기기의 다시 시작을 버리지 않는다', () => {
    const cd = { id: 'cd', type: 'countdown', startedAt: 1000 };
    expect(runAlreadyEnded(cd, [{ dedupeKey: 'complete|cd|1000' }])).toBe(true);
    expect(runAlreadyEnded(cd, [{ dedupeKey: 'complete|cd|5000' }])).toBe(false);
  });
  test('항목이 자연스럽게 끝난 기록(seq|)·다른 타이머는 끝이 아니다', () => {
    expect(runAlreadyEnded(t, [{ dedupeKey: 'seq|seq|0|1000' }, { dedupeKey: 'complete|seq2|3000' }])).toBe(false);
  });
});

// 재검토 2 P1-A — 빈 평가 대기는 닫을 수 없는 평가 창을 띄우고, 남을 가리키면 「기록 삭제」가 남의 기록을 지운다
describe('평가 대기는 그 기록 자신을 가리켜야 한다', () => {
  const { pendingFitsSession } = require('../backupCheck');
  test.each([[{}], [{ seqSessionIds: [] }], [{ sessionId: '' }], [{ sessionId: 'other' }]])('%j는 걷는다', (pr) => {
    const { sessions, repaired } = cleanBackupSessions([{ ...ok, pendingResult: pr }]);
    expect(repaired).toBe(1);
    expect(sessions[0].pendingResult).toBeUndefined();
  });
  test('그 기록을 가리키는 평가·연속모드 평가는 남긴다', () => {
    expect(pendingFitsSession({ id: 'a', pendingResult: { sessionId: 'a' } })).toBe(true);
    expect(pendingFitsSession({ id: 'b', pendingResult: { seqSessionIds: ['a', 'b'], resultId: 'sequence|t|1' } })).toBe(true);
  });
});

test('앞부분만 맞는 깨진 실행 열쇠는 옛 규칙으로 — 시간이 다르면 둘 다 남긴다 (재검토 2 P2-C)', () => {
  for (const key of ['complete|', 'pomo|t', 'seq|t|bad']) {
    const a = { ...ok, dedupeKey: key, startedAt: 1 };
    expect(cleanBackupSessions([a, { ...a, id: 'b', durationSec: 900 }]).duplicates).toBe(0);
  }
  const good = { ...ok, dedupeKey: 'pomo|t|100|2', startedAt: 100 };
  expect(cleanBackupSessions([good, { ...good, id: 'b', durationSec: 900 }]).duplicates).toBe(1);
});

// 재검토 3 P1-1·P1-2
describe('평가 대상 id가 있어야 하고, 연속모드 평가는 제 타이머의 기록만', () => {
  test.each([[undefined, {}], [null, { resultId: null }], ['', { resultId: '' }]])('id %j의 평가 %j는 걷는다', (id, pr) => {
    const rec = { date: '2026-12-19', durationSec: 600, pendingResult: pr };
    if (id !== undefined) rec.id = id;
    const { sessions } = cleanBackupSessions([rec]);
    expect(sessions[0].pendingResult).toBeUndefined();
    expect(sessions[0].durationSec).toBe(600); // 기록은 남는다
  });

  test('남의 기록을 끼워 넣은 연속모드 평가는 걷는다 — 「기록 삭제」가 그 기록까지 지웠다', () => {
    const { sessions, repaired } = cleanBackupSessions([
      { id: 'b', durationSec: 600, dedupeKey: 'complete|z|1' },
      { id: 'a', durationSec: 600, dedupeKey: 'seq|q|1|100',
        pendingResult: { isSeq: true, timerId: 'q', resultId: 'sequence|q|100', seqSessionIds: ['b', 'a'] } },
    ]);
    expect(repaired).toBe(1);
    expect(sessions.map(s => s.id)).toEqual(['b', 'a']);
    expect(sessions[1].pendingResult).toBeUndefined();
  });

  test('한 기록 평가와 연속모드 평가가 섞인 것은 걷는다 — 평가는 남에게, 삭제는 나에게 갔다', () => {
    const { sessions } = cleanBackupSessions([
      { id: 'b', durationSec: 60, dedupeKey: 'seq|q|0|1' },
      { id: 'a', durationSec: 60, dedupeKey: 'seq|q|1|2', pendingResult: { sessionId: 'a', timerId: 'q', seqSessionIds: ['b'] } },
    ]);
    expect(sessions[1].pendingResult).toBeUndefined();
  });

  test('열쇠가 없는 옛 연속모드 기록이면 평가만 걷고 기록은 둔다', () => {
    const { sessions } = cleanBackupSessions([
      { id: 'b', durationSec: 60 },
      { id: 'a', durationSec: 60, pendingResult: { timerId: 'q', seqSessionIds: ['b', 'a'] } },
    ]);
    expect(sessions).toHaveLength(2);
    expect(sessions[1].pendingResult).toBeUndefined();
  });

  test('평가 창은 대상 id가 없는 평가를 고르지 않는다', () => {
    expect(nextPendingResult([{ id: 'x', pendingResult: {} }], [])).toBeNull();
    expect(nextPendingResult([{ id: 'x', pendingResult: { sessionId: 'x' } }], [])).toEqual({ sessionId: 'x' });
  });
});
