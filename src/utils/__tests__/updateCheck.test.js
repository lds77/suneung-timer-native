// 켤 때의 업데이트 확인은 한국어 화면에서만 (2026-12-26) — 해외 화면은 스스로 밖으로 보내는 것이 없어야 한다
const mockUpdates = { isEnabled: true, checkForUpdateAsync: jest.fn(), fetchUpdateAsync: jest.fn() };
jest.mock('expo-updates', () => mockUpdates);
const { setLanguage } = require('../../i18n/runtime');
const { checkForUpdate } = require('../updateCheck');

beforeEach(() => {
  setLanguage('ko');
  mockUpdates.isEnabled = true;
  mockUpdates.checkForUpdateAsync.mockReset().mockResolvedValue({ isAvailable: true });
  mockUpdates.fetchUpdateAsync.mockReset().mockResolvedValue({ isNew: true });
});
afterAll(() => setLanguage('ko'));

test('한국어면 묻고, 있으면 받아 둔다', async () => {
  await expect(checkForUpdate()).resolves.toBe(true);
  expect(mockUpdates.fetchUpdateAsync).toHaveBeenCalledTimes(1);
});

test.each(['en', 'ja', 'de', 'tr', 'ru'])('★%s 화면에서는 아무 데도 묻지 않는다', async (id) => {
  setLanguage(id, {});
  await expect(checkForUpdate()).resolves.toBe(false);
  expect(mockUpdates.checkForUpdateAsync).not.toHaveBeenCalled();
});

test('새것이 없으면 받지 않는다', async () => {
  mockUpdates.checkForUpdateAsync.mockResolvedValue({ isAvailable: false });
  await expect(checkForUpdate()).resolves.toBe(false);
  expect(mockUpdates.fetchUpdateAsync).not.toHaveBeenCalled();
});

test('업데이트를 거둬들인 때(처음 판으로 되돌리기)도 받는다', async () => {
  mockUpdates.checkForUpdateAsync.mockResolvedValue({ isAvailable: false, isRollBackToEmbedded: true });
  await expect(checkForUpdate()).resolves.toBe(true);
});

test('인터넷이 없어도 조용히 넘어간다', async () => {
  mockUpdates.checkForUpdateAsync.mockRejectedValue(new Error('offline'));
  await expect(checkForUpdate()).resolves.toBe(false);
});

test('업데이트가 꺼진 판(개발용)에서는 부르지 않는다', async () => {
  mockUpdates.isEnabled = false;
  await expect(checkForUpdate()).resolves.toBe(false);
  expect(mockUpdates.checkForUpdateAsync).not.toHaveBeenCalled();
});

describe('켜는 순서', () => {
  const start = async (waiting) => {
    const log = [];
    jest.resetModules();
    jest.doMock('expo', () => ({ registerRootComponent: () => log.push('등록') }));
    jest.doMock('react-native-android-widget', () => ({ registerWidgetTaskHandler: () => {} }));
    jest.doMock('../../i18n/boot', () => ({ chooseLanguage: () => waiting }));
    jest.doMock('../updateCheck', () => ({ checkForUpdate: () => log.push('확인') }));
    jest.doMock('../../../App', () => { log.push('앱'); return { default: () => null }; });
    jest.doMock('../../widgets/widgetTaskHandler', () => ({ widgetTaskHandler: () => {} }));
    require('../../../index');
    return log;
  };

  test('★말이 이미 정해진 폰: 한 번만, App을 읽기 전에 묻는다', async () => {
    const log = await start(null);
    expect(log).toEqual(['확인', '앱', '등록']);
  });

  test('★처음 켜는 다른 말의 폰: 말이 정해지기 전에는 묻지 않는다', async () => {
    let done; const waiting = new Promise((ok) => { done = ok; });
    const log = await start(waiting);
    expect(log).toEqual(['등록']);
    done(); await waiting; await Promise.resolve();
    expect(log).toEqual(['등록', '확인']);
  });
});

test('★네이티브의 자동 확인은 꺼 두고, 안 쓰는 권한 둘은 막는다', () => {
  const config = require('../../../app.config.js');
  const expo = typeof config === 'function' ? config({ config: {} }) : config;
  const c = expo.expo || expo;
  expect(c.updates.checkAutomatically).toBe('ON_ERROR_RECOVERY');
  expect(c.android.blockedPermissions).toEqual(expect.arrayContaining(['android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.WRITE_SETTINGS']));
});
