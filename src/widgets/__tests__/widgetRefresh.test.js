// 앱에서 고친 것이 홈 화면 위젯에 바로 비치는가 — 실제 AppProvider의 위젯 갱신을 AST로 꺼내 본다 (2026-12-24).
// 언제 그리는지(0.9초 뒤 · 앱을 나갈 때)와 무엇을 읽는지는 utils/__tests__/saveOnLeave.test.js
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');

const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');
const source = read('../../hooks/useAppState.js');
const code = n => source.slice(n.start, n.end);
const refresh = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] }).program.body
  .find(n => n.declaration?.id?.name === 'AppProvider').declaration.body.body
  .map(n => n.expression)
  .find(e => e?.type === 'CallExpression' && code(e).includes('updateAllWidgets(active)'));
const depNames = refresh.arguments.at(-1).elements.map(e => e.name);

// 위젯이 읽는 저장 칸 → 그 칸이 비추는 화면 상태. 타이머는 초마다 바뀌는 값을 뺀 widgetTimerSig로 본다
const STATE_OF = {
  SETTINGS: 'settings', SUBJECTS: 'subjects', SESSIONS: 'sessions', DDAYS: 'ddays',
  WEEKLY: 'weeklySchedule', TODOS: 'todos', TIMER_SNAPSHOT: 'widgetTimerSig',
};

test('위젯이 읽는 저장 칸은 모두 갱신 조건에 들어 있다', () => {
  const keys = [...read('../widgetData.js').matchAll(/^ {2}([A-Z_]+): '@yeolgong\//gm)].map(m => m[1]);
  expect(keys.sort()).toEqual(Object.keys(STATE_OF).sort()); // 새 칸을 읽게 되면 여기서 걸린다
  keys.forEach(k => expect(depNames).toContain(STATE_OF[k]));
});
