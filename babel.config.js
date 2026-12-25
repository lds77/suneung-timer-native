module.exports = function (api) {
  api.cache(true);
  // 화면 글을 번역표로 잇는다(i18n/babel-plugin.js). 시험은 원래 소스 그대로 돌린다.
  // ★JEST_WORKER_ID로 시험인지 가리지 말 것★ (2026-12-26) — Metro도 같은 도구(jest-worker)로 일꾼을 띄워 그 표시가 늘 있다.
  // 그렇게 가렸더니 코어가 여럿인 컴퓨터에서 묶은 판은 번역이 하나도 안 이어졌다(오류도 없이 한국어 화면). Jest는 NODE_ENV를 test로 둔다.
  const testing = process.env.NODE_ENV === 'test';
  return {
    presets: [['babel-preset-expo', { jsxRuntime: 'classic' }]],
    plugins: testing ? [] : [require('./i18n/babel-plugin')],
  };
};
