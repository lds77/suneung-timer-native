/*
 * 시험 타이머 쪽(exam/*.html)과 사이트맵의 그 줄들을 만든다 — 앱 코드와 상관없다.
 *
 *   node scripts/exam-pages.js           다시 만든다
 *   node scripts/exam-pages.js --check   만들어 둔 것이 표와 어긋나 있으면 실패한다
 *
 * 시험 시간은 js/exams.js, 글은 scripts/exam-texts.js가 원본이다. exam/*.html을 손으로 고치지 않는다.
 * css·js를 고쳤으면 아래 V를 바꾼다(브라우저가 옛 파일을 들고 있지 않게).
 */
const fs = require('fs');
const path = require('path');
const { GROUPS, EXAMS } = require('../js/exams.js');
const TEXTS = require('./exam-texts.js');

const ROOT = path.join(__dirname, '..');
const BASE = 'https://lds77.github.io/suneung-timer-native/';
const V = '20261228b';
const SITE_V = '20261224b'; // 다른 쪽과 같은 site.css·site.js
const UPDATED = '2026-12-24';
const PLAY = 'https://play.google.com/store/apps/details?id=com.yeolgong.timer&referrer=utm_source%3Dexam_timer%26utm_medium%3Dweb';
const APPLE = 'https://apps.apple.com/app/apple-store/id6759892516?pt=128607938&ct=exam_timer&mt=8';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const day = (d) => { const [y, m, n] = d.split('-').map(Number); return `${y}년 ${m}월 ${n}일`; };
const ld = (o) => `  <script type="application/ld+json">\n${JSON.stringify(o, null, 2).replace(/</g, '\\u003c').replace(/^/gm, '  ')}\n  </script>`;
const PUBLISHER = { '@type': 'Organization', '@id': `${BASE}#publisher`, name: '열공메이트', url: BASE };

function head({ file, title, desc, crumbs, app }) {
  const url = BASE + 'exam/' + (file === 'index.html' ? '' : file);
  const img = `${BASE}screenshots/og-image.png`;
  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="theme-color" content="#0f0f1a">
  <link rel="icon" type="image/png" href="../screenshots/store-icon-512.png">
  <link rel="apple-touch-icon" href="../screenshots/store-icon-512.png">
  <title>${esc(title)} | 열공메이트</title>
  <meta name="description" content="${esc(desc)}">
  <link rel="canonical" href="${url}">
  <link rel="stylesheet" href="../css/site.css?v=${SITE_V}">
  <link rel="stylesheet" href="../css/exam.css?v=${V}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="열공메이트">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:image" content="${img}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:locale" content="ko_KR">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${img}">
${ld({
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [{ name: '홈', item: BASE }, ...crumbs].map((c, i) => ({ '@type': 'ListItem', position: i + 1, ...c }))
  })}
${ld({
    '@context': 'https://schema.org', '@type': app ? 'WebApplication' : 'CollectionPage', name: title, description: desc, url, inLanguage: 'ko-KR',
    ...(app ? { applicationCategory: 'EducationalApplication', operatingSystem: 'Any', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' } } : {}),
    ...(app ? {} : { mainEntity: { '@type': 'ItemList', itemListElement: EXAMS.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: `${x.name} 시험 타이머`, url: `${BASE}exam/${x.page}` })) } }),
    dateModified: UPDATED, isPartOf: { '@id': `${BASE}#website` }, publisher: PUBLISHER
  })}
</head>`;
}

const NAV = `<nav class="nav">
  <div class="nav-inner">
    <a class="nav-brand" href="../index.html"><img src="../screenshots/store-icon-512.png" alt="열공메이트"><span class="brand-full">열공메이트</span></a>
    <button class="nav-toggle" aria-label="메뉴" aria-expanded="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
    <div class="nav-links">
      <a href="index.html" class="active">시험 타이머</a>
      <a href="../index.html#try">눌러 보며 배우기</a>
      <a href="../help.html">기능도움말</a>
      <a href="../guide.html">활용법</a>
      <a href="../features/focus.html">집중·타이머</a>
      <a href="../features/planner.html">플래너·과목</a>
      <a href="../features/stats.html">통계·위젯</a>
      <a href="../learn/index.html">공부법</a>
      <a href="#download" class="nav-cta">다운로드</a>
    </div>
  </div>
