// 설정 › 정보의 「개인정보처리방침」 — 한국어 화면은 한국어 쪽을, 나머지 말은 영어 쪽을 연다 (2026-12-28 영어 쪽 공개)
const loadInLanguage = require('./loadInLanguage');
const url = (lang) => loadInLanguage(lang).load('src/i18n/links.js').privacyUrl();
const SITE = 'https://lds77.github.io/suneung-timer-native/';

test('한국어는 한국어 방침', () => expect(url('ko')).toBe(`${SITE}privacy-policy.html`));
test.each(['en', 'ja', 'de', 'es'])('%s — 영어 방침', (lang) => expect(url(lang)).toBe(`${SITE}en/privacy.html`));
