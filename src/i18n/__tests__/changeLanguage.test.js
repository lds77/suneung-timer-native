// 언어를 고르면 앱이 그 자리에서 다시 열려야 한다. 업데이트 도구가 거절해도(비상 시작) 앱만 다시 여는 길이 있다 (2026-12-28 사용자 폰)
const pick = async ({ updates = 'ok', app = 'ok', save = 'ok' } = {}) => {
  jest.resetModules();
  const did = [];
  const say = (name, how) => async (...a) => { did.push([name, ...a]); if (how !== 'ok') throw new Error(how); };
  jest.doMock('expo-updates', () => ({ reloadAsync: say('업데이트 도구', updates) }));
  jest.doMock('expo', () => ({ reloadAppAsync: say('앱만', app) }));
  jest.doMock('../boot', () => ({ saveChoice: say('적기', save), currentChoice: () => 'auto' }));
  const { changeLanguage } = require('../language');
  const ok = await changeLanguage('en').catch((e) => `던짐: ${e.message}`);
  return { ok, did: did.map((d) => d[0]), wrote: did.find((d) => d[0] === '적기')?.[1] };
};

test('평소 — 적어 두고 업데이트 도구로 한 번만 다시 연다', async () => {
  expect(await pick()).toEqual({ ok: true, did: ['적기', '업데이트 도구'], wrote: 'en' });
});
test('업데이트 도구가 거절하면 앱만 다시 연다 — 「완전히 닫았다가」 창을 띄우지 않는다', async () => {
  expect(await pick({ updates: 'Cannot relaunch without a launched update.' })).toEqual({ ok: true, did: ['적기', '업데이트 도구', '앱만'], wrote: 'en' });
});
test('둘 다 안 되면 false — 화면이 닫았다 열라고 알린다', async () => {
  expect((await pick({ updates: 'no', app: 'no' })).ok).toBe(false);
});
test('적지 못했으면 다시 열지 않는다', async () => {
  expect(await pick({ save: '꽉 참' })).toEqual({ ok: '던짐: 꽉 참', did: ['적기'], wrote: 'en' });
});
