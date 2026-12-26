// 연속 공부일을 「공부한 날」로 잇는다 (점검 2-7). 셈은 순수 함수를, 연결은 실제 useAppState의 콜백을 꺼내 돌린다.
import { studyDaysOf, advanceStreak } from '../streak';
import { buildSessionRecord } from '../timerCore';

const ms = (s) => new Date(s).getTime();
// 멈춘 적 없이 start부터 min분 공부하고 end에 끝낸 기록. 멈췄다 끝냈으면 end가 더 늦다
const session = (start, min, end) => buildSessionRecord({
  startedAt: ms(start), durationSec: min * 60, ...(end ? { spanEndAt: ms(end) } : {}),
}, { nowMs: ms(end || start) });

describe('studyDaysOf — 그 기록으로 공부한 날', () => {
  test('하루 안에 끝난 공부는 그날', () => {
    expect(studyDaysOf(session('2026-12-26T21:00:00', 50))).toEqual(['2026-12-26']);
  });
  test('자정을 넘긴 공부는 두 날 모두', () => {
    expect(studyDaysOf(session('2026-12-26T23:50:00', 20))).toEqual(['2026-12-26', '2026-12-27']);
  });
  test('딱 자정에 끝난 공부는 앞날만 — 다음 날에는 공부한 적이 없다', () => {
    expect(studyDaysOf(session('2026-12-26T23:30:00', 30))).toEqual(['2026-12-26']);
  });
  test('멈췄다가 다음 날 이어서 끝낸 공부도 두 날 모두', () => {
    expect(studyDaysOf(session('2026-12-26T22:00:00', 60, '2026-12-27T09:30:00'))).toEqual(['2026-12-26', '2026-12-27']);
  });
  test('이틀을 멈춰 뒀으면 가운데 날은 넣지 않는다', () => {
    expect(studyDaysOf(session('2026-12-24T22:00:00', 60, '2026-12-26T09:30:00'))).toEqual(['2026-12-24', '2026-12-26']);
  });
  test('날짜가 없는 기록은 아무 날도 아니다', () => { expect(studyDaysOf(null)).toEqual([]); expect(studyDaysOf({})).toEqual([]); });
});

describe('advanceStreak', () => {
  const T = '2026-12-27';
  test('어제까지 이어 왔으면 하루 는다', () => {
    expect(advanceStreak(5, '2026-12-26', [T], T)).toEqual({ count: 6, lastDate: T, best: 6 });
  });
  test('금요일까지 이어 온 사람이 토요일 밤에서 일요일 새벽까지 공부하면 이틀이 는다 — 1로 돌아가지 않는다', () => {
    expect(advanceStreak(5, '2026-12-25', ['2026-12-26', T], T)).toEqual({ count: 7, lastDate: T, best: 7 });
  });
  test('며칠 뒤에 이어 받은 기록은 그날로 잇는다 — 공부하지 않은 오늘을 세지 않는다', () => {
    expect(advanceStreak(5, '2026-12-22', ['2026-12-23'], T)).toEqual({ count: 6, lastDate: '2026-12-23', best: 6 });
  });
  test('이미 센 날과 그보다 이른 날은 바꾸지 않는다', () => {
    expect(advanceStreak(5, T, [T], T)).toBeNull();
    expect(advanceStreak(5, T, ['2026-12-20'], T)).toBeNull();
    expect(advanceStreak(5, T, [], T)).toBeNull();
  });
  test('쉬는 날이 끼면 1부터, 처음이면 1', () => {
    expect(advanceStreak(5, '2026-12-24', [T], T)).toEqual({ count: 1, lastDate: T, best: 5 });
    expect(advanceStreak(0, '', [T], T)).toEqual({ count: 1, lastDate: T, best: 1 });
  });
  test('마지막 날이 오늘보다 뒤면(시계를 앞으로 돌렸던 폰) 1부터 다시 센다 — 그날까지 멈춰 있지 않는다', () => {
    expect(advanceStreak(9, '2027-03-01', [T], T)).toEqual({ count: 1, lastDate: T, best: 1 });
  });
  test('달과 해를 넘어도 이어진다', () => {
    expect(advanceStreak(3, '2026-12-31', ['2027-01-01'], '2027-01-01').count).toBe(4);
  });
});

// 서울에서 12월 27일 아침에 공부하고 하와이에 26일 저녁에 내린 사람 (2026-12-26 검토)
describe('폰의 날짜가 뒤로 갔을 때', () => {
  const { advanceStreak: go } = require('../streak');
  test('하루 뒤로 — 이미 센 날이라 그대로 이어진다', () => {
    expect(go(10, '2026-12-27', ['2026-12-26'], '2026-12-26')).toBe(null);
    expect(go(10, '2026-12-27', ['2026-12-28'], '2026-12-28')).toEqual({ count: 11, lastDate: '2026-12-28', best: 11 });
    expect(go(10, '2027-01-01', ['2026-12-31'], '2026-12-31')).toBe(null);
  });
  test('이틀 넘게 뒤로 — 시계를 앞으로 돌려 놓았던 것이다. 1부터 다시 센다', () => {
    expect(go(10, '2026-12-28', ['2026-12-26'], '2026-12-26')).toEqual({ count: 1, lastDate: '2026-12-26', best: 1 });
  });
});
