// 한국어가 아닌 화면에서만 드러나는 셈과 흐름 (2026-12-26, 해외 화면 논리 검토)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const loadInLanguage = require('./loadInLanguage');

const ROOT = path.resolve(__dirname, '../../..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const LANGS = ['ko', 'en', 'de', 'ja', 'th', 'ru'];

describe('취침은 끝나도 알리지 않는다 — 어느 언어에서나', () => {
  const week = '2026-12-27';
  const now = new Date(2026, 11, 28, 6).getTime();
  const plan = (sleep) => {
    const ws = { enabled: true };
    ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].forEach((d) => { ws[d] = { fixed: [sleep], plans: [{ id: 'p1', label: 'Math', targetMin: 60 }] }; });
    return ws;
  };
  test.each(LANGS)('%s — 기본 시간표의 이름으로 새로 넣은 취침', (lang) => {
    const { load, I } = loadInLanguage(lang, { 'react-native': { Platform: { OS: 'android' } } });
    const name = lang === 'ko' ? '취침' : I.t('취침');
    if (lang !== 'ko') expect(name).not.toBe('취침'); // 번역을 거친 이름으로 보는 것이 맞는지
    const block = { id: 'b', blockType: 'fixed', label: name, start: '23:30', end: '09:00', onlyWeek: week };
    expect(load('src/utils/plannerNotif.js').buildPlannerNotifSpecs({ weeklySchedule: plan(block), sessions: [], now })).toEqual([]);
  });
  test('언어를 바꾼 뒤 — 옛 언어의 이름이라도 종류가 남아 있으면 안 울린다', () => {
    const { load } = loadInLanguage('de', { 'react-native': { Platform: { OS: 'android' } } });
    const block = { id: 'b', blockType: 'fixed', type: 'sleep', label: 'Sleep', start: '23:30', end: '09:00', onlyWeek: week };
    expect(load('src/utils/plannerNotif.js').buildPlannerNotifSpecs({ weeklySchedule: plan(block), sessions: [], now })).toEqual([]);
  });
  test('「이번 주만」 고친 칸은 원래 칸의 종류를 물려받는다', () => {
    const src = read('src/screens/PlannerScreen.js');
    const from = src.indexOf('const handleSaveThisWeek = useCallback(') + 'const handleSaveThisWeek = useCallback('.length;
    const body = src.slice(from, src.indexOf('}, [updateDayData]);', from) + 1);
    let day = { fixed: [{ id: 'f1', type: 'sleep', label: 'Sleep', start: '23:00', end: '07:00' }, { id: 'f2', type: 'meal', label: 'Lunch', start: '12:00', end: '13:00' }], plans: [{ id: 'p1', label: 'Math', targetMin: 60 }] };
    const save = new Function('updateDayData', 'parseTimeToMin', 'generateId', 'setModal', `return ${body}`)((_, f) => { day = f(day); }, (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; }, () => 'new', () => {});
    save('mon', 'f1', { id: 'f1', blockType: 'fixed', label: 'Sleep', start: '23:30', end: '09:00' }, week);
    expect(day.fixed[2]).toMatchObject({ id: 'new', type: 'sleep', onlyWeek: week, start: '23:30' });
    expect(day.fixed[0].skipWeeks).toEqual([week]);
    save('mon', 'p1', { id: 'p1', blockType: 'plan', label: 'Math', targetMin: 30 }, week);
    expect(day.plans[1]).toMatchObject({ id: 'new', onlyWeek: week, targetMin: 30 });
    expect('type' in day.plans[1]).toBe(false);
  });
});

test('주간 목표 — 소수점이 쉼표인 숫자판으로 적어도 같은 시간이다', () => {
  const { parseHours } = require('../../utils/format');
  expect(['1,5', '1.5', '0,5', '10', '7'].map(parseHours)).toEqual([1.5, 1.5, 0.5, 10, 7]);
  expect([parseHours(''), parseHours(null), parseHours('-')].every(Number.isNaN)).toBe(true);
  expect(read('src/screens/SubjectsScreen.js')).toMatch(/const h = parseHours\(goalInput\);/);
});

