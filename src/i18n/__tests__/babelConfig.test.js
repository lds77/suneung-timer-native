// 묶을 때 번역이 정말 이어지는가 — 오류 없이 빠질 수 있는 자리라 못 박아 둔다 (2026-12-26)
const config = require('../../../babel.config.js');

const pluginsIn = (env) => {
  const before = process.env.NODE_ENV;
  process.env.NODE_ENV = env;
  try { return config({ cache: () => {} }).plugins.length; } finally { process.env.NODE_ENV = before; }
};

test('앱을 묶을 때는 잇는다 — Metro의 일꾼도 이 시험처럼 JEST_WORKER_ID를 달고 돈다', () => {
  expect(process.env.JEST_WORKER_ID).toBeTruthy();
  expect(pluginsIn('production')).toBe(1);
  expect(pluginsIn('development')).toBe(1);
});

test('시험은 원래 소스 그대로 돌린다', () => {
  expect(pluginsIn('test')).toBe(0);
});
