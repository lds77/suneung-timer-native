// 앱을 켜는 순간 — 한국어 폰은 아무것도 기다리거나 읽지 않는다
const load = ({ tag, os = 'android', mirror = null, stored = {} }) => {
  jest.resetModules();
  const calls = { file: 0, storage: 0, written: null, set: {} };
  jest.doMock('react-native', () => ({
    Platform: { OS: os },
    I18nManager: { getConstants: () => ({ localeIdentifier: os === 'android' ? tag : undefined }), allowRTL: (v) => { calls.rtl = v; } },
    Settings: { get: () => (os === 'ios' ? [tag, 'en-US'] : undefined) },
  }));
  jest.doMock('expo-file-system', () => ({
    Paths: { document: 'doc' },
    File: class { constructor() { calls.file += 1; } get exists() { return mirror !== null || calls.written !== null; } textSync() { return mirror; } create() {} write(v) { calls.written = v; } },
  }));
  jest.doMock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: {
    getItem: async (k) => { calls.storage += 1; return stored[k] ?? null; }, setItem: async (k, v) => { calls.set[k] = v; },
  } }));
  const boot = require('../boot');
  const { currentLanguage, isKorean } = require('../runtime');
  return { calls, boot, currentLanguage, isKorean };
};

['android', 'ios'].forEach((os) => {
  test(`${os} 한국어 폰 — 바로 켜지고 파일도 저장소도 안 읽는다`, () => {
    const h = load({ tag: 'ko_KR', os });
    expect(h.boot.chooseLanguage()).toBe(null);
    expect([h.isKorean(), h.calls.file, h.calls.storage]).toEqual([true, 0, 0]);
  });
});
test('폰의 언어를 못 읽으면 지금처럼 한국어다', () => {
  const h = load({ tag: '' });
  expect(h.boot.chooseLanguage()).toBe(null);
  expect(h.isKorean()).toBe(true);
});
test('일본어 폰, 두 번째부터는 기다리지 않는다', () => {
  const h = load({ tag: 'ja_JP', mirror: 'auto' });
  expect(h.boot.chooseLanguage()).toBe(null);
  expect([h.currentLanguage(), h.calls.storage]).toEqual(['ja', 0]);
});
test('일본어 폰에서 처음 — 확인한 뒤 일본어로 열고 적어 둔다', async () => {
  const h = load({ tag: 'ja-JP', os: 'ios' });
  await h.boot.chooseLanguage();
  expect([h.currentLanguage(), h.calls.written, h.calls.set['@yeolgong/uiLanguage']]).toEqual(['ja', 'auto', 'auto']);
});
test('영어 폰에서 한국어로 쓰던 사람 — 업데이트 뒤에도 한국어', async () => {
  const h = load({ tag: 'en_US', stored: { '@yeolgong/settings': '{"onboardingDone":true}' } });
  await h.boot.chooseLanguage();
  expect([h.isKorean(), h.calls.written]).toEqual([true, 'ko']);
});
test('아랍어 폰 — 영어로 열고 화면이 뒤집히지 않게 한다', () => {
  const h = load({ tag: 'ar_EG', mirror: 'auto' });
  h.boot.chooseLanguage();
  expect([h.currentLanguage(), h.calls.rtl]).toEqual(['en', false]);
});
