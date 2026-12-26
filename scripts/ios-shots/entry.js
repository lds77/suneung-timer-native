/**
 * 스토어 그림을 찍는 빌드의 시작 파일 (2026-12-26). index.js와 같고, 그 앞에 셋을 붙인 것만 다르다.
 *   ① 화면을 스스로 넘기는 눈과 손(tour.js) ② 앱이 보는 시계(시험 기록의 날짜로) ③ 알림은 허락된 것으로
 * 스토어 판과 시험판은 index.js로 시작한다 — 이 폴더를 앱이 가져오지 않는다.
 *
 * ★ 순서가 중요하다. 눈은 리액트보다, 시계는 앱보다 먼저 붙어야 한다. 그래서 import가 아니라 require로 하나씩 부른다.
 */
const tour = require('./tour');

tour.watch();
const { File, Paths } = require('expo-file-system');

const read = (name) => { try { const f = new File(Paths.document, name); return f.exists ? JSON.parse(f.textSync()) : null; } catch { return null; } };
tour.setClock(read('tour-clock.json')?.now);
// 허락 창은 앱 밖의 것이라 앱이 스스로 누를 수 없다. 물어볼 까닭이 없게 답을 정해 둔다(시뮬레이터라 알림은 실제로 오지 않는다)
try {
  const perm = require('expo-modules-core').requireNativeModule('ExpoNotificationPermissionsModule');
  const yes = async () => ({ status: 'granted', granted: true, canAskAgain: true, expires: 'never', ios: { status: 2 }, android: { importance: 4 } });
  perm.getPermissionsAsync = yes; perm.requestPermissionsAsync = yes;
} catch { /* 없으면 묻는 창이 뜰 뿐이다 */ }
require('../../index');
tour.listen({ File, Paths });
