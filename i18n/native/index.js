// 앱 이름·권한 문구의 언어별 글을 app.config.js에 건네준다 (2026-12-24, 해외 출시 준비)
// 이 폴더의 *.json은 스크립트가 만든다. <언어>.json은 iOS, android.json은 안드로이드(i18n/withNativeTexts.js가 읽는다).
//
// ★한국어 파일은 없다★ — 한국어의 원본은 app.config.js 한 곳이다. 여기 또 적어 두면 한쪽만 고쳤을 때
// 옛 글이 이긴다(iOS는 언어별 글을 Info.plist보다 먼저 쓴다).
const languages = Object.keys(require('./android.json'));

// iOS의 locales — Expo가 <언어>.lproj/InfoPlist.strings로 만든다
// ★한국어 묶음을 빼면 안 된다★ 기본 언어를 영어로 두었으므로(app.config.js CFBundleDevelopmentRegion),
//   한국어 묶음이 없으면 한국 아이폰에서도 영어 묶음을 찾아가 이름과 권한 문구가 영어가 된다
const KOREAN_KEYS = ['NSCameraUsageDescription', 'NSPhotoLibraryUsageDescription', 'NSMicrophoneUsageDescription'];
const quoteSafe = text => String(text).replace(/["\\]/g, '\\$&'); // Expo가 key = "값"; 으로 그대로 적는다

const iosLocales = (expo) => {
  const ios = { CFBundleDisplayName: quoteSafe(expo.name) };
  KOREAN_KEYS.forEach(key => { ios[key] = quoteSafe(expo.ios.infoPlist[key]); });
  const out = { ko: { ios } };
  // 시험용 앱(preview)은 출시한 앱과 나란히 깔린다 — 다른 언어의 폰에서도 이름으로 구별되게 (안드로이드는 withNativeTexts.js가 한다)
  const isTest = /\.preview$/.test(expo.ios.bundleIdentifier || '');
  languages.forEach((id) => {
    const file = `./i18n/native/${id}.json`;
    if (!isTest) { out[id] = file; return; }
    const texts = require(`./${id}.json`).ios;
    out[id] = { ios: { ...texts, CFBundleDisplayName: `${texts.CFBundleDisplayName} (Test)` } };
  });
  return out;
};

module.exports = { localizations: ['ko', ...languages], iosLocales };
