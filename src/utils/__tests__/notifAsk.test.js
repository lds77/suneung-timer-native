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

describe('createNotifAsker (두 번 누름)', () => {
  const { createNotifAsker } = require('../notifAsk');
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const deferred = () => { let resolve; const p = new Promise((r) => { resolve = r; }); return { p, resolve }; };

  it('묻는 동안 들어온 둘째 시작은 실행하지 않고, 첫째만 답 뒤에 한 번 실행한다', async () => {
    const answer = deferred();
    const ask = jest.fn(() => answer.p);
    const asker = createNotifAsker({ getStatus: () => Promise.resolve('undetermined'), ask });
    const first = jest.fn();
    const second = jest.fn();
    expect(asker.askThen(first, 'b')).toBe(true);
    expect(asker.askThen(second, 'b')).toBe(false); // 상태 확인 중(창 뜨기 전)
    await flush();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(asker.askThen(second, 'b')).toBe(false); // 창이 떠 있는 동안
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    answer.resolve();
    await flush();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it('답한 뒤에는 묻지 않고 바로 실행한다', async () => {
    const ask = jest.fn(() => Promise.resolve());
    const asker = createNotifAsker({ getStatus: () => Promise.resolve('undetermined'), ask });
    asker.askThen(() => {}, 'b');
    await flush();
    const next = jest.fn();
    asker.askThen(next, 'b');
    expect(next).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('이미 허용·거절한 사람은 창 없이 실행한다', async () => {
    for (const status of ['granted', 'denied']) {
      const ask = jest.fn();
      const asker = createNotifAsker({ getStatus: () => Promise.resolve(status), ask });
      const action = jest.fn();
      asker.askThen(action, 'b');
      await flush();
      expect(ask).not.toHaveBeenCalled();
      expect(action).toHaveBeenCalledTimes(1);
      expect(asker.getState()).toBe('done');
    }
  });

  it('상태를 못 읽거나 묻다가 오류가 나도 시작은 한다', async () => {
    const a1 = jest.fn();
    createNotifAsker({ getStatus: () => Promise.reject(new Error('x')), ask: jest.fn() }).askThen(a1, 'b');
    const a2 = jest.fn();
    createNotifAsker({ getStatus: () => Promise.resolve('undetermined'), ask: () => Promise.reject(new Error('y')) }).askThen(a2, 'b');
    await flush();
    expect(a1).toHaveBeenCalledTimes(1);
    expect(a2).toHaveBeenCalledTimes(1);
  });
});
