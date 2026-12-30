// 글자판의 ESC로 창이 앱 모르게 사라지지 않게 하는 안드로이드 부품. 부르는 곳이 없어 이름이 틀리면 조용히 빠진다
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '../../../modules/modal-escape');
const read = f => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');

test('이름표와 파일이 맞고, 창이 스스로 닫히지 못하게 한다', () => {
  const [name] = JSON.parse(read('expo-module.config.json')).android.modules;
  const k = read(`android/src/main/java/${name.replace(/\./g, '/')}.kt`);
  const pkg = name.slice(0, name.lastIndexOf('.'));
  expect(k).toContain(`package ${pkg}\n`);
  expect(k).toContain(`class ${name.slice(pkg.length + 1)} : Module()`);
  expect(read('android/build.gradle')).toContain(`namespace "${pkg}"`);
  expect(k).toContain('OnActivityEntersForeground { soon() }');
  expect(k).toContain('dialog.setCancelable(false)');
  // 초점이 바뀐 창의 속이 아니라 앱 화면부터 모두 훑는다 — 편집기 위의 사진 확대는 편집기의 속이 아니다
  expect(k).toMatch(/sweep = Runnable \{ if \(!gone\) appContext\.currentActivity\?\.window\?\.decorView\?\.let \{ look\(it\) \} \}/);
  expect(k).toContain('OnWindowFocusChangeListener { soon() }');
  expect(k).toContain('addOnWindowFocusChangeListener(focus)');
  // 앱을 다시 불러오면 옛 부품은 걸어 둔 것을 떼고 아무것도 하지 않는다 — appContext를 찾다가 앱이 꺼진다
  expect(k).toMatch(/OnDestroy \{\n {6}gone = true\n[\s\S]*?removeOnWindowFocusChangeListener\(focus\)/);
  expect(k).toMatch(/fun soon\(\) \{\n {4}if \(gone\) return/);
  // 못 챙긴 채 사라진 창은 되살려 놓고 묻는다
  expect(k).toMatch(/view\.animationType = animation[^\n]*\n {8}view\.showOrUpdate\(\)[\s\S]*listener\.onRequestClose\(again\)/);
});