</nav>`;

const TAIL = `<section class="cta" id="download">
  <h2>공부한 시간도 쌓고 싶다면</h2>
  <p>열공메이트 앱은 과목마다 공부한 시간을 모아 주고, 얼마나 집중했는지 점수로 보여 줘요. 광고도 가입도 없는 무료 앱이에요.</p>
  <div class="store-buttons">
    <a href="${APPLE.replace(/&/g, '&amp;')}" class="store-btn for-ios" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/></svg>App Store에서 받기</a>
    <a href="${PLAY.replace(/&/g, '&amp;')}" class="store-btn dark for-android" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.18 23.76c.3.17.64.24.99.2l12.69-12.7-3.54-3.54L3.18 23.76zm16.4-12.25l-2.43-1.4-3.89 3.89 3.89 3.89 2.46-1.42c.7-.4.7-1.55-.03-1.96zM.75 1.05C.45 1.38.3 1.84.3 2.41v19.18c0 .57.16 1.03.46 1.36l.07.07 10.75-10.75v-.26L.82.98.75 1.05zm11.49 11.56l3.56-3.56-12.7-7.33 9.14 10.89z"/></svg>Google Play에서 받기</a>
  </div>
</section>

<footer>
  <div class="footer-links">
    <a href="../index.html">홈</a>
    <a href="index.html">시험 타이머</a>
    <a href="../features/focus.html">집중·타이머</a>
    <a href="../features/planner.html">플래너·과목</a>
    <a href="../features/stats.html">통계·위젯</a>
    <a href="../help.html">기능도움말</a>
    <a href="../guide.html">활용법</a>
    <a href="../learn/index.html">공부법</a>
    <a href="https://blog.naver.com/yeolgongmate" target="_blank" rel="noopener">네이버 블로그</a>
    <a href="https://www.youtube.com/@yeolgongmate" target="_blank" rel="noopener">유튜브</a>
    <a href="../privacy-policy.html">개인정보처리방침</a>
  </div>
  <p>© <span data-year>2026</span> 열공메이트 · <a href="../help.html#contact">문의</a></p>
</footer>

<script src="../js/site.js?v=${SITE_V}"></script>
<script src="../js/exams.js?v=${V}"></script>
<script src="../js/exam-core.js?v=${V}"></script>
<script src="../js/exam-timer.js?v=${V}"></script>
</body>
</html>
`;

const NOJS = '<noscript><p>타이머를 쓰려면 브라우저 설정에서 자바스크립트를 켜 주세요. 시험 시간은 아래에 적혀 있어요.</p></noscript>';
const cardOf = (x) => `<li data-find="${esc(x.find + ' ' + x.short)}"><a href="${x.page}"><strong>${esc(x.name)}</strong><span>${esc(x.say)}</span></a></li>`;
const MAKE_CARD = `<li><a class="make" href="${TEXTS.make.page}"><strong>직접 만들기</strong><span>과목과 시간, 쉬는 시간을 넣어 바로 시작</span></a></li>`;
const crumb = (name) => `<div class="breadcrumb"><a href="../index.html">홈</a> › ${name ? `<a href="index.html">시험 타이머</a> › ${esc(name)}` : '시험 타이머'}</div>`;

function examPage(x) {
  const t = TEXTS[x.id];
  const others = EXAMS.filter((o) => o.id !== x.id);
  // 같은 갈래의 시험부터 보여 준다
  others.sort((a, b) => (b.group === x.group) - (a.group === x.group));
  return `${head({ file: x.page, title: t.title, desc: t.desc, app: true, crumbs: [{ name: '시험 타이머', item: `${BASE}exam/` }, { name: x.name, item: `${BASE}exam/${x.page}` }] })}
<body>

${NAV}

<header class="page-head slim">
  <h1>${esc(t.h1)}</h1>
  <p>${esc(t.lead)}</p>
</header>
${crumb(x.name)}

<main>
<div class="section exam-top">
  <div class="xt" data-exam="${x.id}">${NOJS}</div>
  <p class="exam-by">시간은 <strong>${esc(x.basis)}</strong> 기준이고, ${day(x.checked)}에 확인했어요. 시험 보기 전에 새 공고를 한 번 더 확인하세요. 열공메이트가 만든 연습 페이지라 시험을 여는 기관과는 관계없어요.</p>
