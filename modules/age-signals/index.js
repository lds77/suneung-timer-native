// 나이 신호 네이티브 모듈 입구. 네이티브가 없는 판(옛 바이너리·검사 환경)에서는 null이다.
import { requireOptionalNativeModule } from 'expo-modules-core';

export default requireOptionalNativeModule('AgeSignals');
