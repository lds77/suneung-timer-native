# 열공메이트 Expo SDK 업그레이드 사전 조사

**조사 기준일 2026년 12월 14일 · `sdk56` 브랜치 · HEAD `4ee1534`**

## 요약

**SDK 58을 목표로 2027년 1월에 착수하고, 3월 중순에 양대 스토어에 출시하는 것을 권고합니다.** SDK 57은 중간 검증 단계와 비상 대안으로 남겨두는 편이 좋습니다.

SDK 57과 58은 모두 이미 정식 출시됐습니다. 57에서도 Xcode 27을 사용할 수 있지만, 열공메이트의 울트라집중 앱 선택 화면에 직접 영향을 줄 수 있는 iOS 호환성 문제가 발견됐습니다. 이 때문에 58을 우선 권고합니다.

| 순위 | 가장 큰 위험 | 예상 영향 |
|---|---|---|
| 1 | iOS 27의 UIScene 전환과 자체 네이티브 모듈 | 앱 실행 실패, 앱 차단 선택창 불능, 잠금·이탈 오판정 |
| 2 | Android 빌드 도구 변경과 위젯·R8·WorkManager | 빌드 실패, 상단바 타이머 소실, 위젯 갱신 불능, 16KB 경고 재발 |
| 3 | expo-audio의 오디오 세션 및 플레이어 해제 동작 | 집중 사운드 겹침, 소리 전환 시 무음, 녹음 후 재생 불능 |

**지금 가장 먼저 주의할 사항**은 `eas.json:40`입니다. SDK 56인데 iOS production 이미지가 `latest`입니다. 현재 Expo 공식 문서에서 이 이미지는 Xcode 27 계열입니다. 다음 SDK 56 iOS 빌드를 그대로 진행하면 위험합니다.

이번 조사는 파일 수정, 패키지 설치, 테스트 실행, 빌드, OTA 배포 없이 읽기와 검색만으로 진행했습니다.

---

# 1. SDK 57·58 공식 출시 현황

## 1-1. 확인된 사실

| 항목 | SDK 56 현재 | SDK 57 | SDK 58 |
|---|---|---|---|
| 정식 출시일 | 2026.05.21 | 2026.06.30 | 2026.10.15 |
| React Native | 0.85.3 | 0.86.3 | 0.88.2 |
| React | 19.2.3 | 19.2.3 | 19.3.0 |
| 최소 Node.js | 20.19.x | 22.13.x | 22.13.x |
| 최소 iOS | 16.4 | 16.4 | 16.4 |
| 최소 Android | 7.0 / API 24 | 7.0 / API 24 | 7.0 / API 24 |
| Android compileSdk | 36 | 36 | 37 |
| Android targetSdk | 36 | 36 | 36 |
| 최소 Xcode | 26.4 | 26.4 | 26.4 |
| Xcode 27 대응 | 공식 지원 경로 없음 | 조건부 지원 | 기본 지원 |
| UIScene | 미적용 | 선택 적용 | 기본 적용 |

RN의 패치 버전은 현재 저장소와 조사 시점의 Expo 공식 SDK별 권장 의존성 목록을 기준으로 했습니다. 2027년 착수 시점에는 추가 패치가 나올 수 있습니다.

