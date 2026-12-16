// 설정 「집중 탭에 열공라운지 카드 보이기」를 끄면 집중 탭의 라운지 표시가 모두 사라진다 (2026-12-16 사용자 실기기)
// 전에는 「같이 앉기」 카드만 숨겨, 이미 라운지에 앉은 사람의 「열공라운지 · 내 자리」 배너는 그대로 남았다.
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');

const src = fs.readFileSync(path.join(__dirname, '../../screens/FocusScreen.js'), 'utf8');
const ast = parser.parse(src, { sourceType: 'module', plugins: ['jsx'] });
const find = (node, name) => {
  if (!node || typeof node !== 'object') return null;
  if (node.type === 'VariableDeclarator' && node.id?.name === name) return node;
  for (const k of Object.keys(node)) {
    const v = node[k];
    const hit = Array.isArray(v) ? v.map(x => find(x, name)).find(Boolean) : (v && typeof v.type === 'string' ? find(v, name) : null);
    if (hit) return hit;
  }
  return null;
};
const body = (() => { const d = find(ast.program, 'renderRoomStatus'); return src.slice(d.init.start, d.init.end); })();

describe('집중 탭 라운지 카드 숨기기', () => {
  it('라운지에 앉아 있어도 숨김이면 좌석 배너를 그리지 않는다 — 좌석 배너보다 먼저 본다', () => {
    const hide = body.indexOf('if (publicRoom && app.settings.loungeEntryHidden) return null;');
    expect(hide).toBeGreaterThan(-1);
    expect(hide).toBeLessThan(body.indexOf('<LoungeSeats'));
  });
  it('친구 방 배너는 숨김과 상관없이 그린다(숨김은 공개 라운지에만)', () => {
    expect(body).not.toMatch(/if \(app\.settings\.loungeEntryHidden\) return null;/);
  });
  it('앉기 전 「같이 앉기」 카드도 숨김을 본다', () => {
    expect(body).toMatch(/!app\.settings\.loungeEntryHidden\)[\s\S]*<LoungeEntry/);
  });
});
