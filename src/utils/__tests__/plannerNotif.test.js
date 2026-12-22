// 플래너 알림 목록 — 오늘 무엇을 몇 시에 울릴까 (2026-12-22, 규칙은 useAppState에서 그대로 옮김)
import { buildPlannerNotifSpecs, donePlansKey, plannerDayKey, isPlannerNotifId } from '../plannerNotif';

// 2026-12-22는 화요일, 그 주의 시작(일요일)은 12-20
const at = (h, m = 0, day = 22) => new Date(2026, 11, day, h, m).getTime();
const plan = (over = {}) => ({ id: 'p1', label: '수학', start: '15:00', end: '16:00', targetMin: 60, ...over });
const school = (over = {}) => ({ id: 'f1', label: '학교', start: '08:20', end: '15:30', ...over });
const week = (days) => ({ enabled: true, ...days });
const build = (days, now, sessions = []) => buildPlannerNotifSpecs({ weeklySchedule: week(days), sessions, now });
const brief = (specs) => specs.map(s => [s.id, new Date(s.atMs).getHours() * 100 + new Date(s.atMs).getMinutes()]);

describe('buildPlannerNotifSpecs', () => {
  it('고정 일정 끝 10분 뒤, 계획 10분 전과 정각', () => {
    const specs = build({ tue: { fixed: [school()], plans: [plan({ start: '17:00' })] } }, at(9));
    expect(brief(specs)).toEqual([['planner-fixedend-f1', 1540], ['planner-pre-p1', 1650], ['planner-start-p1', 1700]]);
    expect(specs.map(s => s.body)).toEqual([
      '학교 끝! 오늘 남은 계획 확인해볼까요?', '수학 시작 10분 남았어요! 준비해볼까요?', '수학 시작 시간이에요! 지금 바로 시작해볼까요?',
    ]);
  });
  it('오늘 요일 것만 만든다', () => {
    const days = { mon: { plans: [plan({ id: 'mon' })] }, tue: { plans: [plan({ id: 'tue' })] }, wed: { plans: [plan({ id: 'wed' })] } };
    expect(brief(build(days, at(9))).map(([id]) => id)).toEqual(['planner-pre-tue', 'planner-start-tue']);
    expect(brief(build(days, at(9, 0, 23))).map(([id]) => id)).toEqual(['planner-pre-wed', 'planner-start-wed']);
  });
  it('지난 시각은 뺀다 — 14:55에 켜면 정각만, 15:00 정각에는 없음', () => {
    const days = { tue: { plans: [plan()] } };
    expect(brief(build(days, at(14, 55)))).toEqual([['planner-start-p1', 1500]]);
    expect(build(days, at(15))).toEqual([]);
  });
  it('시간을 안 정한 계획은 시작 알림이 없지만 고정 일정 끝 알림의 「남은 계획」에는 든다', () => {
    const days = { tue: { fixed: [school()], plans: [plan({ start: null, end: null })] } };
    expect(brief(build(days, at(9)))).toEqual([['planner-fixedend-f1', 1540]]);
    expect(build({ tue: { fixed: [school()], plans: [] } }, at(9))).toEqual([]);
  });
  it('목표의 80%를 채운 계획은 뺀다 — 어제 기록과 다른 계획의 기록은 세지 않는다', () => {
    const days = { tue: { fixed: [school()], plans: [plan({ start: '17:00' })] } };
    const done = { date: '2026-12-22', planId: 'p1', durationSec: 48 * 60 };
    expect(build(days, at(9), [done])).toEqual([]);
    expect(build(days, at(9), [{ ...done, durationSec: 48 * 60 - 1 }])).toHaveLength(3);
    expect(build(days, at(9), [{ ...done, date: '2026-12-21' }, { ...done, planId: 'x' }])).toHaveLength(3);
  });
  it('이번 주만·이번 주 건너뛰기 — 토요일과 일요일 사이에 주가 바뀐다', () => {
    const days = {
      sat: { plans: [plan({ id: 'this', onlyWeek: '2026-12-20' }), plan({ id: 'next', onlyWeek: '2026-12-27' }), plan({ id: 'skip', skipWeeks: ['2026-12-20'] })] },
      sun: { plans: [plan({ id: 'this', onlyWeek: '2026-12-20' }), plan({ id: 'next', onlyWeek: '2026-12-27' }), plan({ id: 'skip', skipWeeks: ['2026-12-20'] })] },
    };
    const ids = now => build(days, now).filter(s => s.id.includes('start')).map(s => s.id.slice(14));
    expect(ids(at(23, 59, 25))).toEqual([]);
    expect(ids(at(9, 0, 26))).toEqual(['this']);
    expect(ids(at(0, 0, 27))).toEqual(['next', 'skip']);
    expect(build({ tue: { fixed: [school({ skipWeeks: ['2026-12-20'] })], plans: [plan({ start: null })] } }, at(9))).toEqual([]);
  });
  it('시간표가 없거나 꺼져 있거나 그 요일이 비어 있으면 없다', () => {
    expect(buildPlannerNotifSpecs({ weeklySchedule: null, sessions: [], now: at(9) })).toEqual([]);
    expect(buildPlannerNotifSpecs({ weeklySchedule: { enabled: false, tue: { plans: [plan()] } }, sessions: [], now: at(9) })).toEqual([]);
    expect(build({}, at(9))).toEqual([]);
    expect(build({ tue: {} }, at(9))).toEqual([]);
  });
});

