// 알림을 누른 뒤와, 바로 띄우는 알림의 채널 — 실제 AppProvider의 코드를 꺼내 폰의 대역(expo-notifications 56이 하는 대로)에 물린다 (2026-12-31)
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');

const source = fs.readFileSync(path.join(__dirname, '../../hooks/useAppState.js'), 'utf8');
const provider = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] })
  .program.body.find(n => n.declaration?.id?.name === 'AppProvider').declaration.body.body;
const code = n => source.slice(n.start, n.end);
const declared = name => provider.flatMap(n => n.declarations || []).find(d => d.id.name === name).init;
const effects = word => provider.map(n => n.expression)
  .filter(e => e?.callee?.name === 'useEffect' && code(e).includes(word));

// 폰: 누른 알림을 자바스크립트가 듣고 있으면 보내고, 듣는 곳이 없으면 그냥 지나간다. 마지막 것 하나는 들고 있다(NotificationsEmitter.kt)
function phone() {
  let last = null;
  const listeners = new Set();
  return {
    tap(type, date) { last = { notification: { request: { content: { data: type ? { type, date } : null } } } }; listeners.forEach(fn => fn(last)); },
    api: {
      addNotificationResponseReceivedListener: (fn) => { listeners.add(fn); return { remove: () => listeners.delete(fn) }; },
      getLastNotificationResponse: () => last,
      clearLastNotificationResponse: () => { last = null; },
    },
  };
}
// 화면 하나: 듣는 effect를 걸고, 기록을 다 읽으면(ready) 켠 뒤에 보는 effect를 돌린다
function open(p, timers = []) {
  const seen = [];
  const scope = {
    Notifications: p.api, settingsRef: { current: { mainCharacter: 'taco' } }, timersRef: { current: timers },
    setPendingReport: report => seen.push(report), showToastCustom: (_, char) => seen.push(char), loading: true,
  };
  const evaluate = node => new Function('s', `with (s) { return (${code(node)}); }`)(scope);
  scope.openReport = evaluate(declared('openReport').arguments[0]);
  const [listen] = effects('addNotificationResponseReceivedListener');
  const [look] = effects('getLastNotificationResponse');
  const off = evaluate(listen.arguments[0])();
  const run = () => evaluate(look.arguments[0])();
  run(); // 처음 그릴 때 — 아직 읽는 중이다
  expect(code(look.arguments[1])).toBe('[loading]');
  return { seen, ready() { scope.loading = false; run(); }, close: off };
}

describe('리포트 알림을 누르면', () => {
  test('앱이 켜져 있을 때 — 그 리포트를 한 번 연다', () => {
    const p = phone(), a = open(p);
    a.ready(); p.tap('weeklyReport', '2026-12-20');
    expect(a.seen).toEqual([{ tab: 'weekly', date: '2026-12-20' }]);
  });
  test('공부하는 중이면 화면은 그대로 두고 글로 알린다', () => {
    const p = phone(), a = open(p, [{ status: 'running' }]);
    a.ready(); p.tap('weeklyReport');
    expect(a.seen).toEqual([{ tab: 'weekly' }, 'taco']);
  });
  test('앱이 꺼져 있을 때 — 기록을 다 읽은 뒤에 연다', () => {
    const p = phone();
    p.tap('monthlyReport', '2026-12-01');
    const a = open(p);
    expect(a.seen).toEqual([]);
    a.ready();
    expect(a.seen).toEqual([{ tab: 'monthly', date: '2026-12-01' }]);
  });
  test('켜지는 사이에 눌러도 두 번 열지 않는다', () => {
    const p = phone(), a = open(p);
    p.tap('weeklyReport'); a.ready();
    expect(a.seen).toEqual([{ tab: 'weekly' }]);
  });
  test('화면이 새로 만들어져도 지난 리포트는 다시 안 연다 — 다른 알림을 눌렀을 때도', () => {
    const p = phone(), a = open(p);
    a.ready(); p.tap('weeklyReport'); a.close();
    const b = open(p); b.ready();
    expect(b.seen).toEqual([]);
    p.tap(null); expect(b.seen).toEqual([]);
  });
});

