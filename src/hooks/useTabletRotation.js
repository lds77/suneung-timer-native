// src/hooks/useTabletRotation.js
// 안드로이드 태블릿에서 화면이 기기를 따라 돌게 한다. 폰은 세로 그대로다.
//
// 새로 받는 스토어 판은 plugins/withTabletRotation.js가 앱이 뜨기 전에 같은 일을 한다(켤 때 한 번 돌아가는 것이 안 보인다).
// 이 훅은 그전 스토어 판(1.0.45·1.0.46)에 업데이트로 나가는 길이고, 접는 폰을 펴고 접을 때도 맞춘다.
import { useEffect } from 'react';
import { Dimensions, Keyboard, Platform } from 'react-native';
import { orientationFor, ORIENTATION } from '../utils/tabletScreen';

export function useTabletRotation() {
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined; // 아이패드는 app.config.js의 supportsTablet으로 이미 돈다
    let now = ORIENTATION.portrait; // 폰은 처음부터 세로다 — 아무것도 부르지 않는다
    let wide = null;
    const fit = (screen) => {
      // 키보드가 뜬 채 돌리면 안드로이드가 새 자리를 알려 주지 않아, 옛 방향의 높이로 비운 자리가 칸을 덮거나 지나치게 민다 — 내렸다가 다시 누르게 한다
      const side = screen.width > screen.height;
      if (wide !== null && side !== wide) Keyboard.dismiss();
      wide = side;
      const want = orientationFor(screen);
      if (want === now) return;
      now = want;
      try {
        // 여기서 불러온다 — 이 기능이 없는 옛 앱에서 앱이 통째로 안 켜지는 일을 막는다
        const { lockPlatformAsync } = require('expo-screen-orientation');
        lockPlatformAsync({ screenOrientationConstantAndroid: want }).catch(() => { now = null; }); // 못 했으면 다음에 화면이 바뀔 때 다시 건다
      } catch { /* 못 돌려도 세로로 쓸 수 있다 */ }
    };
    fit(Dimensions.get('screen'));
    const sub = Dimensions.addEventListener('change', ({ screen }) => fit(screen));
    return () => sub.remove();
  }, []);
}
