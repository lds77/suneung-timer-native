// 공부 시간 직접 입력 — 검사·레코드·반영 범위 (utils/manualSession.js, 2026-12-15)
import { validateManualEntry, buildManualSession, isManualSession, manualSecOf, MANUAL_MAX_SEC } from '../manualSession';
import { calcAverageDensity } from '../density';
import { todayStudySec } from '../studyRoomCore';

const at = (date, hm) => new Date(`${date}T${hm}:00`).getTime();
const NOW = at('2026-12-15', '18:00');

describe('validateManualEntry', () => {
  it('지난 시각 1시간은 통과하고 시작일 기준으로 기록한다', () => {
    const r = validateManualEntry({ date: '2026-12-15', start: '14:00', end: '15:00', sessions: [], now: NOW });
    expect(r.ok).toBe(true);
    expect(r.durationSec).toBe(3600);
    expect(buildManualSession(r).date).toBe('2026-12-15');
  });
  it('아직 오지 않은 시각은 막는다', () => {
    expect(validateManualEntry({ date: '2026-12-15', start: '17:30', end: '18:30', now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2026-12-16', start: '09:00', end: '10:00', now: NOW }).ok).toBe(false);
  });
  it('끝이 시작보다 빠르거나 같으면 막는다', () => {
    expect(validateManualEntry({ date: '2026-12-14', start: '10:00', end: '10:00', now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2026-12-14', start: '23:00', end: '01:00', now: NOW }).ok).toBe(false);
  });
  it('1분 미만과 5시간 초과는 막고 5시간 정각과 24:00 끝은 된다', () => {
    expect(validateManualEntry({ date: '2026-12-14', start: '10:00', end: '10:00', now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2026-12-14', start: '10:00', end: '15:01', now: NOW }).ok).toBe(false);
    const five = validateManualEntry({ date: '2026-12-14', start: '10:00', end: '15:00', now: NOW });
    expect(five.ok).toBe(true); expect(five.durationSec).toBe(MANUAL_MAX_SEC);
    expect(validateManualEntry({ date: '2026-12-14', start: '22:00', end: '24:00', now: NOW }).ok).toBe(true);
  });
  it('이미 있는 기록과 겹치면 막고, 맞닿기만 하면 된다', () => {
    const timer = { id: 't1', startedAt: at('2026-12-15', '13:00'), durationSec: 3600 };
    expect(validateManualEntry({ date: '2026-12-15', start: '13:30', end: '14:30', sessions: [timer], now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2026-12-15', start: '12:00', end: '15:00', sessions: [timer], now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2026-12-15', start: '14:00', end: '15:00', sessions: [timer], now: NOW }).ok).toBe(true);
  });
  it('잘못된 날짜·시각 문자열은 막는다', () => {
    expect(validateManualEntry({ date: '12/15', start: '10:00', end: '11:00', now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2026-12-14', start: '1000', end: '11:00', now: NOW }).ok).toBe(false);
    expect(validateManualEntry({ date: '2026-12-14', start: '24:00', end: '24:00', now: NOW }).ok).toBe(false);
  });
});

describe('반영 범위', () => {
  const manual = buildManualSession({ ...validateManualEntry({ date: '2026-12-15', start: '10:00', end: '12:00', now: NOW }), subjectId: 's1', label: '국어' });
  const timer = { id: 't', date: '2026-12-15', durationSec: 1800, focusDensity: 80 };
  it('레코드에 직접 입력 표시가 있고 점수가 없다', () => {
    expect(isManualSession(manual)).toBe(true);
    expect(isManualSession(timer)).toBe(false);
    expect(manual.focusDensity).toBe(null);
    expect(manual.verified).toBe(false);
  });
  it('집중밀도 평균에서 빠진다', () => {
    expect(calcAverageDensity([timer, manual])).toBe(80);
    expect(calcAverageDensity([manual])).toBe(0);
  });
  it('라운지 오늘 공부 시간에서 빠진다', () => {
    expect(todayStudySec([timer, manual], '2026-12-15')).toBe(1800);
  });
  it('직접 입력 합계를 따로 셀 수 있다', () => {
    expect(manualSecOf([timer, manual])).toBe(7200);
  });
});
