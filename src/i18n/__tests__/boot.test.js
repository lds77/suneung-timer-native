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
    File: class { constructor() { calls.file += 1; } get exists() { return mirror !== null || calls.written !== null; } textSync() { return mirror; } create() {} write(v) { calls.written = v; } delete() { calls.deleted = true; calls.written = null; } },
  }));
  jest.doMock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: {
    getItem: async (k) => { calls.storage += 1; return stored[k] ?? null; }, setItem: async (k, v) => { calls.set[k] = v; },
  } }));
  const boot = require('../boot');
  const { currentLanguage, isKorean } = require('../runtime');
  return { calls, boot, currentLanguage, isKorean };
};

['android', 'ios'].forEach((os) => {
  test(`${os} 한국어 폰 — 바로 켜지고 저장소는 안 읽는다`, () => {
    const h = load({ tag: 'ko_KR', os });
    expect(h.boot.chooseLanguage()).toBe(null);
    expect([h.isKorean(), h.calls.storage, h.calls.written]).toEqual([true, 0, null]);
  });
  // 설정의 「언어」는 폰의 언어와 상관없이 늘 보인다 (2026-12-27)
  test(`${os} 한국어 폰 — 다른 언어를 직접 고른 사람만 그 언어로, 나머지는 모두 한국어`, () => {
    const open = (mirror) => { const h = load({ tag: 'ko_KR', os, mirror }); return [h.boot.chooseLanguage(), h.currentLanguage(), h.boot.currentChoice(), h.calls.storage]; };
    expect(open('en')).toEqual([null, 'en', 'en', 0]);
    expect(open('ko')).toEqual([null, 'ko', 'ko', 0]);
    for (const m of ['auto', '', 'k\u0000', 'ar', 'xx']) expect([m, ...open(m)]).toEqual([m, null, 'ko', 'auto', 0]);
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
// 지역과 한 주의 첫 요일 — 아이폰은 언어와 지역을 따로 고른다
test.each([
  ['나이지리아에서 영국 영어', { AppleLanguages: ['en-GB'], AppleLocale: 'en_GB@rg=ngzzzz' }, 'NG', 1],
  ['멕시코의 중남미 스페인어', { AppleLanguages: ['es-419'], AppleLocale: 'es_MX' }, 'MX', 0],
  ['홍콩의 번체', { AppleLanguages: ['zh-Hant-HK'], AppleLocale: 'zh-Hant_HK' }, 'HK', 0],
  ['월요일을 고른 미국 사람', { AppleLanguages: ['en-US'], AppleLocale: 'en_US', AppleFirstWeekday: { gregorian: 2 } }, 'US', 1],
  ['일요일을 고른 독일 사람', { AppleLanguages: ['de-DE'], AppleLocale: 'de_DE', AppleFirstWeekday: { gregorian: 1 } }, 'DE', 0],
  ['불기 달력에서 월요일을 고른 태국 사람', { AppleLanguages: ['th-TH'], AppleLocale: 'th_TH@calendar=buddhist', AppleFirstWeekday: { buddhist: 2 } }, 'TH', 1],
  ['지역 설정을 못 읽으면 언어 이름에서', { AppleLanguages: ['de-DE'] }, 'DE', 1],
])('아이폰 — %s', (_, settings, region, week0) => {
  const h = load({ tag: '', os: 'ios', mirror: 'auto' });
  require('react-native').Settings.get = k => settings[k];
  h.boot.chooseLanguage();
  expect([h.boot.phoneRegion(), require('../runtime').I.week0]).toEqual([region, week0]);
});
test.each([['en_IN', 'IN', 0], ['zh_HK_#Hant', 'HK', 0], ['en_NG', 'NG', 1], ['en_US_#u-fw-mon', 'US', 1], ['nl', '', 1]])('안드로이드 — %s', (tag, region, week0) => {
  const h = load({ tag, mirror: 'auto' });
  h.boot.chooseLanguage();
  expect([h.boot.phoneRegion(), require('../runtime').I.week0]).toEqual([region, week0]);
});
// 2026-12-26 검토에서 나온 것 — 둘째 언어, 깨진 작은 파일, 한 번 실패한 읽기
const loadList = (list, more = {}) => {
  const h = load({ tag: '', os: 'ios', ...more });
  require('react-native').Settings.get = () => list;
  return h;
};
test.each([
  [['ca-ES', 'es-ES'], 'es'], [['uk-UA', 'ru-UA'], 'ru'], [['ar-MA', 'fr-MA'], 'fr'], [['ca-ES', 'gl-ES'], 'en'], [['en-US', 'ja-JP'], 'en'], [['ja-JP', 'ko-KR'], 'ja'],
])('iOS — 번역이 없는 첫 언어면 다음 언어를 본다 %j → %s', (list, want) => {
  const h = loadList(list, { mirror: 'auto' });
  h.boot.chooseLanguage();
  expect(h.currentLanguage()).toBe(want);
});
test('iOS — 첫 언어가 한국어면 둘째가 무엇이든 바로 한국어다', () => {
  const h = loadList(['ko-KR', 'en-US']);
  expect([h.boot.chooseLanguage(), h.isKorean(), h.calls.storage]).toEqual([null, true, 0]);
});
test('작은 파일에 모르는 글이 들어 있으면 저장소를 다시 본다', async () => {
  const h = load({ tag: 'en_US', mirror: 'k\u0000', stored: { '@yeolgong/uiLanguage': 'ko' } });
  await h.boot.chooseLanguage();
  expect([h.isKorean(), h.calls.written]).toEqual([true, 'ko']);
});
test('저장소 읽기가 한 번 실패해도 쓰던 사람은 한국어로 연다', async () => {
  const h = load({ tag: 'en_US', stored: { '@yeolgong/settings': '{"onboardingDone":true}' } });
  const storage = require('@react-native-async-storage/async-storage').default;
  const real = storage.getItem;
  let n = 0;
  storage.getItem = async (k) => { n += 1; if (n === 1) throw new Error('busy'); return real(k); };
  await h.boot.chooseLanguage();
  expect([h.isKorean(), h.calls.written]).toEqual([true, 'ko']);
});
test('앱은 한국어인데 폰은 다른 언어 — 안내에 홈 화면의 이름을 함께 적는다', () => {
  const name = (tag, mirror) => { const h = load({ tag, mirror }); h.boot.chooseLanguage(); return require('../links').withPhoneName('목록에서 열공메이트를 찾으세요'); };
  const { APP_NAME } = require('../languages');
  expect(name('ko_KR')).toBe('목록에서 열공메이트를 찾으세요');
  expect(name('en_US', 'ko')).toBe(`목록에서 열공메이트(또는 ${APP_NAME})를 찾으세요`);
  // 거꾸로 한국어 폰에서 영어를 고른 사람 — 홈 화면에는 「열공메이트」로 있다
  const h = load({ tag: 'ko_KR', mirror: 'en' }); h.boot.chooseLanguage();
  expect(require('../links').withPhoneName(`Find ${APP_NAME} in the list`)).toBe(`Find 열공메이트 (${APP_NAME}) in the list`);
});
// 홈 화면의 이름은 운영체제가 폰의 말로 고른다 — 한국어로 쓰던 영어 폰 사용자는 이 판부터 해외 이름을 본다 (2026-12-26)
describe('이름이 바뀐 것을 한 번 알린다', () => {
  const OLD = { '@yeolgong/settings': '{"onboardingDone":true}' };
  const run = async (o) => {
    const stored = o.stored || {}; const h = load({ ...o, stored });
    const storage = require('@react-native-async-storage/async-storage').default;
    storage.setItem = async (k, v) => { stored[k] = v; }; storage.removeItem = async (k) => { delete stored[k]; };
    await h.boot.chooseLanguage();
    const said = []; const { showRenamedNotice } = require('../links');
    return { h, stored, said, show: () => showRenamedNotice((...a) => said.push(a), storage) };
  };
  test('영어 폰에서 한국어로 쓰던 사람 — 한 번만', async () => {
    const r = await run({ tag: 'en_US', stored: { ...OLD } });
    expect([await r.show(), await r.show()]).toEqual([true, false]);
    expect(r.said).toHaveLength(1);
    // 표는 「알겠어요」를 누른 뒤에 지워진다 — 창이 못 뜬 사람은 다음에 켤 때 다시 듣는다
    expect(r.stored['@yeolgong/nameNotice']).toBe('due');
    await r.said[0][2][0].onPress();
    expect(r.stored['@yeolgong/nameNotice']).toBeUndefined();
    expect(r.said[0].join(' ')).toContain(require('../languages').APP_NAME);
    expect(r.said[0].join(' ')).toContain('설정 > 언어'); // 폰을 영어로 바꿨는데 앱 안이 한국어인 것을 보고 어디서 바꾸는지 못 찾았다 (2026-12-27)
  });
  test('위젯이 앱보다 먼저 말을 정했어도 알린다', async () => {
    const first = await run({ tag: 'en_US', stored: { ...OLD } }); // 위젯이 한 번 지나갔다
    const app = await run({ tag: 'en_US', mirror: 'ko', stored: first.stored });
    expect(await app.show()).toBe(true);
  });
  test.each([
    ['한국어 폰', { tag: 'ko_KR', stored: { ...OLD } }],
    ['영어 폰에서 새로 깐 사람', { tag: 'en_US' }],
    ['영어 폰에서 한국어를 직접 고른 사람', { tag: 'en_US', stored: { ...OLD, '@yeolgong/uiLanguage': 'ko' } }],
  ])('%s에게는 말하지 않는다', async (_, o) => {
    const r = await run(o);
    expect([await r.show(), r.said]).toEqual([false, []]);
  });
});
test('한국어 폰에서 처음 고른 언어를 저장소에 못 적었으면 작은 파일을 지운다 — 다음에 켜도 한국어다', async () => {
  const fail = async (tag) => { const h = load({ tag }); require('@react-native-async-storage/async-storage').default.setItem = async () => { throw new Error('disk full'); };
    await expect(h.boot.saveChoice('en')).rejects.toThrow('disk full'); return [h.calls.deleted === true, h.calls.written]; };
  expect(await fail('ko_KR')).toEqual([true, null]);
  expect(await fail('ja_JP')).toEqual([false, 'en']); // 처음 켠 다른 나라 사람의 것은 남긴다 — 지우면 다음에 한국어로 연다
});
test('안드로이드 알림 채널의 이름도 앱과 같은 차례로 언어를 정한다 — 적어 둔 언어가 먼저다', () => {
  const fs = require('fs'), path = require('path');
  for (const f of ['timer-notif/android/src/main/java/expo/modules/timernotif/TimerNotifTexts.kt', 'screen-pin/android/src/main/java/expo/modules/screenpin/ScreenPinTexts.kt']) {
    const body = fs.readFileSync(path.resolve(__dirname, '../../../modules', f), 'utf8').match(/fun language\([\s\S]*?\n {2}\}/)[0];
    expect(body).toMatch(/ui-language\.txt[\s\S]*if \(saved == "ko" \|\| TABLES\.containsKey\(saved\)\) saved else phone/);
    expect(body).not.toMatch(/if \(phone == "ko"\) return/); // 한국어 폰에서 고른 언어를 건너뛰지 않는다
  }
});
test('적은 뒤에는 고른 말이 바로 그것이다 — 다시 열지 못했을 때 전의 말을 눌러 되돌릴 수 있다', async () => {
  const h = load({ tag: 'ja_JP', mirror: 'auto' }); h.boot.chooseLanguage();
  expect(h.boot.currentChoice()).toBe('auto');
  await h.boot.saveChoice('de'); expect(h.boot.currentChoice()).toBe('de');
  require('@react-native-async-storage/async-storage').default.setItem = async () => { throw new Error('disk full'); };
  await expect(h.boot.saveChoice('fr')).rejects.toThrow('disk full'); expect(h.boot.currentChoice()).toBe('de'); // 못 적은 것은 고른 것이 아니다
});
test('언어를 저장소에 못 적었으면 작은 파일도 되돌린다 — 다음에 켜도 전의 말이다', async () => {
  const h = load({ tag: 'ja_JP', mirror: 'auto' });
  require('@react-native-async-storage/async-storage').default.setItem = async () => { throw new Error('disk full'); };
  await expect(h.boot.saveChoice('de')).rejects.toThrow('disk full');
  expect(h.calls.written).toBe('auto');
});

// 영어는 한 벌이지만 날짜의 순서와 몇 낱말은 나라마다 다르다 — 폰의 지역으로 가른다 (2026-12-27)
test.each([
  ['en_GB', 'Maths', '23 Dec (Wed)', '23 Dec 2026', 'Wed, 23 Dec'], ['en_IN', 'Maths', '23 Dec (Wed)', '23 Dec 2026', 'Wed, 23 Dec'],
  ['en_US', 'Math', 'Dec 23 (Wed)', 'Dec 23, 2026', 'Wed, Dec 23'], ['en_PH', 'Math', 'Dec 23 (Wed)', 'Dec 23, 2026', 'Wed, Dec 23'],
  ['en', 'Math', 'Dec 23 (Wed)', 'Dec 23, 2026', 'Wed, Dec 23'],
])('영어 폰 %s — 과목 이름과 날짜 순서가 그 나라의 것이다', (tag, math, mdw, ymd, full) => {
  const h = load({ tag, mirror: 'auto' });
  h.boot.chooseLanguage();
  const { I } = require('../runtime');
  expect([h.currentLanguage(), I.t('수학'), I.mdw('2026-12-23'), I.ymd('2026-12-23'), I.t('{0}월 {1}일 {2}요일', 12, 23, I.wd(3))]).toEqual(['en', math, mdw, ymd, full]);
});
test('영국식으로 바꿔도 글의 빈칸 자리는 그대로고, 번역표 자체는 안 바뀐다', () => {
  jest.resetModules();
  const { englishFor } = require('../english');
  const us = require('../locales/en.json'), before = JSON.stringify(us), gb = englishFor(us, 'GB');
  const marks = (s) => (s.match(/\{\d+[^}]*\}/g) || []).sort().join(' ');
  const changed = Object.keys(us).filter((k) => us[k] !== gb[k]);
  expect(changed.length).toBeGreaterThan(20);
  expect(changed.filter((k) => marks(us[k]) !== marks(gb[k]))).toEqual([]);
  expect(Object.keys(gb).filter((k) => /\bMath\b|avorite|\b[Cc]olor\b|\{0:mon\} \{1\}/.test(gb[k]))).toEqual([]);
  expect(JSON.stringify(us)).toBe(before);
  expect([englishFor(us, 'US'), englishFor(us, ''), englishFor(null, 'GB')]).toEqual([us, us, null]);
});
