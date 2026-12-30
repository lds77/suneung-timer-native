// 안드로이드 「집중 사운드를 트는 동안의 서비스」 네이티브 모듈 진입점.
// 이 모듈이 없는 판(1.0.47까지, Expo Go, iOS)에서는 null — 호출부(src/utils/soundKeep.js)가 아무 일도 안 한다.
import { requireOptionalNativeModule } from 'expo-modules-core';

export default requireOptionalNativeModule('SoundKeep');
