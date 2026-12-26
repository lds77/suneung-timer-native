// 다른 언어에서는 어떤 함수를 불러도 서버(Firebase)에 붙지 않는다 (2026-12-26, 독립 검토 지적).
// 전에는 부르는 화면이 막아 줄 뿐이고, 방을 지켜보는 함수 일곱은 스스로 막지 않았다. 다음에 누가 다른 화면에서 부르면 새는 자리였다.
const mockCalls = [];
jest.mock('../durableAuthStorage', () => ({ durableAuthStorage: {} }));
jest.mock('firebase/app', () => ({ getApps: () => [], getApp: () => ({}), initializeApp: () => { mockCalls.push('앱 열기'); return {}; } }));
jest.mock('firebase/auth', () => ({ initializeAuth: () => ({}), getAuth: () => ({}), getReactNativePersistence: () => ({}), signInAnonymously: async () => ({ user: { uid: 'kid' } }), onAuthStateChanged: () => () => {} }));
jest.mock('firebase/database', () => ({
  getDatabase: () => { mockCalls.push('서버 붙기'); return {}; }, ref: (_db, p) => p, onValue: (p) => { mockCalls.push('지켜보기 ' + p); return () => {}; }, get: async (p) => { mockCalls.push('읽기 ' + p); return { exists: () => false, val: () => null }; },
  set: async () => {}, update: async () => {}, remove: async () => {}, runTransaction: async () => {}, push: () => ({ key: 'k' }), serverTimestamp: () => 0, onDisconnect: () => ({ remove: async () => {}, set: async () => {}, update: async () => {}, cancel: async () => {} }),
}));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { extra: { firebase: { databaseURL: 'https://test.invalid' } } } } }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));

const { setLanguage } = require('../../i18n/runtime');
const room = require('../studyRoom');
const WATCH = ['subscribeRoom', 'subscribeMyCheers', 'subscribeFocusSession', 'subscribeRoomStatus', 'subscribeRoomLayout', 'subscribeRoomConnection', 'readRoomStatus'];

beforeEach(() => { mockCalls.length = 0; });
afterEach(() => setLanguage('ko'));

test('이름이 바뀌어 헛도는 시험이 아니다', () => { for (const n of WATCH) expect(typeof room[n]).toBe('function'); });

test('★다른 언어: 방 번호가 남아 있어도 서버에 붙지 않는다', async () => {
  setLanguage('en', { dict: {} });
  for (const n of WATCH) await Promise.resolve(room[n]('room1', () => {})).catch(() => {});
  expect(mockCalls).toEqual([]);
});

test('한국어: 지금까지처럼 붙는다', async () => {
  await Promise.resolve(room.subscribeRoom('room1', () => {})).catch(() => {});
  expect(mockCalls).toContain('서버 붙기');
});
