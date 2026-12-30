// planner/helpers.js 단위 테스트 — 배치/겹침/빈슬롯/주차 규칙
// 미루기·자동배치 실사용 버그가 나왔던 영역의 회귀 안전망.
import {
  parseTimeToMin, minToStr, makeTKey, tkeyWeek, tkeyPlan,
  weekStartOf, isPlanInWeek, isMidnightCrossing, spanMinutes, planOwns, planDoneSec, planTotals,
  occupiedIntervalsForDay, intervalsOverlap, findFreeStartMin, tidyWeeklySchedule, tidySavedSchedule, shownSchedule,
} from '../helpers';

describe('시간 변환', () => {
  test('parseTimeToMin / minToStr 왕복', () => {
    expect(parseTimeToMin('06:00')).toBe(360);
    expect(parseTimeToMin('23:30')).toBe(1410);
    expect(parseTimeToMin(null)).toBe(0);
    expect(minToStr(360)).toBe('06:00');
    expect(minToStr(1410)).toBe('23:30');
  });

  test('isMidnightCrossing: end <= start면 자정 넘김', () => {
    expect(isMidnightCrossing('23:00', '07:00')).toBe(true);
    expect(isMidnightCrossing('09:00', '10:00')).toBe(false);
    expect(isMidnightCrossing('10:00', '10:00')).toBe(true);
  });

  test('spanMinutes: 자정을 넘으면 하루를 돌아서 계산', () => {
    expect(spanMinutes('09:00', '10:30')).toBe(90);
    expect(spanMinutes('23:00', '07:00')).toBe(480);   // 취침 8시간
    expect(spanMinutes('22:00', '00:00')).toBe(120);   // 00:00은 다음 날 자정
    expect(spanMinutes('08:00', '24:00')).toBe(960);   // 24:00은 당일 끝 (하루 안)
  });
});

describe('임시배치 복합키 (주차@@계획id)', () => {
  test('만들고 분해하면 원값 유지 — 계획 id에 구분자 유사 문자가 없을 때', () => {
    const k = makeTKey('2026-06-28', 'blk_abc123');
    expect(tkeyWeek(k)).toBe('2026-06-28');
    expect(tkeyPlan(k)).toBe('blk_abc123');
  });
});

describe('weekStartOf — 일요일 시작 주차', () => {
  test('아무 요일이나 그 주 일요일로', () => {
    expect(weekStartOf('2026-07-04')).toBe('2026-06-28'); // 토 → 그 주 일요일
    expect(weekStartOf('2026-06-28')).toBe('2026-06-28'); // 일 → 자기 자신
    expect(weekStartOf('2026-07-01')).toBe('2026-06-28'); // 수
  });
});

describe('isPlanInWeek — onlyWeek/skipWeeks 규칙', () => {
  const W = '2026-06-28';
  test('반복 계획은 항상, onlyWeek는 해당 주만, skipWeeks는 제외', () => {
    expect(isPlanInWeek({}, W)).toBe(true);
    expect(isPlanInWeek({ onlyWeek: W }, W)).toBe(true);
    expect(isPlanInWeek({ onlyWeek: '2026-07-05' }, W)).toBe(false);
    expect(isPlanInWeek({ skipWeeks: [W] }, W)).toBe(false);
    expect(isPlanInWeek({ skipWeeks: ['2026-07-05'] }, W)).toBe(true);
    // 전에 복원한 깨진 자료 — 목록이 아니면 쉰 주가 없는 것으로 본다
    [W, 5, true, {}, null].forEach(skipWeeks => expect(isPlanInWeek({ skipWeeks }, W)).toBe(true));
  });
});

describe('planOwns — 이 계획의 기록인가', () => {
  const math = { id: 'a', subjectId: 's1', label: '수학' };
  const once = (extra) => ({ id: 'b', subjectId: 's1', label: '수학', fromPlan: math, ...extra });

  test('제 id, 그리고 「이번 주만」 고치기 전 계획의 id', () => {
    expect([planOwns(math, 'a'), planOwns(math, 'b')]).toEqual([true, false]);
    expect([planOwns(once(), 'b'), planOwns(once(), 'a'), planOwns(once(), 'c')]).toEqual([true, true, false]);
  });
  test('계획 없이 한 공부는 어느 계획의 것도 아니다', () => {
    expect([null, undefined, ''].some(id => planOwns(math, id) || planOwns(once(), id) || planOwns({}, id))).toBe(false);
  });
  test('다른 공부로 바꿨으면 고치기 전 것은 아니다 — 과목으로, 과목이 없으면 이름으로 가린다', () => {
    expect(planOwns(once({ subjectId: 's2', label: '영어' }), 'a')).toBe(false);
    expect(planOwns(once({ subjectId: 's1', label: '수학 모의고사' }), 'a')).toBe(true);
    expect(planOwns(once({ subjectId: null, label: ' 수학 ' }), 'a')).toBe(true);
    expect(planOwns(once({ subjectId: null, label: '독서' }), 'a')).toBe(false);
  });
});

