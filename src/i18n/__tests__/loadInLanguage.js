// 저장소의 파일을 「그 언어로 묶인 것처럼」 불러온다 — 시험은 원래 소스 그대로 돌아서(babel.config.js) 번역을 거친 코드가 안 보인다.
//   const { load } = loadInLanguage('en', { 'react-native': { Platform: { OS: 'android' } } });
//   load('src/utils/plannerNotif.js').buildPlannerNotifSpecs(…)
// 둘째 자리는 대역이다. 적지 않은 패키지는 무엇을 불러도 아무 일도 안 하는 것으로 갈음한다.
const fs = require('fs');
const path = require('path');
const babel = require('@babel/core');
const plugin = require('../../../i18n/babel-plugin');

const ROOT = path.resolve(__dirname, '../../..');
const PLUGINS = [[plugin, { root: ROOT }], [require.resolve('@babel/plugin-transform-react-jsx'), { runtime: 'classic' }], require.resolve('@babel/plugin-transform-modules-commonjs')];

const nothing = (name) => new Proxy(function () {}, {
  get: (_, k) => (k === '__esModule' ? true : k === 'then' ? undefined : k === Symbol.toPrimitive ? () => `[${name}]` : nothing(`${name}.${String(k)}`)),
  apply: () => nothing(`${name}()`),
  construct: () => nothing(`new ${name}`),
});

module.exports = (lang = 'ko', stubs = {}) => {
  const cache = new Map();
  const load = (file) => {
    const abs = path.resolve(ROOT, file);
    if (cache.has(abs)) return cache.get(abs).exports;
    const m = { exports: {} };
    cache.set(abs, m);
    if (abs.endsWith('.json')) { m.exports = JSON.parse(fs.readFileSync(abs, 'utf8')); return m.exports; }
    const { code } = babel.transformSync(fs.readFileSync(abs, 'utf8'), {
      filename: abs, babelrc: false, configFile: false, sourceType: 'unambiguous', compact: false, parserOpts: { plugins: ['jsx'] }, plugins: PLUGINS,
    });
    const local = (id) => {
      if (id in stubs) return stubs[id];
      if (!id.startsWith('.')) return id === 'react' ? require('react') : nothing(id);
      const base = path.resolve(path.dirname(abs), id);
      const hit = [base, `${base}.js`, `${base}.json`, path.join(base, 'index.js')].find(p => fs.existsSync(p) && fs.statSync(p).isFile());
      if (!hit) throw new Error(`못 찾음: ${id} (${abs})`);
      if (!/\.(js|json)$/.test(hit)) return hit; // 그림·소리
      const rel = path.relative(ROOT, hit).split(path.sep).join('/');
      return rel in stubs ? stubs[rel] : load(hit);
    };
    new Function('module', 'exports', 'require', '__filename', '__dirname', code)(m, m.exports, local, abs, path.dirname(abs));
    return m.exports;
  };
  const runtime = load('src/i18n/runtime.js');
  if (lang !== 'ko') runtime.setLanguage(lang, load('src/i18n/tables.js').tablesFor(lang));
  return { load, I: runtime.I };
};
