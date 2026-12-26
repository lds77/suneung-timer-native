// 안드로이드 매니페스트를 고치는 설정 플러그인 (i18n/withNativeTexts.js) — 실제 함수를 빈 매니페스트에 돌려 본다
const withNativeTexts = require('../../../i18n/withNativeTexts');
const { isReady } = require('../../i18n/languages');

const run = async (application) => {
  const config = withNativeTexts({ name: '열공메이트', slug: 'x', android: { package: 'com.yeolgong.timer' }, plugins: [['react-native-android-widget', { widgets: [{ name: 'DDay', label: 'D-Day 위젯', description: '설명' }] }]] });
  const out = await config.mods.android.manifest({ ...config, modRequest: { nextMod: (c) => c }, modResults: { manifest: { application: [application] } } });
  return out.modResults.manifest.application[0];
};

test('오른쪽에서 왼쪽으로 쓰는 말이 열려 있을 때만 화면을 뒤집을 수 있다', async () => {
  const app = await run({ $: { 'android:name': '.MainApplication', 'android:supportsRtl': 'true' } });
  expect(app.$).toEqual({ 'android:name': '.MainApplication', 'android:supportsRtl': String(isReady('ar')) });
});
test('위젯 이름은 글자가 아니라 언어별 글을 가리킨다', async () => {
  const app = await run({ $: {}, receiver: [{ $: { 'android:name': 'com.yeolgong.timer.widget.DDay', 'android:label': 'D-Day 위젯' } }, { $: { 'android:name': 'x.Other', 'android:label': '그대로' } }] });
  expect(app.receiver.map((r) => r.$['android:label'])).toEqual(['@string/widget_dday_label', '그대로']);
});
