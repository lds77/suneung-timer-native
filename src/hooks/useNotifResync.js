// src/hooks/useNotifResync.js
// 걸어 둔 알림을 언제 다시 맞추는가 (테스트 有). 무엇을 거는지는 sync가 정한다 (utils/notifSync).
//  · 목록을 바꾸는 값(deps)이 달라지면 waitMs 뒤에 한 번 — 계획을 고치는 동안 기기 알림을 몰아 부르지 않는다.
//  · 기다리는 사이에 앱을 나가면 바로 한다. 안드로이드는 배경에서 JS 타이머가 멎어(onHostPause), 새 계획은 안 울리고 지운 계획이
//    울렸다. 앱을 켤 때 예약을 모두 지우므로, 잠깐 켰다 닫기만 해도 그날 알림이 사라졌다.
//  · 알림은 내일 것까지만 걸려 있다. 날이 바뀌면 다시 맞춘다 — 돌아올 때, 그리고 켜 둔 동안에는 1분마다 본다(앱이 앞에 있으면
//    자정을 넘겨도 신호가 없다). 시간대가 바뀐 것도 날이 바뀐 것으로 본다(plannerDayKey).
//  · 지난번에 다 못 맞췄으면(sync가 false) 앱으로 돌아올 때 다시 한다.
import { useCallback, useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { plannerDayKey } from '../utils/plannerNotif';

export default function useNotifResync(sync, waitMs, ready, deps) {
  const s = useRef({ waiting: null, day: null, failed: false }).current;
  const run = useCallback(() => {
    clearTimeout(s.waiting);
    s.waiting = null;
    s.day = plannerDayKey();
    sync().then((ok) => { s.failed = !ok; }); // 줄 순서대로 끝나므로 마지막 부탁의 결과가 남는다
  }, [sync]);

  useEffect(() => {
    if (!ready) return undefined;
    if (AppState.currentState === 'background') { run(); return undefined; } // 불러오는 사이에 이미 나갔다
    s.waiting = setTimeout(run, waitMs);
    return () => { clearTimeout(s.waiting); s.waiting = null; };
  }, [ready, run, ...deps]);

  useEffect(() => {
    if (!ready) return undefined;
    const check = (returned) => { if (s.day !== plannerDayKey() || (returned && s.failed)) run(); };
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check(true);
      else if (state === 'background' && s.waiting) run();
    });
    const iv = setInterval(() => {
      // 아이폰은 집중 사운드가 나는 동안 배경에서도 JS가 돈다. 주기 작업은 전처럼 쉰다 (useAppState의 iosInBackground와 같은 규칙)
      if (Platform.OS === 'ios' && AppState.currentState === 'background') return;
      check(false);
    }, 60000);
    return () => { sub.remove(); clearInterval(iv); };
  }, [ready, run]);
}
