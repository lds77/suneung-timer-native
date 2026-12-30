/**
 * withShortObjectPaths — 윈도에서 네이티브 코드를 만들 때 경로가 260자를 넘지 않게 한다 (2026-12-29, SDK 58 시험).
 *
 * ★ 왜
 *   SDK 58이 쓰는 안드로이드 빌드 도구(AGP 9)는 CMake에 `-DCMAKE_OBJECT_PATH_MAX=1024`를 넘긴다. CMake는 원래 250자를
 *   넘으면 앞부분을 짧은 표로 바꿔 주는데, 이 값 때문에 안 줄인다. 윈도의 ninja는 260자가 넘는 폴더를 못 만들어
 *   `react-native-safe-area-context`에서 「mkdir … No such file or directory」로 멈췄다. SDK 57까지는 이 값이 없어 괜찮았다.
 * ★ app의 build.gradle에 적은 값이 뒤에 붙어 이긴다. 맥(Codemagic)과 EAS에서는 경로가 짧아 차이가 없다.
 */

const { withAppBuildGradle } = require('expo/config-plugins');

const ARG = '-DCMAKE_OBJECT_PATH_MAX=250';
const HEAD = /(\n(\s*)defaultConfig\s*\{\n)/;

/** build.gradle 글을 받아 값을 더한 글을 돌려준다. 자리를 못 찾으면 멈춘다 — 조용히 넘어가면 10분 뒤에 빌드가 죽는다. */
function withArg(gradle) {
  if (gradle.includes(ARG)) return gradle;
  if (!HEAD.test(gradle)) throw new Error('withShortObjectPaths: android/app/build.gradle에서 defaultConfig { 줄을 찾지 못했습니다.');
  return gradle.replace(HEAD, (all, head, indent) => (
    `${head}${indent}    externalNativeBuild { cmake { arguments "${ARG}" } }\n`
  ));
}

module.exports = function withShortObjectPaths(config) {
  return withAppBuildGradle(config, (cfg) => {
    cfg.modResults.contents = withArg(cfg.modResults.contents);
    return cfg;
  });
};
module.exports.withArg = withArg;