describe('planDoneSec — 그날 이 계획으로 공부한 초', () => {
  const [LAST, TODAY] = ['2026-12-14', '2026-12-21'];
  const sessions = [
    { date: LAST, planId: 'a', durationSec: 600 },
    { date: TODAY, planId: 'a', durationSec: 1200 },
    { date: TODAY, planId: 'a', durationSec: 60 },
    { date: TODAY, planId: 'b', durationSec: 999 },
    { date: TODAY, planId: null, durationSec: 999 }, // 계획 없이 한 공부
    { date: TODAY, planId: 'a' },                    // 시간이 빠진 깨진 기록
  ];
  test('그날, 그 계획의 기록만 더한다', () => {
    expect(planDoneSec({ id: 'a' }, sessions, TODAY)).toBe(1260);
    expect(planDoneSec({ id: 'a' }, sessions, LAST)).toBe(600);
    expect(planDoneSec({ id: 'a' }, sessions, '2026-12-28')).toBe(0);
    expect(planDoneSec({ id: 'c' }, sessions, TODAY)).toBe(0);
    expect(planDoneSec({ id: 'a' }, undefined, TODAY)).toBe(0);
  });
});

describe('planTotals — 날짜들의 계획량과 실행량', () => {
  const [SAT, MON] = ['2026-12-19', '2026-12-21']; // 토요일은 앞 주(12-13), 월요일은 뒤 주(12-20)
  const did = (date, planId, min) => ({ date, planId, durationSec: min * 60 });
  const mon = (...plans) => ({ mon: { plans } });

  test('실행은 계획마다 목표까지만 — 넘친 시간이 다른 계획을 채우지 않는다', () => {
    const ws = mon({ id: 'math', targetMin: 30 }, { id: 'eng', targetMin: 30 });
    expect(planTotals([MON], ws, [did(MON, 'math', 60)])).toEqual({ targetSec: 3600, doneSec: 1800, pct: 50 });
    expect(planTotals([MON], ws, [did(MON, 'math', 60), did(MON, 'eng', 15)])).toEqual({ targetSec: 3600, doneSec: 2700, pct: 75 });
  });
  test('이번 주만·휴무는 날짜마다 그 날짜의 주로 가린다', () => {
    const ws = {
      sat: { plans: [{ id: 'a', targetMin: 10, onlyWeek: '2026-12-13' }, { id: 'b', targetMin: 20, onlyWeek: '2026-12-20' }] },
      mon: { plans: [{ id: 'c', targetMin: 40, skipWeeks: ['2026-12-20'] }, { id: 'd', targetMin: 80 }] },
    };
    expect(planTotals([SAT, MON], ws, []).targetSec).toBe((10 + 80) * 60);
  });
  test('목표 시간이 없는 계획은 한 만큼 센다 (전과 같다)', () => {
    expect(planTotals([MON], mon({ id: 'a' }), [did(MON, 'a', 7)])).toEqual({ targetSec: 0, doneSec: 420, pct: 0 });
  });
  test('시간표·기록이 비었거나 날짜가 깨졌으면 0', () => {
    const none = { targetSec: 0, doneSec: 0, pct: 0 };
    expect(planTotals([MON], null, undefined)).toEqual(none);
    expect(planTotals([MON], { enabled: true, mon: {} }, [did(MON, 'a', 7)])).toEqual(none);
    expect(planTotals(['깨짐'], mon({ id: 'a', targetMin: 30 }), [])).toEqual(none);
  });
});