// 통계 탭으로 옮기는 것 — App.js의 Root에 있는 effect를 꺼내 돌린다
describe('통계 탭으로 바로 간다', () => {
  const appSource = fs.readFileSync(path.join(__dirname, '../../../App.js'), 'utf8');
  const root = parser.parse(appSource, { sourceType: 'module', plugins: ['jsx'] }).program.body.find(n => n.id?.name === 'Root').body.body;
  const effect = root.map(n => n.expression).find(e => e?.callee?.name === 'useEffect' && appSource.slice(e.start, e.end).includes('pendingReport'));
  const at = n => appSource.slice(n.start, n.end);
  const run = ({ ready = true, linksReady = true, report = { tab: 'weekly' }, timers = [] } = {}) => {
    const went = [], nav = { ready };
    const scope = { linksReady, app: { pendingReport: report, timers }, navigationRef: { isReady: () => nav.ready, navigate: to => went.push(to) } };
    const cleanup = new Function('s', `with (s) { return (${at(effect.arguments[0])}); }`)(scope)();
    return { went, nav, cleanup };
  };
  beforeEach(() => jest.useFakeTimers()); afterEach(() => jest.useRealTimers());
  test('켜져 있으면 바로, 켜지는 중이면 화면이 준비된 뒤에', () => {
    expect(at(effect.arguments[1])).toBe('[linksReady, app.pendingReport]');
    expect(run().went).toEqual(['Stats']);
    const slow = run({ ready: false });
    expect(slow.went).toEqual([]); expect(slow.cleanup).toBeUndefined(); // 정리로 취소되면 안 된다
    slow.nav.ready = true; jest.advanceTimersByTime(400);
    expect(slow.went).toEqual(['Stats']);
  });
  test('공부하는 중 · 첫 안내를 마치기 전 · 누른 리포트가 없을 때는 옮기지 않는다', () => {
    expect(run({ timers: [{ status: 'running' }] }).went).toEqual([]);
    expect(run({ timers: [{ status: 'paused' }] }).went).toEqual(['Stats']);
    expect(run({ linksReady: false }).went).toEqual([]);
    expect(run({ report: null }).went).toEqual([]);
  });
});

// ★리포트는 말일 밤 11시에 오고, 다음 날 아침에 누르는 사람이 많다★ — 그때의 「이번 달」은 막 시작한 빈 달이다
describe('다음 날 눌러도 그 리포트의 주와 달이 열린다', () => {
  const { reportOffset } = require('../../screens/stats/helpers');
  const { toDateStr } = require('../format');
  const { dayOfWeekIndex } = require('../week');
  afterEach(() => jest.useRealTimers());
  const scheduled = async (name, now) => {
    jest.useFakeTimers({ now });
    const calls = [];
    const scope = {
      Platform: { OS: 'android' }, settingsRef: { current: { notifEnabled: true, weeklyReportEnabled: true, monthlyReportEnabled: true } },
      sessionsRef: { current: [{ date: toDateStr(now), durationSec: 3600 }] }, toDateStr, dayOfWeekIndex,
      Notifications: { SchedulableTriggerInputTypes: { DATE: 'date' }, cancelScheduledNotificationAsync: async () => {}, scheduleNotificationAsync: async (r) => { calls.push(r); } },
    };
    await new Function('s', `with (s) { return (${code(declared(name).arguments[0])}); }`)(scope)();
    return calls[0];
  };
  test('예약할 때 그 주·달의 첫날을 함께 적는다', async () => {
    const at = new Date(2026, 11, 30, 21); // 수요일
    const week = await scheduled('scheduleWeeklyReport', at);
    expect(week.content.data).toEqual({ type: 'weeklyReport', date: '2026-12-27' });
    expect(week.trigger.date).toEqual(new Date(2027, 0, 2, 23));
    const month = await scheduled('scheduleMonthlyReport', at);
    expect(month.content.data).toEqual({ type: 'monthlyReport', date: '2026-12-01' });
    expect(month.trigger.date).toEqual(new Date(2026, 11, 31, 23));
  });
  test('그날 밤에 누르면 이번 것, 다음 날부터는 지난 것', () => {
    expect(reportOffset('monthly', '2026-12-01', new Date(2026, 11, 31, 23, 1))).toBe(0);
    expect(reportOffset('monthly', '2026-12-01', new Date(2027, 0, 1, 7))).toBe(-1);
    expect(reportOffset('monthly', '2026-12-01', new Date(2027, 1, 3))).toBe(-2);
    expect(reportOffset('weekly', '2026-12-27', new Date(2027, 0, 2, 23, 1))).toBe(0);
    expect(reportOffset('weekly', '2026-12-27', new Date(2027, 0, 3, 0, 5))).toBe(-1);
    expect(reportOffset('weekly', '2026-12-27', new Date(2027, 0, 9, 23))).toBe(-1);
    expect(reportOffset('weekly', '2026-12-27', new Date(2027, 0, 10))).toBe(-2);
  });
  test('날짜가 없거나(전 판이 예약한 것) 앞날이면 지금 것', () => {
    expect(reportOffset('weekly', undefined)).toBe(0);
    expect(reportOffset('monthly', undefined)).toBe(0);
    expect(reportOffset('monthly', '2027-02-01', new Date(2027, 0, 1))).toBe(0);
    expect(reportOffset('weekly', '2027-01-17', new Date(2027, 0, 1))).toBe(0);
  });
  test('통계 화면이 그 주·달로 옮기고 누른 것을 비운다', () => {
    const stats = fs.readFileSync(path.join(__dirname, '../../screens/StatsScreen.js'), 'utf8');
    const body = parser.parse(stats, { sourceType: 'module', plugins: ['jsx'] }).program.body.map(n => n.declaration || n).find(n => n.id?.name === 'StatsScreen').body.body;
    const effect = body.map(n => n.expression).find(e => e?.callee?.name === 'useEffect' && stats.slice(e.start, e.end).includes('pendingReport'));
    const run = (report) => {
      const did = [];
      const scope = { app: { pendingReport: report, clearPendingReport: () => did.push('비움') }, reportOffset: (tab, date) => `${tab} ${date}`, setTab: v => did.push(v), setMonthOffset: v => did.push(['달', v]), setWeekOffset: v => did.push(['주', v]) };
      new Function('s', `with (s) { return (${stats.slice(effect.arguments[0].start, effect.arguments[0].end)}); }`)(scope)();
      return did;
    };
    expect(run({ tab: 'monthly', date: '2026-12-01' })).toEqual(['monthly', ['달', 'monthly 2026-12-01'], '비움']);
    expect(run({ tab: 'weekly', date: '2026-12-27' })).toEqual(['weekly', ['주', 'weekly 2026-12-27'], '비움']);
    expect(run(null)).toEqual([]);
  });
});

