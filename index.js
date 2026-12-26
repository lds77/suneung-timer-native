import { registerRootComponent } from 'expo';
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import { createElement, useEffect, useState } from 'react';

import { chooseLanguage } from './src/i18n/boot';

// ★언어를 먼저 정하고 앱을 불러온다★ — 파일이 읽히는 순간 만들어지는 글(과목 이름, 버튼 목록)이 많다.
// 그래서 App과 위젯 처리기는 import가 아니라 require로, 정한 뒤에 부른다.
const waiting = chooseLanguage();
// 말이 정해진 뒤에 묻는다. App을 읽기 전에 부른다 — App을 읽다가 오류가 나도 고친 판을 받을 수 있게
const checkForUpdate = () => require('./src/utils/updateCheck').checkForUpdate();
const loadApp = () => require('./App').default;
const loadWidgetHandler = () => require('./src/widgets/widgetTaskHandler').widgetTaskHandler;

if (!waiting) {
  // 한국어 폰과, 언어를 이미 정한 폰 — 예전과 같은 순서로 바로 켠다
  checkForUpdate();
  const App = loadApp();
  const widgetTaskHandler = loadWidgetHandler();
  // registerRootComponent calls AppRegistry.registerComponent('main', () => App);
  // It also ensures that whether you load the app in Expo Go or in a native build,
  // the environment is set up appropriately
  registerRootComponent(App);

  // 안드로이드 홈/잠금화면 위젯 헤드리스 핸들러 등록 (iOS에서는 no-op)
  registerWidgetTaskHandler(widgetTaskHandler);
} else {
  // 다른 언어의 폰에서 처음 켤 때 한 번 — 쓰던 사람인지 확인하는 동안 빈 화면(스플래시 뒤 아주 잠깐)
  // 등록은 지금 해 둔다. 늦으면 운영체제가 「등록된 앱이 없다」고 본다
  waiting.then(checkForUpdate);
  registerRootComponent(function LanguageGate() {
    const [App, setApp] = useState(null);
    useEffect(() => { waiting.then(() => setApp(() => loadApp())); }, []);
    return App ? createElement(App) : null;
  });
  registerWidgetTaskHandler(async (props) => { await waiting; return loadWidgetHandler()(props); });
}
