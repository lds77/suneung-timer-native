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
