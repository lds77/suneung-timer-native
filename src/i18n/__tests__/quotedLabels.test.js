// 안내 글이 따옴표로 부르는 단추 이름은 그 언어의 실제 단추에 적힌 말과 같아야 한다.
// 영어 할 일 안내는 「Tomorrow」를 누르라고 했는데 단추는 「Move to tomorrow」였고, 오답노트 안내는 없는 필터를 켜라고 했다 (2026-12-26).
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '../locales');
const LANGS = fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const read = (l) => JSON.parse(fs.readFileSync(path.join(DIR, l + '.json'), 'utf8'));
const bare = (s) => s.replace(/@@.*$/, '').replace(/^[+▶■↺←]\s*|\s*[→›]$/g, '').trim();
const KEYS = Object.keys(read('en'));

// 부르는 말 → 그 말이 적힌 단추들. 「다른 날로 미루기」처럼 앞에 말이 더 붙은 단추(「계획 다른 날로 미루기」)도 받는다
const labelsFor = (q) => KEYS.filter((k) => !k.includes('\n') && k.length <= 24 && (bare(k) === q || (q.length > 4 && bare(k).endsWith(' ' + q))));
const calls = KEYS.flatMap((k) => [...k.matchAll(/["“「']([^"”」'\n]{1,24})["”」']/g)].map((m) => ({ text: k, q: m[1], labels: labelsFor(m[1]).filter((x) => x !== k) })))
  .filter((c) => /[가-힣]/.test(c.q) && !c.q.includes('{') && c.labels.length);

test('따옴표로 부르는 단추를 넉넉히 찾았다', () => expect(calls.length).toBeGreaterThan(25));

test.each(LANGS)('%s — 안내 글이 부르는 이름이 실제 단추와 같다', (l) => {
  const t = read(l);
  const wrong = calls.filter((c) => t[c.text] && !c.labels.some((x) => t[x] && t[c.text].toLowerCase().includes(bare(t[x]).toLowerCase())))
    .map((c) => `${c.text.slice(0, 24).replace(/\n/g, ' ')}… 「${c.q}」 → ${c.labels.map((x) => t[x]).join(' / ')}`);
  expect(wrong).toEqual([]);
});
