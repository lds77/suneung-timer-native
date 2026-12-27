import { Platform } from 'react-native';

// 스위치 바닥의 색. 꺼진 쪽을 안 적으면 안드로이드가 폰의 어두운 모드에 맞춰 흰색으로 칠한다 —
// 폰은 어두운 모드인데 앱은 밝은 테마인 사람에게는 꺼진 스위치가 안 보였다(2026-12-28 사용자 폰).
// 아이폰은 운영체제의 회색이 두 테마에서 다 보이므로 그대로 둔다
export const switchTrack = (T) => (Platform.OS === 'android' ? { false: T.gray, true: T.accent } : { true: T.accent });
