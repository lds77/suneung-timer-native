// src/utils/soundKeep.js
// 안드로이드: 집중 사운드를 트는 동안 「재생 중」 알림(포그라운드 서비스)을 함께 띄운다. 소리는 focusMixPlayer가 낸다.
// ★서비스가 없으면 앱을 벗어난 뒤의 소리를 잃는다★ — 오류도 신호도 없고 앱은 계속 「재생 중」으로 안다 (2026-12-30에 잰 것).
//   안드로이드 16까지: 다른 앱으로 간 지 1분 남짓 뒤(77초)에 앱이 통째로 얼어 소리가 끊긴다. 화면만 껐을 때는 이어진다.
//   안드로이드 17: 화면이 안 보이고 서비스도 없는 앱의 소리를 끈다. 화면을 껐을 때도 그렇다. targetSdk와 상관없다.
//   화면을 끄거나 강의를 보며 듣는 것이 이 기능의 쓰임이라, 서비스가 없으면 기능이 없는 것과 같다.
// 서비스가 없는 판(1.0.47까지)·iOS·Expo Go에서는 모두 아무 일도 안 한다. 업데이트(OTA)가 옛 판에 나가도 된다.
import { Platform } from 'react-native';

let SK = null; // SoundKeep 네이티브 모듈
if (Platform.OS === 'android') {
  try { SK = require('../../modules/sound-keep').default ?? null; } catch { SK = null; }
}

/** 소리의 상태를 서비스에 알린다. mix가 없으면 끝. held는 전화 같은 끼어들기로 잠깐 멈춘 것 — 서비스는 남긴다(뒤에서는 새로 켤 수 없다) */
export const keepSound = (mix, held = false) => {
  if (!SK) return;
  try {
    if (!mix) { SK.stop(); return; }
    SK[held ? 'hold' : 'play']({
      title: mix.name,
      text: held ? '집중 사운드를 잠시 멈췄어요' : '집중 사운드 재생 중',
      stop: '멈추기',
      channel: '집중 사운드',
    });
  } catch {}
};

/** 알림의 「멈추기」를 눌렀을 때 */
export const onSoundStop = (fn) => {
  try { return SK?.addListener('onStop', fn) ?? { remove() {} }; } catch { return { remove() {} }; }
};
