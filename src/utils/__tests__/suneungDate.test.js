// 수능 D-Day 프리셋 — 지난 수능 다음 날부터 다음 해로 넘어간다
import { nextSuneung, estimateSuneungDate, OFFICIAL_SUNEUNG_DATES } from '../suneungDate';

describe('estimateSuneungDate', () => {
  it('지난 수능 날짜와 맞는다 (11월 12~18일 사이 목요일)', () => {
    expect(estimateSuneungDate(2023)).toBe('2023-11-16');
    expect(estimateSuneungDate(2024)).toBe('2024-11-14');
    expect(estimateSuneungDate(2025)).toBe('2025-11-13');
    expect(estimateSuneungDate(2027)).toBe('2027-11-18');
  });
});

describe('nextSuneung', () => {
  it('2026년 12월이면 발표된 2027 수능', () => {
    expect(nextSuneung('2026-12-15')).toEqual({ year: 2027, date: '2027-11-18', label: '수능 2027', estimated: false });
  });
  it('수능 당일까지는 그해 수능', () => {
    expect(nextSuneung('2027-11-18').date).toBe('2027-11-18');
  });
  it('수능 다음 날부터는 다음 해 수능(발표 전이면 어림값)', () => {
    const r = nextSuneung('2027-11-19');
    expect(r.year).toBe(2028);
    expect(r.date).toBe('2028-11-16');
    expect(r.estimated).toBe(!OFFICIAL_SUNEUNG_DATES[2028]);
  });
  it('연초에는 그해 수능', () => {
    expect(nextSuneung('2027-01-02').year).toBe(2027);
  });
});
