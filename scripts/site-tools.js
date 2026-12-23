/*
 * 홍보 사이트(이 저장소의 main 가지) 도구 — 앱 코드와 상관없다.
 *
 *   node scripts/site-tools.js faq           첫 화면의 질문·답을 읽어 FAQ 구조화 데이터를 다시 만든다
 *   node scripts/site-tools.js faq --check   화면과 어긋나 있으면 실패한다
 *   node scripts/site-tools.js indexnow      게시한 뒤 사이트맵의 주소를 네이버·Bing에 알린다 (순위를 보장하지는 않는다)
 *
 * 질문이나 답을 고치면 faq를 돌린다. 구조화 데이터가 화면과 다르면 검색엔진이 둘 다 믿지 않는다.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const BASE = 'https://lds77.github.io/suneung-timer-native/';
const INDEX = path.join(ROOT, 'index.html');

const plain = (html) => html
  .replace(/<[^>]+>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&mdash;/g, '—').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ')
  .trim();

/** 첫 화면 HTML(줄끝 LF)을 받아 FAQ 구조화 데이터를 화면의 질문·답으로 바꾼 HTML을 돌려준다 */
function withFaqSchema(html) {
  const from = html.indexOf('<div class="faq">');
  const box = html.slice(from, html.indexOf('</section>', from));
  const items = [...box.matchAll(/<details class="faq-item"[^>]*><summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g)].map((m) => ({
    '@type': 'Question', name: plain(m[1]), acceptedAnswer: { '@type': 'Answer', text: plain(m[2]) },
  }));
  if (from < 0 || items.length < 5) throw new Error('첫 화면에서 질문을 찾지 못했습니다');
  const head = '    "mainEntity": [\n';
  const a = html.indexOf(head, html.indexOf('"@type": "FAQPage"'));
  const b = html.indexOf('\n    ]\n', a);
  if (a < 0 || b < 0) throw new Error('FAQ 구조화 데이터 자리를 찾지 못했습니다');
  return { html: html.slice(0, a + head.length) + items.map((q) => '      ' + JSON.stringify(q)).join(',\n') + html.slice(b), count: items.length };
}

function faq(checkOnly) {
  const raw = fs.readFileSync(INDEX, 'utf8');
  const crlf = raw.includes('\r\n');
  const now = raw.replace(/\r\n/g, '\n');
  const next = withFaqSchema(now);
  if (next.html === now) { console.log(`질문 ${next.count}개 — 화면과 같습니다`); return; }
  if (checkOnly) { console.error('구조화 데이터가 화면의 질문·답과 다릅니다 — node scripts/site-tools.js faq'); process.exit(1); }
  fs.writeFileSync(INDEX, crlf ? next.html.replace(/\n/g, '\r\n') : next.html);
  console.log(`질문 ${next.count}개로 다시 만들었습니다`);
}

async function indexnow() {
  const file = fs.readdirSync(ROOT).find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
  const key = file.replace('.txt', '');
  const keyLocation = BASE + file;
  const live = await fetch(keyLocation);
  if (!live.ok || (await live.text()).trim() !== key) { console.error(`아직 게시되지 않았습니다: ${keyLocation} (${live.status})`); process.exit(1); }
  const urlList = [...fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8').matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  const body = JSON.stringify({ host: new URL(BASE).host, key, keyLocation, urlList });
  for (const endpoint of ['https://searchadvisor.naver.com/indexnow', 'https://api.indexnow.org/indexnow']) {
    const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body });
    console.log(endpoint, res.status, `${urlList.length}쪽`);
  }
}

const [cmd, flag] = process.argv.slice(2);
if (cmd === 'faq') faq(flag === '--check');
else if (cmd === 'indexnow') indexnow();
else { console.log('쓰는 법: node scripts/site-tools.js faq [--check] | indexnow'); process.exit(cmd ? 1 : 0); }
