// 할 일의 하루 · 못 한 일 · 완료 이력 (2026-12-02 Play 리뷰 — 새벽까지 공부하면 날짜가 넘어가
// 전날 할 일을 체크하지 못했고, 하지 못한 일을 통계에서 볼 수 없었다)
// 시각은 전부 로컬 시각 — new Date(년, 월-1, 일, 시, 분). 앱의 날짜 규칙(format.toDateStr)도 로컬이다.
import { todoDayOf } from '../format';
import {
  isTodayVisible, applyDailyTodoReset, currentTodoDay, todoDayStartHourOf, todoDayStartLabel,
  DEFAULT_TODO_DAY_START_HOUR, TODO_DAY_START_HOURS, recordTodoLog, TODO_LOG_MAX,
  mergeTodoMissed, TODO_MISSED_MAX,
} from '../todoUtils';

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime(); // 2026-12-d h:m (로컬)

describe('할 일의 하루 — 하루가 바뀌는 시각', () => {
  it('todoDayOf: 정한 시각 전이면 전날, 그 시각부터 그날', () => {
    expect(todoDayOf(at(3, 1, 30), 4)).toBe('2026-12-02');
    expect(todoDayOf(at(3, 3, 59), 4)).toBe('2026-12-02');
    expect(todoDayOf(at(3, 4, 0), 4)).toBe('2026-12-03');
    expect(todoDayOf(at(3, 23, 59), 4)).toBe('2026-12-03');
    expect(todoDayOf(at(3, 0, 0), 0)).toBe('2026-12-03'); // 자정 기준은 달력 날짜 그대로
    expect(todoDayOf(at(3, 0, 0))).toBe('2026-12-03');    // 시각 인자 없으면 자정
    expect(todoDayOf(new Date(2027, 0, 1, 2, 0).getTime(), 4)).toBe('2026-12-31'); // 해가 바뀌어도
    expect(todoDayOf(new Date(2026, 2, 1, 5, 59).getTime(), 6)).toBe('2026-02-28'); // 달이 바뀌어도
  });

  it('todoDayStartHourOf: 0~6 정수만 받고 나머지는 기본값', () => {
    expect(TODO_DAY_START_HOURS).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(TODO_DAY_START_HOURS).toContain(DEFAULT_TODO_DAY_START_HOUR);
    expect(todoDayStartHourOf({ todoDayStartHour: 0 })).toBe(0);
    expect(todoDayStartHourOf({ todoDayStartHour: 6 })).toBe(6);
    for (const bad of [undefined, null, 7, -1, 2.5, '4']) {
      expect(todoDayStartHourOf({ todoDayStartHour: bad })).toBe(DEFAULT_TODO_DAY_START_HOUR);
    }
    expect(todoDayStartHourOf(null)).toBe(DEFAULT_TODO_DAY_START_HOUR); // 위젯이 설정을 못 읽은 경우
  });

  it('todoDayStartLabel', () => {
    expect(todoDayStartLabel(0)).toBe('자정');
    expect(todoDayStartLabel(4)).toBe('새벽 4시');
  });

  it('currentTodoDay: 새벽 1시 반은 아직 전날, 정한 시각이 지나면 그날', () => {
    const s = { todoDayStartHour: 4, lastTodoResetDate: '2026-12-02' };
    expect(currentTodoDay(s, at(3, 1, 30))).toBe('2026-12-02');
    expect(currentTodoDay(s, at(3, 5, 0))).toBe('2026-12-03');
  });

  it('currentTodoDay: 설정을 늦춰도 이미 넘긴 하루는 뒤로 가지 않는다', () => {
    // 자정 기준으로 12/3로 넘긴 뒤 새벽 1시 반에 4시로 바꿈 → 12/2로 돌아가면 오늘 반복 항목이 지워진다
    const s = { todoDayStartHour: 4, lastTodoResetDate: '2026-12-03' };
    expect(currentTodoDay(s, at(3, 1, 30))).toBe('2026-12-03');
    expect(currentTodoDay(s, at(3, 4, 0))).toBe('2026-12-03');
    expect(currentTodoDay(s, at(4, 4, 0))).toBe('2026-12-04');
  });

  it('currentTodoDay: 설정을 앞당기면 바로 다음 날로 (리셋이 그 다음 복귀에 돈다)', () => {
    const s = { todoDayStartHour: 0, lastTodoResetDate: '2026-12-02' };
    expect(currentTodoDay(s, at(3, 1, 30))).toBe('2026-12-03');
  });

  it('currentTodoDay: 폰 시계를 되돌리면 지금 날짜를 따른다 (예전 동작)', () => {
    expect(currentTodoDay({ todoDayStartHour: 4, lastTodoResetDate: '2026-12-10' }, at(3, 10, 0))).toBe('2026-12-03');
    // 시계를 내일 새벽 5시로 돌려 확인(12/4로 넘김)한 뒤 오늘 밤 10시로 되돌림 — 하루 차이여도 붙잡지 않는다.
    // 붙잡으면 오늘 밤부터 내일 새벽 4시 넘어서까지 목록이 「12/4」에 묶여 리셋도 하루 밀린다
    expect(currentTodoDay({ todoDayStartHour: 4, lastTodoResetDate: '2026-12-04' }, at(3, 22, 0))).toBe('2026-12-03');
    expect(currentTodoDay({ todoDayStartHour: 4, lastTodoResetDate: '2026-12-04' }, at(4, 1, 0))).toBe('2026-12-04'); // 그 새벽은 붙잡음
  });

  it('currentTodoDay: 첫 실행(마지막 리셋 없음)·설정 없음도 동작', () => {
    expect(currentTodoDay({ todoDayStartHour: 4 }, at(3, 1, 30))).toBe('2026-12-02');
    expect(currentTodoDay(null, at(3, 12, 0))).toBe('2026-12-03');
  });

  it('isTodayVisible: 다른 목록의 완료 항목은 할 일의 하루로 「완료한 그날」을 본다', () => {
    const t = { id: 'x', scope: 'list_x', dueDate: '2026-12-02', done: true, completedAt: at(3, 1, 30) };
    expect(isTodayVisible(t, '2026-12-02', 4)).toBe(true);  // 새벽 1시 반 체크 = 12/2에 한 일
    expect(isTodayVisible(t, '2026-12-03', 4)).toBe(false);
    expect(isTodayVisible(t, '2026-12-03', 0)).toBe(true);  // 자정 기준이면 12/3
    expect(isTodayVisible(t, '2026-12-03')).toBe(true);     // 시각 인자 없으면 예전 그대로(자정)
  });
});

