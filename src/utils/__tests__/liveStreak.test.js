// 연속 일수 — 저장된 값은 쉬는 날에 줄지 않는다(다음 공부 때 1로 돌아간다). 보이는 자리는 모두 liveStreak을 지난 값을 쓴다.
// 2026-12-23: 나흘을 쉰 상태에서 첫 화면·통계·목표 창·위젯이 「13일 연속」을 그대로 보여 주던 것
import fs from 'fs';
import path from 'path';
import { liveStreak } from '../format';

describe('liveStreak', () => {
  test('오늘이나 어제 공부했으면 이어지고 있다', () => {
    expect(liveStreak(13, '2026-12-23', '2026-12-23')).toBe(13);
    expect(liveStreak(13, '2026-12-22', '2026-12-23')).toBe(13);
  });
  test('하루라도 건너뛰었으면 0이다', () => {
    expect(liveStreak(13, '2026-12-21', '2026-12-23')).toBe(0);
    expect(liveStreak(13, '2026-12-19', '2026-12-23')).toBe(0);
  });
  test('달·해가 바뀌는 날에도 어제를 바로 안다', () => {
    expect(liveStreak(7, '2026-11-30', '2026-12-01')).toBe(7);
    expect(liveStreak(7, '2026-12-31', '2027-01-01')).toBe(7);
    expect(liveStreak(7, '2026-12-30', '2027-01-01')).toBe(0);
    expect(liveStreak(7, '2028-02-29', '2028-03-01')).toBe(7);
  });
  test('기록이 없거나 칸이 빈 사람은 0이다', () => {
    expect(liveStreak(0, '', '2026-12-23')).toBe(0);
    expect(liveStreak(undefined, undefined, '2026-12-23')).toBe(0);
    expect(liveStreak(undefined, '2026-12-23', '2026-12-23')).toBe(0);
  });
  test('기기 시계를 뒤로 돌려 마지막 날이 앞날이어도 끊지 않는다', () => {
    expect(liveStreak(13, '2026-12-25', '2026-12-23')).toBe(13);
  });
});

// 저장된 값을 화면이 바로 읽으면 끊긴 연속이 다시 보인다 — 새 화면을 만들 때도 여기서 걸린다
test('화면과 위젯은 저장된 연속 일수를 바로 읽지 않는다', () => {
  const src = path.join(__dirname, '..', '..');
  const files = fs.readdirSync(src, { recursive: true }).map(String)
    .filter((f) => f.endsWith('.js') && !f.includes('__tests__') && !f.endsWith(path.join('hooks', 'useAppState.js')));
  expect(files.length).toBeGreaterThan(80);
  const raw = files.flatMap((f) => fs.readFileSync(path.join(src, f), 'utf8').split('\n')
    .filter((line) => /settings\??\.(streak|ultraStreak)\b/.test(line) && !/liveStreak\(|^\s*(\/\/|\*)/.test(line))
    .map((line) => `${f}: ${line.trim()}`));
  expect(raw).toEqual([]);
});

// 앱이 내보내는 두 값은 그 함수를 지난다
test('useAppState가 내보내는 연속 일수는 오늘 기준이다', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', '..', 'hooks', 'useAppState.js'), 'utf8');
  expect(s).toMatch(/const streak = liveStreak\(settings\.streak, settings\.lastStudyDate\);/);
  expect(s).toMatch(/const ultraStreak = liveStreak\(settings\.ultraStreak, settings\.ultraStreakDate\);/);
  expect(s).toMatch(/settings, updateSettings, streak, ultraStreak,/);
});
