// 「끄고 삭제」를 눌렀는데 서버에서 못 지웠을 때 (2026-12-26)
// 전에는 결과를 안 보고 화면을 닫아, 서버에 이름이 남아 있어도 지워진 줄 알았다. 실제 함수를 꺼내 돌린다.
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '../../screens/StudyRoomScreen.js'), 'utf8').replace(/\r\n/g, '\n');
const from = src.indexOf('  const handleDisable = () => {');
const to = src.indexOf('  // ── 렌더 ──', from);

async function press(result) {
  const log = [];
  const Alert = { alert: (title, body, buttons) => { log.push(['창', title]); if (buttons) Alert.go = buttons.find((b) => b.style === 'destructive').onPress; } };
  const names = ['Alert', 'deleteMyData', 'app', 'setBusy', 'setProfile', 'setRoomId', 'setRoomData', 'onClose'];
  const app = { updateSettings: (p) => log.push(['설정', p]), showToastCustom: (m) => log.push(['안내', m]) };
  const run = new Function(...names, `${src.slice(from, to)}\nhandleDisable();`);
  run(Alert, async () => { log.push(['지우기']); return result; }, app, (v) => log.push(['바쁨', v]), () => {}, () => {}, () => {}, () => log.push(['닫기']));
  await Alert.go();
  return log;
}

test('꺼낸 자리가 맞고, 설정 메뉴의 「스터디룸 끄기」가 이 길을 지난다', () => {
  expect(from).toBeGreaterThan(0);
  expect(to).toBeGreaterThan(from);
  expect(src).toMatch(/text: '스터디룸 끄기', style: 'destructive', onPress: handleDisable/);
});

test('★못 지웠으면 켠 채로 두고, 닫지 않고, 못 지웠다고 말한다', async () => {
  const log = await press({ ok: false });
  expect(log.map((x) => x[0])).toEqual(['창', '바쁨', '지우기', '바쁨', '창']);
  expect(log[log.length - 1][1]).toBe('아직 지우지 못했어요');
});

test('지웠으면 끄고 닫고, 지웠다고 말한다', async () => {
  const log = await press({ ok: true });
  expect(log).toContainEqual(['설정', { studyRoomEnabled: false }]);
  expect(log.map((x) => x[0])).toEqual(['창', '바쁨', '지우기', '바쁨', '설정', '닫기', '안내']);
});
