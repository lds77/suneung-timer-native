// 새로 설치한 분이 처음 보는 화면의 말 (2026-12-28) — 스토어 판에 든 묶음은 업데이트로 못 고친다
const fs = require('fs');
const path = require('path');
const app = fs.readFileSync(path.join(__dirname, '../../../App.js'), 'utf8');

test('모드를 한 번도 고른 적이 없으면 「지난번 선택」을 붙이지 않는다', () => {
  const line = app.match(/const isLast = ([^;]+);/)[1];
  const badge = (settings) => ['normal', 'focus', 'exam'].filter((id) => new Function('app', 'c', `return ${line}`)({ settings }, { id }));
  expect(badge({ ultraFocusLevel: 'focus' })).toEqual([]); // 설정의 처음 값일 뿐 고른 것이 아니다
  expect(badge({ guideMode: true, ultraFocusLevel: 'normal' })).toEqual(['normal']);
  expect(badge({ guideMode: true })).toEqual(['focus']);
  expect(app).toMatch(/if \(!a\.settings\.guideMode\) a\.updateSettings\(\{ guideMode: true \}\)/); // 고르면 표가 선다
});

test('온보딩에서 적은 시험을 어디서 고치는지 맞게 말한다 — 설정 탭에는 그 자리가 없다', () => {
  expect(app).toContain('나중에 플래너 &gt; 월간에서 추가·수정할 수 있어');
  expect(app).not.toContain('나중에 설정에서 추가');
});

test('온보딩의 캐릭터 설명이 한 줄에서 「…」로 잘리지 않는다 — 카드가 좁아 두세 줄이 필요하다', () => {
  const line = app.match(/<Text style=\{\[styles\.charDesc[^\n]*/)[0];
  expect(line).toContain('numberOfLines={3}');
});

test('일시정지 표시는 앱 아이콘으로 그린다 — 안드로이드는 「⏸」를 주황색 그림 글자로 바꿔 그린다', () => {
  for (const f of ['screens/FocusScreen.js', 'components/RunningTimersBar.js']) {
    const src = fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
    expect(src).not.toContain('\u23F8');
    expect(src).toContain('<Ionicons name="pause"');
  }
});