describe('donePlansKey — 오늘 끝낸 계획이 바뀌었는가', () => {
  const days = { tue: { plans: [plan(), plan({ id: 'p2' }), plan({ id: 'old', onlyWeek: '2026-12-13' })] }, wed: { plans: [plan({ id: 'w' })] } };
  const did = (planId, durationSec, date = '2026-12-22') => ({ planId, durationSec, date });
  const key = (sessions, now = at(20)) => donePlansKey({ weeklySchedule: week(days), sessions, now });
  it('목표의 80%를 채운 오늘 계획만, 나눠 공부해도 합쳐서 센다', () => {
    expect(key([])).toBe('');
    expect(key([did('p1', 1500)])).toBe('');
    expect(key([did('p1', 1500), did('p1', 1380)])).toBe('p1');
    expect(key([did('p2', 3600), did('p1', 3600), did('old', 3600), did('w', 3600)])).toBe('p1|p2');
  });
  it('날이 바뀌면 어제 끝낸 것은 사라진다', () => {
    expect(key([did('p1', 3600)], at(0, 0, 23))).toBe('');
  });
  it('시간표가 없으면 빈 값', () => {
    expect(donePlansKey({ weeklySchedule: null, sessions: [] })).toBe('');
  });
});

it('plannerDayKey — 같은 날이면 같고, 자정이나 시간대가 바뀌면 다르다', () => {
  expect(plannerDayKey(at(0, 0))).toBe(plannerDayKey(at(23, 59)));
  expect(plannerDayKey(at(23, 59))).not.toBe(plannerDayKey(at(0, 0, 23)));
  const before = plannerDayKey(at(12));
  const spy = jest.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(12345);
  expect(plannerDayKey(at(12))).not.toBe(before);
  spy.mockRestore();
});

it('만든 알림의 id는 모두 플래너 것으로 알아본다 — 다른 알림은 아니다', () => {
  const specs = build({ tue: { fixed: [school()], plans: [plan({ start: '17:00' })] } }, at(9));
  expect(specs.every(s => isPlannerNotifId(s.id))).toBe(true);
  expect(['complete-tmr_1', 'phase-tmr_1-9', 'reminder-daily', 'report-weekly', 'away-now', undefined].some(isPlannerNotifId)).toBe(false);
});