</div>
<div class="section learn-body">
  <article class="prose">${t.body(x)}
    <p class="updated">마지막으로 고친 날 <time datetime="${UPDATED}">${day(UPDATED)}</time></p>
  </article>
  <aside class="prose">
    <h2>다른 시험</h2>
    <ul class="exam-list">
      ${others.slice(0, 5).map(cardOf).join('\n      ')}
      ${MAKE_CARD}
    </ul>
    ${others.length > 5 ? '<p class="find-all"><a class="textlink" href="index.html">시험 모두 보기 →</a></p>' : ''}
  </aside>
</div>
</main>

${TAIL}`;
}

function makePage() {
  const t = TEXTS.make;
  return `${head({ file: t.page, title: t.title, desc: t.desc, app: true, crumbs: [{ name: '시험 타이머', item: `${BASE}exam/` }, { name: t.name, item: `${BASE}exam/${t.page}` }] })}
<body>

${NAV}

<header class="page-head slim">
  <h1>${esc(t.h1)}</h1>
  <p>${esc(t.lead)}</p>
</header>
${crumb(t.name)}

<main>
<div class="section exam-top">
  <div class="xt" data-exam="make">${NOJS}</div>
</div>
<div class="section learn-body">
  <article class="prose">${t.body()}
    <p class="updated">마지막으로 고친 날 <time datetime="${UPDATED}">${day(UPDATED)}</time></p>
  </article>
  <aside class="prose">
    <h2>시간이 들어 있는 시험</h2>
    <ul class="exam-list">
      ${EXAMS.slice(0, 6).map(cardOf).join('\n      ')}
    </ul>
    ${EXAMS.length > 6 ? '<p class="find-all"><a class="textlink" href="index.html">시험 모두 보기 →</a></p>' : ''}
  </aside>
</div>
</main>

${TAIL}`;
}

function indexPage() {
  const names = EXAMS.slice(0, 3).map((x) => x.short).join(', ');
  const title = `시험 타이머 · ${names}, 내 시험까지 실제 시간 그대로`;
  const desc = `시험을 고르면 실제 시험 시간 그대로 재는 무료 타이머예요. ${EXAMS.slice(0, 5).map((x) => x.short).join(', ')}부터 ${GROUPS.slice(2).map((g) => g.name).join(', ')} 시험까지 ${EXAMS.length}가지가 있고, 없는 시험은 직접 만들어요.`;
  return `${head({ file: 'index.html', title, desc, app: false, crumbs: [{ name: '시험 타이머', item: `${BASE}exam/` }] })}
<body>

${NAV}

<header class="page-head slim">
  <h1>시험 타이머</h1>
  <p>내 시험을 고르면 실제 시험 시간 그대로 재요.</p>
</header>
${crumb()}

