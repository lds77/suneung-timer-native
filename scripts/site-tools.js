/*
 * 홍보 사이트(이 저장소의 main 가지) 도구 — 앱 코드와 상관없다.
 *
 *   node scripts/site-tools.js faq           첫 화면의 질문·답을 읽어 FAQ 구조화 데이터를 다시 만든다
 *   node scripts/site-tools.js faq --check   화면과 어긋나 있으면 실패한다
 *   node scripts/site-tools.js feed          사이트맵의 쪽들로 feed.xml(RSS)을 다시 만든다 — 네이버가 새 글을 가져가는 길
 *   node scripts/site-tools.js feed --check  사이트맵·제목·설명과 어긋나 있으면 실패한다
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

/** 사이트맵에 있는 쪽의 제목·설명·날짜로 RSS를 만든다. 최근에 고친 쪽이 위. 영어 쪽과 방침은 뺀다. */
function feedXml() {
  const esc = (s) => s.replace(/&(?!amp;|lt;|gt;|quot;|#)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const map = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  const pages = [...map.matchAll(/<loc>(.*?)<\/loc><lastmod>([0-9-]+)<\/lastmod>/g)].map((m) => ({ url: m[1], day: m[2] }))
    .filter((p) => p.url.startsWith(BASE) && !/\/en\/|privacy|delete/.test(p.url));
  const items = pages.map((p, i) => {
    const rel = p.url.slice(BASE.length);
    const html = fs.readFileSync(path.join(ROOT, rel === '' || rel.endsWith('/') ? rel + 'index.html' : rel), 'utf8');
    const title = plain((html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
    const text = plain((html.match(/name="description" content="([^"]*)"/) || [])[1] || '');
    if (!title || !text) throw new Error('제목이나 설명이 없습니다: ' + rel);
    return { ...p, i, title, text };
  }).sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : a.i - b.i));
  const rows = items.map((p) => '<item><title>' + esc(p.title) + '</title><link>' + p.url + '</link><guid>' + p.url + '</guid><description>'
    + esc(p.text) + '</description><pubDate>' + new Date(p.day + 'T00:00:00Z').toUTCString() + '</pubDate></item>');
  const head = '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>열공메이트 안내</title><link>' + BASE
    + '</link><description>공부 타이머와 스터디플래너 앱 열공메이트의 사용법과 공부 글</description><language>ko</language>\n';
  return { count: items.length, xml: head + rows.join('\n') + '\n</channel></rss>\n' };
}

function feed(checkOnly) {
  const file = path.join(ROOT, 'feed.xml');
  const next = feedXml();
  const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : '';
  if (now === next.xml) { console.log('RSS ' + next.count + '쪽 — 사이트맵과 같습니다'); return; }
  if (checkOnly) { console.error('feed.xml이 사이트맵이나 쪽의 제목·설명과 다릅니다 — node scripts/site-tools.js feed'); process.exit(1); }
  fs.writeFileSync(file, next.xml);
  console.log('RSS ' + next.count + '쪽으로 다시 만들었습니다');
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
else if (cmd === 'feed') feed(flag === '--check');
else if (cmd === 'indexnow') indexnow();
else { console.log('쓰는 법: node scripts/site-tools.js faq [--check] | feed [--check] | indexnow'); process.exit(cmd ? 1 : 0); }
