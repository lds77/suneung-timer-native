// 알림 권한을 물을지 정하는 순수 판단 (2026-12-15)
// 앱을 켤 때 묻던 것을 첫 타이머로 미루면서, 타이머보다 먼저 설정에서 리마인더·리포트를 켠 사람은
// 아무도 묻지 않아 알림이 오지 않았다. 그래서 설정의 알림 토글을 켤 때도 같은 규칙으로 묻는다.
//
// ★안드로이드 13+(API 33)는 「아직 안 물음」이 status로 오지 않는다 (2026-12-16 아스트라 검토 P1).
// expo-notifications 56의 getPermissionsAsync는 API 33 이상에서 앱 알림이 꺼져 있으면 status를 'denied'로 낸다.
// 새 설치는 허용 전이라 꺼져 있으므로, 한 번도 안 물었어도 { status:'denied', canAskAgain:true, granted:false }가 온다.
// status만 보던 첫 구현은 안드로이드 13+ 새 설치에서 한 번도 묻지 않았다.
// 그래서 안드로이드 13+는 canAskAgain으로 본다 — OS가 창을 다시 띄워 주는 동안(처음, 한 번 거절한 뒤)만 묻고,
// 두 번 거절하면 OS가 canAskAgain을 false로 바꿔 더는 묻지 않는다. 앱이 따로 「물었음」을 저장하지 않으므로
// 백업 복원·안드로이드 자동 백업으로 그 기록이 다른 폰에 딸려 가 새 폰에서 안 묻는 일도 없다.
// 같은 실행 안에서는 한 번만 묻는다(createNotifAsker의 'done').

// 켜면 알림 권한이 필요한 설정 키 — SettingsScreen의 알림 토글과 이름이 같아야 한다
// (플래너 알림·연속 끊김 알림도 알림을 보낸다 — 2026-12-16 아스트라 검토 P2)
// 안드로이드 잠금화면 타이머 표시(timerOngoingNotif)도 알림이라 켤 때 묻는다(2026-12-16 재검토 P3)
export const NOTIF_SETTING_KEYS = [
  'notifEnabled', 'dailyReminderEnabled', 'weeklyReportEnabled', 'monthlyReportEnabled',
  'plannerNotifEnabled', 'streakReminderEnabled', 'timerOngoingNotif',
];

// 이 설정 변경이 알림 토글을 「켜는」 것인가 (끄거나 다른 값을 바꾸면 묻지 않는다)
export function turnsOnNotifSetting(patch) {
  if (!patch || typeof patch !== 'object') return false;
  return NOTIF_SETTING_KEYS.some((k) => patch[k] === true);
}

// 권한 응답(Notifications.getPermissionsAsync 결과)을 셋으로 읽는다.
//  'granted' — 알림이 온다
//  'askable' — 아직 OS 허용 창을 띄울 수 있다(묻는 차례)
//  'denied'  — 꺼져 있고 앱이 OS 창을 띄울 수 없다(설정에서 켜야 한다)
// platform: Platform.OS, apiLevel: Platform.Version(안드로이드 API 수준)
// askedHere: 이 설치에서 OS 창을 띄운 적이 있는가(utils/notifAskMarker.js — 백업되지 않는 표시). 모르면 넘기지 않는다
export function notifPermView(perm, { platform, apiLevel, askedHere } = {}) {
  if (!perm || typeof perm !== 'object') return 'denied';
  if (perm.status === 'granted') return 'granted';
  if (platform === 'android') {
    // API 32 이하는 런타임 권한이 없다 — OS 창이 안 뜨므로 설명 창만 띄우면 안 된다
    if (typeof apiLevel === 'number' && apiLevel < 33) return 'denied';
    // 권한은 받았는데 사용자가 앱 알림을 꺼 둔 경우(granted:true, status:'denied')는 OS 창이 안 뜬다
    if (perm.granted === true) return 'denied';
    if (perm.canAskAgain !== false) return 'askable';
    // canAskAgain:false인데 이 설치에서 물은 적이 없다 — expo의 「물었음」이 자동 백업으로 되살아난 것이다.
    // 이 설치의 OS는 아직 창을 띄울 수 있다(2026-12-16 사용자 실기기: 재설치 뒤 첫 타이머에서 안 물었다)
    return askedHere === false ? 'askable' : 'denied';
  }
  // iOS: 한 번 답하면 OS가 다시 묻지 않는다 — 아직 안 물은 상태일 때만.
  // 조용한 알림(PROVISIONAL=3)·App Clip 임시 허용(EPHEMERAL=4)도 expo가 status를 'undetermined'로 내지만
  // 알림은 오는 상태라 「허용」으로 본다(이 앱은 둘 다 요청하지 않는다 — 혹시 생겨도 처음 묻는 것으로 오인하지 않게)
  const iosStatus = perm.ios && perm.ios.status;
  if (iosStatus === 3 || iosStatus === 4) return 'granted';
  return perm.status === 'undetermined' ? 'askable' : 'denied';
}

