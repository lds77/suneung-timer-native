// 화면 글을 번역표로 잇는 Babel 플러그인 (2026-12-24, 해외 출시 준비)
//
// ★소스는 지금처럼 한국어로 쓴다★ — t('key') 같은 것을 넣지 않는다. 빌드할 때 이 플러그인이 한글이 든 글자마다
//     __i18n.ko ? 원래 코드 : __i18n.t('한국어 원문 {0}', 값)
// 으로 감싼다. 한국어 폰에서는 **원래 코드가 그대로** 돌고, 다른 언어에서만 한국어 원문을 열쇠로 번역표를 찾는다.
//
// 번역하지 않는 것
//   · 비교(=== 등)·객체 키·case·console.* 안의 글자, 정규식 — 저장된 값이나 규칙이라 바뀌면 기능이 깨진다
//   · i18n/rules.js의 RAW에 적은 글자
// 같은 말이 자리마다 다른 뜻이면 rules.js의 CONTEXT로 가른다(열쇠가 「원문@@뜻」이 된다).
//
// 점검: node scripts/i18n.js check  (빠진 번역·자리표시 어긋남·안 쓰는 번역)
const path = require('path');
const rules = require('./rules');

const HANGUL = /[\u1100-\u11ff\u3130-\u318f\ua960-\ua97f\uac00-\ud7a3\ud7b0-\ud7ff]/;
const WEEK_SUN = '일월화수목금토';
const WEEK_MON = '월화수목금토일';
const EQ = new Set(['===', '!==', '==', '!=']);
// 이 메서드의 인자는 찾는 말이다 — 바꾸면 저장된 글을 못 찾는다
const SEARCH_CALLS = new Set(['includes', 'indexOf', 'lastIndexOf', 'startsWith', 'endsWith', 'split', 'match', 'replace', 'replaceAll', 'test']);

const esc = s => s.replace(/([{}])/g, '$1$1'); // 원문의 { }는 두 번 적는다

// JSX 글자의 줄바꿈·들여쓰기 정리 — React의 규칙과 같다(@babel/types cleanJSXElementLiteralChild)
function cleanJsxText(value) {
  const lines = value.split(/\r\n|\n|\r/);
  let lastNonEmpty = 0;
  lines.forEach((l, i) => { if (/[^ \t]/.test(l)) lastNonEmpty = i; });
  let out = '';
  lines.forEach((line, i) => {
    let s = line.replace(/\t/g, ' ');
    if (i !== 0) s = s.replace(/^[ ]+/, '');
    if (i !== lines.length - 1) s = s.replace(/[ ]+$/, '');
    if (s) { if (i !== lastNonEmpty) s += ' '; out += s; }
  });
  return out;
}