<main class="section learn-body">
${EXAMS.length >= 8 ? `  <div class="exam-find"><label class="sr-only" for="exam-q">시험 찾기</label><input id="exam-q" type="search" autocomplete="off" enterkeyhint="search" placeholder="예: 9급, 경찰, 한국사" data-exam-find></div>
  <p data-exam-none hidden class="hempty">찾는 시험이 아직 없어요. <a class="textlink" href="${TEXTS.make.page}">직접 만들기</a>로 바로 잴 수 있어요.</p>
  <nav class="exam-jump" aria-label="시험 갈래" data-exam-jump>${GROUPS.filter((g) => EXAMS.some((x) => x.group === g.id)).map((g) => `<a href="#g-${g.id}">${esc(g.name)}</a>`).join('')}</nav>
` : ''}${GROUPS.filter((g) => EXAMS.some((x) => x.group === g.id)).map((g) => `  <section class="exam-group" id="g-${g.id}" data-exam-group>
    <h2>${esc(g.name)}</h2>
    <ul class="exam-list">
      ${EXAMS.filter((x) => x.group === g.id).map(cardOf).join('\n      ')}
    </ul>
  </section>`).join('\n')}
  <section class="exam-group">
    <h2>찾는 시험이 없나요?</h2>
    <ul class="exam-list">
      ${MAKE_CARD}
      <li data-find="공부 타이머 자습 숙제 10분 25분 30분 40분 50분 60분"><a href="../timer.html"><strong>공부 타이머</strong><span>시험이 아니라 공부를 잴 때. 시간 하나를 눌러 바로</span></a></li>
      <li data-find="뽀모도로 포모도로 집중 휴식 25분 5분 50분 10분"><a href="../learn/pomodoro.html"><strong>뽀모도로 타이머</strong><span>25분 집중, 5분 휴식을 저절로 이어서</span></a></li>
    </ul>
  </section>
  <article class="prose">
    <section id="how">
      <h2>폰을 꺼 두거나 다른 앱을 써도 되나요?</h2>
      <p>남은 시간은 맞아요. 끝날 시각을 기준으로 세기 때문에, 다른 탭에 다녀오거나 화면이 꺼졌다 켜져도 틀어지지 않아요. 하지만 폰에서는 화면을 끄거나 다른 앱으로 가면 <strong>끝나는 알림이 울리지 않아요</strong>. 그래서 재는 동안 화면이 저절로 꺼지지 않게 막아 두고, 안 되는 브라우저에서는 그렇다고 알려 드려요. 컴퓨터에서는 다른 탭을 보고 있어도 소리가 나요.</p>
      <p>화면을 끄고 재고 싶다면 <a href="#download">열공메이트 앱</a>에서 재 보세요. 시간을 맞춰 두면 화면이 꺼져 있어도 끝날 때 알림이 와요.</p>
    </section>
    <section id="basis">
      <h2>시험 시간은 어디서 확인했나요?</h2>
      <p>시험을 여는 기관의 공고와 안내를 기준으로 넣었어요. 원문을 열지 못한 시험은 공고를 옮긴 글 두 곳 이상을 맞춰 봤고요. 시험마다 어느 해 기준인지와 확인한 날을 적어 뒀어요. 시험 시간은 해마다 바뀔 수 있으니, 시험 보기 전에 공고를 한 번 더 확인하세요.</p>
      <p>열공메이트가 만든 연습 페이지예요. 시험을 여는 기관과는 관계없어요.</p>
    </section>
    <section id="save">
      <h2>기록이 남나요?</h2>
      <p>남지 않아요. 가입도 없고, 잰 시간을 어디에도 저장하지 않아요. 새로 고치면 처음으로 돌아가요.</p>
    </section>
    <p class="updated">마지막으로 고친 날 <time datetime="${UPDATED}">${day(UPDATED)}</time></p>
  </article>
</main>

${TAIL}`;
}

/** 만들 파일 모두 — { 'exam/index.html': '…' } */
function build() {
  const out = { 'exam/index.html': indexPage(), [`exam/${TEXTS.make.page}`]: makePage() };
  EXAMS.forEach((x) => {
    if (!TEXTS[x.id]) throw new Error(`글이 없습니다: ${x.id}`);
    out[`exam/${x.page}`] = examPage(x);
  });
  return out;
}

/** 사이트맵의 exam/ 줄을 다시 쓴다 */
function sitemap(xml) {
  const files = ['', ...EXAMS.map((x) => x.page), TEXTS.make.page];
  const lines = files.map((f) => `  <url><loc>${BASE}exam/${f}</loc><lastmod>${UPDATED}</lastmod><priority>${f ? '0.8' : '0.9'}</priority></url>\n`).join('');
  const rest = xml.replace(/ {2}<url><loc>[^<]*\/exam\/[^<]*<\/loc>.*<\/url>\n/g, '');
  const at = rest.search(/ {2}<url><loc>[^<]*\/learn\/</);
  return rest.slice(0, at) + lines + rest.slice(at);
}

function main(checkOnly) {
  const out = build();
  const map = path.join(ROOT, 'sitemap.xml');
  out['sitemap.xml'] = sitemap(fs.readFileSync(map, 'utf8').replace(/\r\n/g, '\n'));
  const bad = Object.keys(out).filter((f) => { const p = path.join(ROOT, f); return !fs.existsSync(p) || fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n') !== out[f]; });
  if (checkOnly) {
    if (bad.length) { console.error('표와 다른 쪽이 있습니다 — node scripts/exam-pages.js\n' + bad.join('\n')); process.exit(1); }
    console.log(`시험 ${EXAMS.length}개 — 표와 같습니다`); return;
  }
  fs.mkdirSync(path.join(ROOT, 'exam'), { recursive: true });
  bad.forEach((f) => fs.writeFileSync(path.join(ROOT, f), out[f]));
  console.log(`시험 ${EXAMS.length}개, 고친 파일 ${bad.length}개`);
}

if (require.main === module) main(process.argv.includes('--check'));
module.exports = { build, sitemap };