describe('occupiedIntervalsForDay — 점유 구간', () => {
  const W = '2026-06-28';
  const ws = {
    mon: {
      fixed: [{ id: 'f1', start: '09:00', end: '15:00' }],
      plans: [
        { id: 'p1', start: '16:00', end: '17:00' },
        { id: 'p2', start: '18:00', end: '19:00', skipWeeks: [W] }, // 이번 주 휴무 → 제외
        { id: 'p3', targetMin: 60 },                                 // 미배치(start 없음) → 제외
      ],
    },
    sun: {
      fixed: [{ id: 'n1', start: '23:00', end: '07:00' }], // 전날 자정 넘김 → 월요일 오전 점유
      plans: [],
    },
  };

  test('고정+계획+전날 자정 넘김을 합치고, 휴무/미배치는 제외', () => {
    const ivs = occupiedIntervalsForDay(ws, 'mon', W);
    expect(ivs).toContainEqual({ start: 0, end: 420 });     // 전날 캐리 (0~07:00)
    expect(ivs).toContainEqual({ start: 540, end: 900 });   // 고정 09~15
    expect(ivs).toContainEqual({ start: 960, end: 1020 });  // p1 16~17
    expect(ivs).toHaveLength(3);                            // p2(휴무)/p3(미배치) 제외
  });

  test('자정 넘는 당일 일정은 24:00까지 점유로 취급', () => {
    const ws2 = { tue: { fixed: [{ id: 'x', start: '22:00', end: '02:00' }], plans: [] } };
    const ivs = occupiedIntervalsForDay(ws2, 'tue', W);
    expect(ivs).toContainEqual({ start: 1320, end: 1440 });
  });

  test('일요일의 전날(토) 캐리는 이전 주 기준으로 onlyWeek/skipWeeks 판정', () => {
    const prevW = '2026-06-21'; // W(06-28)의 이전 주
    const ws3 = {
      sat: {
        fixed: [],
        plans: [
          { id: 'a', start: '23:00', end: '01:00', onlyWeek: prevW },  // 지난주 토 일회성 → 이번주 일 오전 점유
          { id: 'b', start: '22:00', end: '02:00', onlyWeek: W },      // 이번주 토 일회성 → 캐리 아님
          { id: 'c', start: '21:00', end: '03:00', skipWeeks: [prevW] }, // 지난주 휴무 반복 → 캐리 아님
        ],
      },
      sun: { fixed: [], plans: [] },
    };
    const ivs = occupiedIntervalsForDay(ws3, 'sun', W);
    expect(ivs).toContainEqual({ start: 0, end: 60 });  // a만 캐리 (0~01:00)
    expect(ivs).toHaveLength(1);
  });
});

describe('tidyWeeklySchedule — 저장된 시간표에서 지난 것을 덜어낸다', () => {
  const [NEXT, THIS, LAST, OLD] = ['2026-12-27', '2026-12-20', '2026-12-13', '2026-12-06'];
  const tidy = (sat) => tidyWeeklySchedule({ enabled: true, sat }, THIS, LAST);

  test('지난 주의 「이번 주만」 블록은 지우고, 이번 주·다음 주 것과 매주 것은 둔다', () => {
    const [last, now, next, weekly] = [{ id: 'a', onlyWeek: LAST }, { id: 'b', onlyWeek: THIS }, { id: 'c', onlyWeek: NEXT }, { id: 'd' }];
    expect(tidy({ order: 1, fixed: [last, now], plans: [next, last, weekly] }))
      .toEqual({ enabled: true, sat: { order: 1, fixed: [now], plans: [next, weekly] } });
  });
  test('휴무 표는 지난주 것까지 남긴다 — 일요일의 어제(토)는 지난주다', () => {
    const { sat } = tidy({ fixed: [{ id: 'a', skipWeeks: [OLD, LAST, THIS] }], plans: [] });
    expect(sat.fixed).toEqual([{ id: 'a', skipWeeks: [LAST, THIS] }]);
    expect(isPlanInWeek(sat.fixed[0], LAST)).toBe(false);
  });
  test('깨진 백업의 빈 칸과 목록이 아닌 것은 버린다', () => {
    const ok = { id: 'a' };
    expect(tidy({ fixed: [null, ok], plans: 'x' }).sat).toEqual({ fixed: [ok], plans: [] });
  });
  test('휴무 표가 목록이 아니어도 멈추지 않는다', () => {
    const fixed = ['', false, 'x'].map(skipWeeks => ({ id: 'a', skipWeeks }));
    expect(tidy({ fixed, plans: [] }).sat.fixed).toBe(fixed);
  });
  test('덜어낼 것이 없으면 받은 것을 그대로 돌려준다 (다시 저장하지 않게)', () => {
    const ws = { enabled: true, sun: null, sat: { fixed: [], plans: [{ id: 'a', skipWeeks: [LAST] }, { id: 'b', onlyWeek: THIS }] } };
    expect(tidyWeeklySchedule(ws, THIS, LAST)).toBe(ws);
  });
});

