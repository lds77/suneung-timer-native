// src/utils/tabletScreen.js
// 큰 화면(태블릿)인지, 그리고 안드로이드에서 그 화면이 기기를 따라 돌아야 하는지.
//
// 앱은 세로로만 뜨게 시작했다(app.config.js orientation 'portrait' — 폰은 지금도 그렇다). 그런데 집중·플래너·통계·
// 과목·설정 탭에는 가로에서 둘로 나뉘는 배치가 전부터 있었고, 아이패드와 안드로이드 16 태블릿만 볼 수 있었다.
// 갤럭시탭 A7(안드로이드 10)은 가로로 들어도 앱이 세로로 누워 나왔다 (2026-12-27 사용자 제보).
import { Dimensions } from 'react-native';

export const TABLET_MIN = 600; // dp

// ★짧은 변으로 본다★ — 폰을 가로로 들고 켜면 폭만 800dp라서 태블릿으로 잘못 본다
export const isBigScreen = (screen) => Math.min(screen?.width || 0, screen?.height || 0) >= TABLET_MIN;

// 켜는 순간 한 번만 재는 값(글자 배율·탭 줄 높이)이 쓴다. 창을 반으로 나눠 켰으면 좁은 쪽을 따라 폰 배치다.
// 창(window)의 높이는 상태 줄과 내비게이션 줄을 뺀 값이라, 작은 태블릿을 가로로 들면 600이 안 된다 → 짧은 변은 화면 전체로 본다
export const startedOnTablet = () =>
  Dimensions.get('window').width >= TABLET_MIN && isBigScreen(Dimensions.get('screen'));

// 안드로이드 ActivityInfo의 값. FULL_USER = 네 방향 모두, 다만 기기의 「자동 회전」을 꺼 두었으면 돌지 않는다
export const ORIENTATION = { portrait: 1, fullUser: 13 };
export const orientationFor = (screen) => (isBigScreen(screen) ? ORIENTATION.fullUser : ORIENTATION.portrait);
