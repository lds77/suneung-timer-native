// 한국어 화면이 지금과 똑같다는 증명 — 플러그인을 거친 코드에서 `__i18n.ko`가 참인 쪽만 남기면
// 원래 소스와 한 글자도 다르지 않아야 한다. 화면 파일 전부를 견준다.
const fs = require('fs');
const path = require('path');
const babel = require('@babel/core');
const plugin = require('../../../i18n/babel-plugin');
const { sourceFiles } = require('../../../scripts/i18n');

const ROOT = path.resolve(__dirname, '../../..');
const run = (code, file, plugins) => babel.transformSync(code, {
  filename: path.join(ROOT, file), babelrc: false, configFile: false, sourceType: 'module',
  parserOpts: { plugins: ['jsx'] }, comments: false, compact: true, plugins,
}).code;

const isKo = (t, n) => t.isMemberExpression(n) && t.isIdentifier(n.object, { name: '__i18n' }) && t.isIdentifier(n.property, { name: 'ko' });

// 한국어 쪽만 남긴다: __i18n.ko ? A : B → A
const koreanOnly = ({ types: t }) => ({ visitor: {
  Program: { enter(p) {
    p.traverse({
      ImportDeclaration(q) { if (/i18n\/runtime$/.test(q.node.source.value) && q.node.specifiers.some(s => s.local.name === '__i18n')) q.remove(); },
      JSXExpressionContainer(q) {
        const e = q.node.expression;
        if (!t.isConditionalExpression(e) || !isKo(t, e.test)) return;
        if (q.parentPath.isJSXElement() || q.parentPath.isJSXFragment()) {
          if (t.isJSXFragment(e.consequent)) q.replaceWithMultiple(e.consequent.children);
          else q.node.expression = e.consequent;
        }
      },
      ConditionalExpression(q) { if (isKo(t, q.node.test)) q.replaceWith(q.node.consequent); },
    });
  } },
} });

// 같은 화면을 만드는 두 가지 쓰는 법을 하나로: <T>글</T> = <T>{'글'}</T>, a="글" = a={'글'}
const normalize = ({ types: t }) => ({ visitor: {
  Program: { enter(p) {
    const kids = (q) => {
      const out = [];
      q.node.children.forEach(c => {
        if (t.isJSXText(c)) { const s = plugin.cleanJsxText(c.value); if (s) out.push(s); }
        else if (t.isJSXExpressionContainer(c) && t.isJSXEmptyExpression(c.expression)) { /* 주석 */ }
        else if (t.isJSXExpressionContainer(c) && t.isStringLiteral(c.expression)) out.push(c.expression.value);
        else out.push(c);
      });
      const merged = [];
      out.forEach(x => { if (typeof x === 'string' && typeof merged[merged.length - 1] === 'string') merged[merged.length - 1] += x; else merged.push(x); });
      q.node.children = merged.map(x => (typeof x === 'string' ? t.jsxExpressionContainer(t.stringLiteral(x)) : x));
    };
    p.traverse({
      JSXElement: kids, JSXFragment: kids,
      JSXAttribute(q) { if (t.isStringLiteral(q.node.value)) q.node.value = t.jsxExpressionContainer(t.stringLiteral(q.node.value.value.replace(/\n\s+/g, ' '))); },
      StringLiteral(q) { q.node.extra = undefined; },
    });
  } },
} });

describe('한국어 화면은 그대로다', () => {
  const files = sourceFiles();
  test('화면 파일을 모두 읽는다', () => { expect(files.length).toBeGreaterThan(50); });
  files.forEach((file) => {
    test(file, () => {
      const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
      const wrapped = babel.transformSync(code, {
        filename: path.join(ROOT, file), babelrc: false, configFile: false, sourceType: 'module', parserOpts: { plugins: ['jsx'] }, plugins: [[plugin, { root: ROOT }]],
      }).code;
      const back = run(run(wrapped, file, [koreanOnly]), file, [normalize]);
      const orig = run(run(code, file, []), file, [normalize]);
      // 어긋나면 파일 전체가 아니라 처음 갈라진 자리만 보여 준다
      let i = 0; while (i < orig.length && orig[i] === back[i]) i += 1;
      expect(back === orig ? '같음' : `원래 …${orig.slice(Math.max(0, i - 60), i + 120)} / 지금 …${back.slice(Math.max(0, i - 60), i + 120)}`).toBe('같음');
      // 한글이 든 파일은 실제로 감싸졌는지도 본다(빈 증명이 되지 않게)
      if (wrapped.includes('__i18n.t(')) expect(wrapped).toMatch(/import \{ I as __i18n \} from "\.{1,2}\//);
    });
  });
});
