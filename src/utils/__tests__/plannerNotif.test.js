// 플래너 알림 목록 — 오늘과 내일, 무엇을 몇 시에 울릴까 (2026-12-22, 하루치 규칙은 useAppState에서 그대로 옮김)
import { buildPlannerNotifSpecs, donePlansKey, plannerDayKey, isPlannerNotifId } from '../plannerNotif';

// 2026-12-22는 화요일, 그 주의 시작(일요일)은 12-20
const at = (h, m = 0, day = 22) => new Date(2026, 11, day, h, m).getTime();
const plan = (over = {}) => ({ id: 'p1', label: '수학', start: '15:00', end: '16:00', targetMin: 60, ...over });
const school = (over = {}) => ({ id: 'f1', label: '학교', start: '08:20', end: '15:30', ...over });
const week = (wk) => ({ enabled: true, ...wk });
const build = (wk, now, sessions = []) => buildPlannerNotifSpecs({ weeklySchedule: week(wk), sessions, now });
// [날짜를 뗀 id, 시각]. 날짜는 days로 따로 본다
const brief = (specs) => specs.map(s => [s.id.slice(0, -11), new Date(s.atMs).getHours() * 100 + new Date(s.atMs).getMinutes()]);
const days = (specs) => specs.map(s => s.id.slice(-5));

describe('buildPlannerNotifSpecs', () => {
  it('고정 일정 끝 10분 뒤, 계획 10분 전과 정각', () => {
    const specs = build({ tue: { fixed: [school()], plans: [plan({ start: '17:00' })] } }, at(9));
    expect(brief(specs)).toEqual([['planner-fixedend-f1', 1540], ['planner-pre-p1', 1650], ['planner-start-p1', 1700]]);
    expect(specs.map(s => s.body)).toEqual([
      '학교 끝! 오늘 남은 계획 확인해볼까요?', '수학 시작 10분 남았어요! 준비해볼까요?', '수학 시작 시간이에요! 지금 바로 시작해볼까요?',
    ]);
  });
  it('자정을 넘기는 고정 일정은 다음 날 끝난다 — 시작하기도 전에 「끝!」이라고 하지 않는다', () => {
    const ends = (end, now) => build({ tue: { fixed: [school({ start: '19:00', end })], plans: [plan({ start: null })] } }, now)
      .map(s => [s.id, new Date(s.atMs).toLocaleString('sv').slice(5, 16)]);
    const END = ['planner-fixedend-f1-2026-12-22', '12-23 01:10'];
    expect(ends('01:00', at(9, 0, 21))).toEqual([END]);  // 전날 미리
    expect(ends('01:00', at(9))).toEqual([END]);
    expect(ends('01:00', at(0, 30, 23))).toEqual([END]); // 0시를 넘겨 다시 맞춰도 남는다
    expect(ends('01:00', at(1, 10, 23))).toEqual([]);
    expect(['00:00', '24:00', '23:00'].map(e => ends(e, at(9))[0][1])).toEqual(['12-23 00:10', '12-23 00:10', '12-22 23:10']);
  });
  it('오늘과 내일 요일 것만 만든다 — 모레 것은 없다', () => {
    const wk = Object.fromEntries(['mon', 'tue', 'wed', 'thu'].map(d => [d, { plans: [plan({ id: d })] }]));
    expect(brief(build(wk, at(9))).map(([id]) => id)).toEqual(['planner-pre-tue', 'planner-start-tue', 'planner-pre-wed', 'planner-start-wed']);
    expect(days(build(wk, at(9)))).toEqual(['12-22', '12-22', '12-23', '12-23']);
    expect(brief(build(wk, at(9, 0, 24))).map(([id]) => id)).toEqual(['planner-pre-thu', 'planner-start-thu']);
  });
  it('지난 시각은 뺀다 — 14:55에 켜면 정각만, 15:00 정각에는 없음', () => {
    const wk = { tue: { plans: [plan()] } };
    expect(brief(build(wk, at(14, 55)))).toEqual([['planner-start-p1', 1500]]);
    expect(build(wk, at(15))).toEqual([]);
  });
  it('시간을 안 정한 계획은 시작 알림이 없지만 고정 일정 끝 알림의 「남은 계획」에는 든다', () => {
    const wk = { tue: { fixed: [school()], plans: [plan({ start: null, end: null })] } };
    expect(brief(build(wk, at(9)))).toEqual([['planner-fixedend-f1', 1540]]);
    expect(build({ tue: { fixed: [school()], plans: [] } }, at(9))).toEqual([]);
  });
  it('목표의 80%를 채운 계획은 뺀다 — 어제 기록과 다른 계획의 기록은 세지 않는다', () => {
    const wk = { tue: { fixed: [school()], plans: [plan({ start: '17:00' })] } };
    const done = { date: '2026-12-22', planId: 'p1', durationSec: 48 * 60 };
    expect(build(wk, at(9), [done])).toEqual([]);
    expect(build(wk, at(9), [{ ...done, durationSec: 48 * 60 - 1 }])).toHaveLength(3);
    expect(build(wk, at(9), [{ ...done, date: '2026-12-21' }, { ...done, planId: 'x' }])).toHaveLength(3);
    // 「이번 주만」 고친 계획은 고치기 전에 한 공부도 센다 (점검 2-3)
    const edited = { tue: { fixed: [school()], plans: [plan({ id: 'b1', start: '17:00', fromPlan: { id: 'p1', label: '수학' } })] } };
    expect(build(edited, at(9), [done])).toEqual(build(wk, at(9), [done]));
    expect(build(edited, at(9), [])).toHaveLength(3);
  });
  it('이번 주만·이번 주 건너뛰기 — 토요일과 일요일 사이에 주가 바뀐다', () => {
    const wk = {
      sat: { plans: [plan({ id: 'this', onlyWeek: '2026-12-20' }), plan({ id: 'next', onlyWeek: '2026-12-27' }), plan({ id: 'skip', skipWeeks: ['2026-12-20'] })] },
      sun: { plans: [plan({ id: 'this', onlyWeek: '2026-12-20' }), plan({ id: 'next', onlyWeek: '2026-12-27' }), plan({ id: 'skip', skipWeeks: ['2026-12-20'] })] },
    };
    const ids = now => build(wk, now).filter(s => s.id.includes('start')).map(s => `${s.id.slice(14, -11)} ${s.id.slice(-5)}`);
    expect(ids(at(23, 59, 24))).toEqual([]);
    expect(ids(at(23, 59, 25))).toEqual(['this 12-26']);
    expect(ids(at(9, 0, 26))).toEqual(['this 12-26', 'next 12-27', 'skip 12-27']); // 내일은 다음 주다
    expect(ids(at(0, 0, 27))).toEqual(['next 12-27', 'skip 12-27']);
    expect(build({ tue: { fixed: [school({ skipWeeks: ['2026-12-20'] })], plans: [plan({ start: null })] } }, at(9))).toEqual([]);
  });
  it('시간표가 없거나 꺼져 있거나 그 요일이 비어 있으면 없다', () => {
    expect(buildPlannerNotifSpecs({ weeklySchedule: null, sessions: [], now: at(9) })).toEqual([]);
    expect(buildPlannerNotifSpecs({ weeklySchedule: { enabled: false, tue: { plans: [plan()] } }, sessions: [], now: at(9) })).toEqual([]);
    expect(build({}, at(9))).toEqual([]);
    expect(build({ tue: {} }, at(9))).toEqual([]);
  });
});

