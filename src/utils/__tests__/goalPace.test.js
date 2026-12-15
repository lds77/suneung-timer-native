// 목표 페이스 한 줄 (집중탭 진행 막대 아래)
import { goalPaceLine, formatClockKo } from '../goalPace';

const at = (h, m = 0) => new Date(2026, 11, 15, h, m, 0, 0).getTime();

describe('goalPaceLine', () => {
  it('남은 시간과 끝나는 시각을 알려 준다', () => {
    // 7시간 목표, 3시간 40분 공부, 오후 6시 20분 → 3시간 20분 남음 → 오후 9시 40분
    expect(goalPaceLine(220 * 60, 420, at(18, 20), false)).toBe('목표까지 3시간 20분 · 지금 시작하면 오후 9시 40분');
  });
  it('타이머가 도는 중이면 "이대로 하면"', () => {
    expect(goalPaceLine(0, 60, at(9), true)).toBe('목표까지 1시간 · 이대로 하면 오전 10시');
  });
  it('자정을 넘기면 오늘 안에는 어렵다고 말한다 (공부 기록은 자정 기준)', () => {
    expect(goalPaceLine(0, 120, at(23), false)).toBe('목표까지 2시간 · 오늘 안에는 어려워요');
  });
  it('딱 자정에 끝나면 오늘 안이다', () => {
    expect(goalPaceLine(0, 60, at(23), false)).toBe('목표까지 1시간 · 지금 시작하면 오전 12시');
  });
  it('목표를 채웠거나 목표가 없으면 아무것도 안 보인다', () => {
    expect(goalPaceLine(3600, 60, at(10), false)).toBeNull();
    expect(goalPaceLine(4000, 60, at(10), false)).toBeNull();
    expect(goalPaceLine(0, 0, at(10), false)).toBeNull();
    expect(goalPaceLine(0, undefined, at(10), false)).toBeNull();
  });
  it('1분 미만이 남아도 0분이 아니라 1분으로 말한다', () => {
    expect(goalPaceLine(3600 - 20, 60, at(10), true)).toBe('목표까지 1분 · 이대로 하면 오전 10시 1분');
  });
});

describe('formatClockKo', () => {
  it('정오·자정·분', () => {
    expect(formatClockKo(new Date(2026, 0, 1, 12, 0))).toBe('오후 12시');
    expect(formatClockKo(new Date(2026, 0, 1, 0, 5))).toBe('오전 12시 5분');
    expect(formatClockKo(new Date(2026, 0, 1, 21, 40))).toBe('오후 9시 40분');
  });
});
