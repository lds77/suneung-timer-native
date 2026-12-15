// 알림 권한을 물을지 정하는 순수 판단 (2026-12-15)
// 앱을 켤 때 묻던 것을 첫 타이머로 미루면서, 타이머보다 먼저 설정에서 리마인더·리포트를 켠 사람은
// 아무도 묻지 않아 알림이 오지 않았다. 그래서 설정의 알림 토글을 켤 때도 같은 규칙으로 묻는다.
// 규칙: 아직 한 번도 묻지 않은 상태('undetermined')일 때만, 그리고 이번 실행에서 아직 안 물었을 때만.

// 켜면 알림 권한이 필요한 설정 키 — SettingsScreen의 알림 섹션 토글과 이름이 같아야 한다
export const NOTIF_SETTING_KEYS = ['notifEnabled', 'dailyReminderEnabled', 'weeklyReportEnabled', 'monthlyReportEnabled'];

// 이 설정 변경이 알림 토글을 「켜는」 것인가 (끄거나 다른 값을 바꾸면 묻지 않는다)
export function turnsOnNotifSetting(patch) {
  if (!patch || typeof patch !== 'object') return false;
  return NOTIF_SETTING_KEYS.some((k) => patch[k] === true);
}

// OS 허용 창을 띄울 차례인가 — 이미 허용·거부한 사람은 다시 묻지 않는다
export function shouldAskNotifPermission(status, alreadyAsked) {
  return !alreadyAsked && status === 'undetermined';
}

// 「묻고 나서 하기」 진행 상태를 한 곳에서 관리한다 (2026-12-15, 두 번 누름 틈 수정)
// 예전 구현은 「이미 물었다」 표시를 권한 상태를 읽은 뒤에야 세웠다. 그래서 시작을 빠르게 두 번 누르면
// 둘째 호출이 첫째의 질문 창이 뜨기 전에 들어와, 창이 떠 있는 동안 둘째 시작이 먼저 실행됐다
// (허용 전에 끝 알림을 예약하게 되고, 첫째 시작도 답 뒤에 다시 실행된다).
// 이제는 묻는 중(상태 확인 포함)에 들어온 호출은 버린다 — 같은 버튼을 두 번 누른 것으로 본다.
// getStatus: () => Promise<'undetermined'|'granted'|'denied'|...>
// ask: (body) => Promise — 설명 창 → OS 허용 창까지 끝나면 풀린다
export function createNotifAsker({ getStatus, ask }) {
  let state = 'idle'; // 'idle' | 'asking' | 'done'
  const finish = (action) => { state = 'done'; action(); };
  return {
    // 반환값: 이번 호출을 받아들였으면 true, 묻는 중이라 버렸으면 false
    askThen(action, body) {
      if (state === 'done') { action(); return true; }
      if (state === 'asking') return false;
      state = 'asking';
      Promise.resolve()
        .then(() => getStatus())
        .then((status) => {
          if (!shouldAskNotifPermission(status, false)) { finish(action); return; }
          return Promise.resolve(ask(body)).catch(() => {}).then(() => finish(action));
        })
        .catch(() => finish(action));
      return true;
    },
    getState() { return state; },
  };
}
