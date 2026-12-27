// 설치돼 있는 모듈을 { virtual: true }로 흉내 내지 않는가 (2026-12-27)
// Jest는 「어느 파일이 어느 이름을 부르면 무엇인가」를 같은 일꾼 안에서 시험 파일이 바뀌어도 기억한다. 한 시험이 react-native를 virtual로,
// 다른 시험이 그냥 흉내 내면 둘의 열쇠가 달라서, 나중에 돈 쪽이 흉내 대신 진짜를 불러 와 실패했다 — 순서에 따라 가끔씩만.
const fs = require('fs');
const path = require('path');

test('설치돼 있는 모듈은 virtual 없이 흉내 낸다', () => {
  const root = path.join(__dirname, '../..'); const bad = []; let seen = 0;
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p); return; }
    if (!e.name.endsWith('.test.js') || e.name === 'jestMocks.test.js') return;
    // 흉내 하나의 처음부터 다음 흉내의 처음까지
    for (const part of fs.readFileSync(p, 'utf8').split(/(?=jest\.(?:doM|m)ock\(')/).slice(1)) {
      seen++;
      const name = part.match(/ock\('([^']+)'/)[1];
      if (name.startsWith('.') || !/\{ virtual: true \}\s*\)/.test(part)) continue;
      const pkg = name.split('/').slice(0, name.startsWith('@') ? 2 : 1).join('/');
      if (fs.existsSync(path.join(root, '../node_modules', pkg))) bad.push(`${e.name} ${name}`);
    }
  });
  walk(root);
  expect(seen).toBeGreaterThan(20);
  expect(bad).toEqual([]);
});
