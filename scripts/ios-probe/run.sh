#!/bin/bash
# 이 맥에 깔린 모의 아이폰 판마다 photo.m을 돌린다
set -u
cd "$(dirname "$0")"
xcodebuild -version
xcrun simctl list runtimes | grep iOS
xcrun -sdk iphonesimulator clang -arch arm64 -mios-simulator-version-min=16.4 -fobjc-arc -framework Foundation -framework UIKit -framework CoreGraphics -framework Photos -framework PhotosUI -framework UniformTypeIdentifiers photo.m -o photo || exit 1
for r in $(xcrun simctl list runtimes -j | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>JSON.parse(s).runtimes.filter(r=>r.isAvailable&&/iOS/.test(r.name)).forEach(r=>console.log(r.identifier)))"); do
  t=$(xcrun simctl list runtimes -j | R="$r" node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=JSON.parse(s).runtimes.find(r=>r.identifier===process.env.R);const p=(r.supportedDeviceTypes||[]).filter(d=>/iPhone/.test(d.name));console.log(p[p.length-1].identifier)})")
  d=$(xcrun simctl create probe "$t" "$r") || continue
  xcrun simctl boot "$d" && xcrun simctl bootstatus "$d" > /dev/null
  echo "#### $r"
  xcrun simctl spawn "$d" "$PWD/photo"; echo "exit $?"
  xcrun simctl shutdown "$d"; xcrun simctl delete "$d"
done
