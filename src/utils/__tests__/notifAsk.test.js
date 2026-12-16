// 알림 권한 묻기 판단 (첫 타이머·설정 알림 토글·온보딩 안내 공용)
import {
  NOTIF_SETTING_KEYS, turnsOnNotifSetting, notifPermView, shouldAskNotifPermission, createNotifAsker,
} from '../notifAsk';

const fs = require('fs');
const path = require('path');
const read = (rel) => fs.readFileSync(path.join(__dirname, rel), 'utf8');

describe('turnsOnNotifSetting', () => {
  it('알림 토글을 켜면 묻는다', () => {
    for (const k of NOTIF_SETTING_KEYS) expect(turnsOnNotifSetting({ [k]: true })).toBe(true);
  });
  it('플래너 알림과 연속 끊김 알림도 알림 토글이다', () => {
    expect(turnsOnNotifSetting({ plannerNotifEnabled: true })).toBe(true);
    expect(turnsOnNotifSetting({ streakReminderEnabled: true })).toBe(true);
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
  it('설정 화면의 알림 토글이 모두 updateNotifSettings를 거친다', () => {
    const src = read('../../screens/SettingsScreen.js');
    for (const k of NOTIF_SETTING_KEYS) expect(src).toContain(`updateNotifSettings({ ${k}: v })`);
    for (const k of NOTIF_SETTING_KEYS) expect(src).not.toContain(`updateSettings({ ${k}: v })`);
  });
});

// expo-notifications 56.0.20이 실제로 돌려주는 모양 (NotificationPermissionsModule.kt · PermissionsService.kt)
const ANDROID13 = { platform: 'android', apiLevel: 33 };
const ANDROID12 = { platform: 'android', apiLevel: 31 };
const IOS = { platform: 'ios' };

describe('notifPermView / shouldAskNotifPermission', () => {
  it('안드로이드 13+ 새 설치(한 번도 안 물음)는 status가 denied로 와도 묻는다', () => {
    const fresh = { status: 'denied', canAskAgain: true, granted: false };
    expect(notifPermView(fresh, ANDROID13)).toBe('askable');
    expect(shouldAskNotifPermission(fresh, ANDROID13)).toBe(true);
  });
  it('안드로이드 13+에서 두 번 거절해 OS가 더는 창을 안 띄우면 묻지 않는다', () => {
    const blocked = { status: 'denied', canAskAgain: false, granted: false };
    expect(notifPermView(blocked, ANDROID13)).toBe('denied');
  });
  it('안드로이드 13+ 허용', () => {
    expect(notifPermView({ status: 'granted', canAskAgain: true, granted: true }, ANDROID13)).toBe('granted');
  });
  it('권한은 있는데 앱 알림을 꺼 둔 경우는 OS 창이 안 뜨므로 묻지 않는다', () => {
    expect(notifPermView({ status: 'denied', canAskAgain: true, granted: true }, ANDROID13)).toBe('denied');
  });
  it('안드로이드 12 이하는 런타임 권한이 없어 묻지 않는다', () => {
    expect(notifPermView({ status: 'denied', canAskAgain: false, granted: false }, ANDROID12)).toBe('denied');
    expect(notifPermView({ status: 'denied', canAskAgain: true, granted: false }, ANDROID12)).toBe('denied');
    expect(notifPermView({ status: 'granted', canAskAgain: true, granted: true }, ANDROID12)).toBe('granted');
  });
  it('iOS는 아직 안 물었을 때만 묻는다', () => {
    expect(notifPermView({ status: 'undetermined', canAskAgain: true, granted: false }, IOS)).toBe('askable');
    expect(notifPermView({ status: 'denied', canAskAgain: false, granted: false }, IOS)).toBe('denied');
    expect(notifPermView({ status: 'granted', canAskAgain: true, granted: true }, IOS)).toBe('granted');
  });
  it('권한을 못 읽었으면 묻지 않는다', () => {
    expect(notifPermView(undefined, ANDROID13)).toBe('denied');
    expect(notifPermView(null, IOS)).toBe('denied');
  });
  it('훅과 온보딩이 같은 판단을 쓰고 안드로이드 API 수준을 넘긴다', () => {
    const hook = read('../../hooks/useAppState.js');
    expect(hook).toMatch(/shouldAskNotifPermission\(perm, \{ platform: Platform\.OS, apiLevel: Platform\.Version \}\)/);
    const app = read('../../../App.js');
    expect(app).toMatch(/notifPermView\(p, \{ platform: Platform\.OS, apiLevel: Platform\.Version \}\)/);
  });
});

describe('createNotifAsker', () => {
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const deferred = () => { let resolve; const p = new Promise((r) => { resolve = r; }); return { p, resolve }; };
  const askable = () => true;
  const make = (over = {}) => createNotifAsker({ getPerm: () => Promise.resolve({}), shouldAsk: askable, ask: () => Promise.resolve(), ...over });

  it('묻는 동안 들어온 둘째 시작은 실행하지 않고, 첫째만 답 뒤에 한 번 실행한다', async () => {
    const answer = deferred();
    const ask = jest.fn(() => answer.p);
    const asker = make({ ask });
    const first = jest.fn();
    const second = jest.fn();
    expect(asker.askThen(first, 'b')).toBe(true);
    expect(asker.askThen(second, 'b')).toBe(false); // 상태 확인 중(창 뜨기 전)
    await flush();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(asker.askThen(second, 'b')).toBe(false); // 창이 떠 있는 동안
    expect(first).not.toHaveBeenCalled();
    answer.resolve();
    await flush();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it('답한 뒤에는 묻지 않고 바로 실행한다', async () => {
    const ask = jest.fn(() => Promise.resolve());
    const asker = make({ ask });
    asker.askThen(() => {}, 'b');
    await flush();
    const next = jest.fn();
    expect(asker.askThen(next, 'b')).toBe(true);
    expect(next).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('물을 차례가 아니면 창 없이 실행한다', async () => {
    const ask = jest.fn();
    const asker = make({ ask, shouldAsk: () => false });
    const action = jest.fn();
    asker.askThen(action, 'b');
    await flush();
    expect(ask).not.toHaveBeenCalled();
    expect(action).toHaveBeenCalledTimes(1);
    expect(asker.getState()).toBe('done');
  });

  it('권한을 못 읽거나 묻다가 오류가 나도 시작은 한다', async () => {
    const a1 = jest.fn();
    make({ getPerm: () => Promise.reject(new Error('x')) }).askThen(a1, 'b');
    const a2 = jest.fn();
    make({ ask: () => Promise.reject(new Error('y')) }).askThen(a2, 'b');
    await flush();
    expect(a1).toHaveBeenCalledTimes(1);
    expect(a2).toHaveBeenCalledTimes(1);
  });

  it('설명 창 콜백이 안 와서 갇혀도, 오래 지나면 다음 시작을 받는다', async () => {
    let t = 1000;
    const never = new Promise(() => {});
    const asks = [];
    const asker = make({ now: () => t, ask: () => { const d = deferred(); asks.push(d); return asks.length === 1 ? never : d.p; } });
    const first = jest.fn();
    asker.askThen(first, 'b');
    await flush();
    t += 5000;
    expect(asker.askThen(jest.fn(), 'b')).toBe(false); // 아직은 두 번 누름으로 본다
    t += 20000;
    const second = jest.fn();
    expect(asker.askThen(second, 'b')).toBe(true); // 갇힌 요청을 버리고 새로 묻는다
    await flush();
    expect(asks.length).toBe(2);
    asks[1].resolve();
    await flush();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it('늦게 온 옛 응답은 무시해 같은 동작을 두 번 하지 않는다', async () => {
    let t = 0;
    const asks = [];
    const asker = make({ now: () => t, ask: () => { const d = deferred(); asks.push(d); return d.p; } });
    const first = jest.fn();
    asker.askThen(first, 'b');
    await flush();
    t += 30000;
    const second = jest.fn();
    asker.askThen(second, 'b');
    await flush();
    asks[0].resolve(); // 옛 창의 답이 늦게 옴
    await flush();
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    asks[1].resolve();
    await flush();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it('묻는 중에 들어온 설정 변경은 모았다가 답 뒤에 순서대로 한다', async () => {
    const answer = deferred();
    const asker = make({ ask: () => answer.p });
    const order = [];
    asker.askThen(() => order.push('A 켜기'), 'b');
    asker.whenSettled(() => order.push('B 켜기'));
    asker.whenSettled(() => order.push('A 끄기'));
    await flush();
    expect(order).toEqual([]);
    answer.resolve();
    await flush();
    expect(order).toEqual(['A 켜기', 'B 켜기', 'A 끄기']);
    asker.whenSettled(() => order.push('바로'));
    expect(order[3]).toBe('바로');
  });

  it('묻는 중이 아니면 whenSettled는 바로 한다', () => {
    const asker = make();
    const fn = jest.fn();
    asker.whenSettled(fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('동작이 오류를 내도 두 번 실행하지 않고, 모아 둔 변경은 한다', async () => {
    const asker = make();
    const boom = jest.fn(() => { throw new Error('boom'); });
    const queued = jest.fn();
    asker.askThen(boom, 'b');
    asker.whenSettled(queued);
    await flush();
    await flush();
    expect(boom).toHaveBeenCalledTimes(1);
    expect(queued).toHaveBeenCalledTimes(1);
  });
});
