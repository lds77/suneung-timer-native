// 집중 사운드를 트는 동안의 안드로이드 서비스 — 이름표(문구)와 연결, 그리고 앱에 실리는 선언까지 본다.
// 하나라도 빠지면 오류 없이 「앱을 벗어나면 소리가 끊기는」 앱이 된다
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '../../..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n'); // 윈도에서 받으면 줄 끝이 다르다
const rain = { id: 'rainy-study', name: '비 오는 자습실' };

function load(os, native) {
  jest.resetModules();
  jest.doMock('react-native', () => ({ Platform: { OS: os } }));
  jest.doMock('../../../modules/sound-keep', () => ({ __esModule: true, default: native }));
  return require('../soundKeep');
}
const fake = () => ({ play: jest.fn(), hold: jest.fn(), stop: jest.fn(), addListener: jest.fn(() => ({ remove: jest.fn() })) });

test('트는 중 · 잠깐 멈춤 · 끝을 서비스에 알린다', () => {
  const n = fake(); const { keepSound } = load('android', n);
  keepSound(rain);
  expect(n.play).toHaveBeenCalledWith({ title: '비 오는 자습실', text: '집중 사운드 재생 중', stop: '멈추기', channel: '집중 사운드' });
  keepSound(rain, true);
  expect(n.hold).toHaveBeenCalledWith(expect.objectContaining({ title: '비 오는 자습실', text: '집중 사운드를 잠시 멈췄어요' }));
  expect(n.stop).not.toHaveBeenCalled();
  keepSound(null);
  expect(n.stop).toHaveBeenCalledTimes(1);
});
test('알림의 「멈추기」를 이어 준다', () => {
  const n = fake(); const { onSoundStop } = load('android', n); const fn = jest.fn();
  onSoundStop(fn);
  expect(n.addListener).toHaveBeenCalledWith('onStop', fn);
});
test('서비스가 없는 옛 판과 아이폰에서는 아무 일도 안 하고 죽지도 않는다', () => {
  for (const [os, n] of [['android', null], ['ios', fake()]]) {
    const { keepSound, onSoundStop } = load(os, n);
    expect(() => { keepSound(rain); keepSound(rain, true); keepSound(null); onSoundStop(() => {}).remove(); }).not.toThrow();
    if (n) expect(n.play).not.toHaveBeenCalled();
  }
});
test('네이티브가 던져도 앱은 그대로다', () => {
  const boom = () => { throw new Error('뒤에서는 못 켠다'); };
  const { keepSound, onSoundStop } = load('android', { play: boom, hold: boom, stop: boom, addListener: boom });
  expect(() => { keepSound(rain); keepSound(rain, true); keepSound(null); onSoundStop(() => {}).remove(); }).not.toThrow();
});

test('앱 선언: 소리를 트는 서비스와 그 권한이 실린다', () => {
  const m = read('modules/sound-keep/android/src/main/AndroidManifest.xml');
  expect(m).toContain('android.permission.FOREGROUND_SERVICE"');
  expect(m).toContain('android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK"');
  const service = m.match(/<service[^>]*\/>/)[0];
  expect(service).toContain('expo.modules.soundkeep.SoundKeepService');
  expect(service).toContain('android:foregroundServiceType="mediaPlayback"');
  expect(service).toContain('android:exported="false"');
  expect(JSON.parse(read('modules/sound-keep/expo-module.config.json')).android.modules).toEqual(['expo.modules.soundkeep.SoundKeepModule']);
  expect(read('app.config.js')).not.toMatch(/blockedPermissions:[^\]]*FOREGROUND_SERVICE/);
});
test('서비스: 종류를 적어 켜고, 앱을 밀어서 닫으면 소리도 끝난다', () => {
  const k = read('modules/sound-keep/android/src/main/java/expo/modules/soundkeep/SoundKeepService.kt');
  expect(k).toContain('ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK');
  expect(k).toMatch(/override fun onTaskRemoved[\s\S]{0,420}\n {4}quit\(\)\n {4}Process\.killProcess/);
  expect(k).toMatch(/if \(gone != null && main != null && gone != main\) return/); // 알림을 눌러 잠깐 뜬 화면이 사라진 것은 앱을 닫은 것이 아니다
  // 끼어든 채 안 돌아오면 소리도 함께 끝낸다 — 서비스만 끝내면 17에서 소리 없는 「재생 중」이 된다. 통화 중이면 더 기다린다
  expect(k).toMatch(/calling = \(getSystemService\(Context\.AUDIO_SERVICE\) as AudioManager\)\.mode != AudioManager\.MODE_NORMAL\n {6}if \(calling && [^\n]*return \}\n {6}SoundKeepModule\.askStop\(\)\n {6}quit\(\)/);
  expect(k).toMatch(/if \(action == HOLD\) \{[^\n]*postDelayed\(look, WAIT_MS\)/);
  expect(k).toContain('&& SoundKeepModule.alive()) {'); // 앱이 죽은 자리에 알림만 되살아나지 않는다
  expect(k).toContain('START_NOT_STICKY');
});
test('연결: 재생기가 서비스에 알리고, 「멈추기」와 앱으로 돌아온 때를 듣는다', () => {
  const s = read('src/hooks/useAppState.js').replace(/\r\n/g, '\n');
  const at = s.indexOf('const soundPlayer = useMemo('); const block = s.slice(at, s.indexOf('const playFocusMix', at));
  expect(block).toContain('onSession: keepSound,');
  expect(block).toMatch(/onSoundStop\(\(\) => soundPlayer\.pause\(\)\)/);
  expect(block).toMatch(/AppState\.addEventListener\('change', s => \{ if \(s === 'active'\) soundPlayer\.renew\(\); else if \(s === 'background'\) soundPlayer\.settle\(\); \}\)/);
  expect(block).toMatch(/stop\.remove\(\); back\.remove\(\);/);
});

// 자바스크립트와 네이티브는 글자로 이어진다. 한쪽만 바뀌면 시험도 앱도 오류가 없고, 서비스만 없다
test('자바스크립트와 네이티브의 이름이 서로 맞는다', () => {
  const at = 'modules/sound-keep/android/src/main/java/expo/modules/soundkeep/';
  const m = read(at + 'SoundKeepModule.kt'), s = read(at + 'SoundKeepService.kt'), js = read('src/utils/soundKeep.js');
  const name = read('modules/sound-keep/index.js').match(/requireOptionalNativeModule\('(\w+)'\)/)[1];
  expect(m).toContain(`Name("${name}")`);
  const event = js.match(/addListener\('(\w+)'/)[1];
  expect(m).toContain(`Events("${event}")`);
  expect(m).toContain(`sendEvent("${event}")`);
  for (const f of ['play', 'hold', 'stop']) expect(m).toContain(`Function("${f}")`);
  const n = fake(); load('android', n).keepSound(rain);
  const keys = Object.keys(n.play.mock.calls[0][0]);
  expect(s.match(/val TEXTS = listOf\(([^)]*)\)/)[1].replace(/["\s]/g, '').split(',').sort()).toEqual([...keys].sort());
  for (const k of keys) expect(s).toContain(`getStringExtra("${k}")`);
  expect(s).toContain('if (action == STOP) SoundKeepModule.askStop()');
});