describe('취침은 끝나도 알리지 않는다 (사용자 결정 2026-12-22)', () => {
  const sleep = (over = {}) => ({ id: 'z', label: '취침', start: '23:00', end: '07:00', type: 'sleep', ...over });
  const ids = (fixed) => build({ tue: { fixed, plans: [plan({ start: '17:00' })] }, wed: { fixed, plans: [plan({ id: 'p2', start: null })] } }, at(0, 1)).map(s => s.id.slice(8));
  const PLAN = ['pre-p1-2026-12-22', 'start-p1-2026-12-22'];
  it('오늘 것도 내일 것도 없다 — 공부 시작 알림은 그대로', () => {
    expect(ids([sleep()])).toEqual(PLAN);
  });
  it('이름을 바꾼 취침 유형, 유형 없이 이름만 「취침」인 것도 뺀다', () => {
    expect(ids([sleep({ label: '꿀잠' })])).toEqual(PLAN);
    expect(ids([sleep({ type: undefined })])).toEqual(PLAN);
    expect(ids([sleep({ type: 'school', label: ' 취침 ' })])).toEqual(PLAN);
  });
  it('학교·식사와 이름에 취침이 든 다른 일정은 전처럼 알린다', () => {
    expect(ids([sleep(), school({ type: 'school' }), { id: 'm', label: '저녁식사', end: '18:30', type: 'meal' }, { id: 'c', label: '취침 준비', end: '22:30' }])).toEqual([
      'fixedend-f1-2026-12-22', 'fixedend-m-2026-12-22', 'fixedend-c-2026-12-22', ...PLAN,
      'fixedend-f1-2026-12-23', 'fixedend-m-2026-12-23', 'fixedend-c-2026-12-23',
    ]);
  });
  it('기본 시간표 — 어느 학교급에도 취침 끝 알림이 없고, 나머지 고정 일정은 다 알린다', () => {
    const { DEFAULT_SCHEDULES } = require('../../constants/presets');
    const levels = Object.values(DEFAULT_SCHEDULES).flatMap(l => [l.weekday, l.weekend]).filter(Boolean);
    expect(levels.length).toBeGreaterThan(0);
    levels.forEach(({ fixed }) => {
      const rest = fixed.filter(f => f.label !== '취침');
      expect(rest).toHaveLength(fixed.length - 1);
      expect(build({ tue: { fixed, plans: [plan({ start: null })] } }, at(0)).map(s => s.body)).toEqual(rest.map(f => `${f.label} 끝! 오늘 남은 계획 확인해볼까요?`));
    });
  });
});

