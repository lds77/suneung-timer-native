// 처음 정해지는 하루 목표 — 첫날에도 닿을 만큼, 그리고 설정의 목록에 있는 값으로 (2026-12-28)
const fs = require('fs'), path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '../../..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('App.js'), rows = [...app.matchAll(/\{ school: '(\w+)',\s*grade: ('\w+'|null),[^\n]*goal: (\d+) \}/g)].map((m) => [m[1] + (m[2] === 'null' ? '' : m[2]), Number(m[3])]);

test('학교급 일곱 가지 모두 처음 목표가 다섯 시간을 넘지 않는다', () => {
  expect(rows).toHaveLength(7);
  for (const [who, goal] of rows) expect([who, goal <= 300, goal >= 60]).toEqual([who, true, true]);
});

test('처음 목표는 설정에서 고를 수 있는 값이다', () => {
  const { DAILY_GOAL_OPTIONS: list } = require('../../constants/presets');
  for (const [who, goal] of rows) expect([who, list.includes(goal)]).toEqual([who, true]);
});

test('아무것도 안 고르고 넘어가면 고등학생의 목표와 같다', () => {
  expect(app).toContain("useState('high')");
  expect(Number(app.match(/setSelectedGoalMin\] = useState\((\d+)\)/)[1])).toBe(Object.fromEntries(rows).high);
});
