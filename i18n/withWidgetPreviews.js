// 위젯 미리보기 그림을 폰의 언어로 (2026-12-28) — 폰의 위젯 목록과 「홈 화면에 추가할까요?」 창에 보인다.
// 기본(res/drawable)은 app.config.js의 previewImage, 곧 영어다. 여기서는 assets/widget-previews/<말>/의 다섯 장을 res/drawable-<말>/에 놓는다.
// 앱 번들은 폰의 언어 것만 내려보내므로 받는 크기는 늘지 않는다. 브라질 포르투갈어는 폴더가 없어 포르투갈어 그림을 쓴다(안드로이드가 그렇게 찾는다).
// 그림 만들기: 해외 스토어용으로 찍은 홈 화면(scripts/ios-shots/android.cjs의 widgets)에서 위젯만 오려 낸다.
const { withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');
const { qualifierOf } = require('./withNativeTexts');

const FROM = path.join(__dirname, '../assets/widget-previews');

module.exports = function withWidgetPreviews(config) {
  return withDangerousMod(config, ['android', (cfg) => {
    const res = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
    fs.readdirSync(FROM).forEach((lang) => {
      const to = path.join(res, `drawable-${qualifierOf(lang)}`);
      fs.mkdirSync(to, { recursive: true });
      // 이름은 위젯 라이브러리가 기본 그림에 붙이는 것과 같아야 한다(studytime_preview)
      fs.readdirSync(path.join(FROM, lang)).forEach(f => fs.copyFileSync(path.join(FROM, lang, f), path.join(to, `${path.parse(f).name.toLowerCase()}_preview.png`)));
    });
    return cfg;
  }]);
};
