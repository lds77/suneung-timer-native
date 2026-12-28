// 안드 상시 타이머 알림 — JS와 Kotlin에 나뉘어 있는 값의 교차 검증.
// 채널 id가 어긋나면 설정탭 진단이 채널을 못 찾아 원인을 못 짚는다(조용히 깨지는 유형).
// ※ongoingNotif.js는 react-native에 의존하므로 import하지 않고 소스를 읽어 대조한다.
import fs from 'fs';
import path from 'path';

// 선언 뒤 첫 따옴표 쌍 안의 값을 꺼낸다 (정규식 없이 — 두 언어의 따옴표만 다르다)
const grab = (src, key, quote) => {
  const i = src.indexOf(key);
  if (i < 0) return null;
  const a = src.indexOf(quote, i);
  if (a < 0) return null;
  const b = src.indexOf(quote, a + 1);
  if (b < 0) return null;
  return src.slice(a + 1, b);
};

describe('알림 채널 ↔ Kotlin 교차 검증', () => {
  const jsSrc = fs.readFileSync(path.join(__dirname, '../ongoingNotif.js'), 'utf8');
  it('채널 이름은 Kotlin이 정하고, JS가 아는 옛 이름은 Kotlin이 지우는 그 채널이다', () => {
    const jsOld = grab(jsSrc, 'OLD_CHANNEL_ID =', String.fromCharCode(39));

    const ktPath = path.join(
      __dirname, '../../../modules/timer-notif/android/src/main/java/expo/modules/timernotif/TimerNotifModule.kt');
    const ktSrc = fs.readFileSync(ktPath, 'utf8');
    const ktId = grab(ktSrc, 'val CHANNEL_ID =', String.fromCharCode(34)), ktOld = grab(ktSrc, 'val OLD_CHANNEL_ID =', String.fromCharCode(34));

    expect(jsOld).toBe('timer-ongoing'); expect(ktOld).toBe(jsOld);
    expect(ktId).not.toBe(ktOld); // 채널의 등급은 같은 이름으로는 못 올린다
    expect(ktSrc).toMatch(/Function\("channelId"\) \{\s*return@Function CHANNEL_ID\s*\}/);
    // 잠금화면이 「소리 나는 알림만」이어도 보이려면 DEFAULT여야 하고, 그래도 소리와 진동은 없어야 한다
    expect(ktSrc).toMatch(/else -> NotificationManager\.IMPORTANCE_DEFAULT/); expect(ktSrc).toContain('ch.setSound(null, null)'); expect(ktSrc).toContain('ch.enableVibration(false)');
    // 꺼 둔 사람의 알림이 업데이트로 되살아나지 않는다
    expect(ktSrc).toMatch(/old\.importance < NotificationManager\.IMPORTANCE_LOW -> old\.importance/);
  });

  const ask = (native) => { let id; jest.isolateModules(() => {
    jest.doMock('react-native', () => ({ Platform: { OS: 'android' }, AppState: { currentState: 'active' } }));
    jest.doMock('../../../modules/timer-notif', () => { if (!native) throw new Error('없음'); return { __esModule: true, default: native }; });
    id = require('../ongoingNotif').ongoingChannelId(); }); return id; };
  it('새 판에서는 네이티브가 말한 이름, 옛 판(함수 없음)과 모듈이 없는 곳에서는 옛 이름', () => {
    expect(ask({ channelId: () => 'timer-ongoing-2' })).toBe('timer-ongoing-2');
    expect(ask({ show: () => {} })).toBe('timer-ongoing'); expect(ask(null)).toBe('timer-ongoing');
    expect(ask({ channelId: () => { throw new Error('x'); } })).toBe('timer-ongoing');
  });
});

// 새 이름의 채널은 타이머를 한 번 돌려야 생긴다. 그전에는 1.0.46까지 쓰던 이름을 봐야 꺼 둔 것을 짚는다 (2026-12-26 검토)
describe('설정 탭 — 알림이 꺼져 있다고 짚는 자리', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../../screens/SettingsScreen.js'), 'utf8').replace(/\r\n/g, '\n');
  const from = src.indexOf('const refreshNotifDiag = useCallback(') + 'const refreshNotifDiag = useCallback('.length;
  const body = src.slice(from, src.indexOf('\n  }, []);', from) + 4);
  const run = async (channels) => {
    let said; const asked = [];
    const Notifications = { AndroidImportance: { NONE: 0 }, getPermissionsAsync: async () => ({}), getNotificationChannelAsync: async (id) => { asked.push(id); return channels[id] ?? null; } };
    const told = await new Function('Platform', 'Notifications', 'ongoingChannelId', 'OLD_CHANNEL_ID', 'notifPermView', 'setNotifDiag', `return (${body})()`)(
      { OS: 'android', Version: 34 }, Notifications, () => 'new', 'old', () => 'granted', (v) => { said = v; });
    expect(told).toEqual(said); // 바로가기는 돌려받은 것을 본다
    return said;
  };
  test.each([
    ['새 채널이 있으면 그것만 본다', { new: { importance: 3 }, old: { importance: 0 } }, false, 'new'],
    ['새 채널을 껐다', { new: { importance: 0 } }, true, 'new'],
    ['★옛 채널을 꺼 둔 채 업데이트했다', { old: { importance: 0 } }, true, 'old'],
    ['둘 다 없으면 단정하지 않는다', {}, false, 'old'],
  ])('%s', async (_, channels, channelOff, channelId) => {
    expect(await run(channels)).toEqual({ granted: true, channelOff, channelId });
  });
  // 이 탭에서 표시를 켜는 순간 옛 자리가 지워지고 새 자리가 생긴다 — 화면이 든 이름이 아니라 누른 때의 이름을 연다 (2026-12-28)
  test('바로가기는 누를 때 다시 읽어, 그때 꺼져 있는 채널로 간다', async () => {
    const at = src.indexOf('const onPress = async () => {', src.indexOf('function OngoingNotifDiag('));
    const press = async (now) => {
      const opened = []; const code = src.slice(at + 'const onPress = '.length, src.indexOf('\n  };', at) + 4);
      await new Function('refresh', 'openAppNotifSettings', 'openChannelSettings', `return (${code})()`)(async () => now, () => opened.push('앱 알림'), (id) => opened.push(id));
      return opened;
    };
    expect(await press({ granted: true, channelOff: true, channelId: 'new' })).toEqual(['new']);
    expect(await press({ granted: false, channelOff: true, channelId: 'new' })).toEqual(['앱 알림']);
    expect(await press(null)).toEqual(['앱 알림']); // 못 읽었다
    expect(await press({ granted: true, channelOff: false, channelId: 'new' })).toEqual([]); // 그사이 켜졌다 — 안내가 사라진다
    expect(src).toContain('<OngoingNotifDiag T={T} diag={notifDiag} refresh={refreshNotifDiag} />');
  });
  // 이 탭을 보고 나가 타이머를 켜면 옛 자리가 지워지고 새 자리가 생긴다 — 탭으로 돌아올 때 다시 읽지 않으면 바로가기가 지워진 자리를 연다
  test('설정 탭을 열 때마다 다시 읽는다', () => {
    expect(src).toContain('const refreshOnFocus = useCallback(() => { refreshNotifDiag(); }, [refreshNotifDiag]);');
    expect(src).toContain('useFocusEffect(refreshOnFocus);');
  });
});
