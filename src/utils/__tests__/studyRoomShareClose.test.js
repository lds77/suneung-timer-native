// 스터디룸 초대 공유창이 떠 있는 동안 「닫기」 (2026-12-23)
// 아이폰(iOS 26~)은 공유창 바깥을 누른 손길이 뒤의 화면에도 들어온다. 공유창이 붙은 창을 닫으면 공유창만 사라지고
// 빈 창이 남아 앱이 통째로 안 눌린다 — 실제 함수를 꺼내 돌려, 떠 있는 동안에는 닫지 않고 곧 다시 닫히는지 본다.
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '../../screens/StudyRoomScreen.js'), 'utf8').replace(/\r\n/g, '\n');
const from = src.indexOf('  const shareUp = useRef(false);');
const to = src.indexOf('  const handleLeave = ', from);
const block = src.slice(from, to);

function screen(OS) {
  const closed = jest.fn();
  let answer;
  const Share = { share: jest.fn(() => new Promise((ok) => { answer = ok; })) };
  const useRef = (v) => ({ current: v });
  const make = new Function('useRef', 'Platform', 'Share', 'roomData', 'roomId', 'LANDING_URL', 'onClose', 'setTimeout', 'clearTimeout',
    `${block}\nreturn { share: handleShareCode, close: closeUnlessSharing };`);
  const api = make(useRef, { OS }, Share, { room: { name: '방' } }, 'ABC123', 'https://example.test', closed, setTimeout, clearTimeout);
  const settle = async () => { for (let i = 0; i < 4; i += 1) await Promise.resolve(); };
  return { ...api, closed, Share, answered: async () => { answer({ action: 'dismissedAction' }); await settle(); } };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('꺼낸 자리가 맞고, 왼쪽 위 닫기 단추가 이 길을 지난다', () => {
  expect(from).toBeGreaterThan(0);
  expect(to).toBeGreaterThan(from);
  expect(src).toMatch(/onPress=\{closeUnlessSharing\}[^\n]*\n\s*<Ionicons name="chevron-down"/);
});

test('아이폰: 공유창이 떠 있는 동안 눌린 닫기는 삼키고, 공유창이 사라진 뒤에는 닫힌다', async () => {
  const s = screen('ios');
  s.share();
  s.close();
  expect(s.closed).not.toHaveBeenCalled();
  await s.answered();
  s.close(); // 아직 사라지는 중이다
  expect(s.closed).not.toHaveBeenCalled();
  jest.advanceTimersByTime(800);
  s.close();
  expect(s.closed).toHaveBeenCalledTimes(1);
});

test('아이폰: 앱을 골랐다 취소해 답이 안 와도, 막힌 때부터 0.8초 뒤에는 닫힌다 — 연달아 눌러도 미뤄지지 않는다', () => {
  const s = screen('ios');
  s.share();
  jest.advanceTimersByTime(20000);
  for (let i = 0; i < 3; i += 1) { s.close(); jest.advanceTimersByTime(300); }
  expect(s.closed).not.toHaveBeenCalled();
  s.close();
  expect(s.closed).toHaveBeenCalledTimes(1);
});

test('아이폰: 곧바로 다시 공유하면 앞의 것이 새 공유창의 보호를 풀지 않는다', async () => {
  const s = screen('ios');
  s.share();
  await s.answered();
  jest.advanceTimersByTime(500);
  s.share();
  jest.advanceTimersByTime(2000);
  s.close();
  expect(s.closed).not.toHaveBeenCalled();
});

test('안드로이드는 전과 같다 — 누르면 바로 닫힌다', () => {
  const s = screen('android');
  s.share();
  s.close();
  expect(s.closed).toHaveBeenCalledTimes(1);
});

test('공유하지 않았으면 바로 닫힌다', () => {
  const s = screen('ios');
  s.close();
  expect(s.closed).toHaveBeenCalledTimes(1);
});
