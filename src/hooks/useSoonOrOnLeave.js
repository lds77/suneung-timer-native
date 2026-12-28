// src/hooks/useSoonOrOnLeave.js
// 조금 기다렸다 한 번에 하는 일(자동 저장 · 위젯 갱신) — 앱을 나가면 기다리지 않고 바로 한다 (테스트 有).
//  · 값(deps)이 바뀔 때마다 waitMs를 처음부터 다시 센다. 연달아 고쳐도 마지막 모습으로 한 번만 한다.
//  · ★기다리는 사이에 앱을 나가면 바로 한다★ — 안드로이드는 배경에서 JS 타이머가 멎고 아이폰은 앱이 곧 잠든다. 그대로 두면
//    고치자마자 나간 뒤 시스템이 앱을 끝냈을 때 그 수정이 없던 일이 되고, 홈 화면 위젯은 돌아올 때까지 옛 모습이다 (2026-12-24).
//    아이폰은 inactive(앱 전환 화면)에서 이미 한다 — 거기서 앱을 밀어 끄면 background의 몫은 짧거나 없다.
//  · 나간 뒤에 화면이 다시 그려져 들어온 값도 기다리지 않는다 (useNotifResync와 같은 규칙).
//  · ready가 거짓이 되면 기다리던 것은 버린다 — 백업 복원이 시작되면 옛 화면의 값을 저장하지 않는다.
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

/**
 * @param work   할 일. 그 값을 쥔 렌더의 것이 돈다. 끝나면 풀리는 Promise를 돌려준다
 * @returns { flush, drop }
 *   flush() — 기다리던 것이 있으면 지금 한다. 하던 것까지 끝나면 풀린다(실패해도 풀린다)
 *   drop()  — 기다리던 것을 버린다. 렌더를 기다릴 수 없을 때 직접 부른다
 */
export default function useSoonOrOnLeave(work, waitMs, ready, deps) {
  const ref = useRef(null);
  if (!ref.current) {
    let timer = null;
    let waiting = null;
    let running = Promise.resolve();
    const drop = () => { clearTimeout(timer); timer = null; waiting = null; };
    const flush = () => {
      const next = waiting;
      drop();
      // 앞의 것을 기다렸다 시작하지 않는다 — 기기가 한 번 답하지 않으면 그 뒤의 저장이 모두 막힌다. 순서는 부른 차례대로다
      if (next) running = (async () => next())().catch(() => {});
      return running;
    };
    const ask = (next, ms) => { drop(); waiting = next; timer = setTimeout(flush, ms); };
    ref.current = { flush, drop, ask };
  }
  const { flush, drop, ask } = ref.current;

  useEffect(() => {
    if (!ready) { drop(); return; }
    ask(work, waitMs);
    if (AppState.currentState === 'background') flush();
  }, [ready, ...deps]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state !== 'active') flush(); });
    // 화면이 사라질 때도 바로 한다 — 앱이 살아 있는 채 화면만 새로 만들어지면(안드로이드) 새 화면이 읽기 전에 남아야 한다 (2026-12-28)
    return () => { sub.remove(); flush(); };
  }, []);

  return ref.current;
}
