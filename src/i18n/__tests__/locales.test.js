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
  test('화면 글 목록을 읽는다', () => { expect(collect().length).toBeGreaterThan(1500); });
});
