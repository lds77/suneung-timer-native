// 알림 권한 묻기 판단 (첫 타이머·설정 알림 토글·온보딩 안내 공용)
import {
  NOTIF_SETTING_KEYS, turnsOnNotifSetting, notifPermView, shouldAskNotifPermission, createNotifAsker, notifDismissedUnanswered, exactAlarmSwitchable, notifGuideFor,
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
    expect(notifPermView(blocked, { ...ANDROID13, askedHere: true })).toBe('denied');
    expect(notifPermView(blocked, { ...ANDROID13, askedHere: null })).toBe('denied'); // 표시를 못 읽으면 물은 것으로
  });
  it('재설치·새 폰: 자동 백업이 expo의 「물었음」을 되살려 canAskAgain:false여도 이 설치에서 안 물었으면 묻는다 (12-16 실기기)', () => {
    const restored = { status: 'denied', canAskAgain: false, granted: false };
    expect(notifPermView(restored, { ...ANDROID13, askedHere: false })).toBe('askable');
    // 앱 알림을 꺼 둔 경우·12 이하는 그대로 묻지 않는다
    expect(notifPermView({ ...restored, granted: true }, { ...ANDROID13, askedHere: false })).toBe('denied');
    expect(notifPermView(restored, { ...ANDROID12, askedHere: false })).toBe('denied');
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
  it('iOS 조용한 알림·App Clip 임시 허용은 처음 묻는 상태로 보지 않는다', () => {
    expect(notifPermView({ status: 'undetermined', canAskAgain: true, granted: false, ios: { status: 3 } }, IOS)).toBe('granted');
    expect(notifPermView({ status: 'undetermined', canAskAgain: true, granted: false, ios: { status: 4 } }, IOS)).toBe('granted');
    expect(notifPermView({ status: 'undetermined', canAskAgain: true, granted: false, ios: { status: 0 } }, IOS)).toBe('askable');
  });
  it('잠금화면 타이머 표시도 알림 토글이다', () => {
    expect(turnsOnNotifSetting({ timerOngoingNotif: true })).toBe(true);
  });
  it('설정 진단 배너도 같은 판단을 쓴다', () => {
    expect(read('../../screens/SettingsScreen.js')).toMatch(/notifPermView\(perm, \{ platform: Platform\.OS, apiLevel: Platform\.Version \}\) === 'granted'/);
  });
  it('권한을 못 읽었으면 묻지 않는다', () => {
    expect(notifPermView(undefined, ANDROID13)).toBe('denied');
    expect(notifPermView(null, IOS)).toBe('denied');
  });
  it('첫 OS 창을 답 없이 닫으면 표시를 지울 차례다 — 거절·허용·차단과 가른다 (재검토 3 P2)', () => {
    const fresh = { status: 'denied', canAskAgain: true, granted: false, askedHere: false };
    const closed = { status: 'denied', canAskAgain: false, granted: false };
    expect(notifDismissedUnanswered(fresh, closed, ANDROID13)).toBe(true);
    // 한 번 거절하면 rationale이 true라 canAskAgain:true — 답한 것
    expect(notifDismissedUnanswered(fresh, { ...closed, canAskAgain: true }, ANDROID13)).toBe(false);
    expect(notifDismissedUnanswered(fresh, { status: 'granted', canAskAgain: true, granted: true }, ANDROID13)).toBe(false);
    // 이 설치에서 전에 물었다(두 번째 거절) — 답한 것
    expect(notifDismissedUnanswered({ ...fresh, askedHere: true }, closed, ANDROID13)).toBe(false);
    // 묻기 전부터 OS가 막혀 있었다(옛 앱에서 두 번 거절·되살아난 표시) — 지우면 매번 묻는다
    expect(notifDismissedUnanswered({ ...fresh, canAskAgain: false }, closed, ANDROID13)).toBe(false);
    // 표시를 못 읽었으면(null) 건드리지 않는다, 아이폰·안드 12 이하도 아니다
    expect(notifDismissedUnanswered({ ...fresh, askedHere: null }, closed, ANDROID13)).toBe(false);
    expect(notifDismissedUnanswered(fresh, closed, { platform: 'ios' })).toBe(false);
    expect(notifDismissedUnanswered(fresh, closed, ANDROID12)).toBe(false);
    expect(notifDismissedUnanswered(undefined, closed, ANDROID13)).toBe(false);
  });
  it('훅이 묻기 전 응답을 넘겨 받고, 답 없이 닫혔거나 요청이 실패하면 표시를 지운다', () => {
    const hook = read('../../hooks/useAppState.js');
    expect(hook).toContain('ask: (body, isCurrent, pre) => new Promise(');
    expect(hook).toContain('notifDismissedUnanswered(pre, post, { platform: Platform.OS, apiLevel: Platform.Version })');
    expect(hook).toContain('() => marked.then(() => clearAskedHereAsync()), // 요청이 실패');
  });
  it('훅과 온보딩이 같은 판단을 쓰고 안드로이드 API 수준을 넘긴다', () => {
    const hook = read('../../hooks/useAppState.js');
    expect(hook).toMatch(/shouldAskNotifPermission\(perm, \{ platform: Platform\.OS, apiLevel: Platform\.Version, askedHere: perm\.askedHere \}\)/);
    const app = read('../../../App.js');
    expect(app).toMatch(/notifPermView\(p, \{ platform: Platform\.OS, apiLevel: Platform\.Version, askedHere \}\)/);
  });
});