describe('recordTodoLog — 완료 이력', () => {
  const fixed = { id: 'f', text: '단어 30개', subjectLabel: '영어', subjectColor: '#5CB85C', scope: 'today' };

  it('같은 할 일을 다른 날 또 완료하면 두 날 모두 남는다 (고정 반복 할 일 — 예전엔 어제 기록이 지워졌다)', () => {
    let log = recordTodoLog([], fixed, true, '2026-12-01');
    log = recordTodoLog(log, fixed, true, '2026-12-02');
    expect(log.map(e => e.date)).toEqual(['2026-12-01', '2026-12-02']);
    expect(log[1]).toEqual({ id: 'f', date: '2026-12-02', text: '단어 30개', subjectLabel: '영어', subjectColor: '#5CB85C', scope: 'today' });
  });

  it('같은 날 두 번 체크해도 하나, 해제는 가장 최근 완료 하나만 거둔다', () => {
    let log = recordTodoLog([], fixed, true, '2026-12-01');
    log = recordTodoLog(log, fixed, true, '2026-12-02');
    log = recordTodoLog(log, fixed, true, '2026-12-02');
    expect(log.map(e => e.date)).toEqual(['2026-12-01', '2026-12-02']);
    log = recordTodoLog(log, fixed, false, '2026-12-02');
    expect(log.map(e => e.date)).toEqual(['2026-12-01']);
    expect(recordTodoLog([], fixed, false, '2026-12-02')).toEqual([]);
  });

  it('손상 항목은 버리고 상한을 지킨다', () => {
    const many = Array.from({ length: TODO_LOG_MAX }, (_, i) => ({ id: `t${i}`, date: '2026-11-01' }));
    const log = recordTodoLog([null, ...many], fixed, true, '2026-12-02');
    expect(log).toHaveLength(TODO_LOG_MAX);
    expect(log[log.length - 1].id).toBe('f');
    expect(log[0].id).toBe('t1');
    expect(recordTodoLog('망가진 값', fixed, true, '2026-12-02')).toHaveLength(1);
  });
});