// 설정의 「알림이 안 울려요?」 안내에서 이 폰에 맞는 줄만 남긴다. 글은 어느 언어나 같은 열네 줄이다(notifAsk.test가 지킨다) —
// 0 첫 문장 · 2~3 ① · 5~6 ②(안드로이드 12) · 8~12 ③과 안드로이드 메뉴 · 13 아이폰 메뉴.
// 아이폰 화면에 안드로이드 메뉴를 적으면 찾을 수 없는 메뉴를 찾게 되고, 애플 심사 지침(2.3.10)도 다른 기기 이름을 쓰지 말라고 한다
export function notifGuideFor(os, text) {
  const L = text.split('\n');
  if (L.length !== 14) return text;
  if (os === 'ios') return [L[0], '', L[13].replace(/^•\s*/, '')].join('\n');
  return L.slice(0, 13).join('\n');
}

// OS 허용 창을 띄울 차례인가
export function shouldAskNotifPermission(perm, opts) {
  return notifPermView(perm, opts) === 'askable';
}

// 안드로이드 13+에서 이 설치의 첫 OS 창을 허용·거절 없이 닫았는가 (2026-12-16 아스트라 재검토 3 P2)
// 답 없이 닫으면 OS는 다시 물을 수 있는데, expo는 「물었음」을 남기고 rationale은 false라 canAskAgain:false가 된다 —
// 두 번 거절한 것과 같은 모양이라 다시 묻지 않았다. 묻기 전에 OS가 창을 띄울 수 있었고(canAskAgain) 이 설치에서
// 처음 물었는데 결과가 canAskAgain:false면 답하지 않은 것이다(한 번 거절하면 rationale이 true가 된다).
// 그때는 「이 설치에서 물었다」 표시를 지워 다음 시작에서 다시 묻는다.
// 옛 앱에서 한 번 거절한 사람이 여기서 두 번째로 거절해도 이렇게 보인다 — 그러면 다음 시작에서 설명 창이 한 번 더
// 뜨고 OS가 막아 바로 끝나며, 그때는 묻기 전부터 canAskAgain:false라 표시가 남는다
export function notifDismissedUnanswered(pre, post, { platform, apiLevel } = {}) {
  if (platform !== 'android' || !(typeof apiLevel === 'number' && apiLevel >= 33)) return false;
  if (!pre || !post || typeof pre !== 'object' || typeof post !== 'object') return false;
  return pre.askedHere === false && pre.canAskAgain !== false
    && post.status !== 'granted' && post.granted !== true && post.canAskAgain === false;
}

// 「정확한 알람」을 사용자가 직접 켜야 하는 폰인가 — 안드로이드 12(API 31·32)뿐이다.
// 13부터는 USE_EXACT_ALARM(app.config.js)이 설치할 때 저절로 허용되고, 폰 설정의 「알람 및 리마인더」 스위치는 꺼진 모양으로 잠겨 있다.
// 그리로 보내면 「허용이 필요하다면서 켤 수는 없는」 화면을 보게 된다. 6월에 그 권한을 더하고도 3월의 안내가 남아,
// 새로 깐 사람이 첫 화면 직후 그 창을 만났다 (2026-12-26 가상 폰 안드로이드 16에서 확인)
export function exactAlarmSwitchable({ platform, apiLevel } = {}) {
  return platform === 'android' && typeof apiLevel === 'number' && apiLevel >= 31 && apiLevel < 33;
}

// 묻는 중인 요청이 이만큼 지나도 끝나지 않으면 갇힌 것으로 본다 —
// 설명 창(Alert)의 콜백이 오지 않으면(다른 창이 덮거나 화면이 사라짐) 이후 모든 시작이 막혔다(2026-12-16 아스트라 검토 P2).
// 자동으로 풀리지는 않는다 — 다음 시작·설정 변경이 들어올 때 이 시간이 지났으면 갇힌 요청을 버린다
export const NOTIF_ASK_STALE_MS = 20000;

