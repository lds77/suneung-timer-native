// 번역표 점검 — 빠진 글·자리표시 어긋남·남은 한글. 화면 글을 새로 쓰거나 고치면 여기서 알려 준다
const fs = require('fs');
const path = require('path');
const { check, collect, findMoved } = require('../../../scripts/i18n');
const { LANGUAGES } = require('../languages');

describe('번역표', () => {
  const { result, broken } = check({ quiet: true });
  test('자리표시·수에 따른 말이 어긋난 번역이 없다', () => { expect(broken).toBe(0); });
  // 한국어 글을 하나 고칠 때마다 시험이 깨지면 일이 막힌다. 조금 빠진 것은 알려만 주고(앱에서는 영어로 나온다) 많이 빠지면 실패
  LANGUAGES.filter(l => l.id !== 'ko').forEach(({ id }) => {
    test(`${id}에 글이 거의 다 있다`, () => {
      const { missing, total } = result[id] || { missing: 1, total: 1 };
      if (missing) console.warn(`${id}: 번역 없는 글 ${missing}개 — node scripts/i18n.js missing ${id}`);
      expect(missing / total).toBeLessThan(0.05);
    });
  });
  test('한국어를 다듬으면 옛 번역의 자리를 찾아 준다', () => {
    expect(findMoved(['오늘 {0}분 공부했어요!', '전혀 다른 말'], ['오늘 {0}분 공부했어요', '저장', '오늘 공부했어요']))
      .toEqual([{ from: '오늘 {0}분 공부했어요', to: '오늘 {0}분 공부했어요!', like: expect.any(Number) }]);
  });
  test('요일 이름은 서로 다르다(화면의 key로 쓴다)', () => {
    LANGUAGES.filter(l => l.id !== 'ko').forEach(({ id }) => {
      const d = JSON.parse(fs.readFileSync(path.join(__dirname, `../locales/${id}.json`), 'utf8'));
      const days = ['일', '월', '화', '수', '목', '금', '토'].map(x => d[`${x}@@wd`]);
      expect([id, new Set(days).size]).toEqual([id, 7]);
    });
  });
  // 시간 글을 만드는 함수는 「20h 30min」인데 표에는 「4 h 30 min」이라 적혀, 독일어 화면에 두 모양이 섞여 나왔다 (2026-12-29)
  test('표에 적은 시간도 시간 글을 만드는 함수(I.hm · I.short)와 같은 모양이다', () => {
    const { I, setLanguage } = require('../runtime'), { tablesFor } = require('../tables');
    const N = '(\\d+|\\{\\d+\\})', END = '(?![\\p{L}\\p{M}])', plain = s => s.replace(/[\u00a0\u202f]/g, ' ');
    const wrong = [];
    LANGUAGES.filter(l => l.id !== 'ko').forEach(({ id }) => {
      const tables = tablesFor(id); setLanguage(id, tables);
      const [, h, m] = /^1(.*) 2(.*)$/.exec(I.hm(1, 2)), only = plain(I.short(0, 2)).slice(1); // 시간 · 시간 뒤의 분 · 분만 있을 때
      const minute = [only.trim(), m.trim()].filter(Boolean).join('|');
      const long = new RegExp(`${N} *${h.trim()}${END}(?: ${N}(?: *(?:${minute})${END})?)?`, 'gu'), short = new RegExp(`${N} *${only.trim()}${END}`, 'gu');
      const look = (key, text) => {
        const same = (got, want) => { if (got !== want) wrong.push(`${id} 「${got}」 → 「${want}」  ${key.slice(0, 30)}`); return ''; };
        const rest = plain(text).replace(long, (got, a, b) => same(got, a + h + (b ? ` ${b}${m}` : '')));
        for (const [got, a] of rest.matchAll(short)) same(got, a + only);
      };
      for (const [key, text] of Object.entries(tables.dict)) if (key !== ' {0}분') look(key, text);
      look('{0}시간{1} + {0}분', I.t('{0}시간{1}', 1, I.t(' {0}분', 2))); // 시간 뒤에 이어 붙이는 조각
    });
    setLanguage('ko');
    expect(wrong).toEqual([]);
  });
  test('화면 글 목록을 읽는다', () => { expect(collect().length).toBeGreaterThan(1500); });
});

describe('멈추는 단추와 멈춰 있다는 표시 (2026-12-27)', () => {
  const fs2 = require('fs'), path2 = require('path'), babel = require('@babel/core'), root = path2.resolve(__dirname, '../../..');
  const dir = path2.join(root, 'src/i18n/locales');

  // 포르투갈어·튀르키예어·태국어의 멈춤 단추에 「멈춰 있음」이 적혀 나갔다 — 한국어로는 둘 다 「일시정지」다
  test('두 말이 언어마다 갈린다', () => {
    for (const n of fs2.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
      const d = JSON.parse(fs2.readFileSync(path2.join(dir, n), 'utf8'));
      expect([n, d['일시정지@@paused'] && d['일시정지@@paused'] !== d['일시정지']]).toEqual([n, true]);
    }
    const word = (l) => JSON.parse(fs2.readFileSync(path2.join(dir, l + '.json'), 'utf8'))['일시정지'];
    expect(['pt', 'pt-BR', 'tr', 'th'].map(word)).toEqual(['Pausar', 'Pausar', 'Duraklat', 'หยุดชั่วคราว']);
  });

  test('집중 탭의 단추는 멈추라는 말, 랩 스톱워치의 표시만 멈춰 있다는 말이다', () => {
    const file = path2.join(root, 'src/screens/FocusScreen.js');
    const { code } = babel.transformSync(fs2.readFileSync(file, 'utf8'), { filename: file, babelrc: false, configFile: false, compact: false, parserOpts: { plugins: ['jsx'] }, generatorOpts: { jsescOption: { minimal: true } }, plugins: [[require('../../../i18n/babel-plugin'), { root }]] });
    expect(code.match(/"일시정지@@paused"/g)).toHaveLength(1);
    expect(code.match(/\bt\("일시정지"\)/g).length).toBeGreaterThanOrEqual(3);
  });
});