module.exports = function koreanI18n({ types: t }, options = {}) {
  const root = options.root || path.resolve(__dirname, '..');
  const onMessage = options.onMessage || null; // scripts/i18n.js가 목록을 모을 때
  const DONE = new WeakSet();

  const isRaw = (file, text) => rules.RAW.some(r => r.file === file && r.texts.includes(text));
  const original = (n) => (t.isConditionalExpression(n) ? n.consequent : n); // 먼저 바뀐 옆 글은 원문이 조건식의 앞에 있다
  const contextOf = (file, text, p) => rules.CONTEXT.find(c => c.text === text && c.files.includes(file)
    && (!c.beside || (p && t.isObjectExpression(p.parentPath?.parent)
      && p.parentPath.parent.properties.some(x => t.isObjectProperty(x) && t.isStringLiteral(original(x.value), { value: c.beside })))))?.ctx || null;

  // 이 글자가 화면 글이 아니라 값·규칙으로 쓰이는 자리인가
  const isValuePosition = (p) => {
    const { node, parent } = p;
    if (t.isBinaryExpression(parent) && EQ.has(parent.operator)) return true;
    if (t.isSwitchCase(parent) && parent.test === node) return true;
    if ((t.isObjectProperty(parent) || t.isObjectMethod(parent) || t.isClassMethod(parent)) && parent.key === node) return true;
    if (t.isImportDeclaration(parent) || t.isExportNamedDeclaration(parent) || t.isExportAllDeclaration(parent)) return true;
    if (t.isTaggedTemplateExpression(parent)) return true;
    if ((t.isCallExpression(parent) || t.isOptionalCallExpression(parent)) && parent.callee !== node) {
      const c = parent.callee;
      if (t.isMemberExpression(c) || t.isOptionalMemberExpression(c)) {
        if (t.isIdentifier(c.object, { name: 'console' })) return true;
        if (t.isIdentifier(c.property) && SEARCH_CALLS.has(c.property.name) && parent.arguments[0] === node) return true;
      }
    }
    return false;
  };

  const inConsole = (p) => !!p.findParent(q => q.isCallExpression()
    && t.isMemberExpression(q.node.callee) && t.isIdentifier(q.node.callee.object, { name: 'console' }));

  // 요일 배열은 뜻을 붙인다 — 「일」은 날수·일요일, 「수」·「목」도 다른 말이다
  const weekdayCtx = (p) => {
    const arr = p.parent;
    if (!t.isArrayExpression(arr) || arr.elements.length !== 7) return null;
    if (!arr.elements.every(e => t.isStringLiteral(e))) return null;
    const s = arr.elements.map(e => e.value).join('');
    return s === WEEK_SUN || s === WEEK_MON ? 'wd' : null;
  };

  // '글' + x + '글' → 원문 하나. 앞쪽의 숫자 더하기(a + b + '분')는 한 값으로 묶는다
  const flattenConcat = (node) => {
    const parts = [];
    const walk = (n) => { if (t.isBinaryExpression(n, { operator: '+' })) { walk(n.left); parts.push(n.right); } else parts.push(n); };
    walk(node);
    const isStr = n => t.isStringLiteral(n) || t.isTemplateLiteral(n);
    const first = parts.findIndex(isStr);
    if (first > 1) {
      // parts[0..first-1]은 문자열이 나오기 전의 셈 — 원래 식을 그대로 다시 묶는다
      const head = parts.slice(0, first).reduce((a, b) => t.binaryExpression('+', a, b));
      return [head, ...parts.slice(first)];
    }
    return parts;
  };

  return {
    name: 'korean-i18n',
    visitor: {
      Program: {
        enter(program, state) {
          const abs = state.file.opts.filename || state.filename || '';
          const file = path.relative(root, abs).split(path.sep).join('/');
          if (!(file === 'App.js' || file.startsWith('src/'))) return;
          if (file.startsWith('src/i18n/') || file.includes('__tests__') || rules.KO_ONLY.includes(file)) return;
          if (!HANGUL.test(state.file.code)) return;

          let used = false;
          const I = () => { used = true; return t.identifier('__i18n'); };
          const report = (key, args, node, kind) => {
            if (onMessage) onMessage({ key, file, line: node.loc?.start.line || 0, kind, args: args.map(a => (a && a.start != null ? state.file.code.slice(a.start, a.end) : '?')) });
          };
          // 원문(ko 가지)에는 다시 손대지 않는다
          const keep = (node) => { t.traverseFast(node, n => { DONE.add(n); }); return node; };
          const wrap = (orig, key, args, fn = 't') => {
            const call = t.callExpression(t.memberExpression(I(), t.identifier(fn)), [keep(t.stringLiteral(key)), ...args]);
            return t.conditionalExpression(t.memberExpression(I(), t.identifier('ko')), keep(orig), call);
          };
          const messageOf = (pieces) => { // pieces: string | node
            let key = ''; const args = [];
            pieces.forEach(x => { if (typeof x === 'string') key += esc(x); else { key += `{${args.length}}`; args.push(x); } });
            return { key, args };
          };

          const visitor = {
            // '일월화수목금토'.split('') / '일월화수목금토'[i] — 다른 언어는 한 글자로 안 끊긴다
            'CallExpression|MemberExpression'(p) {
              if (DONE.has(p.node)) { p.skip(); return; }
              const m = p.isCallExpression() ? p.node.callee : p.node;
              if (!t.isMemberExpression(m) || !t.isStringLiteral(m.object, { value: WEEK_SUN })) return;
              const split = p.isCallExpression() && t.isIdentifier(m.property, { name: 'split' });
              if (!split && !(p.isMemberExpression() && m.computed)) return;
              [...WEEK_SUN].forEach(d => report(`${d}@@wd`, [], m.object, 'string'));
              const call = t.callExpression(t.memberExpression(I(), t.identifier(split ? 'week' : 'wd')), split ? [] : [t.cloneNode(m.property, true)]);
              p.replaceWith(t.conditionalExpression(t.memberExpression(I(), t.identifier('ko')), keep(p.node), call));
            },
            // <Text>총 {x}분</Text> — 자식 전체가 한 문장이다. 조각내면 어순을 바꿀 수 없다
            'JSXElement|JSXFragment'(p) {
              if (DONE.has(p.node)) { p.skip(); return; }
              const kids = p.node.children;
              if (!kids.some(c => t.isJSXText(c) && HANGUL.test(c.value))) return;
              const pieces = [];
              for (const c of kids) {
                if (t.isJSXText(c)) { const s = cleanJsxText(c.value); if (s) pieces.push(s); }
                else if (t.isJSXExpressionContainer(c)) {
                  if (t.isJSXEmptyExpression(c.expression)) continue;
                  if (t.isStringLiteral(c.expression)) pieces.push(c.expression.value);
                  else pieces.push(c.expression);
                } else if (t.isJSXSpreadChild(c)) return;
                else pieces.push(c);
              }
              const { key: rawKey, args } = messageOf(pieces);
              const ctx = contextOf(file, rawKey);
              const key = ctx ? `${rawKey}@@${ctx}` : rawKey;
              report(key, args, p.node, 'jsx');
              const single = args.length === 0;
              const orig = single ? t.stringLiteral(pieces.join('')) : t.jsxFragment(t.jsxOpeningFragment(), t.jsxClosingFragment(), kids.map(k => t.cloneNode(k, true)));
              const argNodes = args.map(a => t.cloneNode(a, true));
              p.node.children = [t.jsxExpressionContainer(wrap(orig, key, argNodes, single ? 't' : 'tx'))];
              // 다른 언어 가지에 든 값(중첩된 조건·문장)은 이어서 훑는다
            },
            JSXAttribute(p) {
              const v = p.node.value;
              if (!t.isStringLiteral(v) || DONE.has(v) || !HANGUL.test(v.value)) return;
              const text = v.value.replace(/\n\s+/g, ' ');
              if (isRaw(file, text)) return;
              const ctx = contextOf(file, text);
              const key = ctx ? `${esc(text)}@@${ctx}` : esc(text);
              report(key, [], v, 'attr');
              p.node.value = t.jsxExpressionContainer(wrap(t.stringLiteral(text), key, []));
            },
            BinaryExpression(p) {
              if (DONE.has(p.node)) { p.skip(); return; }
              if (p.node.operator !== '+') return;
              if (inConsole(p)) { p.skip(); return; }
              const parts = flattenConcat(p.node);
              const text = n => (t.isStringLiteral(n) ? n.value : t.isTemplateLiteral(n) ? n.quasis.map(q => q.value.cooked).join('') : '');
              if (!parts.some(n => HANGUL.test(text(n)))) return;
              const pieces = [];
              parts.forEach(n => {
                if (t.isStringLiteral(n)) pieces.push(n.value);
                else if (t.isTemplateLiteral(n)) n.quasis.forEach((q, i) => { pieces.push(q.value.cooked); if (n.expressions[i]) pieces.push(n.expressions[i]); });
                else pieces.push(n);
              });
              const { key: rawKey, args } = messageOf(pieces);
              const ctx = contextOf(file, rawKey);
              const key = ctx ? `${rawKey}@@${ctx}` : rawKey;
              report(key, args, p.node, 'concat');
              const argNodes = args.map(a => t.cloneNode(a, true));
              p.replaceWith(wrap(p.node, key, argNodes));
            },
            TemplateLiteral(p) {
              if (DONE.has(p.node)) { p.skip(); return; }
              if (!p.node.quasis.some(q => HANGUL.test(q.value.cooked)) || isValuePosition(p) || inConsole(p)) return;
              const pieces = [];
              p.node.quasis.forEach((q, i) => { pieces.push(q.value.cooked); if (p.node.expressions[i]) pieces.push(p.node.expressions[i]); });
              const { key: rawKey, args } = messageOf(pieces);
              const ctx = contextOf(file, rawKey);
              const key = ctx ? `${rawKey}@@${ctx}` : rawKey;
              report(key, args, p.node, 'template');
              const argNodes = args.map(a => t.cloneNode(a, true));
              p.replaceWith(wrap(p.node, key, argNodes));
            },
            StringLiteral(p) {
              if (DONE.has(p.node)) return;
              const v = p.node.value;
              if (!HANGUL.test(v) || p.parentPath.isJSXAttribute() || isValuePosition(p) || inConsole(p) || isRaw(file, v)) return;
              const wd = weekdayCtx(p);
              const ctx = wd || contextOf(file, v, p);
              const key = ctx ? `${esc(v)}@@${ctx}` : esc(v);
              if (wd) p.parent.elements.forEach(e => { if (!DONE.has(e)) DONE.add(e); }); // 아래에서 한꺼번에 바꾼다
              if (wd) {
                const arr = p.parentPath;
                arr.node.elements.forEach(e => report(`${e.value}@@wd`, [], e, 'string'));
                arr.node.elements = arr.node.elements.map(e => wrap(t.stringLiteral(e.value), `${e.value}@@wd`, []));
                return;
              }
              report(key, [], p.node, 'string');
              p.replaceWith(wrap(p.node, key, []));
            },
          };
          program.traverse(visitor);

          if (used) {
            let rel = path.relative(path.dirname(path.resolve(root, file)), path.resolve(root, 'src/i18n/runtime')).split(path.sep).join('/');
            if (!rel.startsWith('.')) rel = `./${rel}`;
            program.unshiftContainer('body', t.importDeclaration([t.importSpecifier(t.identifier('__i18n'), t.identifier('I'))], t.stringLiteral(rel)));
          }
        },
      },
    },
  };
};
module.exports.HANGUL = HANGUL;
module.exports.cleanJsxText = cleanJsxText;