describe('스터디룸을 켜 둔 채 다른 언어로 바꾼 사람', () => {
  const room = (lang) => {
    const log = [];
    const snap = v => ({ exists: () => v != null, val: () => v ?? null });
    const server = { 'users/U1/roomId': 'ABCDEF', 'rooms/ABCDEF': { name: '친구 방', members: { U2: { nickname: '친구' } } }, 'users/U1': { nickname: 'me', character: 'toru', roomId: 'ABCDEF' } };
    const { load } = loadInLanguage(lang, {
      'expo-constants': { __esModule: true, default: { expoConfig: { extra: { firebase: { databaseURL: 'https://x' } } } } },
      '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } },
      'src/utils/durableAuthStorage.js': { durableAuthStorage: {} },
      'firebase/app': { initializeApp: () => { log.push('연결'); return {}; }, getApps: () => [], getApp: () => ({}) },
      'firebase/auth': {
        initializeAuth: () => ({ currentUser: null, onAuthStateChanged(cb) { setTimeout(() => cb({ uid: 'U1' }), 0); return () => {}; } }), getAuth: () => ({}), getReactNativePersistence: () => ({}),
        signInAnonymously: async (a) => { log.push('로그인'); a.currentUser = { uid: 'U1' }; return { user: { uid: 'U1' } }; },
      },
      'firebase/database': {
        getDatabase: () => ({}), ref: (db, p) => p || '/', serverTimestamp: () => 'ts', push: () => ({ key: 'k' }),
        get: async (p) => { log.push(`읽기 ${p}`); return snap(server[p]); }, set: async (p) => { log.push(`쓰기 ${p}`); }, update: async (p) => { log.push(`쓰기 ${p}`); }, remove: async (p) => { log.push(`지우기 ${p}`); },
        runTransaction: async (p, f) => { log.push(`쓰기 ${p}`); return { committed: true, snapshot: snap(f(server[p] ?? null)) }; },
        onValue: (p) => { log.push(`구독 ${p}`); return () => {}; }, onDisconnect: () => ({ update: async () => {}, cancel: async () => {}, set: async () => {} }),
      },
    });
    return { R: load('src/utils/studyRoom.js'), log };
  };
  test('한국어 — 이 폰에 저장된 계정으로 명단을 맞춘다(새로 만들지 않는다)', async () => {
    const { R, log } = room('ko');
    await R.reconcileMembership();
    expect(log).toEqual(expect.arrayContaining(['연결', '읽기 users/U1/roomId']));
    expect(log).not.toContain('로그인');
  });
  test('영어 — 서버로 아무것도 나가지 않는다', async () => {
    const { R, log } = room('en');
    await R.reconcileMembership();
    expect([await R.ensureSignedIn(), log]).toEqual([null, []]);
  });
  test('방 구독·배너·초대 링크도 쓸 수 있을 때만', () => {
    const state = read('src/hooks/useAppState.js');
    expect(state).not.toMatch(/if \(loading \|\| !settings\.studyRoomEnabled\)/);
    expect(state.match(/if \(loading \|\| !settings\.studyRoomEnabled \|\| !isStudyRoomAvailable\(\)\)/g)).toHaveLength(2);
    [read('App.js'), read('src/screens/FocusScreen.js')].forEach((s) => {
      expect(s).not.toMatch(/(?<!isStudyRoomAvailable\(\) && )app\.settings\.studyRoomEnabled && app\.myStudyRoom/);
    });
    expect(read('App.js')).toMatch(/go = isStudyRoomAvailable\(\) \? \(\) => \{[^}]*setPendingStudyRoomCode[^}]*\} : \(\) => \{[^}]*Alert\.alert\(/);
  });
});

test('나만의 챌린지 문구 — 문장부호만 적어도 똑같이 치면 풀린다', () => {
  const { sameText } = require('../runtime');
  const expr = read('src/screens/focus/ChallengeModal.js').match(/const challengeMatch = (.+);/)[1];
  const match = (ko, input, target) => new Function('I', 'sameText', 'challengeInput', 'challengeTarget', `return ${expr}`)({ ko }, sameText, input, target);
  expect([match(false, '!!!', '!!!'), match(false, 'back to work', 'Back to work!'), match(false, 'no', '!!!'), match(false, '', '!!!')]).toEqual([true, true, false, false]);
  expect([match(true, '집중 ', '집중'), match(true, '집중!', '집중')]).toEqual([true, false]);
});

// 시간대는 프로세스마다 하나다 — 시간대마다 새 프로세스로 돌린다
describe('서머타임이 있는 나라의 셈', () => {
  const script = `
    const { load } = require(${JSON.stringify(path.join(__dirname, 'loadInLanguage.js'))})('en', { 'react-native': { Platform: { OS: 'android' } } });
    const H = load('src/screens/stats/helpers.js'), M = load('src/utils/manualSession.js');
    const p = n => String(n).padStart(2, '0'), ds = d => d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    const bad = { grid: 0, hour: [], manual: [] };
    for (let i = 0; i < 365; i++) {
      for (let m = 30; m < 300; m += 60) { const now = new Date(2026, 0, 1 + i, 0, m), days = H.buildHeatmapWeeks([], 4, now).flat(); if (days.some(x => x.isFuture !== (x.date > ds(now)))) bad.grid++; }
      const at = new Date(2026, 0, 1 + i, 10), got = H.buildHourlyDetail([{ startedAt: at.getTime(), durationSec: 3600, label: 'x' }], []).filter(x => x.sec > 0).map(x => x.hour + ':' + x.sec).join();
      if (got !== '10:3600') bad.hour.push(ds(at));
      const r = M.validateManualEntry({ date: ds(at), start: '10:00', end: '11:00', now: new Date(2027, 5, 1).getTime() });
      if (!r.ok || r.startedAt !== at.getTime()) bad.manual.push(ds(at));
    }
    console.log(JSON.stringify(bad));`;
  test.each(['Asia/Seoul', 'America/New_York', 'Europe/Berlin', 'America/Santiago', 'Africa/Cairo'])('%s — 1년 내내 오늘 칸·시간대 칸·직접 입력이 맞다', (TZ) => {
    const out = execFileSync(process.execPath, ['-e', script], { cwd: ROOT, env: { ...process.env, TZ, NODE_ENV: 'test' }, encoding: 'utf8' });
    expect(JSON.parse(out)).toEqual({ grid: 0, hour: [], manual: [] });
  }, 60000);
});