describe('createNotifAsker', () => {
  const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };
  const deferred = () => { let resolve; let reject; const p = new Promise((r, j) => { resolve = r; reject = j; }); return { p, resolve, reject }; };
  const make = (over = {}) => createNotifAsker({ getPerm: () => Promise.resolve({}), shouldAsk: () => true, ask: () => Promise.resolve(), ...over });

  it('ask에 묻기로 정한 그 권한 응답을 넘긴다', async () => {
    const perm = { status: 'denied', canAskAgain: true, askedHere: false };
    const ask = jest.fn(() => Promise.resolve());
    const asker = make({ getPerm: () => Promise.resolve(perm), ask });
    asker.askThen(() => {}, 'b');
    await flush();
    expect(ask).toHaveBeenCalledWith('b', expect.any(Function), perm);
  });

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

  it('묻다가 오류가 나도 시작은 하고 물은 것으로 친다', async () => {
    const a = jest.fn();
    const asker = make({ ask: () => Promise.reject(new Error('y')) });
    asker.askThen(a, 'b');
    await flush();
    expect(a).toHaveBeenCalledTimes(1);
    expect(asker.getState()).toBe('done');
  });

  it('권한 조회가 실패하면 시작은 하되, 다음 켜기에서 다시 묻는다', async () => {
    let fail = true;
    const ask = jest.fn(() => Promise.resolve());
    const asker = make({ ask, getPerm: () => (fail ? Promise.reject(new Error('x')) : Promise.resolve({})) });
    const a = jest.fn();
    asker.askThen(a, 'b');
    await flush();
    expect(a).toHaveBeenCalledTimes(1);
    expect(asker.getState()).toBe('idle');
    fail = false;
    const on = jest.fn();
    asker.setting(on, true, 'b');
    await flush();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(on).toHaveBeenCalledTimes(1);
  });

  it('설명 창 콜백이 안 와서 갇혀도, 오래 지나면 다음 시작을 받는다', async () => {
    let t = 1000;
    const asks = [];
    const asker = make({ now: () => t, ask: () => { const d = deferred(); asks.push(d); return d.p; } });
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
    asks[0].resolve(); // 옛 창의 답이 늦게 옴 — 무시
    await flush();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('늦게 온 옛 권한 조회는 옛 설명 창을 띄우지 않는다 (재검토 P2)', async () => {
    let t = 0;
    const perms = [];
    const ask = jest.fn(() => Promise.resolve());
    const asker = make({ now: () => t, ask, getPerm: () => { const d = deferred(); perms.push(d); return d.p; } });
    asker.askThen(jest.fn(), 'old');
    await flush();
    t += 30000;
    const second = jest.fn();
    asker.askThen(second, 'new');
    await flush();
    perms[0].resolve({}); // 옛 조회가 늦게 옴
    await flush();
    expect(ask).not.toHaveBeenCalled();
    perms[1].resolve({});
    await flush();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0][0]).toBe('new');
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('설명 창에 넘긴 isCurrent는 새 요청이 생기면 false가 된다 — 옛 창 버튼은 OS에 묻지 않는다', async () => {
    let t = 0;
    const seen = [];
    const asker = make({ now: () => t, ask: (body, isCurrent) => { seen.push(isCurrent); return new Promise(() => {}); } });
    asker.askThen(jest.fn(), 'b');
    await flush();
    expect(seen[0]()).toBe(true);
    t += 30000;
    asker.askThen(jest.fn(), 'b');
    await flush();
    expect(seen[0]()).toBe(false);
    expect(seen[1]()).toBe(true);
  });

  it('묻는 중에 들어온 설정 변경은 모았다가 답 뒤에 들어온 순서대로 한다', async () => {
    const answer = deferred();
    const asker = make({ ask: () => answer.p });
    const order = [];
    asker.setting(() => order.push('A 켜기'), true, 'b');
    asker.setting(() => order.push('B 켜기'), true, 'b');
    asker.setting(() => order.push('A 끄기'), false, 'b');
    await flush();
    expect(order).toEqual([]);
    answer.resolve();
    await flush();
    expect(order).toEqual(['A 켜기', 'B 켜기', 'A 끄기']);
    asker.setting(() => order.push('바로'), true, 'b');
    expect(order[3]).toBe('바로');
  });

  it('갇힌 요청을 시작이 바꿔도 첫 설정 변경이 사라지지 않는다 (재검토 P2 재현 A)', async () => {
    let t = 0;
    const asks = [];
    const asker = make({ now: () => t, ask: () => { const d = deferred(); asks.push(d); return d.p; } });
    const saved = [];
    asker.setting(() => saved.push('dailyReminder'), true, 'b'); // 첫 질문
    asker.setting(() => saved.push('planner'), true, 'b');       // 큐
    await flush();
    t += 21000;
    const start = jest.fn();
    asker.askThen(start, 'b'); // 갇힌 요청을 바꾼다
    await flush();
    asks[1].resolve();
    await flush();
    asks[0].resolve();
    await flush();
    expect(saved).toEqual(['dailyReminder', 'planner']);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('갇힌 뒤 끄기만 들어와도 순서가 뒤집히지 않는다 (재검토 P2 재현 B)', async () => {
    let t = 0;
    const asker = make({ now: () => t, ask: () => new Promise(() => {}) });
    const order = [];
    asker.setting(() => order.push('A 켜기'), true, 'b');
    asker.setting(() => order.push('B 켜기'), true, 'b');
    await flush();
    t += 21000;
    asker.setting(() => order.push('B 끄기'), false, 'b');
    expect(order).toEqual(['A 켜기', 'B 켜기', 'B 끄기']);
    expect(asker.getState()).toBe('idle'); // 묻지 못했으니 다음에 다시 묻는다
  });

  it('묻는 중이 아니면 설정 변경은 바로 한다', () => {
    const asker = make();
    const fn = jest.fn();
    asker.setting(fn, false, 'b');
    expect(fn).toHaveBeenCalledTimes(1);
    expect(asker.getState()).toBe('idle');
  });

  it('동작이나 큐 작업이 오류를 내도 두 번 실행하지 않고, 나머지 큐는 한다', async () => {
    const onError = jest.fn();
    const answer = deferred();
    const asker = make({ ask: () => answer.p, onError });
    const boom = jest.fn(() => { throw new Error('boom'); });
    const q1 = jest.fn(() => { throw new Error('q1'); });
    const q2 = jest.fn();
    asker.askThen(boom, 'b');
    asker.setting(q1, false, 'b');
    asker.setting(q2, false, 'b');
    answer.resolve();
    await flush();
    expect(boom).toHaveBeenCalledTimes(1);
    expect(q1).toHaveBeenCalledTimes(1);
    expect(q2).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it('큐를 비우는 중에 들어온 변경은 남은 큐 뒤에 한다', async () => {
    const answer = deferred();
    const asker = make({ ask: () => answer.p });
    const order = [];
    asker.askThen(() => order.push('start'), 'b');
    asker.setting(() => { order.push('q1'); asker.setting(() => order.push('nested'), false, 'b'); }, false, 'b');
    asker.setting(() => order.push('q2'), false, 'b');
    answer.resolve();
    await flush();
    expect(order).toEqual(['start', 'q1', 'q2', 'nested']);
  });

  // 2026-12-16 아스트라 재검토 2 P3
  it('답이 나온 요청의 동작 안에서 들어온 변경도 먼저 기다리던 변경 뒤에 한다', async () => {
    const asker = make({ shouldAsk: () => false });
    const saved = [];
    asker.askThen(() => { asker.setting(() => saved.push(false), false, 'b'); }, 'b');
    asker.setting(() => saved.push(true), true, 'b');
    await flush();
    expect(saved).toEqual([true, false]); // 나중에 든 끄기가 마지막
  });

  it('조회가 실패해 비우는 도중 들어온 켜기는 먼저 묻는다', async () => {
    let calls = 0;
    const getPerm = jest.fn(() => (++calls === 1 ? Promise.reject(new Error('x')) : Promise.resolve({})));
    const ask = jest.fn(() => Promise.resolve());
    const asker = make({ getPerm, ask });
    const order = [];
    asker.setting(() => { order.push('a'); asker.setting(() => order.push('on'), true, 'b'); }, true, 'b');
    await flush();
    expect(getPerm).toHaveBeenCalledTimes(2);
    expect(ask).toHaveBeenCalledTimes(1); // 둘째 조회가 성공해 물었다
    expect(order).toEqual(['a', 'on']);
    expect(asker.getState()).toBe('done');
  });

  it('조회가 거듭 실패해도 켜기는 한 번 더 묻고 나서 하고, 끝없이 다시 묻지 않는다', async () => {
    const getPerm = jest.fn(() => Promise.reject(new Error('x')));
    const asker = make({ getPerm });
    const order = [];
    asker.setting(() => { order.push('a'); asker.setting(() => order.push('on'), true, 'b'); }, true, 'b');
    await flush();
    expect(order).toEqual(['a', 'on']);
    expect(getPerm).toHaveBeenCalledTimes(2);
    expect(asker.getState()).toBe('idle');
  });

  it('비우는 도중 시작이 새로 묻기 시작하면 남은 변경은 그 답 뒤에 한다', async () => {
    const first = deferred();
    let n = 0;
    const getPerm = jest.fn(() => (++n === 1 ? Promise.reject(new Error('x')) : first.p));
    const asker = make({ getPerm, ask: () => Promise.resolve() });
    const order = [];
    asker.setting(() => { order.push('a'); asker.askThen(() => order.push('start'), 'b'); }, true, 'b');
    asker.setting(() => order.push('q'), false, 'b');
    await flush();
    expect(order).toEqual(['a']);
    first.resolve({});
    await flush();
    expect(order).toEqual(['a', 'start', 'q']);
  });

  it('묻지 않고 하기(run): 묻는 중이면 버리고, 갇힌 요청은 풀어 옛 창을 띄우지 않는다', async () => {
    let t = 0;
    const perm = deferred();
    const ask = jest.fn(() => Promise.resolve());
    const asker = make({ getPerm: () => perm.p, ask, now: () => t, staleMs: 1000 });
    const order = [];
    asker.setting(() => order.push('on'), true, 'b');
    expect(asker.run(() => order.push('busy'))).toBe(false);
    t = 5000; // 조회가 갇혔다
    expect(asker.run(() => order.push('start'))).toBe(true);
    expect(order).toEqual(['on', 'start']); // 모아 둔 켜기 먼저, 그다음 시작
    perm.resolve({});
    await flush();
    expect(ask).not.toHaveBeenCalled(); // 늦게 온 옛 조회는 창을 띄우지 않는다
    expect(asker.getState()).toBe('idle');
    const later = jest.fn();
    expect(asker.run(later)).toBe(true);
    expect(later).toHaveBeenCalledTimes(1);
  });
});

describe('훅 연결', () => {
  const hook = read('../../hooks/useAppState.js');
  it('이 설치에서 물었는지(백업되지 않는 표시)를 읽어 판단하고, OS에 묻기 직전에 표시를 남긴다', () => {
    expect(hook).toContain('Promise.all([Notifications.getPermissionsAsync(), askedHereAsync()])');
    expect(hook).toContain('askedHere: perm.askedHere');
    const mark = hook.indexOf('markAskedHereAsync();');
    expect(mark).toBeGreaterThan(-1);
    expect(mark).toBeLessThan(hook.indexOf('Notifications.requestPermissionsAsync({ ios: { allowAlert: true'));
    const app = read('../../../App.js');
    expect(app).toContain('notifPermView(p, { platform: Platform.OS, apiLevel: Platform.Version, askedHere })');
    const marker = read('../notifAskMarker.js');
    expect(marker).toContain('FileSystem.cacheDirectory'); // 자동 백업에서 빠지는 곳이어야 한다
  });
  it('전체 알림을 꺼 둔 사람에게는 시작 때 묻지 않는다', () => {
    const body = hook.slice(hook.indexOf('const askNotifThen = useCallback'), hook.indexOf('const requestModeSelect'));
    expect(body).toContain('settingsRef.current.notifEnabled === false) return asker.run(action);');
    expect(body.indexOf('notifEnabled === false')).toBeLessThan(body.indexOf('asker.askThen'));
  });
  it('설정 토글은 하나의 큐(setting)로 간다', () => {
    const body = hook.slice(hook.indexOf('const updateNotifSettings = useCallback'), hook.indexOf('const updateNotifSettings = useCallback') + 400);
    expect(body).toContain('notifAskerRef.current.setting(() => updateSettings(patch), turnsOnNotifSetting(patch)');
  });
  it('옛 설명 창의 버튼은 OS에 묻지 않는다', () => {
    expect(hook).toMatch(/if \(isCurrent && !isCurrent\(\)\) \{ resolve\(\); return; \}/);
  });
  it('전체 알림을 다시 켜면 진행 중 타이머의 알림을 다시 건다', () => {
    const body = hook.slice(hook.indexOf('const prevNotifEnabledRef'), hook.indexOf('const prevNotifEnabledRef') + 2600);
    expect(body).toContain('if (prev !== false) return;');
    expect(body).toContain('notifCancelRef.current.then(');
    expect(body).toContain('scheduleTimerNotif(t.id, t.label, getRealRemainingSec(t), undefined, undefined, stillWanted)');
  });
  it('시작 함수가 받아들였는지를 돌려주고, 즐겨찾기는 시작됐을 때만 화면을 넘긴다', () => {
    // 한 과목과 연속모드가 같은 길로 시작한다 — 알림을 묻는 것이 모드를 고르는 것보다 먼저다
    expect(hook).toContain('return beginStart(doStart, opts.firstStudy);');
    expect(hook).toContain('return beginStart(startAction, firstStudy);');
    expect(hook).toMatch(/const beginStart = \(start, firstStudy\) => !modeStarting\.current && askNotifThen\(\(\) => \{[\s\S]{0,400}askMode\(/);
    expect(hook.match(/askNotifThen\(/g)).toHaveLength(1);
    const fav = read('../../screens/focus/FavoritesCard.js');
    expect(fav).toContain('if (started) onStarted?.();');
    expect(fav).not.toMatch(/\}\s+onStarted\?\.\(\);/);
  });
});

describe('정확한 알람 — 직접 켜야 하는 폰에만 안내한다', () => {
  it('안드로이드 12만 해당한다 (13부터는 저절로 허용되고 스위치가 잠겨 있다)', () => {
    for (const apiLevel of [31, 32]) expect(exactAlarmSwitchable({ platform: 'android', apiLevel })).toBe(true);
    for (const apiLevel of [24, 30, 33, 34, 35, 36]) expect(exactAlarmSwitchable({ platform: 'android', apiLevel })).toBe(false);
    expect(exactAlarmSwitchable({ platform: 'ios', apiLevel: '18.1' })).toBe(false);
    expect(exactAlarmSwitchable()).toBe(false);
  });
  // 새로 깐 사람이 온보딩을 마친 첫 화면에서, 켤 것도 없는 창이 저절로 떠 화면을 덮으면 안 된다 (2026-12-27)
  it('시작하고 저절로 뜨는 창은 없고, 설정 탭의 줄로만 켠다', () => {
    const hook = read('../../hooks/useAppState.js'); const app = read('../../../App.js'); const settings = read('../../screens/SettingsScreen.js');
    for (const src of [hook, app]) { expect(src).not.toMatch(/show\w*ExactAlarm\w*Modal|openExactAlarmSettings/i); expect(src).not.toContain('exactAlarmGuideShown'); }
    const row = settings.slice(0, settings.indexOf('label="정확한 알람 권한"'));
    expect(row.slice(row.lastIndexOf('&& (') - 90)).toContain('exactAlarmSwitchable({ platform: Platform.OS, apiLevel: Platform.Version }) && (');
    expect(settings).toContain('onPress={openExactAlarmSettings}');
  });
  // App.js의 창(Modal)은 사용자가 무언가를 한 뒤에만 뜬다 — 앱 상태가 저절로 여는 창(visible={!!app.…})을 다시 넣지 말 것
  it('App.js에는 앱 상태로 저절로 여는 창(Modal)이 없다', () => {
    const app = read('../../../App.js');
    expect(app).not.toMatch(/<Modal[^>]*visible=\{[^}]*app\./);
    // 조건으로 그려 놓고 늘 보이는 창은 하나 — 위젯 안내. 전부터 쓰던 사람에게만 뜬다(온보딩을 마치는 순간 「봤음」으로 적는다)
    expect(app.match(/<Modal visible /g)).toHaveLength(1);
    const done = app.slice(app.indexOf('onboardingDone: true,') - 400, app.indexOf('onboardingDone: true,') + 300);
    expect(done).toMatch(/\bwidgetGuideSeen: true,/); expect(done).toMatch(/\biosWidgetGuideSeen: true,/);
  });
  // 이 권한을 빼면 13 이상에서도 다시 사용자가 켜야 한다 — 그때는 위 판단부터 고칠 것
  it('저절로 허용되는 권한(USE_EXACT_ALARM)이 앱에 들어 있다', () => {
    expect(read('../../../app.config.js')).toContain("'android.permission.USE_EXACT_ALARM'");
  });
});

describe('「알림이 안 울려요?」 — 이 폰에 맞는 줄만', () => {
  const fs = require('fs'), path = require('path');
  const dir = path.join(__dirname, '../../i18n/locales');
  const settings = read('../../screens/SettingsScreen.js');
  const ko = /withPhoneName\('(타이머 완료 알림이 오지 않는다면[^']*)'\)/.exec(settings)[1].replace(/\\n/g, '\n');
  const all = [['ko', ko], ...fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => [f, JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))[ko]])];
  it.each(all)('%s — 아이폰에는 안드로이드 메뉴가, 안드로이드에는 아이폰 메뉴가 없다', (_, text) => {
    expect(text.split('\n')).toHaveLength(14);
    const ios = notifGuideFor('ios', text), android = notifGuideFor('android', text);
    expect(ios).not.toMatch(/android|xiaomi|huawei|小米|华为|華為|①|②|③/i);
    expect(ios).toMatch(/iPhone/);
    expect(ios.split('\n')).toHaveLength(3);
    expect(android).toMatch(/Android 12/); expect(android).toMatch(/xiaomi|小米/i); expect(android).not.toMatch(/iPhone/);
  });
  it('설정 화면이 이 함수를 거친다', () => { expect(settings).toContain("{notifGuideFor(Platform.OS, withPhoneName('타이머 완료 알림이 오지 않는다면"); });
});
