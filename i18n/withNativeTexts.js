// 안드로이드의 앱 이름과 위젯 고르는 화면의 글을 폰의 언어로 보여 준다 (2026-12-24, 해외 출시 준비)
//
// 안드로이드는 values-<언어>/ 폴더에서 폰의 언어를 찾고, 없으면 기본 폴더 values/를 쓴다. 지금은 기본이 한국어라
// 스웨덴어처럼 번역이 없는 폰에서도 한국어가 나온다. 그래서 이렇게 바꾼다
//   values/       영어      — 번역이 없는 언어
//   values-ko/    한국어    — 지금 app.config.js에 적힌 글 그대로. ko-KR처럼 지역이 붙은 한국어 폰도 여기로 온다
//   values-ja/ …  그 언어
// 위젯 이름은 react-native-android-widget이 매니페스트에 글자로 박으므로 @string/…으로 바꿔 잇는다.
//
// ★한국어의 원본은 app.config.js다★ — 여기에는 한국어를 적지 않는다. 위젯을 새로 더하면 영어를 넣기 전까지는
//   그 위젯만 지금처럼 한국어로 나온다(빌드는 멈추지 않는다).
// ★app.config.js의 plugins에서 맨 앞에 둘 것★ — Expo는 뒤에 적은 플러그인의 일을 먼저 한다. 위젯 플러그인이
//   이름을 적은 다음에 이 플러그인이 고쳐야 한다.
// ★values-<언어>에 있는 이름은 values/에도 있어야 한다★ — 없으면 출시용 빌드의 lint(ExtraTranslation)가 빌드를 멈춘다.
//   그래서 아래에서는 한국어 목록에 있는 이름만 쓴다.
// 끄려면 plugins에서 이 줄을 지우고 android/를 새로 만든다(npx expo prebuild --clean, EAS는 늘 새로 만든다).
const { AndroidConfig, withAndroidManifest, withDangerousMod, withStringsXml } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');
const texts = require('./native/android.json');

const widgetKey = name => `widget_${name.toLowerCase()}`;

// 지금 앱에 적힌 한국어 — { app_name, widget_studytime_label, widget_studytime_description, … }
function koreanTexts(config) {
  const entry = (config.plugins || []).find(p => Array.isArray(p) && p[0] === 'react-native-android-widget');
  const out = { app_name: config.name };
  ((entry && entry[1] && entry[1].widgets) || []).forEach((w) => {
    if (w.label) out[`${widgetKey(w.name)}_label`] = w.label;
    if (w.description) out[`${widgetKey(w.name)}_description`] = w.description;
  });
  return out;
}

// 안드로이드의 폴더 이름. 인도네시아어는 옛 표시 in을 써야 찾는다(자바가 id를 in으로 바꿔 찾는다)
const qualifierOf = (lang) => {
  if (lang === 'id') return 'in';
  return lang.includes('-') ? `b+${lang.replace(/-/g, '+')}` : lang;
};
const folderOf = lang => `values-${qualifierOf(lang)}`;

const escapeXml = text => String(text)
  .replace(/\\/g, '\\\\').replace(/['"]/g, '\\$&').replace(/^[@?]/, '\\$&').replace(/\n/g, '\\n')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const stringsXml = items => [
  '<?xml version="1.0" encoding="utf-8"?>',
  '<!-- i18n/withNativeTexts.js가 만든다 — 직접 고치지 말 것 -->',
  '<resources>',
  ...Object.entries(items).map(([name, text]) => `    <string name="${name}">${escapeXml(text)}</string>`),
  '</resources>',
  '',
].join('\n');

module.exports = function withNativeTexts(config) {
  const korean = koreanTexts(config);
  const names = Object.keys(korean);
  // 시험용 앱(preview)은 출시한 앱과 나란히 깔린다 — 다른 언어에서도 이름으로 구별되게
  const isTest = /\.preview$/.test((config.android && config.android.package) || '');
  const pick = (lang) => {
    const out = {};
    names.forEach((name) => { if (texts[lang][name]) out[name] = texts[lang][name]; });
    if (isTest && out.app_name) out.app_name += ' (Test)';
    return out;
  };

  // 1) 기본 values/strings.xml — 영어 (없는 것은 한국어 그대로)
  const english = { ...korean, ...pick('en') };
  config = withStringsXml(config, (cfg) => {
    names.forEach((name) => {
      cfg.modResults = AndroidConfig.Strings.setStringItem([{ $: { name }, _: english[name] }], cfg.modResults);
    });
    return cfg;
  });

  // 2) 언어별 폴더
  config = withDangerousMod(config, ['android', (cfg) => {
    const res = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
    const write = (folder, items) => {
      fs.mkdirSync(path.join(res, folder), { recursive: true });
      fs.writeFileSync(path.join(res, folder, 'native_texts.xml'), stringsXml(items), 'utf8');
    };
    write('values-ko', korean);
    // 영어도 제 폴더를 갖는다 — 없으면 「영어, 스페인어」 순서인 폰이 기본 폴더로 가기 전에 스페인어 폴더를 고른다 (안드로이드 7부터, 2026-12-26)
    write('values-en', pick('en'));
    Object.keys(texts).filter(lang => lang !== 'en').forEach(lang => write(folderOf(lang), pick(lang)));
    return cfg;
  }]);

  // 3) 위젯 이름을 글자 대신 @string/…으로
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application && cfg.modResults.manifest.application[0];
    // 오른쪽에서 왼쪽으로 쓰는 말은 아직 없다. 켜 두면 아랍어·히브리어 폰에서 영어 화면이 통째로 뒤집힌다 — 앱이 막는 것은
    // 두 번째로 켤 때부터이고(src/i18n/boot.js), 위젯은 그것을 보지도 않는다. 아랍어를 열 때 'true'로 (시험이 짝을 지킨다)
    if (app) app.$ = { ...app.$, 'android:supportsRtl': 'false' };
    ((app && app.receiver) || []).forEach((receiver) => {
      const m = /\.widget\.(\w+)$/.exec(receiver.$['android:name'] || '');
      const name = m && `${widgetKey(m[1])}_label`;
      if (name && korean[name]) receiver.$['android:label'] = `@string/${name}`;
    });
    return cfg;
  });
};
module.exports.qualifierOf = qualifierOf; // withWidgetPreviews.js도 같은 폴더 규칙을 쓴다