describe('내일 것까지 미리 (사용자 결정 2026-12-22)', () => {
  const WEEK = {
    tue: { fixed: [school()], plans: [plan({ start: '17:00' })] },
    wed: { fixed: [school({ id: 'f2' }), { id: 'z', label: '취침', start: '23:00', end: '07:00' }], plans: [plan({ id: 'p2', start: '00:05' }), plan({ id: 'p3', start: '19:00' })] },
  };
  it('내일 것은 내일 0시에 앱을 열었을 때와 같다 (그 전에 울릴 것이 더 있을 뿐이다)', () => {
    const midnight = at(0, 0, 23);
    const tomorrow = build(WEEK, at(9)).filter(s => s.id.endsWith('12-23'));
    expect(tomorrow.map(s => s.atMs)).toEqual([...tomorrow.map(s => s.atMs)].sort((a, b) => a - b));
    const byId = list => Object.fromEntries(list.map(s => [s.id, s]));
    expect(byId(tomorrow.filter(s => s.atMs > midnight))).toEqual(byId(build(WEEK, midnight)));
  });
  it('내일 00:05 계획의 「10분 전」은 오늘 23:55에 온다 — 23:55가 지났으면 정각만', () => {
    const early = now => build(WEEK, now).filter(s => s.id.includes('-p2-')).map(s => new Date(s.atMs).toString().slice(4, 21));
    expect(early(at(9))).toEqual(['Dec 22 2026 23:55', 'Dec 23 2026 00:05']);
    expect(early(at(23, 56))).toEqual(['Dec 23 2026 00:05']);
  });
  it('id 없는 옛 고정 일정이 요일마다 이름이 같아도 이틀이 서로 덮어쓰지 않는다', () => {
    const old = { fixed: [{ label: '학교', start: '08:00', end: '15:00' }], plans: [plan({ start: null })] };
    const specs = build({ tue: old, wed: old }, at(9));
    expect(specs.map(s => s.id)).toEqual(['planner-fixedend-학교-2026-12-22', 'planner-fixedend-학교-2026-12-23']);
  });
  it('오늘 끝낸 계획이 내일 것을 빼지 않는다', () => {
    const same = { plans: [plan({ start: '17:00' })] }; // 이틀의 id가 같아도
    expect(days(build({ tue: same, wed: same }, at(9), [{ date: '2026-12-22', planId: 'p1', durationSec: 3600 }]))).toEqual(['12-23', '12-23']);
  });
  it('달과 해가 바뀌어도 내일이다', () => {
    expect(build({ fri: { plans: [plan()] } }, at(9, 0, 31)).map(s => s.id)).toEqual(['planner-pre-p1-2027-01-01', 'planner-start-p1-2027-01-01']);
  });
  it('max를 넘으면 내일의 늦은 것부터 뺀다 — 오늘 것은 줄이지 않는다', () => {
    const many = n => ({ plans: Array.from({ length: n }, (_, i) => plan({ id: `q${n - i}`, start: `${String(23 - i).padStart(2, '0')}:00` })) });
    const wk = { tue: many(3), wed: many(5) };
    const cut = max => buildPlannerNotifSpecs({ weeklySchedule: week(wk), sessions: [], now: at(9), max });
    expect(cut(100)).toHaveLength(16);
    expect(days(cut(8))).toEqual([...Array(6).fill('12-22'), '12-23', '12-23']);
    expect(brief(cut(8)).slice(6)).toEqual([['planner-pre-q1', 1850], ['planner-start-q1', 1900]]);
    expect(days(cut(4))).toEqual(Array(6).fill('12-22'));
  });
});

describe('donePlansKey — 오늘 끝낸 계획이 바뀌었는가', () => {
  const wk = { tue: { plans: [plan(), plan({ id: 'p2' }), plan({ id: 'old', onlyWeek: '2026-12-13' })] }, wed: { plans: [plan({ id: 'w' })] } };
  const did = (planId, durationSec, date = '2026-12-22') => ({ planId, durationSec, date });
  const key = (sessions, now = at(20)) => donePlansKey({ weeklySchedule: week(wk), sessions, now });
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