// 2026-12-29: 일요일에 앱을 열면 지난주의 '이번 주만' 계획이 지워져, 지난주에 절반을 한 사람의 달성률이 0%로 보였다
describe('앱을 켤 때의 정리 — 지난주의 「이번 주만」은 한 주 더 남긴다', () => {
  const [THIS, LAST, OLD] = ['2027-01-03', '2026-12-27', '2026-12-20'];
  const lastWeek = ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'];
  const night = { id: 'n', label: '밤 공부', targetMin: 120, start: '23:00', end: '01:00', onlyWeek: LAST };
  const ws = {
    enabled: true,
    tue: { fixed: [], plans: [{ id: 'once', targetMin: 60, onlyWeek: LAST }, { id: 'weekly', targetMin: 60 }, { id: 'old', targetMin: 60, onlyWeek: OLD }, { id: 'now', targetMin: 60, onlyWeek: THIS }] },
    sat: { fixed: [], plans: [night] },
  };
  const did = [{ id: 's', planId: 'once', date: '2026-12-29', durationSec: 3600 }];
  beforeEach(() => jest.useFakeTimers({ now: new Date(2027, 0, 3, 0, 20) })); // 일요일 0시 20분
  afterEach(() => jest.useRealTimers());

  test('일요일에 열어도 지난주 달성률이 그대로다', () => {
    const before = planTotals(lastWeek, ws, did);
    expect(before).toEqual({ targetSec: 4 * 3600, doneSec: 3600, pct: 25 });
    expect(planTotals(lastWeek, tidySavedSchedule(ws), did)).toEqual(before);
  });
  test('토요일 밤에 시작해 자정을 넘긴 「이번 주만」 계획이 일요일 새벽에도 있다', () => {
    expect(occupiedIntervalsForDay(tidySavedSchedule(ws), 'sun', THIS)).toEqual([{ start: 0, end: 60 }]);
  });
  test('지지난 주의 것은 걷는다 — 저장이 끝없이 늘지 않는다', () => {
    const tidied = tidySavedSchedule(ws);
    expect(tidied.tue.plans.map(p => p.id)).toEqual(['once', 'weekly', 'now']);
    expect(tidySavedSchedule(tidied)).toBe(tidied); // 더 걷을 것이 없으면 다시 저장하지 않는다
  });
  test('주를 가리지 않는 화면에는 지난주의 것을 보이지 않는다', () => {
    const shown = shownSchedule(tidySavedSchedule(ws));
    expect([shown.tue.plans.map(p => p.id), shown.sat.plans]).toEqual([['weekly', 'now'], []]);
    expect(shownSchedule(null)).toBeNull();
  });
});

describe('intervalsOverlap / findFreeStartMin', () => {
  const ivs = [{ start: 540, end: 900 }, { start: 960, end: 1020 }]; // 09~15, 16~17

  test('겹침 판정 (경계 접촉은 겹침 아님)', () => {
    expect(intervalsOverlap(600, 660, ivs)).toBe(true);
    expect(intervalsOverlap(900, 960, ivs)).toBe(false); // 15~16 빈틈
    expect(intervalsOverlap(420, 540, ivs)).toBe(false); // 07~09
  });

  test('선호 시작에서 앞뒤 양방향으로 가장 가까운 빈 슬롯', () => {
    // 60분짜리, 선호 10:00(600): 앞쪽 틈(06~09)의 끝인 08:00 시작(480, 2시간 차)이
    // 뒤쪽 15:00(300분 차)보다 가까움 → 480
    expect(findFreeStartMin(60, ivs, 600)).toBe(480);
    // 선호 17:30 → 17:00 이후 자유 구간에서 그대로 17:30
    expect(findFreeStartMin(60, ivs, 1050)).toBe(1050);
  });

  test('빈틈이 부족하면 들어가는 슬롯 중 최근접, 하루 종일 차면 null', () => {
    // 90분짜리는 15~16 틈(60분)에 못 들어감 → 앞쪽 틈에서 07:30 시작(450)이 최근접
    expect(findFreeStartMin(90, ivs, 600)).toBe(450);
    // 06:00~24:00 전체 점유 → null
    expect(findFreeStartMin(30, [{ start: 360, end: 1440 }], 600)).toBeNull();
  });

  test('그리드 시작(06:00) 이전은 배치 후보에서 제외', () => {
    // 점유 없음, 선호 05:00 → 06:00으로 클램프
    expect(findFreeStartMin(60, [], 300)).toBe(360);
  });
});
