// src/utils/todoStore.js
// 저장된 할 일은 한 줄로 고친다 (순수, 테스트 有 — saveOnLeave.test.js).
//
// 할 일을 쓰는 곳은 둘이다 — 앱의 자동 저장(화면의 목록을 통째로)과 홈 화면 위젯의 체크(저장소를 직접, widgetTaskHandler).
// 앱이 뒤에 살아 있으면 위젯의 체크도 ★같은 JS★에서 돈다. 체크가 목록을 쓰고 「고쳤다」는 표시(widgetTodoDirty)를 남기기까지의
// 사이에 자동 저장이 끼어들면, 표시를 못 보고 옛 목록을 써서 방금 한 체크가 풀린다.
// ★드문 일이 아니다★ — 안드로이드는 위젯을 누르는 순간 멈춰 있던 앱의 시계가 함께 깨어나, 뒤에서 끝난 타이머를 그때 기록하고
// 자동 저장을 부른다. 「공부가 끝났다 → 위젯에서 할 일 체크」가 바로 그 순서다 (2026-12-24)
const WAIT_MS = 3000; // 앞의 일이 이만큼 답이 없으면 기다리지 않는다 — 한 번 멎었다고 그 뒤의 할 일 저장이 모두 막히지 않게
let last = Promise.resolve();

/** 앞의 일이 끝난 다음에 job을 한다. job이 돌려준 것(또는 실패)이 그대로 나온다 */
export const withTodoStore = (job) => {
  let timer = null;
  const before = Promise.race([last, new Promise(resolve => { timer = setTimeout(resolve, WAIT_MS); })]);
  const run = before.then(() => { clearTimeout(timer); return job(); });
  last = run.then(() => {}, () => {});
  return run;
};
