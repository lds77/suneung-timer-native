// 안드로이드 태블릿에서만 화면이 기기를 따라 돌게 한다 — 폰은 세로 그대로 (2026-12-27).
//
// app.config.js의 orientation은 'portrait' 그대로 둔다(아이폰도 그 값을 쓴다). 그 값은 안드로이드 매니페스트에
// screenOrientation="portrait"로 들어가 태블릿까지 세로로 묶는다. 집중·플래너·통계·과목·설정 탭에는 가로에서 둘로
// 나뉘는 배치가 있는데, 갤럭시탭을 가로로 들어도 앱이 세로로 누워 나왔다(갤럭시탭 A7 사용자 제보).
// 안드로이드 16부터는 큰 화면에서 이 묶음을 시스템이 무시하므로, 그 아래 판도 같게 맞추는 셈이다.
//
// 안드로이드 문서의 권장 방식(큰 화면은 풀고 작은 화면만 코드로 묶기):
//   ① 매니페스트는 behind(바로 뒤 화면을 따름) — 켜는 순간에는 홈 화면과 같은 방향으로 뜬다. portrait면 가로로 든 태블릿이, fullUser면 옆으로 든 폰이
//      시작 그림에서 한 번 돌아갔다 온다(폰의 홈 화면은 거의 다 세로로 고정돼 있고, 태블릿의 홈 화면은 기기를 따라 돈다)
//   ② MainActivity가 뜨는 순간, 작은 화면(짧은 변 600dp 미만)이면 세로로 묶는다
//   ③ 접는 폰을 펴고 접거나 창을 나누면 onConfigurationChanged에서 다시 정한다
// fullUser는 기기의 「자동 회전」이 꺼져 있으면 돌지 않는다.
//
// JS 쪽 짝: src/hooks/useTabletRotation.js — 이 플러그인이 없는 옛 스토어 판에 업데이트로 나가는 같은 규칙.
// 600이라는 기준은 src/utils/tabletScreen.js의 TABLET_MIN과 같아야 한다(tabletScreen.test.js가 견준다).
//
// android/는 prebuild 생성물이라 여기(config 플러그인)에 둬야 로컬/EAS 모두에 적용된다.
const { withAndroidManifest, withMainActivity, AndroidConfig } = require('expo/config-plugins');

const TABLET_MIN = 600;
const MARK = '// @withTabletRotation';

const once = (src, find, put, what) => {
  if (src.split(find).length !== 2) throw new Error(`withTabletRotation: MainActivity.kt에서 ${what} 자리를 찾지 못했습니다`);
  return src.replace(find, () => put);
};

// MainActivity.kt(코틀린)에 회전 규칙을 넣는다. 이미 들어 있으면 그대로 둔다
function addRotation(src) {
  if (src.includes(MARK)) return src;
  let out = once(src, 'import android.os.Build\n', 'import android.content.pm.ActivityInfo\nimport android.content.res.Configuration\nimport android.os.Build\n', '가져오기(import)');
  out = once(out, '    super.onCreate(null)\n', '    turnWithTablet(resources.configuration)\n    super.onCreate(null)\n', 'super.onCreate');
  out = once(out, 'class MainActivity : ReactActivity() {\n', `class MainActivity : ReactActivity() {
  ${MARK} 큰 화면은 기기를 따라 돌고, 폰은 세로로만 뜬다
  private fun turnWithTablet(config: Configuration) {
    val wanted = if (config.smallestScreenWidthDp >= ${TABLET_MIN}) ActivityInfo.SCREEN_ORIENTATION_FULL_USER
      else ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
    if (requestedOrientation != wanted) requestedOrientation = wanted
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    turnWithTablet(newConfig)
  }

`, '클래스');
  return out;
}

module.exports = function withTabletRotation(config) {
  config = withAndroidManifest(config, (cfg) => {
    AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults).$['android:screenOrientation'] = 'behind';
    return cfg;
  });
  return withMainActivity(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') throw new Error('withTabletRotation: MainActivity가 코틀린이 아닙니다');
    cfg.modResults.contents = addRotation(cfg.modResults.contents.replace(/\r\n/g, '\n'));
    return cfg;
  });
};
module.exports.addRotation = addRotation;
module.exports.TABLET_MIN = TABLET_MIN;
