// 수능 D-Day 프리셋 — 지난 수능 다음 날부터 다음 해로 넘어간다
import { nextSuneung, estimateSuneungDate, OFFICIAL_SUNEUNG_DATES } from '../suneungDate';

describe('estimateSuneungDate', () => {
  it('지난·발표된 수능 날짜와 맞는다 (11월 13~19일 사이 목요일)', () => {
    expect(estimateSuneungDate(2018)).toBe('2018-11-15');
    expect(estimateSuneungDate(2019)).toBe('2019-11-14');
    expect(estimateSuneungDate(2021)).toBe('2021-11-18');
    expect(estimateSuneungDate(2022)).toBe('2022-11-17');
    expect(estimateSuneungDate(2023)).toBe('2023-11-16');
    expect(estimateSuneungDate(2024)).toBe('2024-11-14');
    expect(estimateSuneungDate(2025)).toBe('2025-11-13');
    expect(estimateSuneungDate(2026)).toBe('2026-11-19'); // 12~18일 칸이면 빠지던 해
    expect(estimateSuneungDate(2027)).toBe('2027-11-18');
    expect(estimateSuneungDate(2028)).toBe('2028-11-16');
  });
  it('발표 표와 어림값이 어긋나지 않는다', () => {
    Object.entries(OFFICIAL_SUNEUNG_DATES).forEach(([y, d]) => expect(estimateSuneungDate(Number(y))).toBe(d));
  });
});

describe('nextSuneung', () => {
  it('2026년 12월이면 발표된 2027 수능', () => {
    expect(nextSuneung('2026-12-15')).toEqual({ year: 2027, date: '2027-11-18', label: '수능 2027', estimated: false });
  });
  it('수능 당일까지는 그해 수능', () => {
    expect(nextSuneung('2027-11-18').date).toBe('2027-11-18');
  });
  it('수능 다음 날부터는 다음 해 수능', () => {
    const r = nextSuneung('2027-11-19');
    expect(r.year).toBe(2028);
    expect(r.date).toBe('2028-11-16');
    expect(r.estimated).toBe(false);
  });
  it('표에 없는 해는 어림값으로 표시한다', () => {
    const r = nextSuneung('2028-11-17');
    expect(r).toEqual({ year: 2029, date: '2029-11-15', label: '수능 2029', estimated: true });
  });
  it('2026년 수능 전이면 2026-11-19', () => {
    expect(nextSuneung('2026-11-01').date).toBe('2026-11-19');
  });
  it('연초에는 그해 수능', () => {
    expect(nextSuneung('2027-01-02').year).toBe(2027);
  });
});
