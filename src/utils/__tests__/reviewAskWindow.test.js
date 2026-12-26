// ── 어느 창으로 묻나 ──
// 심사 지침 5.6.1: 아이폰에서는 애플이 주는 창만 쓰고, 앱이 만든 별점 창을 띄우지 않는다
const load = (os, native) => {
  const alert = jest.fn(), openURL = jest.fn(() => Promise.resolve());
  jest.resetModules();
  jest.doMock('react-native', () => ({ Platform: { OS: os }, Linking: { openURL }, Alert: { alert } }));
  jest.doMock('../../../modules/ask-review', () => { if (!native) throw new Error('이 빌드에는 없다'); return { __esModule: true, default: native }; });
  return { mod: require('../reviewAsk'), alert, openURL };
};

describe('maybeAskReview — 폰마다 다른 창', () => {
  test('아이폰: 애플의 창을 부르고 안내창은 띄우지 않는다. 부른 것을 한 번으로 센다', () => {
    const ask = jest.fn(() => Promise.resolve(true)), save = jest.fn(), { mod, alert, openURL } = load('ios', { ask });
    mod.maybeAskReview(mod.REVIEW_MIN_SESSIONS, { reviewAskLaterCount: 1 }, save);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(alert).not.toHaveBeenCalled(); expect(openURL).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0].reviewAskLaterCount).toBe(2);
    expect(Math.abs(save.mock.calls[0][0].reviewAskLaterAt - Date.now())).toBeLessThan(5000);
  });

  test('아이폰: 한 번 부르면 120일 쉰다. 30일이 지난 것만으로는 부르지 않는다', () => {
    const ask = jest.fn(() => Promise.resolve(true)), save = jest.fn(), { mod } = load('ios', { ask });
    const since = (ms) => ({ reviewAskLaterAt: Date.now() - ms, reviewAskLaterCount: 1 });
    mod.maybeAskReview(100, since(mod.REVIEW_LATER_COOLDOWN_MS + 60000), save); expect(ask).not.toHaveBeenCalled(); expect(save).not.toHaveBeenCalled();
    mod.maybeAskReview(100, since(mod.REVIEW_IOS_COOLDOWN_MS + 60000), save); expect(ask).toHaveBeenCalledTimes(1);
  });

  test('아이폰: 모듈이 없는 옛 빌드에서는 아무 창도 띄우지 않고, 센 것도 없다', () => {
    const save = jest.fn(), { mod, alert, openURL } = load('ios', null);
    mod.maybeAskReview(100, {}, save);
    expect(alert).not.toHaveBeenCalled(); expect(openURL).not.toHaveBeenCalled(); expect(save).not.toHaveBeenCalled();
  });

  test('아이폰: 창을 못 띄워도(거절) 앱은 그대로다', async () => {
    const { mod } = load('ios', { ask: jest.fn(() => Promise.reject(new Error('화면이 없다'))) });
    expect(() => mod.maybeAskReview(100, {}, jest.fn())).not.toThrow();
    await Promise.resolve();
  });

  test('안드로이드: 전과 같이 안내창을 띄우고, 남기기를 누르면 스토어를 연다', () => {
    const save = jest.fn(), { mod, alert, openURL } = load('android', null);
    mod.maybeAskReview(100, {}, save);
    expect(alert).toHaveBeenCalledTimes(1); expect(save).not.toHaveBeenCalled();
    const [later, write] = alert.mock.calls[0][2];
    later.onPress(); expect(save.mock.calls[0][0].reviewAskLaterCount).toBe(1);
    write.onPress(); expect(save.mock.calls[1][0]).toEqual({ reviewAskDone: true }); expect(openURL.mock.calls[0][0]).toContain('com.yeolgong.timer');
  });

  test('설정의 「리뷰 남기기」: 두 폰 모두 제 스토어의 쓰는 곳을 연다', async () => {
    const i = load('ios', null), a = load('android', null);
    await i.mod.openStoreReview(); await a.mod.openStoreReview();
    expect(i.openURL.mock.calls[0][0]).toMatch(/apps\.apple\.com.*action=write-review/); expect(a.openURL.mock.calls[0][0]).toMatch(/^market:/);
  });
});
