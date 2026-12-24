// 번역표 점검 — 빠진 글·자리표시 어긋남·남은 한글. 화면 글을 새로 쓰거나 고치면 여기서 알려 준다
const fs = require('fs');
const path = require('path');
const { check, collect } = require('../../../scripts/i18n');
const { LANGUAGES } = require('../languages');

describe('번역표', () => {
  const { result, broken } = check({ quiet: true });
  test('자리표시·수에 따른 말이 어긋난 번역이 없다', () => { expect(broken).toBe(0); });
  LANGUAGES.filter(l => l.id !== 'ko').forEach(({ id }) => {
    test(`${id}에 모든 글이 있다`, () => { expect(result[id]?.missing).toBe(0); });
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
