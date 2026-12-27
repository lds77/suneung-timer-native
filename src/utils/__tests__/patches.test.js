// patches/의 고침이 조용히 빠지지 않게 지킨다.
// 1) 라이브러리 판이 바뀌면 patch-package가 거부하거나 엉뚱한 판에 붙는다
// 2) 미리 만들어 둔 것(prebuilds)을 싣고 오는 라이브러리는, 소스로 빌드하라고 적지 않으면
//    패치도 빌드도 성공하는데 고친 코드가 앱에 없다
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '../../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const patches = fs.readdirSync(path.join(root, 'patches')).filter((f) => f.endsWith('.patch')).map((file) => {
  const parts = file.replace(/\.patch$/, '').split('+');
  const version = parts.pop();
  return { file, name: parts.join('/'), version, text: read(`patches/${file}`) };
});

test('패치마다 깔린 라이브러리의 판이 같다', () => {
  expect(patches.length).toBeGreaterThan(0);
  patches.forEach(({ name, version }) => {
    expect(`${name} ${JSON.parse(read(`node_modules/${name}/package.json`)).version}`).toBe(`${name} ${version}`);
  });
});

test('아이폰 네이티브를 고친 라이브러리는 소스로 빌드된다', () => {
  const autolinking = JSON.parse(read('package.json')).expo?.autolinking ?? {};
  const fromSource = [...(autolinking.buildFromSource ?? []), ...(autolinking.ios?.buildFromSource ?? [])];
  patches.filter(({ name, text }) => text.includes(`+++ b/node_modules/${name}/ios/`)).forEach(({ name }) => {
    if (fs.existsSync(path.join(root, 'node_modules', name, 'prebuilds'))) expect(fromSource).toContain(name);
  });
});

test('앨범에서 사진을 고를 때 라이브 포토를 먼저 묻지 않는다 (iOS 27.1)', () => {
  const swift = read('node_modules/expo-image-picker/ios/MediaHandler.swift').replace(/\/\/[^\n]*/g, '');
  expect(swift).not.toMatch(/canLoadObject\(ofClass: PHLivePhoto\.self\)/);
  expect(swift).toMatch(/if options\.mediaTypes\.contains\(\.livePhotos\)\s*&& itemProvider\.hasItemConformingToTypeIdentifier\(UTType\.livePhoto\.identifier\)/);
});