// 「묻고 나서 하기」 진행 상태를 한 곳에서 관리한다 (2026-12-15 두 번 누름 / 2026-12-16 아스트라 검토·재검토 반영)
//  - 시작(askThen): 묻는 중에 들어온 시작은 버린다 — 같은 버튼을 두 번 누른 것으로 본다(반환 false)
//  - 설정 변경(setting): 버리지 않는다. 첫 변경까지 모두 하나의 큐에 넣어 답이 나온 뒤 들어온 순서대로 한다.
//    갇힌 요청을 새 요청으로 바꿔도 큐는 남는다(전에는 첫 변경이 옛 요청의 동작에 묶여 함께 사라졌다)
//  - 늦게 온 옛 요청의 조회·응답은 요청 번호로 걸러 옛 설명 창을 띄우지 않고 같은 동작을 두 번 하지 않는다
//  - 권한 조회 자체가 실패하면 시작은 하되 「물었음」으로 치지 않는다(다음 시작·켜기에서 다시 시도)
// getPerm: () => Promise<권한 응답>
// shouldAsk: (권한 응답) => boolean
// ask: (body, isCurrent, perm) => Promise — 설명 창 → OS 허용 창까지 끝나면 풀린다. isCurrent()가 false면 OS 요청을 하지 말 것.
//   perm은 묻기로 정한 그 권한 응답(getPerm 결과)이다
// onError: 동작·큐 작업이 던진 오류를 받는다(하나가 던져도 나머지 큐는 계속한다)
export function createNotifAsker({ getPerm, shouldAsk, ask, now = () => Date.now(), staleMs = NOTIF_ASK_STALE_MS, onError }) {
  let state = 'idle'; // 'idle' | 'asking' | 'done'
  let reqId = 0;
  let startedAt = 0;
  const queue = []; // { fn, ask, body } — ask: 비우는 도중 묻지 않은 채 들어온 켜기라 차례가 오면 먼저 묻는다
  let draining = false;
  const busy = () => state === 'asking' && now() - startedAt < staleMs;
  const runSafe = (fn) => { try { fn(); } catch (e) { if (onError) onError(e); } };
  // first: 답이 나온 요청의 동작 — 큐보다 먼저 하되, 그 안에서 들어온 설정 변경도 큐 뒤로 줄을 세운다
  // (2026-12-16 아스트라 재검토 2 P3: 동작 안에서 들어온 변경이 먼저 기다리던 변경을 앞질렀다)
  // 비우는 도중 누가 새로 묻기 시작했으면 멈춘다 — 남은 변경은 그 답 뒤에 한다
  const drain = (first) => {
    if (draining) { if (first) runSafe(first); return; }
    draining = true;
    try {
      if (first) runSafe(first);
      while (queue.length && state !== 'asking') {
        const e = queue[0];
        if (e.ask && state === 'idle') { e.ask = false; start(() => {}, e.body); break; }
        queue.shift();
        runSafe(e.fn);
      }
    } finally { draining = false; }
  };
  const settle = (id, action, next) => {
    if (id !== reqId || state !== 'asking') return; // 늦게 온 옛 응답·두 번째 응답
    state = next;
    drain(action);
  };
  // 갇힌 요청을 묻지 못한 채 풀어 준다 — 늦게 온 그 조회는 요청 번호로 걸러진다. 모아 둔 변경을 먼저 하고 then을 한다
  const release = (then) => {
    reqId += 1;
    state = 'idle';
    if (then) queue.push({ fn: then, ask: false });
    drain();
  };
  const start = (action, body) => {
    state = 'asking';
    const id = ++reqId;
    startedAt = now();
    const isCurrent = () => id === reqId && state === 'asking';
    Promise.resolve()
      .then(() => getPerm())
      .then((perm) => {
        if (!isCurrent()) return; // 늦게 온 옛 조회 — 옛 설명 창을 띄우지 않는다
        if (!shouldAsk(perm)) { settle(id, action, 'done'); return; }
        return Promise.resolve(ask(body, isCurrent, perm)).catch(() => {}).then(() => settle(id, action, 'done'));
      }, () => settle(id, action, 'idle'));
  };
  return {
    // 반환값: 이번 호출을 받아들였으면 true, 묻는 중이라 버렸으면 false
    askThen(action, body) {
      if (state === 'done') { action(); return true; }
      if (busy()) return false;
      start(action, body); // 처음이거나 갇힌 요청 — 새로 묻는다(모아 둔 설정 변경은 그대로 남는다)
      return true;
    },
    // 묻지 않고 하기 — 전체 알림을 꺼 둔 사람의 시작. 묻는 중이면 두 번 누름으로 보고 버리고(false),
    // 갇힌 요청은 풀어 늦게 온 조회가 시작 뒤에 옛 설명 창을 띄우지 않게 한다(2026-12-16 아스트라 재검토 2 P3)
    run(action) {
      if (busy()) return false;
      if (state === 'asking') { release(action); return true; }
      if (draining) { queue.push({ fn: action, ask: false }); return true; }
      action();
      return true;
    },
    // 설정 변경 — needsAsk(알림을 켜는 변경)면 필요할 때 먼저 묻는다. 순서는 늘 들어온 순서
    setting(fn, needsAsk, body) {
      if (draining) { queue.push({ fn, ask: !!needsAsk && state === 'idle', body }); return; }
      if (state === 'done') { fn(); return; }
      if (busy()) { queue.push({ fn, ask: false, body }); return; }
      if (needsAsk) { queue.push({ fn, ask: false, body }); start(() => {}, body); return; }
      // 갇힌 요청 — 묻지 못한 채 풀어 준다. 모아 둔 변경을 먼저 하고 이번 변경을 한다(다음 켜기·시작에서 다시 묻는다)
      if (state === 'asking') { release(fn); return; }
      fn();
    },
    isBusy: busy,
    getState() { return state; },
  };
}
