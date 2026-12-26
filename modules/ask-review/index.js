// 애플이 주는 별점 창을 부르는 네이티브 모듈 진입점 (아이폰 전용).
// Expo Go/Android/옛 빌드에서는 requireNativeModule이 throw → 호출부(src/utils/reviewAsk.js)에서 no-op 처리.
import { requireNativeModule } from 'expo-modules-core';

export default requireNativeModule('AskReview');
