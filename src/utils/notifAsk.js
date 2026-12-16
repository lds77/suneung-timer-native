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
export const NOTIF_SETTING_KEYS = [
  'notifEnabled', 'dailyReminderEnabled', 'weeklyReportEnabled', 'monthlyReportEnabled',
  'plannerNotifEnabled', 'streakReminderEnabled',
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
export function notifPermView(perm, { platform, apiLevel } = {}) {
  if (!perm || typeof perm !== 'object') return 'denied';
  if (perm.status === 'granted') return 'granted';
  if (platform === 'android') {
    // API 32 이하는 런타임 권한이 없다 — OS 창이 안 뜨므로 설명 창만 띄우면 안 된다
    if (typeof apiLevel === 'number' && apiLevel < 33) return 'denied';
    // 권한은 받았는데 사용자가 앱 알림을 꺼 둔 경우(granted:true, status:'denied')는 OS 창이 안 뜬다
    if (perm.granted === true) return 'denied';
    return perm.canAskAgain === false ? 'denied' : 'askable';
  }
  // iOS: 한 번 답하면 OS가 다시 묻지 않는다 — 아직 안 물은 상태일 때만
  return perm.status === 'undetermined' ? 'askable' : 'denied';
}

// OS 허용 창을 띄울 차례인가
export function shouldAskNotifPermission(perm, opts) {
  return notifPermView(perm, opts) === 'askable';
}

// 묻는 중인 요청이 이만큼 지나도 끝나지 않으면 갇힌 것으로 본다 —
// 설명 창(Alert)의 콜백이 오지 않으면(다른 창이 덮거나 화면이 사라짐) 이후 모든 시작이 막혔다(2026-12-16 아스트라 검토 P2)
export const NOTIF_ASK_STALE_MS = 20000;

// 「묻고 나서 하기」 진행 상태를 한 곳에서 관리한다 (2026-12-15, 두 번 누름 틈 수정 / 2026-12-16 보강)
//  - 묻는 중에 들어온 시작 요청(askThen)은 버린다 — 같은 버튼을 두 번 누른 것으로 본다(반환 false)
//  - 묻는 중에 들어온 설정 변경(whenSettled)은 버리지 않고 모아 뒀다가 답이 나온 뒤 순서대로 한다
//  - 늦게 도착한 옛 요청의 응답은 요청 번호로 걸러 같은 동작을 두 번 하지 않는다
// getPerm: () => Promise<권한 응답>
// shouldAsk: (권한 응답) => boolean
// ask: (body) => Promise — 설명 창 → OS 허용 창까지 끝나면 풀린다
export function createNotifAsker({ getPerm, shouldAsk, ask, now = () => Date.now(), staleMs = NOTIF_ASK_STALE_MS }) {
  let state = 'idle'; // 'idle' | 'asking' | 'done'
  let reqId = 0;
  let startedAt = 0;
  let queued = [];
  const busy = () => state === 'asking' && now() - startedAt < staleMs;
  const settle = (id, action) => {
    if (id !== reqId || state !== 'asking') return; // 늦게 온 옛 응답·두 번째 응답
    state = 'done';
    const q = queued;
    queued = [];
    try { action(); } finally { for (const fn of q) fn(); }
  };
  return {
    // 반환값: 이번 호출을 받아들였으면 true, 묻는 중이라 버렸으면 false
    askThen(action, body) {
      if (state === 'done') { action(); return true; }
      if (busy()) return false;
      // 처음이거나, 묻는 중인 요청이 너무 오래 끝나지 않았으면 새로 묻는다
      state = 'asking';
      const id = ++reqId;
      startedAt = now();
      const finish = () => settle(id, action);
      Promise.resolve()
        .then(() => getPerm())
        .then((perm) => {
          if (!shouldAsk(perm)) { finish(); return; }
          return Promise.resolve(ask(body)).catch(() => {}).then(finish);
        })
        .catch(finish);
      return true;
    },
    // 묻는 중이면 답이 나온 뒤에, 아니면 바로 한다 (설정 끄기처럼 묻지 않아도 되는 변경의 순서를 지키려고)
    whenSettled(action) {
      if (busy()) { queued.push(action); return; }
      action();
    },
    getState() { return state; },
  };
}
