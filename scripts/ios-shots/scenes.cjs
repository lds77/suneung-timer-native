/** 찍을 장면과 거기까지 가는 순서 (tour.js가 읽는 말로). 묶음 하나가 앱을 한 번 켠 것이고, 그 안에서는 이어서 넘긴다. */
const PLAN = 50 * 60000; // 남겨 둔 계획의 길이
/** @param w 한국어 글 → 그 언어의 글  @param now 시험 기록이 보는 지금  → [[장면 이름, 넘길 순서, 위쪽 막대의 시각(없으면 now)], …]의 묶음들 */
exports.scenes = (w, now) => {
  const ready = { see: w('오늘의 계획') };
  const start = (mode) => [ready, { tap: '▶', after: 1800 }, { tap: w(mode), after: 0 }, { mark: true }];
  return [
    [['home', [ready, { wait: 1800 }]], ['week', [{ tap: w('플래너'), last: true, after: 2500 }, { tap: w('주간'), after: 2800 }]], ['heat', [{ tap: w('통계'), last: true, after: 2500 }, { tap: w('잔디'), after: 3200 }]]],
    [['notes', [ready, { tap: w('오답노트'), after: 2600 }]], ['note', [{ tap: w('이차함수 판별식'), after: 2600 }]]],
    [['sound', [ready, { tap: w('비 오는 자습실'), after: 2400 }]]],
    [['timer', [ready, { tap: w('커스텀 타이머'), after: 2400 }]]],
    [['ring', [...start('일반모드'), { wait: 2500 }, { from: PLAN * 0.2 }, { wait: 2000 }, { from: PLAN * 0.4 }, { wait: 3000 }], now + PLAN * 0.4]],
    [['lock', [...start('집중모드'), { wait: 6500 }]], ['result', [{ from: PLAN * 0.6 }, { wait: 2500 }, { from: PLAN - 6000 }, { wait: 14000 }, { tap: w('완전 집중'), after: 3200 }], now + PLAN]],
  ];
};