공식 출처는 [Expo SDK 버전 비교표](https://docs.expo.dev/versions/latest/), [SDK 57 변경 기록](https://expo.dev/changelog/sdk-57), [SDK 58 변경 기록](https://expo.dev/changelog/sdk-58), [SDK 57 권장 패키지 목록](https://github.com/expo/expo/blob/sdk-57/packages/expo/bundledNativeModules.json), [SDK 58 권장 패키지 목록](https://github.com/expo/expo/blob/sdk-58/packages/expo/bundledNativeModules.json)입니다.

**좋은 소식은 최소 지원 OS가 그대로라는 점입니다.** SDK 자체를 올린다는 이유로 기존 iOS 16.4 이상, Android 7 이상 사용자를 제외할 필요는 없습니다. 개별 외부 라이브러리의 최소 지원 버전은 별도로 확인해야 합니다.

## 1-2. Apple의 2027년 4월 요구사항

Apple 공식 공지에서 확인했습니다.

2027년 4월부터 App Store Connect에 업로드하는 iOS·iPadOS 앱은 **iOS 27 SDK 이상**으로 빌드해야 합니다. 실무적으로 Xcode 27 이상이 필요합니다.

- [Apple 공식 제출 요건 공지](https://developer.apple.com/news?id=k1mtkt1k)
- [Apple Xcode 및 SDK 지원표](https://developer.apple.com/xcode/system-requirements)
- [Apple UIScene 전환 안내](https://developer.apple.com/documentation/uikit/transitioning-to-the-uikit-scene-based-life-cycle)

여기서 중요한 것은 빌드에 사용하는 SDK와 사용자의 최소 iOS 버전이 별개라는 점입니다. Xcode 27로 빌드하면서 최소 iOS 16.4를 유지할 수 있습니다.

현재 확인한 공식 공지에는 2027년 4월의 정확한 시행일까지 명시돼 있지 않습니다. 일정은 **4월 1일부터 적용된다고 가정**하고 잡는 편이 안전합니다.

## 1-3. SDK 56은 정말 Xcode 27로 빌드할 수 없는가?

**실무적으로 SDK 56과 Xcode 27의 조합을 피해야 한다는 판단은 맞습니다.**

다만 Expo 문서에서 확인한 핵심 문제는 컴파일 단계보다 실행 단계에 있습니다.

Xcode 27의 iOS 27 SDK로 빌드한 앱은 UIKit의 scene 기반 생명주기를 채택해야 합니다. 기존 SDK 56 템플릿은 이를 지원하지 않아 iOS 27에서 정상 실행되지 않을 수 있습니다.

Expo 공식 저장소에도 SDK 56으로 생성한 앱의 실행 실패가 보고됐습니다.

- [Expo EAS 빌드 이미지 공식 문서](https://docs.expo.dev/build-reference/infrastructure/)
- [Expo 이슈 #46664 — Xcode 27 실행 실패](https://github.com/expo/expo/issues/46664)
- [Expo UIScene 마이그레이션 공식 가이드](https://github.com/expo/fyi/blob/main/ios-scene-lifecycle.md)

조사 시점의 EAS 이미지 대응은 다음과 같습니다.

| EAS iOS 이미지 | Xcode |
|---|---|
| `sdk-56` | 26.4 |
| `sdk-57` | 26.6 |
| `sdk-58` | 27.1 계열 |
| `latest` | 27.1 계열 |
| `macos-tahoe-26.6-xcode-27.2` | 27.2 |

이미지 별칭은 향후 변경될 수 있습니다.

### 열공메이트에서 바로 문제가 되는 부분

- `eas.json:27-36` — testflight 프로필에는 이미지 지정이 없어 기본 `auto` 적용
- `eas.json:37-41` — production 프로필은 명시적으로 `latest` 지정

따라서 **동일한 SDK 56 소스라도 TestFlight와 production에서 서로 다른 Xcode가 선택될 수 있습니다.**

SDK 56으로 긴급 iOS 빌드를 해야 한다면 `sdk-56`이나 검증한 Xcode 26 이미지로 고정하는 것을 권고합니다. 4월 이후의 제출 요건을 충족하는 방법으로는 사용할 수 없습니다.

이미 공개된 1.0.46 바이너리는 EAS 이미지 별칭이 바뀌었다고 다시 빌드되지 않습니다. 기존 바이너리와 호환되는 JS OTA도 계속 운영할 수 있습니다.

---

# 2. 현재 저장소 조사 결과

## 2-1. 기준 상태

| 항목 | 현재 상태 | 근거 |
|---|---|---|
| 공개 버전 | 1.0.46 | `app.config.js:11` |
| iOS 빌드 번호 | 66 | `app.config.js:62` |
| Android versionCode | 81 | `app.config.js:106` |
| Expo | 56.0.15 | `package-lock.json:5496-5497` |
| RN | 0.85.3 | `package.json:47` |
| expo-audio | 56.0.12 | `package-lock.json:5584-5585` |
| expo-notifications | 56.0.20 | `package-lock.json:5898-5899` |
| expo-updates | 56.0.21 | `package-lock.json:5987-5988` |
| apple-targets | 4.0.7 | `package-lock.json:1244-1245` |
| Android 위젯 | 0.20.3 | `package-lock.json:10013-10014` |
| OTA 정책 | appVersion | `app.config.js:20` |
| 로컬 Node | 24.13.0 | 버전 조회 결과 |

`ios/`와 `android/`는 Git 추적 대상에서 제외돼 있습니다. `.gitignore:52-53`

따라서 네이티브 프로젝트를 다시 생성하는 Expo CNG 방식으로 업그레이드할 수 있습니다. 대신 `modules/`, `plugins/`, `patches/`, `targets/`가 업그레이드의 핵심 검증 대상입니다.

SDK 57부터 `expo prebuild`는 기본적으로 기존 네이티브 디렉터리를 지우고 다시 생성합니다. 기존 작업 폴더를 보존하고 별도 작업 공간에서 진행하는 것이 좋습니다. [SDK 57 공식 변경 기록](https://expo.dev/changelog/sdk-57)

---

# 3. 직접 만든 네이티브 모듈 넷

## 3-1. focus-shield — 위험도 매우 높음

**이번 조사에서 SDK 58을 권고하게 된 가장 중요한 근거입니다.**

### 앱 선택창과 UIScene

파일 `modules/focus-shield/ios/FocusShieldModule.swift`

| 줄 | 동작 |
|---|---|
| 315-328 | FamilyControls 권한 요청 |
| 330-354 | 차단·허용 앱 선택창 표시 |
| 335-337 | `currentViewController()` 실패 시 `-1` 반환 |
| 378-400 | ManagedSettings로 앱 차단·해제 |

현재 선택창을 띄울 때 다음 API에 의존합니다.

```swift
self.appContext?.utilities?.currentViewController()
```

Expo 공식 소스에서 57과 58의 구현을 비교했습니다.

| SDK | 현재 화면을 찾는 방식 |
|---|---|
| 57 | `UIApplication.shared.keyWindow` |
| 58 | `SceneGeometry.keyWindow()`를 이용하는 방식 |

SDK 57에서 `enableSceneSupport`를 켰을 때 기존 `keyWindow` 접근이 불안정하다는 별도 이슈도 확인했습니다.

- [Expo 이슈 #50363](https://github.com/expo/expo/issues/50363)
- [SDK 57 Utilities.swift](https://github.com/expo/expo/blob/sdk-57/packages/expo-modules-core/ios/Utilities/Utilities.swift#L129-L139)
- [SDK 58 Utilities.swift](https://github.com/expo/expo/blob/sdk-58/packages/expo-modules-core/ios/Utilities/Utilities.swift#L120-L137)

**열공메이트에서 예상되는 증상**은 울트라집중의 차단 앱 선택이나 허용 앱 선택을 눌러도 화면이 열리지 않는 것입니다.

`src/utils/focusShield.js:77-85`에서도 예외를 처리하고 있어 크래시 없이 기능만 작동하지 않을 가능성이 있습니다.

실제 발생 여부는 실기기 확인이 필요하지만, 코드와 공개 이슈가 직접 연결되는 구체적인 위험입니다.

### 잠금 및 이탈 판정

같은 Swift 파일에서 다음 부분도 민감합니다.

- `FocusShieldModule.swift:189-207` — 백그라운드 전환 시 즉시 감시 작업 시작
- `FocusShieldModule.swift:222-227` — 잠금 감지 및 이탈 알림 취소
- `FocusShieldModule.swift:282-295` — `OnAppEntersBackground`, `OnAppEntersForeground`, `OnDestroy`
- `src/hooks/useAppState.js:648-678` — JS 앱 상태 전환과 타이머 저장
- `src/hooks/useAppState.js:745-753` — iOS 잠금 여부 판정 유예
- `src/hooks/useAppState.js:1044-1050` — 감시 활성화 조건

현재 구현은 백그라운드 진입 직후의 실행 시점에 상당히 의존합니다.

SDK 58에서도 ExpoModulesCore가 앱의 백그라운드 이벤트를 전달하는 코드는 존재합니다. 다만 실제 이벤트 순서와 백그라운드 실행 시간은 검증해야 합니다.

[SDK 58 AppContext.swift](https://github.com/expo/expo/blob/sdk-58/packages/expo-modules-core/ios/Core/AppContext.swift#L320-L360)

**우선 확인할 것**

- 잠금 버튼을 눌렀을 때 이탈 횟수가 증가하지 않는가
- 다른 앱으로 이동했을 때 정상적으로 이탈 처리되는가
- 잠금 후 20초가 지나도 잘못된 이탈 알림이 오지 않는가
- 전화 수신·통화·복귀가 이탈로 집계되지 않는가
- 집중 종료 후 차단이 확실하게 해제되는가

추가로 `modules/focus-shield/expo-module.config.json:2-4`에서는 `ios` 형식을 사용합니다. SDK 58 autolinking 소스에도 `ios` 호환 처리가 남아 있어 당장 필수 변경 사항으로 판단하지 않았습니다.

## 3-2. live-activity — 위험도 높음

| 파일 | 확인할 부분 |
|---|---|
| `modules/live-activity/ios/FocusLiveActivityModule.swift:5-35` | ActivityAttributes 및 JS Record |
| `modules/live-activity/ios/FocusLiveActivityModule.swift:53-91` | 시작·갱신·종료·잔존 목록 |
| `targets/widgets/FocusLiveActivity.swift:8-18` | 익스텐션의 동일한 상태 구조 |
| `targets/widgets/FocusLiveActivity.swift:63-69` | ActivityConfiguration |
| `src/utils/liveActivity.js:31-39` | 재시작 후 잔존 Activity 정리 |
| `src/utils/liveActivity.js:146-168` | 상태 동기화 및 예외 처리 |

현재 앱과 위젯 익스텐션 양쪽에 `FocusActivityAttributes`를 직접 정의해 두었습니다.

타입 이름, 필드 이름, 타입이 일치해야 합니다. SDK 마이그레이션 도중 한쪽만 바뀌면 앱 자체는 실행되면서 Live Activity가 표시되지 않을 수 있습니다.

또한 다음 차이가 있습니다.

- 앱 최소 iOS 16.4
- `modules/live-activity/ios/FocusLiveActivity.podspec:8`도 16.4
- 위젯 익스텐션은 `targets/widgets/expo-target.config.js:13`에서 iOS 17.0

최소 지원 앱 버전과 익스텐션 지원 버전이 다르므로 iOS 16.4~16.x에서 앱 실행과 Live Activity 제공 범위를 따로 확인해야 합니다.

현재 직접 만든 ActivityKit 구현은 유지하는 것을 권고합니다. `app.config.js:149-150`에 과거 `expo-widgets` 실기기 렌더링 실패 기록도 있습니다.

## 3-3. screen-pin — 위험도 높음

아래 Kotlin 파일은 `modules/screen-pin/android/src/main/java/expo/modules/screenpin/` 기준입니다.

| 파일:줄 | 검증 대상 |
|---|---|
| `ScreenPinModule.kt:59-64` | 정확한 알람 권한과 비정확 알람 대체 처리 |
| `ScreenPinModule.kt:71-104` | 화면 상태 BroadcastReceiver 등록·해제 |
| `ScreenPinModule.kt:133-152` | 네이티브 이탈 감시 |
| `ScreenPinModule.kt:176-208` | 화면 고정과 해제 |
| `ScreenPinModule.kt:216-257` | 타이머 완료와 위젯 갱신 알람 |
| `AwayWatch.kt:216-229` | 통화·화면 상태 판정 |
| `AwayWatch.kt:259-298` | 백그라운드 알람과 알림 게시 |
| `AlarmReceiver.kt:30-41` | 위젯 갱신 및 이탈 알람 수신 |

빌드 설정도 주의해야 합니다.

`modules/screen-pin/android/build.gradle:6-10`

기존 `ExpoModulesCorePlugin.gradle`을 직접 불러오고 있습니다. SDK 58 공식 소스에도 해당 파일과 함수가 존재하는 것을 확인했습니다.

[SDK 58 ExpoModulesCorePlugin.gradle](https://github.com/expo/expo/blob/sdk-58/packages/expo-modules-core/android/ExpoModulesCorePlugin.gradle)

즉시 마이그레이션이 강제되는 부분은 아닙니다. 먼저 기존 모듈이 새 Gradle과 Kotlin에서 컴파일되는지 확인하고, 문제가 생길 때 Expo의 최신 모듈 템플릿 적용을 검토하는 순서가 적절합니다.

## 3-4. timer-notif — 위험도 매우 높음

파일 `modules/timer-notif/android/src/main/java/expo/modules/timernotif/TimerNotifModule.kt`

| 줄 | 현재 구현 |
|---|---|
| 29-42 | `Record` 대신 `Map`으로 인자 전달 |
| 44-59 | 알림 채널과 동적 아이콘 조회 |
| 64-72 | RemoteViews와 Chronometer |
| 79-105 | 상시 알림 생성과 자동 종료 |
| 118-127 | 게시 실패 처리 및 제거 |

여기에는 **실제로 R8 때문에 기능이 깨졌던 기록**이 있습니다.

`docs/release-next-build-checklist.md:229-231`

1.0.44 준비 당시 로컬 모듈의 Kotlin `Record(@Field)` 변환이 R8 적용 후 실패해 상단바 타이머가 사라졌고, `Map` 방식으로 바꿔 해결했습니다.

SDK 58에서 Expo Modules 관련 성능 개선이 있었더라도 지금의 `Map` 방식을 유지하는 것이 좋습니다.

`src/utils/ongoingNotif.js:85-100`에서 호출 실패를 조용히 처리하고 있으므로 디버그 빌드 성공만으로 검증을 끝내면 안 됩니다.

**반드시 R8이 적용된 Release APK와 Play 내부 테스트판에서 확인해야 합니다.**

---

# 4. 설정 플러그인과 패치

## 4-1. plugins/ 전체 점검

| 파일:줄 | 위험도 | 권고 |
|---|---|---|
| `plugins/withR8Optimize.js:5-15` | 중상 | SDK 58의 기본 최적화 설정과 중복 여부 확인 |
| `plugins/withAndroidWorkManagerFix.js:8-24` | 매우 높음 | 기존 2.8.1 강제 고정 재검토 |
| `plugins/withDatastoreNdkFix.js:21-40` | 높음 | 실제 의존성·NDK 확인 전까지 유지 |
| `plugins/withCameraNotRequired.js:18-28` | 중간 | 최종 Manifest에서 선택 하드웨어 확인 |
| `plugins/withMicrophoneNotRequired.js:19-29` | 중간 | 동일 |
| `plugins/withPortraitNotRequired.js:23-33` | 중간 | Play 지원 기기 감소 여부 확인 |
| `plugins/withAttachmentsNotBackedUp.js:59-73` | 높음 | 백업 XML 생성 및 매니페스트 연결 확인 |

### R8

현재 `app.config.js:126-136`에 다음 설정이 있습니다.

- Release minify 활성화
- `RNHeadlessAppLoader` 보존 규칙
- 최적화 ProGuard 파일 적용
- 리소스 축소 기본값 유지

SDK 58부터 Expo Android 기본 템플릿에서도 R8과 `proguard-android-optimize.txt`를 사용합니다.

실제로 공식 템플릿을 비교한 결과입니다.

- [SDK 57 build.gradle](https://github.com/expo/expo/blob/sdk-57/templates/expo-template-bare-minimum/android/app/build.gradle#L105-L110)
- [SDK 58 build.gradle](https://github.com/expo/expo/blob/sdk-58/templates/expo-template-bare-minimum/android/app/build.gradle#L105-L110)

현재 `withR8Optimize.js:6`의 정규식은 두 파일 이름 모두 인식합니다. 따라서 지금 확인한 58 템플릿에서는 기존 플러그인 때문에 곧바로 실패할 가능성은 낮습니다.

다만 58에서는 역할이 중복되므로 최초 성공 빌드 이후 제거 여부를 검토할 만합니다.

**`RNHeadlessAppLoader` 보존 규칙은 유지 권고입니다.** SDK 58에서도 클래스 이름을 AndroidManifest 메타데이터로 지정하는 구조가 남아 있습니다.

[SDK 58 ExpoModulesCore AndroidManifest](https://github.com/expo/expo/blob/sdk-58/packages/expo-modules-core/android/src/main/AndroidManifest.xml)

리소스 축소도 이번에는 켜지 않는 편이 좋습니다. `TimerNotifModule.kt:59`와 `AwayWatch.kt:267`에서 알림 아이콘을 문자열로 조회합니다.

### WorkManager와 Android 위젯

이번 조사에서 발견한 Android 쪽 핵심 의존성 문제입니다.

현재 조합은 다음과 같습니다.

- `package.json:48` — `react-native-android-widget ^0.20.3`
- `plugins/withAndroidWorkManagerFix.js:14` — `work-runtime-ktx:2.8.1` 강제 고정

그런데 위젯 라이브러리 공식 **0.26.0 변경 기록에 Expo 58 호환성 수정**이 명시돼 있습니다. 0.26.1 소스에서는 WorkManager 2.12.0을 사용합니다.

- [react-native-android-widget 릴리스 기록](https://github.com/sAleksovski/react-native-android-widget/releases)
- [0.26.1 Android build.gradle](https://github.com/sAleksovski/react-native-android-widget/blob/v0.26.1/android/build.gradle)
- [AndroidX WorkManager 공식 변경 기록](https://developer.android.com/jetpack/androidx/releases/work/)

`^0.20.3`은 일반적인 npm 버전 범위에서 0.26.x로 자동 상승하지 않습니다.

따라서 SDK 58로 갈 때는 다음을 한 묶음으로 검증해야 합니다.

1. 위젯 라이브러리 0.26.x 이상의 호환 버전 검토
2. 기존 WorkManager 2.8.1 강제 고정의 필요성 재판정
3. Gradle `dependencyInsight`로 최종 해석 버전 확인
4. `checkReleaseDuplicateClasses` 통과 확인
5. 프로세스가 종료된 상태에서 위젯 갱신·클릭 확인

예전 플러그인을 그대로 두면 새 WorkManager 의존성과 충돌할 가능성이 있습니다. 실제 충돌 여부는 의존성 해석을 실행해야 확정됩니다.

### 16KB 정렬

`plugins/withDatastoreNdkFix.js:4-15`와 `docs/release-next-build-checklist.md:258-269`에 기존 문제의 원인이 기록돼 있습니다.

기존 문제는 `libdatastore_shared_counter.so`의 빌드 NDK가 오래됐던 것입니다. ELF 정렬 자체는 통과했던 라이브러리였습니다.

현재 플러그인은 DataStore 1.0~1.2 계열 요청을 1.3.0으로 올립니다.

SDK 58에서는 `expo-modules-core`의 Android 네이티브 라이브러리도 사전 컴파일된 `.so`를 사용합니다. 따라서 기존에 검사했던 DataStore 외의 라이브러리도 다시 확인해야 합니다.

검증 기준은 다음과 같습니다.

- 최종 AAB의 DataStore 버전
- 전체 ABI별 `.so` ELF LOAD 정렬
- `libdatastore_shared_counter.so`의 NDK 표식
- AAB의 `PAGE_ALIGNMENT_16K`
- APK의 `zipalign -c -P 16 -v 4` 통과
- 16KB 페이지 환경에서 실제 실행
- Play Console의 최종 경고 확인

[Android 공식 16KB 검증 안내](https://developer.android.com/guide/practices/page-sizes)

---

## 4-2. patches/와 postinstall

### apple-targets 패치

`patches/@bacons+apple-targets+4.0.7.patch:5-12`

이 패치는 일치하는 익스텐션 타깃을 찾지 못했을 때 임의로 첫 번째 타깃을 선택하는 동작을 제거합니다.

현재 설치된 패키지에도 패치가 적용돼 있는 것을 확인했습니다.

문제는 다음 두 부분입니다.

- `package.json:15`에서는 `^4.0.7` 범위를 사용
- 패치 파일은 정확히 `4.0.7`에 맞춰 작성

패키지 버전이 바뀌면 설치 단계에서 패치 적용이 실패하거나, 새 소스와 기존 패치의 의미가 어긋날 수 있습니다.

조사 시점의 upstream main 소스에도 `targets[0]` 대체 선택 로직이 존재합니다. 새 버전으로 올리면 이 패치가 불필요해진다고 가정하면 안 됩니다.

[apple-targets upstream 타깃 선택 코드](https://github.com/EvanBacon/expo-apple-targets/blob/main/packages/apple-targets/src/with-xcode-changes.ts#L92-L101)

**권고** — 우선 4.0.7과 현재 패치를 유지한 상태에서 SDK 58 호환성을 확인하고, 실패하거나 명확한 필요가 있을 때 별도 변경으로 올립니다.

### Windows 빌드 관련 추가 패치

`package.json:11`에는 `patch-package` 외에도 `scripts/fix-reset-cache.js`가 실행됩니다.

| 파일:줄 | 내용 |
|---|---|
| `scripts/fix-reset-cache.js:14-46` | RN Gradle 플러그인의 `--reset-cache` 제거 |
| `scripts/fix-reset-cache.js:55-75` | Foojay resolver 0.5.0 → 1.0.0 |
| `fake-hermesc.bat:2-4` | Windows Hermes 실행 파일 경로 의존 |
| `run-node.ps1:16-40` | 사전 생성 번들 및 Node 실행 우회 |

특히 `fix-reset-cache.js`는 대상 파일이나 문자열이 달라져도 건너뛸 수 있습니다.

RN 0.88로 바뀐 후에는 `npm ci` 성공 여부와 함께 **postinstall이 실제로 무엇을 적용했는지** 확인해야 합니다. 과거 Windows 문제의 우회책이 현재도 필요한지는 별도로 재현해 판단하는 편이 좋습니다.

---

# 5. iOS 위젯과 Live Activity

## 주요 연결 지점

| 파일:줄 | 역할 |
|---|---|
| `app.config.js:65-73` | App Group, Time Sensitive, FamilyControls |
| `app.config.js:81-82` | Live Activity 활성화 |
| `app.config.js:223-225` | apple-targets 플러그인 |
| `targets/widgets/expo-target.config.js:5-15` | 위젯 타깃 이름, 배포 버전, entitlement |
| `targets/widgets/index.swift:6-14` | 위젯 5종과 Live Activity 등록 |
| `targets/widgets/SharedData.swift:157-165` | App Group 데이터 읽기 |
| `src/widgets/updateStudyWidget.js:44-58` | ExtensionStorage 기록 및 갱신 |
| `App.js:843-867` | 위젯 딥링크 처리 |

이 구조에서는 다음 다섯 가지가 모두 유지돼야 합니다.

1. 기존 위젯 익스텐션의 타깃 이름
2. 기존 익스텐션 번들 식별 관계
3. 메인 앱과 익스텐션의 동일한 App Group
4. 메인 앱의 FamilyControls와 Time Sensitive 권한
5. 익스텐션에 포함되는 Swift 소스와 등록된 위젯 5종

`src/widgets/updateStudyWidget.js:58`에서 예외를 무시하고 있어 App Group이나 ExtensionStorage 연동이 깨지면 빈 위젯만 보일 수도 있습니다.

SDK 58의 `SceneDelegate.swift`는 **메인 앱에만** 들어가야 합니다. 위젯 익스텐션에 `ExpoAppSceneDelegate`를 넣으면 안 됩니다. Expo 공식 마이그레이션 가이드에서도 이 점을 명시합니다.

[Expo UIScene 마이그레이션 가이드](https://github.com/expo/fyi/blob/main/ios-scene-lifecycle.md)

---

# 6. expo-audio 집중 사운드

## 위험도 매우 높음

이 부분은 기존 장애 기록과 현재 구현을 함께 봐야 합니다.

### 첫 번째 함정 — `remove()`만 호출하면 소리가 남을 수 있음

근거는 다음과 같습니다.

- `docs/review-lounge-sound-2026-12-02.md:164-170`
- `src/utils/focusMixPlayer.js:20-34`

기존 expo-audio 56에서는 `remove()`가 플레이어 관리 목록에서 객체를 제거하더라도 재생 중인 소리가 즉시 멈추지 않는 문제가 있었습니다.

현재 코드는 다음 순서로 정리합니다.

1. 구독 해제
2. 볼륨 0
3. 플랫폼 조건에 따라 `pause()`
4. `remove()`
5. `release()`

이 해제 순서를 임의로 단순화하면 안 됩니다.

### 두 번째 함정 — iOS에서 교체 직전 `pause()`가 새 소리까지 끊음

근거는 다음과 같습니다.

- `docs/release-next-build-checklist.md:32-39`
- `src/utils/focusMixPlayer.js:2-7`
- `src/hooks/useAppState.js:2172-2178`

현재 핵심 설정은 다음과 같습니다.

```js
pauseOnRelease: Platform.OS !== 'ios'
```

iOS에서 기존 플레이어를 일시정지하면 약 100ms 후 재생 중인 플레이어가 있는지 확인하고 오디오 세션을 비활성화할 수 있습니다.

새 소리가 아직 로딩 중이면 이 검사에 걸려 무음이 될 수 있습니다.

### SDK 57·58의 실제 네이티브 소스 확인 결과

| 동작 | SDK 57 | SDK 58 |
|---|---|---|
| iOS pause 후 세션 비활성화 검사 | 100ms 지연 | 100ms 지연 |
| 세션 사용 여부 판정 | 재생 상태 검사 | 세션 사용·유지 상태 추가 검사 |
| `remove()` | 레지스트리 제거 | 레지스트리 및 세션 유지 상태 정리 |
| `release()` | 네이티브 teardown | release 콜백 및 teardown |

공식 소스는 [57 AudioModule.swift](https://github.com/expo/expo/blob/sdk-57/packages/expo-audio/ios/AudioModule.swift#L772-L783), [58 AudioModule.swift](https://github.com/expo/expo/blob/sdk-58/packages/expo-audio/ios/AudioModule.swift#L894-L915), [58 AudioPlayer.swift](https://github.com/expo/expo/blob/sdk-58/packages/expo-audio/ios/AudioPlayer.swift#L501-L513)에서 확인했습니다.

**판단** — 58에서도 기존 문제가 완전히 해결됐다고 보기 어렵습니다. 세션 관리 구현이 바뀌었고 지연 검사 자체는 남아 있습니다. 현재 플랫폼별 해제 방식을 우선 유지해야 합니다.

### 중요한 기존 배포 상태

`docs/release-next-build-checklist.md:73`에 따르면 1.0.46 스토어 내장 번들에는 iOS 소리 전환 수정이 포함되지 않았고, 이후 OTA로 보완했습니다.

따라서 이번 SDK 업그레이드판의 첫 실행 테스트는 **OTA를 받지 않은 오프라인 상태부터** 해야 합니다.

### 추가 확인 사항 — 백그라운드 재생

`src/hooks/useAppState.js:2173`에는 `shouldPlayInBackground: true`가 설정돼 있습니다.

반면 `app.config.js:125-240`의 명시적 플러그인 목록에는 `expo-audio`가 없고, 앱 소스에서도 `setActiveForLockScreen()` 호출을 찾지 못했습니다.

Expo의 SDK 58 문서에서는 Android의 지속적인 백그라운드 재생에 잠금화면 컨트롤과 적절한 네이티브 설정이 필요하며, 그렇지 않으면 약 3분 후 재생이 중단될 수 있다고 안내합니다.

[Expo Audio SDK 58 공식 문서](https://docs.expo.dev/versions/v58.0.0/sdk/audio/)

**실기기 결과(2026-12-14, 지금 배포된 SDK 56 판)**: 안드로이드에서 집중 사운드를 켜고 화면을 끈 뒤 7분이 넘도록 계속 재생됐다(사용자 확인, 폰 한 대).
SDK를 올린 판에서 같은 조건으로 다시 확인해 비교한다.

이것은 기존 앱에서도 확인할 가치가 있는 부분입니다. 장시간 배경 재생을 제품 요구사항으로 유지한다면 생성된 네이티브 설정과 실제 재생 시간을 확인해야 합니다. 미디어 알림이 기존 타이머 상시 알림과 충돌하는지도 살펴야 합니다.

### 기존 자동 테스트

`src/utils/__tests__/focusMixPlayer.test.js:34-151`에 이미 중요한 회귀 테스트가 있습니다.

- 소리 교체
- 빠른 연속 선택
- 녹음 중 일시정지
- 이전 플레이어 해제
- iOS 세션 종료 방지
- 사용자 직접 일시정지

이 테스트를 그대로 유지하되, 네이티브 오디오 세션은 모의 테스트만으로 확인할 수 없으므로 실기기 검증을 추가해야 합니다.

---

# 7. expo-notifications와 Android 위젯

## 7-1. expo-notifications

SDK 58에서는 포그라운드 알림의 기본 표시 동작이 바뀌었습니다. 별도의 핸들러가 제한하지 않으면 기본적으로 표시되며, 느린 핸들러 때문에 알림이 사라지는 기존 동작도 달라졌습니다.

[SDK 58 변경 기록](https://expo.dev/changelog/sdk-58)

열공메이트의 관련 위치입니다.

| 파일:줄 | 점검할 것 |
|---|---|
| `src/hooks/useAppState.js:40-48` | 포그라운드 알림 표시 정책 |
| `src/hooks/useAppState.js:50-73` | Android 알림 채널 삭제·생성 |
| `src/hooks/useAppState.js:1022-1034` | 주간·월간 리포트 탭 이동 |
| `src/hooks/useAppState.js:1381-1409` | 이탈 알림 예약·취소 |
| `src/hooks/useAppState.js:1470-1493` | 타이머 완료 알림 |
| `src/hooks/useAppState.js:1591-1630` | 연속·단계별 알림 |
| `src/screens/SettingsScreen.js:453-456` | 상시 알림 채널 상태 |
| `app.config.js:113-123` | 정확한 알람 관련 권한 |

현재 포그라운드 핸들러는 `shouldShowAlert`를 사용합니다.

이 속성은 SDK 57과 58 모두에서 deprecated 상태입니다. `shouldShowBanner`와 `shouldShowList`를 명시하도록 정리하는 것을 권고합니다.

[Expo Notifications SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/)

기존 정책은 유지해야 합니다.

- 주간·월간 리포트는 앱 사용 중 배너·소리 억제
- 타이머 완료 알림은 정상 표시
- 이탈 상태용 무음 알림과 실제 알림음 중복 방지

또한 iOS 타이머에서 `TIME_INTERVAL`을 사용하는 기존 우회 코드가 있습니다. SDK를 올리는 과정에서 일괄적으로 `DATE`로 통일하지 않는 것이 좋습니다.

## 7-2. Android 위젯

- `index.js:2-13` — 앱 시작 시 헤드리스 위젯 핸들러 등록
- `src/widgets/widgetTaskHandler.js:16-21` — 위젯 5종 연결
- `src/widgets/widgetTaskHandler.js:33-60` — 앱 종료 상태에서 할 일 저장
- `src/widgets/widgetTaskHandler.js:65-80` — 갱신·클릭·크기 변경
- `src/widgets/updateStudyWidget.js:72-99` — 앱 실행 중 위젯 즉시 갱신
- `app.config.js:152-221` — 위젯 5종 등록

위젯은 앱과 별개의 헤드리스 JS 실행 경로를 사용합니다. 앱이 켜져 있을 때만 확인하면 WorkManager나 R8 문제를 놓칠 수 있습니다.

추가로 발견한 기존 차이가 있습니다.

`modules/screen-pin/android/src/main/java/expo/modules/screenpin/AlarmReceiver.kt:27`

타이머 종료 시 직접 갱신하는 위젯 목록에는 4종만 있으며 `TodayTodo`가 빠져 있습니다.

할 일 위젯이 타이머 완료에 영향을 받지 않아 의도적으로 제외했을 가능성도 있습니다. 현재 상태를 기준선으로 기록하고, 업그레이드 후 새로 발생한 장애와 구분해야 합니다.

---

# 8. 새 아키텍처와 빌드 도구

## 8-1. 새 아키텍처

열공메이트는 이미 SDK 56과 RN 0.85에서 새 아키텍처를 사용합니다. 별도의 구 아키텍처 전환 작업은 필요하지 않습니다.

Expo SDK 55 이상에서는 새 아키텍처를 끌 수도 없습니다.

[Expo New Architecture 공식 문서](https://docs.expo.dev/guides/new-architecture/)

SDK 58에서 Expo Modules 2.0이 베타로 제공되지만, 이번 업그레이드에 직접 만든 모듈 넷을 새 문법으로 다시 작성할 필요는 없습니다. 기존 DSL을 유지하고 기능 검증을 먼저 하는 것이 좋습니다.

Swift Package Manager 역시 이번에는 도입하지 않고 기존 CocoaPods 경로를 유지하는 것을 권고합니다.

## 8-2. 빌드 도구 변화

공식 RN 및 Expo 템플릿을 비교했습니다.

| 항목 | SDK 56 현재 | SDK 57 | SDK 58 |
|---|---|---|---|
| Gradle | 9.3.1 | 9.3.1 | 9.4.1 |
| Android Gradle Plugin | 8.12.0 | 8.12.0 | 9.2.1 |
| Kotlin | 2.1.20 | 2.1.20 | 2.2.0 |
| Android compileSdk | 36 | 36 | 37 |
| EAS Android JDK | 17 | 17 | 17 |
| EAS Android NDK | r27b | r27b | r27b |

공식 근거는 [RN 0.86.3 버전 정의](https://github.com/facebook/react-native/blob/v0.86.3/packages/react-native/gradle/libs.versions.toml), [RN 0.88.2 버전 정의](https://github.com/facebook/react-native/blob/v0.88.2/packages/react-native/gradle/libs.versions.toml), [Expo 58 Gradle 템플릿](https://github.com/expo/expo/blob/sdk-58/templates/expo-template-bare-minimum/android/gradle.properties), [EAS 빌드 환경](https://docs.expo.dev/build-reference/infrastructure/)입니다.

58에서 AGP 9으로 올라가는 것이 Android 빌드 위험을 높입니다. 다행히 현재 58 템플릿에서는 AGP 9의 내장 Kotlin과 새 DSL 동작을 비활성화해 기존 라이브러리 호환을 보조하고 있습니다.

### Node

현재 로컬 Node 24.13.0은 SDK 57·58 요구사항을 충족합니다.

다만 `package.json`에는 Node 엔진 고정이 없고 `eas.json:3`의 EAS CLI 최소 버전 지정도 매우 오래된 값입니다.

착수 시 권고 환경은 다음과 같습니다.

- Node 22.13 이상 LTS 또는 현재 사용 중인 24.13 이상 호환 버전
- 로컬과 EAS의 Node 주 버전 통일
- JDK 17
- Android SDK 37 설치
- SDK 58을 지원하는 EAS CLI 버전 확인 및 고정
- npm lockfile 유지

## 8-3. React 및 JS 코드

### React 버전 고정

`package.json:46-58`

현재 React 19.2.3과 `react-dom` override 19.2.3이 함께 고정돼 있습니다.

SDK 58에서는 React 19.3.0에 맞춰 override도 함께 재검토해야 합니다.

### 폰트 적용 코드

- `babel.config.js:4` — classic JSX runtime
- `App.js:49-58` — `React.createElement`를 가로채 전역 폰트 및 태블릿 배율 적용

이 구조는 React의 JSX 변환 방식에 의존합니다. SDK 58의 Babel preset에도 classic 설정은 남아 있습니다.

업그레이드 중 Babel 설정을 기본값으로 정리하면 사용자 지정 폰트나 태블릿 글자 배율이 적용되지 않을 수 있습니다.

### RN 0.88에서 제거된 API

`App.js:878`에 `StatusBar`의 `backgroundColor` 사용이 있습니다. RN 0.88에서 제거된 속성이므로 점검 대상입니다.

또한 SDK 58의 `File.write()` 비동기 전환도 조사했습니다. 현재 주요 파일 처리 코드는 다음과 같이 legacy API를 사용합니다.

- `src/screens/SettingsScreen.js:21`
- `src/utils/attachments.js:47`
- `src/utils/audioNotes.js:117`
- `src/utils/backupArchive.js:52-53`

직접적인 `File.write()` 변경 영향은 낮아 보입니다. 다만 `react-native-zip-archive`를 이용하는 사진·음성 포함 백업 복원은 실기기에서 확인해야 합니다.

---

# 9. SDK 57과 58 중 최종 권고

| 평가 항목 | SDK 57 | SDK 58 |
|---|---|---|
| 현재 코드 변경량 | 적음 | 상대적으로 많음 |
| Xcode 27 | 추가 설정 필요 | 기본 지원 |
| 앱 선택 화면의 scene 대응 | 공개된 호환성 문제 있음 | 개선된 구현 |
| Android 빌드 변경 | 작음 | AGP 9 전환 |
| 위젯 라이브러리 | 기존 조합 유지 가능성 | 호환 버전 재검토 필요 |
| 오디오 구현 변경 | 상대적으로 작음 | 세션 관리 변경 |
| 2027년 유지보수 여유 | 상대적으로 짧음 | 상대적으로 김 |
| 권고 용도 | 비상 대안 | 정식 출시 목표 |

Expo는 SDK 지원 기간을 대략 1년으로 안내합니다. 이를 기준으로 추정하면 SDK 57은 2027년 중반, SDK 58은 2027년 가을 전후까지가 유지보수 판단의 기준이 됩니다. 정확한 종료일은 확정된 일정이 아닙니다. [SDK 57 지원 정책 설명](https://expo.dev/changelog/sdk-57)

## 추천 경로

**56 → 57 중간 검증 → 58 정식 검증 → 양대 스토어 출시**

57 단계에서는 패키지와 JS, 네이티브 프로젝트 생성 차이를 확인합니다. 이 단계에서 스토어 배포나 EAS 빌드를 할 필요는 없습니다.

이렇게 하면 56→57에서 생긴 문제와 57→58에서 생긴 문제를 구분할 수 있습니다.

## SDK 57로 전환할 비상 조건

2월 중순까지 SDK 58에서 다음 문제가 해결되지 않을 경우에 선택합니다.

- Android 위젯이 Release 빌드에서 정상 동작하지 않음
- AGP 9과 외부 네이티브 라이브러리 충돌이 지속됨
- SDK 58의 새 오디오 구현에서 치명적인 회귀가 발견됨

이 경우에도 57의 앱 선택창 문제를 반드시 해결하거나 실기기에서 정상 동작을 확인해야 합니다.

## SDK 56에 계속 머무는 방법

단기적으로는 Xcode 26 이미지 고정과 JS OTA 운영이 가능합니다.

직접 Swift 생명주기와 Expo 런타임을 수정해 SDK 56에 UIScene을 이식하는 방법은 기술적으로 검토할 수 있지만, Expo가 공식 지원하는 SDK 56 경로를 찾지 못했습니다. 자체 유지보수 부담과 기동 실패 위험 때문에 권고하지 않습니다.

---

# 10. iOS enableSceneSupport 추가 설정

## SDK 57을 선택한다면 필수

Expo가 안내하는 최소 버전은 다음과 같습니다.

- `expo` **57.0.23 이상**
- `expo-build-properties` **57.0.20 이상**

기존 `app.config.js:128-135`의 `expo-build-properties` 설정 안에 iOS 옵션을 추가하는 방식입니다.

아래는 향후 적용할 설정 예시이며 이번 조사에서는 수정하지 않았습니다.

```js
['expo-build-properties', {
  ios: {
    enableSceneSupport: true,
  },
  android: {
    // 기존 R8 및 ProGuard 설정 유지
  },
}]
```

57에서는 이 옵션이 Expo 내장 scene delegate를 사용하도록 AppDelegate와 Info.plist를 변경합니다.

57용 표준 Swift AppDelegate 템플릿을 전제로 하므로 다른 플러그인이 AppDelegate를 변경하면 prebuild가 실패할 수 있습니다.

또한 EAS의 `sdk-57` 기본 이미지는 현재 Xcode 26.6이므로 **Xcode 27 이미지를 별도로 선택해야 합니다.**

[Expo 57 BuildProperties](https://docs.expo.dev/versions/v57.0.0/sdk/build-properties/) · [Expo 공식 지원 안내](https://github.com/expo/expo/issues/46664)

## SDK 58을 선택한다면 불필요

SDK 58은 UIScene을 기본 생성합니다.

- `enableSceneSupport` 추가 불필요
- 생성된 `SceneDelegate.swift` 확인
- 메인 앱 Info.plist의 `UIApplicationSceneManifest` 확인
- 위젯 익스텐션에 scene delegate가 포함되지 않았는지 확인
- 기존 entitlement 유지

### 추가로 확인할 화면 크기 대응

SDK 58 공식 변경 기록에 따르면 iOS 27에서는 앱 창 크기가 달라질 수 있고 화면 방향 고정이 항상 기존처럼 동작하지 않습니다.

열공메이트는 `app.config.js:25`의 세로 고정과 `App.js:49`의 초기 화면 너비 기반 태블릿 판정에 의존합니다.

따라서 iPad 창 크기 변경, 가로·세로 전환, iPhone Duo 화면 전환에서 타이머와 하단 버튼, 폰트 크기를 확인해야 합니다.

Apple은 2027년 4월부터 iPhone Duo 스크린샷 관련 제출 요구사항도 안내하고 있으므로 3월 출시 준비 중 함께 마련하는 것을 권고합니다. [App Store Connect 변경 기록](https://developer.apple.com/help/app-store-connect/release-notes/)

---

# 11. 2027년 1~3월 단계별 실행 계획

아래 명령은 향후 업그레이드 작업용입니다. 이번에는 실행하지 않았습니다.

| 기간 | 단계 | 수행 작업 | 통과 기준 |
|---|---|---|---|
| 1/4~1/8 | 기준선 확보 | 56 소스·lockfile·기존 배포 상태 보존, 실기기 기준 동작 기록 | 현재 동작과 알려진 문제 구분 |
| 1/11~1/15 | 57 중간 검증 | Expo·RN 의존성 조정, doctor, Jest, export | JS 및 패키지 문제 분리 |
| 1/18~1/29 | 58 본격 전환 | React, Babel, 위젯, 플러그인, 패치 검토 | 양 플랫폼 네이티브 생성 성공 |
| 2/1~2/12 | Android 집중 검증 | 로컬 Release APK, R8, 16KB, 위젯 및 알림 | Release 실기기 핵심 기능 통과 |
| 2/8~2/19 | iOS 집중 검증 | Xcode 27, UIScene, 서명, TestFlight | 실행·차단·Live Activity·소리 통과 |
| 2/15~2/19 | 진행 여부 결정 | 58 유지 또는 57 비상 전환 | 출시 경로 확정 |
| 2/22~3/5 | 출시 후보 검증 | 기존 앱 위 업데이트, 오프라인 첫 실행, OTA 분리 | 데이터 손실 및 필수 기능 장애 없음 |
| 3/8~3/12 | 심사 제출 | 양대 스토어 제출 | 제출 완료 및 경고 확인 |
| 3/15~3/19 | 공개 목표 | 한국 스토어 공개 및 초기 지표 관찰 | 양대 스토어 공개 |
| 3/22~3/31 | 여유 기간 | 재심사·긴급 수정·추가 빌드 | 4월 이전 대응 완료 |

## 단계 A. 기존 상태 보존

별도 업그레이드 작업 공간을 만들고 기존 SDK 56은 OTA 유지보수용으로 남겨둡니다.

1월 착수 당시의 최신 공개 버전을 다시 확인해야 합니다. 지금의 1.0.46이 그때까지 유지된다고 단정할 수는 없습니다.

현재 공개된 앱과 저장소 HEAD 사이의 OTA 차이도 기록합니다.

## 단계 B. 57 중간 검증

```bash
npx expo install expo@^57.0.0 --fix
npx expo-doctor@latest
npx expo install --check
npm test -- --runInBand
npx expo export --platform android
npx expo export --platform ios
```

확인할 것은 다음과 같습니다.

- 의존성 중복 및 peer dependency
- apple-targets 패치 적용 여부
- postinstall 우회 코드 적용 여부
- 기존 Jest 회귀 테스트
- 양 플랫폼 JS 번들 생성

이 단계에서는 EAS를 사용하지 않습니다.

## 단계 C. 58 전환

같은 방식으로 SDK 58을 설치한 뒤 다음 항목을 추가 검증합니다.

- React와 react-dom override 정렬
- Android 위젯 호환 버전
- WorkManager 강제 버전 검토
- AGP 9 및 Kotlin 변경
- ExpoModulesCore 자동 연결
- R8 설정 중복
- 새 UIScene 생성
- 앱과 위젯 익스텐션의 권한·타깃

네이티브 프로젝트를 다시 생성한 뒤 생성 결과를 확인해야 합니다. `expo config --type introspect`도 도움이 되지만, 위험 모드 플러그인이 실제 작성하는 파일은 생성된 프로젝트에서 확인해야 합니다.

[Expo 공식 업그레이드 절차](https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/)

## 단계 D. Android 로컬 Release 검증

Windows에서 기존에 사용한 로컬 Gradle 빌드 경로를 우선 활용합니다.

```powershell
.\gradlew.bat :app:checkReleaseDuplicateClasses
.\gradlew.bat :app:assembleRelease
.\gradlew.bat :app:bundleRelease
```

기존 `scripts/check-r8.ps1:20-89`를 활용해 DEX, mapping, R8 metadata의 일치 여부와 최적화 수치를 검사합니다.

AGP 9에서는 산출물 경로나 메타데이터 형식이 달라질 수 있으므로 `eas.json:44-47`의 보관 경로도 다시 확인합니다.

기존 프로젝트의 합격 기준은 난독화·최적화·축소 각각 25% 이상입니다. `scripts/check-r8.ps1:10,79-87`

## 단계 E. iOS 검증

Mac을 이용할 수 있다면 Xcode 27 로컬 빌드 및 시뮬레이터 검증을 먼저 진행합니다.

Windows 환경만 사용한다면 Android 검증과 양 플랫폼 JS 검증을 끝낸 뒤 첫 iOS EAS 빌드를 진행하는 순서가 효율적입니다.

iOS 시뮬레이터만으로는 FamilyControls, 실제 잠금 감지, Live Activity, 오디오 세션을 충분히 확인할 수 없습니다. 최종 판정은 TestFlight 실기기에서 해야 합니다.

---

# 12. 실기기 확인 목록

## 공통 필수

- [ ] 1.0.46 또는 착수 당시 최신 공개판 위에 업데이트
- [ ] 공부 기록, 과목, 설정, 목표, D-Day 유지
- [ ] 기존 스터디룸 계정과 가입 상태 유지
- [ ] 신규 설치 후 인터넷 없이 첫 실행
- [ ] 카운트다운·카운트업·뽀모도로·연속 모드
- [ ] 일시정지 후 재개, 타이머 도중 앱 종료 후 복원
- [ ] 자정 및 공부일 변경 시각 통과
- [ ] 기존 예약 플래너 알림 유지
- [ ] 사진·음성 포함 백업과 복원
- [ ] 사용자 지정 폰트, 다크모드, 태블릿 확대 표시

## iOS 필수

- [ ] iOS 27에서 최초 기동 및 재기동
- [ ] 가능한 범위에서 iOS 16.4~17 구버전 실행 확인
- [ ] 울트라집중 권한 요청·거부·재승인
- [ ] 차단 앱 선택 및 허용 앱 선택
- [ ] 집중 시작 시 차단, 종료 시 해제
- [ ] 잠금 버튼으로 화면을 꺼도 이탈 집계 없음
- [ ] 다른 앱으로 이동하면 정상 이탈 처리
- [ ] 통화·제어센터·알림센터 이용 후 정상 복귀
- [ ] 화면 밝기 복원
- [ ] Live Activity 시작·일시정지·재개·종료
- [ ] 강제 종료 후 Live Activity 중복 생성 방지
- [ ] 위젯 5종 표시 및 데이터 갱신
- [ ] 앱이 꺼진 상태와 켜진 상태 모두에서 위젯 딥링크
- [ ] iPad 및 가변 화면 크기에서 레이아웃 확인

## Android 필수

- [ ] 삼성 갤럭시 실기기와 가능한 범위의 다른 제조사 기기
- [ ] Android 13 이상 알림 권한 허용·거부
- [ ] 정확한 알람 권한 허용·제한
- [ ] 화면 고정 시작·해제
- [ ] 화면 고정 중 타이머 완료 진동·알림음
- [ ] 잠금화면 상시 타이머의 증가·감소·정지 표시
- [ ] 절전·Doze 상태에서 완료 알림
- [ ] 앱 종료 상태에서 위젯 5종 표시
- [ ] 위젯 할 일 체크 후 앱 재실행 결과 일치
- [ ] 타이머 종료 시 홈 화면 위젯 갱신
- [ ] 16KB 페이지 환경에서 설치 및 실행
- [ ] Play의 지원 기기 감소·DEX·16KB 경고 확인

## 집중 사운드 별도 필수

- [ ] 재생 중 다른 소리로 즉시 전환
- [ ] 짧은 간격으로 10회 이상 연속 변경
- [ ] 전환 직후 일시정지
- [ ] 소리 겹침과 무음 현상 없음
- [ ] 음량 변경 시 이전 소리까지 통제되는지 확인
- [ ] 화면 잠금 후 3분·10분·30분 재생
- [ ] 블루투스 이어폰 연결·해제
- [ ] 전화 수신과 통화 종료
- [ ] 오답노트 녹음 시작·취소·실패·정상 저장 후 복귀
- [ ] 타이머 종료와 앱 종료 후 남는 소리 없음

---

# 13. EAS 빌드를 아끼는 방법

## 권장 빌드 예산

| 단계 | Android EAS | iOS EAS |
|---|---:|---:|
| SDK 57 중간 검증 | 0 | 0 |
| SDK 58 JS·설정·로컬 검증 | 0 | 0 |
| 최초 스토어 호환 후보 | 1 | 1 |
| 네이티브 수정 재빌드 여유 | 1 | 1~2 |
| **예상 합계** | **1~2회** | **1~3회** |

**총 2~5회가 목표 예산**입니다. 실제 소모 횟수를 보장할 수는 없습니다.

핵심은 다음과 같습니다.

1. Android 미리보기 APK는 가능한 한 로컬 Gradle에서 생성합니다.
2. SDK 57에는 별도 EAS 빌드를 배정하지 않습니다.
3. Android production AAB를 Play 내부 테스트에 올리고 통과한 동일 산출물을 정식 트랙으로 승격합니다.
4. iOS도 App Store 배포용 빌드를 TestFlight에서 검증하고 통과한 동일 빌드를 심사에 사용합니다.
5. 네이티브 변경이 없는 테스트 중 JS 수정은 호환되는 OTA를 활용합니다.
6. 처음 설치했을 때 반드시 필요한 수정은 최종 내장 번들에 포함합니다.

특히 다음 스크립트에 주의해야 합니다.

`scripts/build-release.ps1:11-15`

`-BuildId`를 주면 기존 빌드를 조회하지만, 생략하면 **새 EAS 빌드를 시작합니다.** 기존 산출물의 다운로드나 R8 검사만 다시 할 때는 반드시 기존 빌드 ID를 이용해야 합니다.

---

# 14. OTA 런타임 분리 시점과 운영 방안

현재 설정은 다음과 같습니다.

`app.config.js:20-23`

```js
runtimeVersion: { policy: 'appVersion' }
```

이 방식은 앱 버전 문자열로 호환 런타임을 결정합니다.

[Expo Runtime Versions 공식 문서](https://docs.expo.dev/eas-update/runtime-versions/)

## 이번 업그레이드에서 가장 중요한 원칙

**SDK를 올린 바이너리에 기존 1.0.46 런타임을 그대로 사용하면 안 됩니다.**

SDK 변경으로 네이티브 API와 Hermes·RN 런타임이 달라지므로 기존 앱에 새 JS가 전달되거나 새 앱에 기존 JS가 전달되는 상황을 막아야 합니다.

예를 들어 출시 버전을 1.0.47로 정했다고 가정하면 다음과 같습니다.

| 구간 | 1.0.46 | 1.0.47 |
|---|---|---|
| SDK 58 개발 중 | 공개판·기존 OTA 유지 | 개발 중 |
| 신규 TestFlight·내부 테스트 시작 | 기존 OTA | 신규 런타임 시작 |
| 한쪽 스토어 먼저 출시 | 기존 사용자 | 신규 사용자 |
| 양쪽 스토어 출시 | 미업데이트 사용자 | 업데이트 사용자 |
| 기존판 지원 종료 후 | 필요 시 긴급 수정 | 기본 OTA |

1.0.47은 설명을 위한 예시입니다. 실제 착수 당시의 다음 버전을 사용해야 합니다.

### 정확히 언제 갈라지는가

버전이 다른 앱을 빌드해 설치하는 순간부터 별도 런타임이 존재합니다. 스토어 공개까지 기다릴 필요가 없습니다.

현재 `eas.json:27-40`을 보면 testflight와 production 모두 `production` 채널을 사용합니다.

따라서 **TestFlight도 운영 OTA 대상이 될 수 있습니다.**

또한 SDK 57 시험판과 SDK 58 시험판을 동일한 앱 버전·동일한 채널로 배포하지 않는 것이 중요합니다. 서로 다른 네이티브 런타임이 같은 appVersion을 공유하게 됩니다.

## 기존 OTA를 두 번 내는 방법의 주의점

기존 저장소에는 `app.config.js:13`, `docs/release-next-build-checklist.md:53`에서 1.0.45와 1.0.46을 위한 이중 OTA 운영 기록이 있습니다.

이번에는 SDK 자체가 다르므로 별도 작업 공간을 유지하는 것을 권고합니다.

| 작업 공간 | 역할 |
|---|---|
| SDK 56 유지보수 브랜치 | 구버전 바이너리용 OTA 생성 |
| SDK 58 출시 브랜치 | 신버전 바이너리용 OTA 생성 |

공통 JS 수정이 필요하면 수정 내용을 양쪽에 적용한 뒤 **각 SDK의 의존성과 번들러로 별도 생성**해야 합니다.

SDK 58 작업 공간에서 앱 버전만 1.0.46으로 잠시 낮춰 SDK 56 사용자에게 배포하는 방식은 피해야 합니다.

기존 1.0.45 사용자가 계속 남아 있다면 일시적으로 관리 대상 런타임이 세 개가 될 수도 있습니다.

또한 현재 Expo 문서에서는 SDK 55 이상 OTA 배포 시 `--environment` 지정이 필요합니다. 향후 배포 절차에는 운영 환경을 명시하는 것이 좋습니다.

[Expo 환경변수 및 Update 공식 안내](https://docs.expo.dev/eas/environment-variables/usage/)

---

# 15. 최종 위험 우선순위

| 우선순위 | 항목 | 출시 전 합격 조건 |
|---|---|---|
| P0 | iOS 27 앱 기동 | 신규 설치·업데이트·재실행 모두 성공 |
| P0 | 울트라집중 및 잠금 판정 | 선택창, 차단·해제, 잠금·전화 구분 정상 |
| P0 | 집중 사운드 | 교체 무음·겹침·잔존 재생 없음 |
| P0 | Android R8 및 타이머 | Release 상태에서 상단바·잠금화면·완료 알람 정상 |
| P0 | 기존 데이터와 OTA | 기록 손실 없음, 런타임 간 오배포 없음 |
| P1 | Android 위젯·WorkManager | 프로세스 종료 상태에서도 갱신·클릭 성공 |
| P1 | iOS 위젯·Live Activity | 서명·위젯 5종·실시간 표시 정상 |
| P1 | 16KB 및 Play 지원 기기 | 신규 정렬·필수 하드웨어 경고 없음 |
| P1 | 알림 | 완료·이탈·보고서·예약 알림 정상 |
| P2 | 폰트와 화면 크기 | 기존 디자인과 사용성 유지 |

**최종 판단은 SDK 58입니다.** 57은 변경량이 적다는 장점이 있지만, 직접 작성한 `FocusShieldModule.swift:335`가 바로 SDK 57의 알려진 UIScene 호환성 문제에 연결됩니다. 58에서 늘어나는 Android 검증 부담을 1월부터 로컬 빌드로 줄이는 쪽이 이번 앱에는 더 합리적입니다.

---

# 확인하지 못한 것

읽기 전용 조사 범위에서 다음 사항은 확정할 수 없었습니다.

- Apple의 2027년 4월 요구사항이 시행되는 정확한 날짜
- 실제 1.0.46 iOS 빌드에 사용된 Xcode 이미지와 빌드 로그
- SDK 57의 `currentViewController()` 문제가 열공메이트 실기기에서 재현되는지 여부
- 2027년 착수 시점의 SDK 57·58 최신 패치와 EAS 이미지 구성
- `@bacons/apple-targets` 4.0.7 및 현재 패치의 실제 Xcode 27 컴파일·서명 성공 여부
- Android 위젯 0.26.x 적용 후 WorkManager의 최종 의존성 해석 결과
- SDK 58에서 직접 만든 모듈 넷의 컴파일 및 실기기 동작
- SDK 58 오디오 세션 변경으로 기존 사운드 문제가 완전히 사라졌는지 여부
- 새 Release AAB의 실제 R8 비율, 전체 `.so`의 16KB 적합성 및 Play 경고
- 기존 사용자들의 런타임별 잔존 비율과 실제 EAS 잔여 빌드 횟수

저장소의 코드·설정·패치·문서와 공식 소스를 대조한 사전 조사 결과입니다. **저장소 변경과 EAS 빌드 소모는 없습니다.**