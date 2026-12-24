module.exports = function (api) {
  api.cache(true);
  // 화면 글을 번역표로 잇는다(i18n/babel-plugin.js). 시험은 원래 소스 그대로 돌린다.
  // ★이 플러그인이나 i18n/rules.js를 고치면 Metro 캐시를 지우고 묶어야 한다★ (npx expo export --clear)
  const testing = process.env.NODE_ENV === 'test' || !!process.env.JEST_WORKER_ID;
  return {
    presets: [['babel-preset-expo', { jsxRuntime: 'classic' }]],
    plugins: testing ? [] : [require('./i18n/babel-plugin')],
  };
};