// ★밤 11시에 공부하고 있던 사람도 리포트를 받는다★ — 앱을 보고 있을 때 온 알림을 어떻게 할지는 setNotificationHandler가 정한다
describe('앱을 보고 있을 때 온 알림', () => {
  const call = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] }).program.body.map(n => n.expression)
    .find(e => e?.callee && code(e.callee) === 'Notifications.setNotificationHandler');
  const { handleNotification } = new Function(`return (${code(call.arguments[0])});`)();
  const how = type => handleNotification({ request: { content: { data: type ? { type } : null } } });
  test('리포트는 방해하지 않게 알림창에만, 소리 없이', async () => {
    for (const type of ['weeklyReport', 'monthlyReport']) {
      const b = await how(type);
      expect(b.shouldShowList).toBe(true); // 버리지 않는다
      expect([b.shouldShowBanner, b.shouldShowAlert, b.shouldPlaySound].some(Boolean)).toBe(false);
    }
  });
  test('타이머 완료 같은 나머지는 보이고 소리도 난다', async () => {
    expect(await how(null)).toMatchObject({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true });
  });
});

describe('바로 띄우는 알림의 채널', () => {
  const asked = async (name, os, ...args) => {
    const calls = [];
    const scope = {
      Platform: { OS: os }, settingsRef: { current: { notifEnabled: true } }, awayStickyCancelGen: { current: 0 },
      Notifications: { SchedulableTriggerInputTypes: { DATE: 'date' }, scheduleNotificationAsync: async (r) => { calls.push(r); return r.identifier; }, dismissNotificationAsync: async () => {} },
    };
    await new Function('s', `with (s) { return (${code(declared(name))}); }`)(scope)(...args);
    return calls.map(r => r.trigger);
  };
  // ★안드로이드는 trigger의 채널만 본다★ — null이면 「기타」 채널로 나간다(BaseNotificationBuilder.channelId)
  test('안드로이드: 완료 알림은 「타이머 알림」, 이탈 중 표시는 소리 없는 「집중 상태」', async () => {
    expect(await asked('fireNotif', 'android', '완료!', '수고했어!', 'complete-1')).toEqual([{ channelId: 'timer-complete' }]);
    expect(await asked('presentAwaySticky', 'android')).toEqual([{ channelId: 'focus-status' }]);
    expect(await asked('presentAwaySticky', 'android', 12)).toEqual([expect.objectContaining({ type: 'date', channelId: 'focus-status' })]);
  });
  test('아이폰: 채널이 없다', async () => {
    expect(await asked('fireNotif', 'ios', '완료!', '수고했어!')).toEqual([null]);
    expect(await asked('presentAwaySticky', 'ios')).toEqual([]);
  });
});