describe('applyDailyTodoReset — 못 한 일 (missed)', () => {
  // 2026-07-10(금) 리셋, 넘어가는 날은 07-09(목)
  const TODAY = '2026-07-10';
  const ENDED = '2026-07-09';
  const opts = { today: TODAY, needsReset: true, endedDay: ENDED, startHour: 4 };
  const ids = (r) => r.todos.map(t => t.id);
  const list = [
    { id: 'n', text: '수학 30쪽', scope: 'today', done: false, subjectLabel: '수학', subjectColor: '#4A90D9' }, // 일반 → 다음 날로
    { id: 'i', text: '단어', scope: 'today', done: false, templateId: 'tm', createdDate: ENDED },             // 그날 반복 → 사라짐
    { id: 'old', text: '옛 반복', scope: 'today', done: false, templateId: 'tm', createdDate: '2026-07-08' }, // 다른 날 것 → 아님
    { id: 'r', text: '고정', scope: 'today', done: false, repeat: true },                                     // 고정 → 매일 다시
    { id: 'd', text: '한 일', scope: 'today', done: true, completedAt: 1 },                                   // 완료 → 아님
    { id: 'f', text: '예정', scope: 'today', done: false, dueDate: '2026-07-12' },                            // 미래 기한 → 아님
    { id: 'c', text: '기한 지난 목록', scope: 'list_x', done: false, dueDate: '2026-07-08' },                 // 다른 목록 기한 지남 → 다음 날로
    { id: 'x', text: '기한 없는 목록', scope: 'list_x', done: false },                                        // 오늘 탭에 없었다 → 아님
    { id: 'tm', text: '단어', isTemplate: true, repeatDays: [1] },                                              // 템플릿 → 아님
  ];

  it('그날 오늘 탭에 있었는데 체크하지 못한 일만, 다음 날로 넘어가는지와 함께', () => {
    const r = applyDailyTodoReset(list, opts);
    expect(r.missed).toEqual([
      { id: 'n', date: ENDED, text: '수학 30쪽', subjectLabel: '수학', subjectColor: '#4A90D9', scope: 'today', carried: true },
      { id: 'i', date: ENDED, text: '단어', subjectLabel: null, subjectColor: null, scope: 'today', carried: false },
      { id: 'r', date: ENDED, text: '고정', subjectLabel: null, subjectColor: null, scope: 'today', carried: false },
      { id: 'c', date: ENDED, text: '기한 지난 목록', subjectLabel: null, subjectColor: null, scope: 'list_x', carried: true },
    ]);
    // 할 일 목록 자체는 예전 리셋 규칙 그대로
    expect(ids(r)).toEqual(['n', 'r', 'f', 'c', 'x', 'tm']);
  });

  it('리셋이 아니거나, 넘어간 날을 모르거나, 시계를 되돌렸으면 남기지 않는다', () => {
    expect(applyDailyTodoReset(list, { ...opts, needsReset: false }).missed).toEqual([]);
    expect(applyDailyTodoReset(list, { ...opts, endedDay: null }).missed).toEqual([]);
    expect(applyDailyTodoReset(list, { ...opts, endedDay: '2026-07-11' }).missed).toEqual([]);
    expect(applyDailyTodoReset(list, { ...opts, endedDay: TODAY }).missed).toEqual([]);
  });

  it('예전 호출(넘어간 날 없이)은 missed가 비고 나머지는 그대로', () => {
    const r = applyDailyTodoReset(list, { today: TODAY, needsReset: true });
    expect(r.missed).toEqual([]);
    expect(ids(r)).toEqual(['n', 'r', 'f', 'c', 'x', 'tm']);
  });
});

describe('mergeTodoMissed', () => {
  const e = (id, date) => ({ id, date, text: id });

  it('같은 날·같은 할 일은 하나 — 새 것이 남는다', () => {
    const log = [e('a', '2026-12-01'), e('a', '2026-12-02')];
    const next = mergeTodoMissed(log, [{ ...e('a', '2026-12-02'), text: '새 것' }, e('b', '2026-12-02')]);
    expect(next.map(x => `${x.date}|${x.id}|${x.text}`)).toEqual(['2026-12-01|a|a', '2026-12-02|a|새 것', '2026-12-02|b|b']);
  });

  it('더할 것이 없으면 같은 배열 (상태 갱신·저장을 건너뛰게)', () => {
    const log = [e('a', '2026-12-01')];
    expect(mergeTodoMissed(log, [])).toBe(log);
    expect(mergeTodoMissed(log, undefined)).toBe(log);
    expect(mergeTodoMissed(null, [])).toEqual([]);
  });

  it('상한을 넘으면 오래된 것부터 버린다', () => {
    const many = Array.from({ length: TODO_MISSED_MAX }, (_, i) => e(`t${i}`, '2026-11-01'));
    const next = mergeTodoMissed(many, [e('new', '2026-12-02')]);
    expect(next).toHaveLength(TODO_MISSED_MAX);
    expect(next[0].id).toBe('t1');
    expect(next[next.length - 1].id).toBe('new');
  });
});

