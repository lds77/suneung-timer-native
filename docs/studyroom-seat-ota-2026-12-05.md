# 스터디룸 자리 그림 수정 · 「운영자에게 알리기」 정식 OTA — 2026-12-05

**정식 OTA 게시: 2026-12-05 23:4x KST.** 사용자가 미리보기 `20261205b-seatkey`에서 네 가지를 확인한 뒤(「4가지 다 잘 구현됐어. ota로 가능한건 보내자」) 진행했다.

## 배포 대상과 결과

- production 채널·production 브랜치, runtime **1.0.45**, Android + iOS. 1.0.45의 첫 OTA다. **1.0.44 이하 앱에는 가지 않는다.**
- 소스: sdk56 `1809c56`. 1.0.45 빌드 커밋 `07249d8` 이후 앱 코드 변경은 아래 세 커밋뿐(6파일). 네이티브·의존성·앱 설정 변경 없음.
  - `94891e9` 좌석 네 변 테두리 폭을 늘 채운다(해는 없지만 이것만으로는 안 고쳐졌다 — 아래)
  - `ca9cb2a` 「신고」 → 「운영자에게 알리기」(기능·reports 노드·규칙 그대로)
  - `1809c56` 점선↔실선이 바뀌거나 앉은 사람이 바뀌면 좌석 뷰를 새로 만든다(진짜 수정)
- 업데이트 그룹 `77fccbf8-32b8-4da8-bd90-1f5fef27a06e` · Android `01a246a9-f039-7e9b-8a58-d421e38144ff` · iOS `01a246a9-f039-7c97-a7a3-dda967d01a24`
- 직전 production 그룹(1.0.44 runtime): `ba0776fb-0704-423e-8f9d-de6bf837fcdb`
- 번들 SHA-256 — Android `af20c9083da82e819db87af004952be9532f79860052d421de698f64abdb2025` · iOS `700b3a715bef83c82cfee0dfd8da7c4012e0a8bbc63a2fb4812d6ad09171d627`
- export: 원래 작업 사본에서 `APP_VARIANT` 없이 `npx expo export --platform android --platform ios --output-dir dist/ota-seat-20261205 --source-maps`
  → 소스맵에서 `seatViewKey(m)`·`seatViewKey(pair.neighbor)`·`seatBorderWidths`·「숨기고 운영자에게 알리기」 있음, 「신고하고 숨기기」 없음 확인
  → `eas update --channel production --skip-bundler --input-dir dist/ota-seat-20261205 --environment production`.
  작업 트리의 미커밋 `assets/sounds/*.mp3`는 코드가 불러오지 않아(1.0.45부터 `assets/focus-mixes/`) 번들에 안 들어간다.

## 증상과 원인

- 사용자 실기기(12/5): 라운지 창가석 19·22번이 캐릭터·이름·책상·테두리 없이 **바탕색만**. 같은 상태의 다른 자리는 정상.
- 재현: 보는 폰에서 라운지를 열어 둔 채 다른 폰이 타이머 시작 → 끝내기(보는 폰에 「방금 전」 점선) → 다시 시작. **스터디룸을 닫았다 열면 정상**.
- 첫 진단(아스트라 — 개별 변 폭을 지우면 Android에 NaN이 남아 자식 클립이 깨진다)은 **틀렸다**: 94891e9 뒤에는 폭 값이 안 바뀌는데도 미리보기 `20261205-seat`에서 같은 증상.
- 확정한 것은 「같은 네이티브 뷰를 점선 ↔ 실선으로 고쳐 칠하는 순간에만 깨진다」까지다. 네이티브 안의 정확한 지점은 찾지 않았다 —
  key로 뷰를 새로 만들면(방을 다시 여는 것과 같은 길) 원인과 상관없이 막힌다. 같은 상태 안의 색 변화(온기 옅어짐·모드 색)는 같은 뷰로 둔다.
- ★ 앞으로 좌석처럼 **같은 자리의 뷰가 borderStyle을 바꾸는** 곳을 만들면 key로 새로 만들 것(`roomSeatAppearance.seatViewKey`).

## 검증

- Jest 34 suites / 768 tests 통과. 새 테스트 4개(`roomSeatAppearance.test.js` seatViewKey)는 고치기 전 소스에서 4개 실패 확인.
- 안드로이드 미리보기(로컬 gradle, `com.yeolgong.timer.preview` 1.0.45 vc80) `yeolgong-preview-1.0.45-20261205b-seatkey.apk` — 사용자 확인 네 가지:
  온기 → 다시 공부에서 캐릭터 유지 · 공부 → 온기 · 겉모양(휴식·모드 셋·온기·내 자리·빈자리·미니 좌석) · 새 메뉴 문구
- iOS는 미리보기를 따로 보지 않았다(좌석 key·문구만 바뀌어 같은 JS).

## 남은 것

- 사이트 `help.html`·`features/stats.html`의 같은 문장(「숨기거나 운영자에게 알릴」)은 sdk56에 있다 — main 합치기 때 공개.
- 블로그 지침서 `docs/blog-guide.md`도 고쳤다 — 사본 동기화(`scripts/sync-blog-guide.js`)는 다음 지침서 작업 때.
- 라운지 「한 방, 1~4층」(사용자 결정 12/5)은 `lounge-floors-wip` 가지에 반쪽 — GPT 한도로 멈춤, 검증 안 됨. 다음 OTA로 따로.
