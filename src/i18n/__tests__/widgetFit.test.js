// 위젯에 앱이 적은 이름 — 두 칸(152dp)은 홈 화면에서 가장 많이 쓰는 크기인데, 긴 말은 「Diese W…」「Today’s to-」로 끊겼고
// 머리글이 잘리면 도는 중이라는 점이 칸 밖으로 밀려나 안 보였다 (2026-12-30)
const fs = require('fs');
const path = require('path');
const loadInLanguage = require('./loadInLanguage');

const LANGS = fs.readdirSync(path.join(__dirname, '../locales')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));

describe.each(['ko', ...LANGS])('위젯에 앱이 적은 이름 — %s', (l) => {
  const kinds = Object.fromEntries(['FlexWidget', 'TextWidget'].map((n) => [n, () => null]));
  let scale = 1; // 시스템 글꼴 크기
  const { load } = loadInLanguage(l, { 'react-native': { PixelRatio: { getFontScale: () => scale }, Platform: { OS: 'android' } }, 'react-native-android-widget': kinds });
  const wide = load('src/widgets/fitText.js').textWidth; const tall = load('src/widgets/fitRows.js').textHeight;
  const W = { study: load('src/widgets/StudyTimeWidget.js').StudyTimeWidget, todo: load('src/widgets/TodayTodoWidget.js').TodayTodoWidget, plan: load('src/widgets/TodayPlanWidget.js').TodayPlanWidget };
  const nodes = (el) => { // 함수로 된 부품을 풀어 실제로 그릴 나무만 남긴다
    if (Array.isArray(el)) return el.flatMap(nodes);
    if (!el || typeof el !== 'object') return [];
    if (Object.values(kinds).includes(el.type)) return [{ type: el.type, props: el.props, s: el.props.style || {}, kids: nodes(el.props.children) }];
    return nodes(typeof el.type === 'function' ? el.type(el.props) : el.props.children);
  };
  const isText = (n) => n.type === kinds.TextWidget;
  const span = (n) => {
    const edge = (n.s.marginLeft || 0) + (n.s.paddingRight || 0);
    if (isText(n)) return edge + (n.s.width || wide(n.props.text, n.s.fontSize));
    if (!n.kids.length) return edge + (n.s.width > 0 ? n.s.width : 0);
    return edge + (n.s.flexDirection === 'row' ? n.kids.reduce((a, k) => a + span(k), 0) : Math.max(...n.kids.map(span)));
  };
  const all = (n) => [n, ...n.kids.flatMap(all)];

  test('두 칸 위젯의 줄마다 이름이 끝까지 나오고, 점과 숫자도 자리 안에 선다', () => {
    const wrong = []; let rows = 0, dots = 0;
    for (scale of [1, 1.15, 1.3]) for (const [w, h] of [[152, 88], [152, 193], [231, 193]]) {
      const study = { goalSec: 18000, totalSec: 1800, runningSec: 360, weekTotalSec: 67200, weekAvgSec: 9600, streak: 13 };
      for (const [name, data] of [['study', study], ['todo', { todos: [{ id: 'a', text: 'x', color: '#ff0000' }], todoDone: 1, todoTotal: 4 }], ['plan', { plans: [{ id: 'a', label: 'x', color: '#ff0000' }], planPct: 12 }]]) {
        const tree = nodes(W[name]({ data, width: w, height: h })).flatMap(all);
        const room = w - (name === 'study' ? 24 : 22);
        dots += tree.filter((n) => !isText(n) && n.s.width === 7 && n.s.marginLeft === 4).length;
        for (const n of tree) {
          if (isText(n) && n.s.width && n.props.truncate && wide(n.props.text, n.s.fontSize) > n.s.width) wrong.push(`${scale} ${name} ${w}x${h} 잘림 ${n.props.text}`);
          if (n.s.flexDirection !== 'row' || !all(n).some(isText)) continue;
          const last = n.kids[n.kids.length - 1]; // 보통 글씨에서는 요약의 숫자가 줄지 않는다
          if (scale === 1 && name === 'study' && n.s.marginTop === 3 && last.s.fontSize < 12) wrong.push(`${w}x${h} 숫자가 작다 ${last.props.text} ${last.s.fontSize}`);
          rows += 1; if (span(n) > room + 0.01) wrong.push(`${scale} ${name} ${w}x${h} 넘침 ${all(n).filter(isText).map((x) => x.props.text).join(' / ')}`);
        }
      }
    }
    scale = 1;
    expect(wrong).toEqual([]);
    expect(dots).toBe(3 * 3); // 도는 중이면 언제나 점이 하나
    expect(rows).toBeGreaterThan(60);
  });

  test('한 칸짜리 할 일·계획은 이름이 낱말째 나오고 숫자와 함께 높이에 든다', () => {
    const wrong = [];
    const thai = new Intl.Segmenter('th', { granularity: 'word' }); // 안드로이드도 태국어는 낱말 사전으로 나눈다
    for (scale of [1, 1.15, 1.3, 1.5, 2]) for (const [w, h] of scale > 1.5 ? [[80, 100]] : [[74, 88], [80, 100]]) {
      for (const [name, data] of [['todo', { todos: [], todoDone: 1, todoTotal: 4 }], ['plan', { plans: [], planPct: 45 }], ['plan', { plans: [], planPct: -1 }], ['plan', { plans: [{ id: 'a', label: 'x', color: '#ff0000', done: true }], planPct: 100 }]]) {
        const [label, number] = nodes(W[name]({ data, width: w, height: h })).flatMap(all).filter(isText);
        const text = label.props.text, gap = /[\u0e00-\u0e7f\u2e80-\ua4cf]/.test(text) ? '' : ' ';
        const words = gap ? text.split(' ') : l === 'th' ? [...thai.segment(text)].map((x) => x.segment) : [...text];
        let lines = 1, line = ''; // 낱말을 차례로 채워 줄을 센다
        for (const word of words) { const next = line ? line + gap + word : word; if (line && wide(next, label.s.fontSize) > w - 16) { lines += 1; line = word; } else line = next; }
        const at = `${scale} ${name} ${w}x${h} ${label.props.text}`;
        if (words.some((x) => wide(x, label.s.fontSize) > w - 16) || lines > label.props.maxLines) wrong.push(`${at} 끊김 ${lines}줄/${label.props.maxLines}`);
        // 글꼴이 어림보다 넓어 줄이 하나 늘어도 높이를 넘지 않는다
        if (label.props.maxLines * tall(label.s.fontSize) + (number ? 3 + tall(number.s.fontSize) : 0) > h - 16 + 0.01) wrong.push(`${at} 높이`);
        if (l !== 'ko' && lines === 1 && 2 * tall(label.s.fontSize) + (number ? 3 + tall(number.s.fontSize) : 0) <= h - 16 && label.props.maxLines < 2) wrong.push(`${at} 한 줄로 못박음`);
        if (label.s.fontSize * scale < 7.5) wrong.push(`${at} 작음 ${label.s.fontSize}`);
      }
    }
    scale = 1;
    expect(wrong).toEqual([]);
  });
});
