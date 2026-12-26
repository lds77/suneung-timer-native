#!/bin/bash
# 그림을 찍을 앱을 시뮬레이터용으로 만든다 → sim-app/<앱>.app (맥에서만). 시작 파일만 entry.js로 바꾼 것이다.
# 네이티브 쪽이 지난번과 같으면 남겨 둔 껍데기에 자바스크립트만 새로 묶어 넣는다 — 맥 시간이 한 달 250분뿐이다(10분이 1분이 된다).
set -eu
cd "$(dirname "$0")/../.."
want="$(git rev-parse HEAD:package-lock.json HEAD:app.config.js HEAD:targets HEAD:modules HEAD:plugins HEAD:patches HEAD:i18n HEAD:assets | shasum | cut -c1-16)"
# SHOT_SHELL=keep: 바뀐 네이티브 쪽이 그림에 안 나오는 것(위젯·알림)일 때, 달라도 지난번 껍데기를 쓴다
have="$(cat sim-app/id 2>/dev/null || true)"
if [ "$have" = "$want" ] || { [ -n "$have" ] && [ "${SHOT_SHELL:-}" = keep ]; }; then
  echo "껍데기는 지난번 것을 쓴다 (지난번 $have · 지금 $want)"
  app="$(ls -d sim-app/*.app)"; out="$(mktemp -d)"
  NODE_ENV=production npx expo export:embed --platform ios --dev false --minify false --entry-file scripts/ios-shots/entry.js --bundle-output "$out/main.js" --assets-dest "$app"
  node_modules/hermes-compiler/hermesc/osx-bin/hermesc -emit-binary -O -w -out "$app/main.jsbundle" "$out/main.js"
else
  echo "껍데기부터 새로 만든다 ($want)"
  npx expo prebuild --platform ios --no-install
  printf '\nexport ENTRY_FILE="%s"\n' "$PWD/scripts/ios-shots/entry.js" >> ios/.xcode.env.local
  (cd ios && pod install)
  name="$(basename "$(ls -d ios/*.xcworkspace)" .xcworkspace)"
  xcodebuild -workspace "ios/$name.xcworkspace" -scheme "$name" -configuration Release -sdk iphonesimulator \
    -destination 'generic/platform=iOS Simulator' -derivedDataPath build ARCHS=arm64 ONLY_ACTIVE_ARCH=YES CODE_SIGNING_ALLOWED=NO -quiet
  rm -rf sim-app; mkdir sim-app; cp -R build/Build/Products/Release-iphonesimulator/*.app sim-app/
  echo "$want" > sim-app/id
fi
ls -d sim-app/*.app; ls -la sim-app/*.app/main.jsbundle
