// 알림 권한 묻기 판단 (첫 타이머·설정 알림 토글 공용)
import { NOTIF_SETTING_KEYS, turnsOnNotifSetting, shouldAskNotifPermission } from '../notifAsk';

describe('turnsOnNotifSetting', () => {
  it('알림 토글 네 개를 켜면 묻는다', () => {
    for (const k of NOTIF_SETTING_KEYS) expect(turnsOnNotifSetting({ [k]: true })).toBe(true);
  });
  it('끌 때는 묻지 않는다', () => {
    for (const k of NOTIF_SETTING_KEYS) expect(turnsOnNotifSetting({ [k]: false })).toBe(false);
  });
  it('알림과 상관없는 설정은 묻지 않는다', () => {
    expect(turnsOnNotifSetting({ darkMode: true })).toBe(false);
    expect(turnsOnNotifSetting({ dailyReminderHour: 21 })).toBe(false);
  });
  it('빈 값은 묻지 않는다', () => {
    expect(turnsOnNotifSetting(null)).toBe(false);
    expect(turnsOnNotifSetting(undefined)).toBe(false);
  });
  it('설정 화면의 알림 토글 이름과 맞는다', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(path.join(__dirname, '../../screens/SettingsScreen.js'), 'utf8');
    for (const k of NOTIF_SETTING_KEYS) expect(src).toContain(`updateNotifSettings({ ${k}: v })`);
  });
});

describe('shouldAskNotifPermission', () => {
  it('아직 안 물은 사람에게만 묻는다', () => {
    expect(shouldAskNotifPermission('undetermined', false)).toBe(true);
  });
  it('이미 허용하거나 거부한 사람에게는 묻지 않는다', () => {
    expect(shouldAskNotifPermission('granted', false)).toBe(false);
    expect(shouldAskNotifPermission('denied', false)).toBe(false);
  });
  it('이번 실행에서 이미 물었으면 다시 묻지 않는다', () => {
    expect(shouldAskNotifPermission('undetermined', true)).toBe(false);
  });
  it('상태를 못 읽었으면 묻지 않는다', () => {
    expect(shouldAskNotifPermission(undefined, false)).toBe(false);
  });
});
