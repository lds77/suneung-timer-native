#!/bin/bash
# 맥(Codemagic)에서 위젯을 언어마다 그려 widget-shots.tar.gz로 남긴다. 앱 전체를 만들지 않아 몇 분이면 된다.
#   bash scripts/widget-shots/run.sh ["ko en de"]      빈칸이나 all이면 열아홉 언어 모두
set -euo pipefail
cd "$(dirname "$0")/../.."
LANGS="${1:-}"; [ "$LANGS" = all ] && LANGS=""
W=build-widget-shots; rm -rf "$W"; mkdir -p "$W/src" "$W/Shots.app"
for f in SharedData L10n DDayWidget StudyTimeWidget SubjectWidget TodayPlanWidget TodayTodoWidget FocusLiveActivity; do
  sed 's/@Environment(\\\.widgetFamily)/@Environment(\\.shotFamily)/' "targets/widgets/$f.swift" > "$W/src/$f.swift"
done
if grep -l 'widgetFamily)' "$W"/src/*.swift; then echo "크기를 읽는 자리를 다 못 바꿨다"; exit 1; fi
cp scripts/widget-shots/Shots.swift "$W/src/"
SDK="$(xcrun --sdk iphonesimulator --show-sdk-path)"
xcrun swiftc -sdk "$SDK" -target arm64-apple-ios17.0-simulator -parse-as-library -O -o "$W/Shots.app/Shots" "$W"/src/*.swift
cat > "$W/Shots.app/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.yeolgong.widgetshots</string><key>CFBundleName</key><string>Shots</string><key>CFBundleExecutable</key><string>Shots</string>
<key>CFBundlePackageType</key><string>APPL</string><key>CFBundleVersion</key><string>1</string><key>CFBundleShortVersionString</key><string>1.0</string>
<key>MinimumOSVersion</key><string>17.0</string><key>UILaunchScreen</key><dict/><key>ShotLanguages</key><string>$LANGS</string>
</dict></plist>
PLIST
codesign --force --sign - "$W/Shots.app"
UDID="$(xcrun simctl list devices available -j | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const all=Object.entries(JSON.parse(s).devices).filter(([k])=>/iOS/.test(k)).flatMap(([,v])=>v).filter(d=>/^iPhone/.test(d.name));if(!all.length)process.exit(1);console.log(all[all.length-1].udid)})")"
xcrun simctl bootstatus "$UDID" -b > /dev/null
xcrun simctl install "$UDID" "$W/Shots.app"
xcrun simctl launch --console-pty "$UDID" com.yeolgong.widgetshots | tr -d '\r' | tee "$W/shots.log"
# 앱이 도중에 죽어도 simctl은 성공으로 끝날 수 있다 — 끝까지 갔는지는 앱이 찍은 글로 본다
grep -q '아침 위젯 확인' "$W/shots.log" && grep -q '^끝' "$W/shots.log" || { echo "그림을 끝까지 못 그렸다"; exit 1; }
C="$(xcrun simctl get_app_container "$UDID" com.yeolgong.widgetshots data)"
ls -la "$C/Documents"
tar czf widget-shots.tar.gz -C "$C/Documents" .