// 리뷰가 말한 밤을 그대로: 새벽 4시 기준, 12/2(수) 밤부터 12/3 새벽까지 공부
describe('시나리오 — 새벽까지 공부한 밤 (새벽 4시 기준)', () => {
  const tmpl = { id: 'tm', isTemplate: true, repeatDays: [3], text: '영단어 50개' }; // 수요일

  it('새벽 1시 반에도 12/2 할 일이 남아 체크하면 12/2 한 일, 아침에 못 한 일이 12/2로 남는다', () => {
    // 12/2 아침: 리셋으로 수요일 반복 항목이 생긴다
    let settings = { todoDayStartHour: 4, lastTodoResetDate: '2026-12-01' };
    let day = currentTodoDay(settings, at(2, 8));
    expect(day).toBe('2026-12-02');
    let r = applyDailyTodoReset([tmpl, { id: 'n', text: '수학 30쪽', scope: 'today', done: false }],
      { today: day, needsReset: true, endedDay: settings.lastTodoResetDate, startHour: 4 });
    let todos = r.todos;
    settings = { ...settings, lastTodoResetDate: day };
    const inst = todos.find(t => t.templateId === 'tm');
    expect(inst.createdDate).toBe('2026-12-02');

    // 12/3 새벽 1시 반: 앱을 다시 열어도 아직 12/2 — 리셋이 돌지 않고 반복 항목이 그대로 있다
    day = currentTodoDay(settings, at(3, 1, 30));
    expect(day).toBe('2026-12-02');
    expect(settings.lastTodoResetDate).toBe(day); // 앱의 리셋 조건(lastTodoResetDate !== 오늘)이 거짓
    r = applyDailyTodoReset(todos, { today: day, needsReset: false, startHour: 4 });
    expect(r.todos.some(t => t.id === inst.id)).toBe(true);
    expect(isTodayVisible(inst, day, 4)).toBe(true);
    // 체크하면 12/2 한 일로 남는다
    const log = recordTodoLog([], inst, true, currentTodoDay(settings, at(3, 1, 30)));
    expect(log[0].date).toBe('2026-12-02');
    todos = r.todos.map(t => t.id === inst.id ? { ...t, done: true, completedAt: at(3, 1, 30) } : t);

    // 12/3 아침 8시: 하루가 넘어가며 체크 못 한 「수학 30쪽」만 12/2의 못 한 일로 남는다
    day = currentTodoDay(settings, at(3, 8));
    expect(day).toBe('2026-12-03');
    r = applyDailyTodoReset(todos, { today: day, needsReset: true, endedDay: settings.lastTodoResetDate, startHour: 4 });
    expect(r.missed.map(m => [m.id, m.date, m.carried])).toEqual([['n', '2026-12-02', true]]);
    expect(mergeTodoMissed([], r.missed)).toHaveLength(1);
    // 12/3(목)에는 수요일 반복 항목이 없고, 「수학 30쪽」은 이어서 남는다
    expect(r.todos.filter(t => t.templateId === 'tm')).toEqual([]);
    expect(r.todos.some(t => t.id === 'n')).toBe(true);
  });

  it('자정 기준(0시)이면 예전처럼 새벽 1시 반에 이미 12/3 — 반복 항목이 지워지고 못 한 일로 남는다', () => {
    const settings = { todoDayStartHour: 0, lastTodoResetDate: '2026-12-02' };
    const day = currentTodoDay(settings, at(3, 1, 30));
    expect(day).toBe('2026-12-03');
    const inst = { id: 'i', text: '영단어 50개', scope: 'today', done: false, templateId: 'tm', createdDate: '2026-12-02' };
    const r = applyDailyTodoReset([tmpl, inst], { today: day, needsReset: true, endedDay: '2026-12-02', startHour: 0 });
    expect(r.todos.some(t => t.id === 'i')).toBe(false);
    expect(r.missed.map(m => m.id)).toEqual(['i']);
  });
});
