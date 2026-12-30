// runningAnchorMs — iOS 오늘공부 위젯 실시간 카운팅 앵커 계산 테스트
// 앵커 = resumedAt - 이미쌓인초*1000 - 완료세션합*1000
// → 위젯의 (지금 - 앵커) = 완료 세션 + 현재 타이머 경과 = 오늘 누적 실시간

jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null } }));
const mockWritten = {};
jest.mock('@bacons/apple-targets', () => ({
  ExtensionStorage: class { set(key, value) { mockWritten[key] = value; } static reloadWidget() { mockWritten.reloaded = true; } },
}));

const { runningAnchorMs, runningEndMs, updateAllWidgets } = require('../updateStudyWidget');

test('아이폰에는 앞으로 이레치를 함께 적는다 — 위젯이 스스로 다시 셈하지 못한다 (widgetMorning.test)', async () => {
  await updateAllWidgets();
  // 할 일의 하루가 아직 안 바뀐 새벽에 돌리면 하루치를 더 적는다(내일부터 이레가 있게)
  expect([7, 8]).toContain(JSON.parse(mockWritten.widgetData).next.length);
  expect(mockWritten.reloaded).toBe(true);
});

describe('runningAnchorMs', () => {
  const NOW = 1_800_000_000_000;

  test('실행 중 타이머: 완료세션합 + 현재 경과가 실시간으로 표시되도록 앵커 계산', () => {
    // 10분 전 재개, 재개 시점까지 5분 쌓임, 완료 세션 1시간
    const t = { status: 'running', type: 'free', resumedAt: NOW - 600_000, elapsedSecAtResume: 300 };
    const anchor = runningAnchorMs(t, 3600);
    // (NOW - anchor) / 1000 = 600 + 300 + 3600
    expect((NOW - anchor) / 1000).toBe(4500);
  });

  test('일시정지/랩/타이머 없음이면 null (정적 표시)', () => {
    expect(runningAnchorMs(null, 100)).toBeNull();
    expect(runningAnchorMs({ status: 'paused', type: 'free', resumedAt: NOW }, 100)).toBeNull();
    expect(runningAnchorMs({ status: 'running', type: 'lap', resumedAt: NOW }, 100)).toBeNull();
  });

  test('뽀모도로/연속모드 쉬는시간은 카운팅하지 않는다', () => {
    expect(runningAnchorMs({ status: 'running', type: 'pomodoro', pomoPhase: 'break', resumedAt: NOW }, 0)).toBeNull();
    expect(runningAnchorMs({ status: 'running', type: 'sequence', seqPhase: 'break', resumedAt: NOW }, 0)).toBeNull();
    // work 페이즈는 카운팅
    expect(runningAnchorMs({ status: 'running', type: 'pomodoro', pomoPhase: 'work', resumedAt: NOW, elapsedSecAtResume: 0 }, 0)).toBe(NOW);
    expect(runningAnchorMs({ status: 'running', type: 'sequence', seqPhase: 'work', resumedAt: NOW, elapsedSecAtResume: 0 }, 0)).toBe(NOW);
  });
});

// runningEndMs — 잠금 중 앱이 스냅샷을 못 갱신해도 위젯 카운팅이 종료 시각에 멈추도록
// 종료 예정 시각을 계산. 종료 = (resumedAt - 이미쌓인초*1000) + 페이즈목표초*1000
describe('runningEndMs', () => {
  const NOW = 1_800_000_000_000;

  test('카운트다운: 가상 시작 시각 + totalSec', () => {
    // 10분 전 재개, 재개 시점까지 5분 쌓임, 목표 1시간 → 가상 시작 = NOW-900초, 종료 = +3600초
    const t = { status: 'running', type: 'countdown', resumedAt: NOW - 600_000, elapsedSecAtResume: 300, totalSec: 3600 };
    expect(runningEndMs(t)).toBe(NOW - 900_000 + 3_600_000);
  });

  test('자유 타이머는 저절로 끝나는 5시간에', () => {
    expect(runningEndMs({ status: 'running', type: 'free', resumedAt: NOW, elapsedSecAtResume: 600 })).toBe(NOW - 600_000 + 5 * 3_600_000);
  });

  test('일시정지/랩/타이머 없음은 null', () => {
    expect(runningEndMs(null)).toBeNull();
    expect(runningEndMs({ status: 'running', type: 'lap', resumedAt: NOW })).toBeNull();
    expect(runningEndMs({ status: 'paused', type: 'countdown', resumedAt: NOW, totalSec: 60 })).toBeNull();
  });

  test('뽀모도로 work는 워크 목표 기준, break는 null', () => {
    const w = { status: 'running', type: 'pomodoro', pomoPhase: 'work', pomoWorkMin: 25, resumedAt: NOW, elapsedSecAtResume: 0 };
    expect(runningEndMs(w)).toBe(NOW + 25 * 60_000);
    expect(runningEndMs({ ...w, pomoPhase: 'break' })).toBeNull();
  });

  test('연속모드 work는 현재 항목 totalSec 기준', () => {
    const t = { status: 'running', type: 'sequence', seqPhase: 'work', totalSec: 2400, resumedAt: NOW, elapsedSecAtResume: 600 };
    expect(runningEndMs(t)).toBe(NOW - 600_000 + 2_400_000);
  });

  test('연속모드의 휴식 항목은 페이즈가 work여도 앵커도 종료 시각도 없다', () => {
    const t = { status: 'running', type: 'sequence', seqPhase: 'work', seqIndex: 0, seqItems: [{ isBreak: true }], totalSec: 600, resumedAt: NOW, elapsedSecAtResume: 0 };
    expect(runningAnchorMs(t, 3600)).toBeNull();
    expect(runningEndMs(t)).toBeNull();
  });
});
