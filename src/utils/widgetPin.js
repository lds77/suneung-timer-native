// src/utils/widgetPin.js — 홈 화면에 위젯 놓기 (안드로이드, 2026-12-28)
//
// 왜: 홈 화면에 있으면 앱을 다시 열게 된다. 그런데 앱에는 「홈 화면을 길게 눌러 찾으세요」라는 글뿐이라 처음 쓰는 분은 위젯이 있는 줄도 모른다.
//     안드로이드 8부터는 앱이 폰의 「홈 화면에 추가할까요?」 창을 바로 띄울 수 있다 — 놓는 것은 그 창에서 사용자가 정한다.
// 아이폰에는 이런 기능이 없다(손으로 놓는 안내만). 옛 설치본의 네이티브에도 없다 → canPinWidget()이 false다.

import { AppState, Platform } from 'react-native';

let mod = null;
if (Platform.OS === 'android') {
  try { mod = require('../../modules/screen-pin').default; } catch { mod = null; }
}

/** 놓을 수 있는 위젯. name은 app.config.js의 widgets[].name과 같아야 한다 (widgetPin.test.js가 지킨다) */
export const PIN_WIDGETS = {
  study: 'StudyTime',
  dday: 'DDay',
  subject: 'SubjectLauncher',
  plan: 'TodayPlan',
  todo: 'TodayTodo',
};

export const canPinWidget = () => {
  try { return mod?.canPinWidget?.() === true; } catch { return false; }
};

/** 폰의 「추가할까요?」 창을 띄운다. 창이 떴으면 true — 놓았다는 뜻은 아니다 */
export const pinWidget = (name) => {
  try { return mod?.pinWidget?.(name) === true; } catch { return false; }
};

/**
 * 창을 띄우고, 안 떴으면 onMissing을 부른다. 「띄웠다」고 답하고 아무 창도 안 보이는 폰이 있다(샤오미에서 「홈 화면 바로가기」 권한이 꺼져 있을 때,
 * 화면을 고정해 둔 때). 창이 뜨면 앱이 뒤로 가므로, 1.5초가 지나도 그대로 앞에 있으면 안 뜬 것으로 본다.
 * 창이 뜨기 전에 또 누른 것은 받지 않는다 — 창이 연달아 뜨는 홈 앱이 있다. 다녀오면 바로 다시 받는다
 */
let asking = false;
export const askToPin = (name, onMissing, wait = 1500) => {
  if (asking) return;
  if (!pinWidget(name)) { onMissing(); return; }
  asking = true;
  let left = false; let timer = null; let sub = null;
  // 이 요청이 세운 것은 함께 걷는다 — 기다리던 시계가 남아 있으면 다녀와서 새로 띄운 창의 잠금을 풀어 두 번 받는다
  const end = () => { clearTimeout(timer); sub.remove(); asking = false; };
  sub = AppState.addEventListener('change', (s) => { if (s !== 'active') left = true; else if (left) end(); });
  timer = setTimeout(() => { end(); if (!left) onMissing(); }, wait);
};

/** 홈 화면에 놓여 있는 우리 위젯 수. 못 셌으면 null (그때는 권하지 않는다) */
export const countPlacedWidgets = async () => {
  if (Platform.OS !== 'android') return null;
  try {
    const { getWidgetInfo } = require('react-native-android-widget');
    const lists = await Promise.all(Object.values(PIN_WIDGETS).map((name) => getWidgetInfo(name)));
    return lists.reduce((n, list) => n + (Array.isArray(list) ? list.length : 0), 0);
  } catch { return null; }
};

/**
 * 집중 탭에 「홈 화면에 위젯을 놓아 볼까요?」를 띄울까 — 첫 기록이 남은 뒤, 아직 하나도 안 놓은 분에게 한 번.
 * 타이머가 돌거나 멈춰 있을 때는 안 띄운다: 폰의 창이 뜨면 앱을 나간 것이 되어 이탈로 잡힌다.
 */
export const shouldOfferWidget = ({ can, seen, sessions, placed, busy }) =>
  can === true && !seen && sessions > 0 && placed === 0 && !busy;
