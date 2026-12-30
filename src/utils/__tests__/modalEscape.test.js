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
  expect(k).toMatch(/OnActivityEntersForeground \{[^\n]*watch\(/);
  expect(k).toContain('dialog.setCancelable(false)');
});
