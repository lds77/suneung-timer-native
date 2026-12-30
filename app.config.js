const IS_PREVIEW = process.env.APP_VARIANT === 'preview';

// iOS 위젯(WidgetKit) ↔ 앱 데이터 공유용 App Group.
// preview/prod 공통으로 하나만 사용 (App Group은 bundleId와 독립적으로 팀에 등록됨).
const APP_GROUP = 'group.com.yeolgong.timer';

// 앱 이름·권한 문구·위젯 이름의 언어별 글 (해외 출시 준비 — 한국어는 이 파일에 적힌 글이 원본이다)
const nativeTexts = require('./i18n/native');

module.exports = {
  expo: {
    name: IS_PREVIEW ? '열공메이트(테스트)' : '열공메이트',
    slug: 'yeolgong-timer',
    version: '1.0.48', // 1.0.48(iOS build68 · 안드 vc84 — 83은 한국판 1.0.47을 다시 만들 때 쓴다) = 다른 나라에 처음 여는 판(열아홉 말). 한국 앱의 1.0.47(안드 vc82, 태블릿 가로)까지 모두 들어 있다
    //   ★런타임이 다시 갈린다 — 이 판부터 두 폰 모두 1.0.48
    // 1.0.47(iOS build67, 2026-12-14) = 아이폰에서 화면을 끄면 집중 사운드가 멈추던 것. 안드로이드 빌드는 없다.
    //   ★런타임이 갈린다 — iOS 1.0.47 · 그 밖은 1.0.46·1.0.45. OTA는 version을 바꿔 가며 따로 쏠 것
    // 1.0.46(iOS build66 · 안드 vc81, 2026-12-09) = 1.0.45 + OTA 셋(77fccbf8·a972755f·6c384c0a)의 JS를 스토어 판에 싣는다 — 네이티브 변경 없음.
    //   1.0.45 스토어 판에 집중 사운드 겹침 버그가 들어 있어, OTA를 받기 전 첫 실행(새 설치·스토어 업데이트)을 막으려는 판이다.
    //   ★런타임이 1.0.45/1.0.46으로 갈린다 — 1.0.45 사용자가 남아 있는 동안 OTA는 두 번 쏠 것
    // 1.0.45(iOS build65 · 안드 vc80) = 라운지 같이 앉기·함께한 시간 + 새 집중 사운드(2026-12-02). 1.0.44는 두 플랫폼 모두 출시(11/17·11/24)
    platforms: ['ios', 'android'], // web 제외 — SDK 56 eas update가 web 번들까지 export 시도하는 것 방지
    scheme: 'yeolgong',           // 위젯 딥링크용 (yeolgong://start?subjectId=...)
    // OTA(EAS Update): JS-only 수정을 스토어 심사 없이 배포.
    // 이 설정이 포함된 빌드(안드 1.0.33+, iOS 빌드 42+)부터 동작.
    // 배포: eas update --channel production --message "..." (같은 앱 버전에만 적용됨 — appVersion 정책)
    runtimeVersion: { policy: 'appVersion' },
    updates: {
      url: 'https://u.expo.dev/ff1ee02a-77f5-4799-96d9-accb8eab8b36',
      fallbackToCacheTimeout: 0, // OTA 확인이 느려도 기존 번들로 즉시 시작 (시작 지연 없음)
      // ★켤 때 네이티브가 스스로 묻지 않는다 (2026-12-26)★ — 물을 때마다 설치 번호가 Expo로 간다. 한국어 화면일 때만
      //   src/utils/updateCheck.js가 대신 묻는다. 시작하다 오류로 꺼진 뒤에는 이 설정이어도 네이티브가 한 번 묻는다
      checkAutomatically: 'ON_ERROR_RECOVERY',
    },
    orientation: 'portrait', // 폰과 아이폰. 안드로이드 태블릿은 plugins/withTabletRotation이 풀어 준다
    icon: './assets/icons/app-icon.png',
    userInterfaceStyle: 'light',
    splash: {
      image: './assets/splash.png',
      resizeMode: 'contain',
      backgroundColor: '#F8F5FC',
    },
    assetBundlePatterns: ['**/*'],
    ios: {
      supportsTablet: true,
      bundleIdentifier: IS_PREVIEW ? 'com.yeolgong.timer.preview' : 'com.yeolgong.timer',
      // build60 = 1.0.42 (2026-10-14): build59 + 세부 항목 입력 개선 2건(560026e·3df353e — 끝에 항상 빈 칸 하나).
      //           안드 vc74와 같은 커밋에서 빌드해 두 플랫폼 코드를 맞춘다(사용자 결정). build59는 심사에 쓰지 않는다
      // build59 = 1.0.42 (2026-10-13): 할 일 세부 항목(체크리스트) — 사용자 메일 피드백.
      //           공유 JS만 바뀌었고 네이티브 변경 없음. 안드 vc74(1.0.42)가 나가면 런타임이 다시 합쳐진다
      // build58 = 1.0.41 (2026-08-25): ★코드 변경 없음 — App Store 부제·키워드 교체만을 위한 빌드★
      //           build57 이후의 앱 소스는 전부 OTA 3회(08-05·08-10·08-23)로 이미 라이브다.
      //           iOS 키워드·부제는 **새 버전 제출과 함께만** 바뀌므로 빌드가 필요했을 뿐이다.
      //           ※이 버전 올림으로 iOS 런타임만 1.0.41이 된다 — 안드는 1.0.40(vc72)에 남아
      //             OTA가 다시 갈라진다. 다음 OTA는 런타임별로 두 번 쏠 것(체크리스트 0-AAAAH)
      // build57 = 1.0.40 (2026-08-03): 시간 입력 개편(네모 입력창) + 스터디룸 2건 +
      //           첨부 백업 제외 + 사진 포함 백업(zip) + 오답노트 음성 메모.
      //           ★iOS는 이 전부가 미검증 — 먼저 TestFlight로 확인하고, 심사 제출은 1.0.39 승인 후★
      // build56 = 1.0.39 재빌드 (2026-08-01): '다른 앱 → 화면 끔'에서 이탈 알림·카운트가
      //           통째로 누락되던 문제 (네이티브 취소 창 + 잠금 전 구간 계산). ★Swift 변경 있음★
      // build55 = 결과 모달 시간 수정 iOS 미표시(형제 Modal) 수정
      //           + 계획 타이머 결과 모달을 5분 규칙으로 통일 (실기기 검증 통과).
      // build54 = 이탈 판정을 첫 알림에서 파생(iOS 30초) + 울트라 문구 정정 (실기기 검증 통과).
      // build53은 TestFlight에 올라갔으나 이탈 판정 수정 전이라 폐기 — ASC는 같은 buildNumber 재업로드를 막는다.
      // build52=1.0.36, 1.0.37·1.0.38은 iOS 미빌드
      // build63 = 1.0.44 (2026-11-15 빌드·11/17 출시): 라운지 온기 — 앱 코드는 sdk56(aea0ff4)과 같고 버전 두 줄만 달랐다.
      //           아스트라가 저장소 밖 임시 사본에서 빌드해 기록이 없었다(11/23 찾아 로컬 태그 ios-1.0.44-b63-snapshot으로 보존)
      // build62 = 1.0.44 진단 전용(0cc487f) — 심사에 안 냄
      // build64 = 1.0.45 (2026-12-02): 라운지 같이 앉기·옆자리·함께한 시간 + 새 집중 사운드 10가지. 할 일 변경 전이라 심사에 안 낸다
      // build65 = 1.0.45 (2026-12-03): 64 + 할 일의 하루(기본 새벽 4시)·못 한 일·월간 달력(c8b4d03·c831167, 12/1 Play 리뷰 반영). 심사 후보
      // build66 = 1.0.46 (2026-12-09): 65 + 12/5·12/7·12/9 OTA의 JS(집중 사운드 해제·라운지 1~4층·함께한 시간 4차). 네이티브는 65와 같다
      // build67 = 1.0.47 (2026-12-14): 백그라운드 오디오 선언 + 배경에서 주기 작업 쉬기(useAppState iosInBackground)
      // build68 = 1.0.48: 해외판 — 위젯과 잠금화면의 열아홉 말(Swift 변경 있음)
      buildNumber: '68',
      // 위젯 익스텐션 타겟 서명을 위해 필요 (Apple Developer 팀 ID)
      appleTeamId: process.env.APPLE_TEAM_ID || undefined,
      entitlements: {
        // iOS 홈 화면 위젯 데이터 공유 (App Group)
        'com.apple.security.application-groups': [APP_GROUP],
        // ※ 아래 두 entitlement는 프로비저닝 프로파일에 capability가 있어야 서명됨 —
        //   Apple 로그인(2FA) 상태의 eas build에서 capability 동기화 + 프로파일 재생성 필요 (빌드 44에서 수행)
        // 이탈 넛지의 방해금지 뚫기 (Time Sensitive 알림):
        'com.apple.developer.usernotifications.time-sensitive': true,
        // 울트라집중 앱 차단 (Screen Time / FamilyControls — 2026-07-05 계정 승인):
        'com.apple.developer.family-controls': true,
      },
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        // 앱 기본 언어를 한국어로 선언 — 미선언 시 App Store가 언어를 English로 표시(검색·인상 손해).
        // 네이티브 설정이라 OTA 불가, 빌드 53+부터 반영됨
        // ★2026-12-24부터 기본 언어는 영어다★ — 아이폰은 폰의 언어가 목록에 없을 때(예: 스웨덴어) 이 언어를 쓴다.
        //   한국 아이폰은 목록의 'ko'와 ko.lproj(맨 아래 locales)를 찾으므로 전과 같다. 'ko'는 빼지 말 것
        CFBundleDevelopmentRegion: 'en',
        CFBundleLocalizations: nativeTexts.localizations,
        // 집중 사운드는 화면을 꺼도 나와야 한다 — 이 선언이 없으면 아이폰은 화면이 꺼지는 순간 소리를 끊는다(1.0.46까지).
        // ★선언하면 소리가 나는 동안 앱이 배경에서 계속 돈다 — 주기 작업을 더할 때는 iosInBackground()를 볼 것
        UIBackgroundModes: ['audio'],
        // 집중 타이머 Live Activity (자체 ActivityKit — modules/live-activity + targets/widgets)
        NSSupportsLiveActivities: true,
        // 오답노트 사진 첨부 (expo-image-picker) — 촬영/앨범. 사진은 기기 내 앱 폴더에만 저장, 외부 전송 없음.
        NSCameraUsageDescription: '오답 문제를 사진으로 찍어 오답노트에 첨부할 때 사용해요. 사진은 이 기기에 저장돼요.',
        NSPhotoLibraryUsageDescription: '오답노트에 첨부할 사진을 앨범에서 고를 때 사용해요. 사진은 이 기기에 저장돼요.',
        // 오답노트 음성 메모 (expo-audio 녹음) — 기기 내 앱 폴더에만 저장, 외부 전송 없음
        NSMicrophoneUsageDescription: '오답 문제를 왜 틀렸는지 음성으로 남길 때 사용해요. 녹음은 이 기기에 저장돼요.',
      },
    },
    android: {
      // true: OS 자동백업(기기 잠금 암호화)으로 재설치 시 AsyncStorage(익명 uid+공부 데이터) 복원
      // — 계정 영속 1단계 (docs/account-persistence-design.md, 2026-07-19 사용자 승인)
      allowBackup: true,
      softwareKeyboardLayoutMode: 'pan',
      adaptiveIcon: {
        foregroundImage: './assets/icons/adaptive-icon.png',
        monochromeImage: './assets/icons/monochrome-icon.png', // 안드로이드 13+ 「테마 아이콘」
        backgroundColor: '#E4ECF7',
      },
      package: IS_PREVIEW ? 'com.yeolgong.timer.preview' : 'com.yeolgong.timer',
      // vc74 = 1.0.42 (2026-10-13 예정) — 할 일 세부 항목. 로컬 APK로 실기기 확인 후 빌드한다.
      //        (1.0.41은 iOS 전용 메타데이터 릴리스라 안드엔 건너뛴 번호다)
      // vc78: approved lounge warmth UI bundled for Play; keep runtime 1.0.43 for the live OTA.
      // vc79 = 1.0.44: R8 켜기 + 16KB datastore
      // vc80 = 1.0.45 (예정): 라운지 같이 앉기·함께한 시간 + 새 집중 사운드 — screen.portrait not-required 확인(체크리스트 0-AAAAR)
      // vc81 = 1.0.46 (2026-12-09): vc80 + 12/5·12/7·12/9 OTA의 JS. 네이티브는 vc80과 같다
      // vc82 = 1.0.47 (2026-12-27 준비): 새로 깐 사람이 처음 켤 때 보는 묶음을 바꾼다 — 스토어 판에 든 묶음은 업데이트로 못 고친다.
      //        첫 화면에 저절로 뜨던 알람 권한 창을 없앰 + 태블릿 가로 화면(withTabletRotation) + 12월 업데이트들의 JS
      // vc83 = 1.0.48: 해외판 — 위젯 글자 폭과 열아홉 말(Kotlin 변경 있음)
      versionCode: 84, // 1.0.40(vc72): 시간 입력 개편 + 스터디룸 2건 + 첨부 백업 제외(withAttachmentsNotBackedUp)
      //           + 사진 포함 백업(zip) + 오답노트 음성 메모(RECORD_AUDIO·withMicrophoneNotRequired).
      //           ★권한 추가 — Play 검토의 '지원 기기 변경사항' 반드시 확인(규칙 12)★
      // vc70=1.0.39(2026-08-01 제출, 심사 중): 화면 끄기/잠금은 이탈 아님 + 🔥모드 화면 꺼짐을 시스템에 맡김.
      // vc68=1.0.38(2026-07-29 승인·라이브), vc64=1.0.37.
      // vc66은 Play 검토에서 '기기 402대 지원 중단' 경고 — CAMERA 권한의 카메라 필수 암시 때문(미제출 폐기).
      // vc68부터 withCameraNotRequired 플러그인 적용 — 짝수 관행 유지
      permissions: [
        'VIBRATE',
        'RECEIVE_BOOT_COMPLETED',
        'SCHEDULE_EXACT_ALARM',
        'android.permission.USE_EXACT_ALARM',
        'android.permission.MODIFY_AUDIO_SETTINGS',
        'android.permission.CAMERA', // 오답노트 사진 촬영 (expo-image-picker). 앨범 선택은 시스템 피커라 권한 불필요
        'android.permission.RECORD_AUDIO', // 오답노트 음성 메모 (expo-audio 녹음)
                                           // ※마이크를 필수 하드웨어로 암시하므로 withMicrophoneNotRequired 필수 (규칙 12)
      ],
      // 뒤의 둘은 라이브러리가 끌고 오는데 앱은 쓰지 않는다(다른 앱 위에 표시 · 시스템 밝기 바꾸기 — 우리는 앱 창의 밝기만 바꾼다)
      blockedPermissions: ['android.permission.ACTIVITY_RECOGNITION', 'android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.WRITE_SETTINGS'],
    },
    plugins: [
      // 안드로이드 앱 이름·위젯 이름을 폰의 언어로. ★맨 앞에 둘 것★ — 앞에 적은 것이 나중에 돌아,
      // 아래 위젯 플러그인이 이름을 적은 다음에 고친다 (파일 주석 참고). 이 줄을 지우면 안드로이드는 전처럼 한국어만
      './i18n/withNativeTexts',
      './i18n/withWidgetPreviews', // 위젯 미리보기 그림도 폰의 언어로
      // SDK 56의 compileSdk/targetSdk 기본값(36) 사용. RN과 알림이 리소스를 이름으로 찾으므로
      // 리소스 축소는 기본값(false)으로 둔다. Play의 코드 축소는 아래 R8이 맡는다.
      ['expo-build-properties', {
        android: {
          enableMinifyInReleaseBuilds: true,
          // Expo AppLoaderProvider가 manifest meta-data의 문자열로 이 클래스를 로드한다.
          // core의 @DoNotStrip은 여기서는 생성자에만 붙어 있어 클래스 이름까지 보장하지 않는다.
          extraProguardRules: '-keep,allowoptimization class expo.modules.adapters.react.apploader.RNHeadlessAppLoader { public <init>(); }',
        },
      }],
      './plugins/withR8Optimize',
      './plugins/withShortObjectPaths', // SDK 58부터 윈도에서 네이티브 경로가 260자를 넘어 멈춘다(맥과 EAS에서는 차이가 없다)
      [
        'expo-notifications',
        {
          icon: './assets/icons/notification-icon.png', // 흰 그림 + 투명 바탕이어야 한다 — 앱 아이콘을 넣으면 상태 줄에 회색 네모로 보인다
          color: '#FF6B9D',
        },
      ],
      'expo-asset',
      'expo-font',
      'expo-sharing',
      'expo-status-bar',
      // Live Activity는 자체 ActivityKit 구현 사용: modules/live-activity(네이티브 모듈) +
      // targets/widgets/FocusLiveActivity.swift(UI — 홈 위젯과 같은 익스텐션).
      // ※expo-widgets는 빌드46 실기기에서 렌더 불가(빈 카드)로 폐기 (2026-07-09)
      [
        'react-native-android-widget',
        {
          widgets: [
            {
              name: 'StudyTime',                  // 코드에서 참조하는 위젯 이름
              label: '오늘 공부시간',
              description: '오늘 공부한 시간과 목표 달성률을 보여줘요',
              previewImage: './assets/widget-previews/en/StudyTime.png', // 폰의 위젯 목록과 「추가할까요?」 창에 보이는 모양
              minWidth: '70dp',                   // 1x1까지 축소 가능
              minHeight: '70dp',
              targetCellWidth: 2,                 // 기본 2x1
              targetCellHeight: 1,
              maxResizeWidth: '320dp',            // 2x2까지 리사이즈 허용
              maxResizeHeight: '200dp',
              resizeMode: 'horizontal|vertical',
              updatePeriodMillis: 1800000,        // 30분 주기 보조 갱신(자정 리셋 등)
            },
            {
              name: 'DDay',
              label: 'D-Day (시험 카운트다운)',
              description: '시험까지 남은 날을 임박한 순으로 보여줘요',
              previewImage: './assets/widget-previews/en/DDay.png', // 폰의 위젯 목록과 「추가할까요?」 창에 보이는 모양
              minWidth: '70dp',                   // 1x1까지 축소 가능
              minHeight: '70dp',
              targetCellWidth: 2,
              targetCellHeight: 2,                // 기본 2x2 (여러 시험 노출)
              maxResizeWidth: '320dp',
              maxResizeHeight: '260dp',           // 세로로 키워 더 많이 노출 가능
              resizeMode: 'horizontal|vertical',
              updatePeriodMillis: 1800000,
            },
            {
              name: 'SubjectLauncher',
              label: '과목 바로 시작',
              description: '즐겨찾는 과목을 눌러 바로 타이머를 시작해요',
              previewImage: './assets/widget-previews/en/SubjectLauncher.png', // 폰의 위젯 목록과 「추가할까요?」 창에 보이는 모양
              minWidth: '70dp',                   // 1x1까지 축소 가능
              minHeight: '70dp',
              targetCellWidth: 2,
              targetCellHeight: 2,                // 기본 2x2 (칩 그리드)
              maxResizeWidth: '320dp',
              maxResizeHeight: '200dp',
              resizeMode: 'horizontal|vertical',
              updatePeriodMillis: 1800000,
            },
            {
              name: 'TodayPlan',
              label: '오늘 계획',
              description: '플래너의 오늘 계획을 확인하고 눌러서 바로 시작해요',
              previewImage: './assets/widget-previews/en/TodayPlan.png', // 폰의 위젯 목록과 「추가할까요?」 창에 보이는 모양
              minWidth: '70dp',                   // 1x1까지 축소 가능
              minHeight: '70dp',
              targetCellWidth: 2,
              targetCellHeight: 2,                // 기본 2x2 (계획 목록)
              maxResizeWidth: '320dp',
              maxResizeHeight: '320dp',           // 세로로 키워 계획 더 노출 가능
              resizeMode: 'horizontal|vertical',
              updatePeriodMillis: 1800000,
            },
            {
              name: 'TodayTodo',
              label: '오늘 할 일',
              description: '오늘 할 일을 확인하고 위젯에서 바로 체크해요',
              previewImage: './assets/widget-previews/en/TodayTodo.png', // 폰의 위젯 목록과 「추가할까요?」 창에 보이는 모양
              minWidth: '70dp',                   // 1x1까지 축소 가능
              minHeight: '70dp',
              targetCellWidth: 2,
              targetCellHeight: 2,                // 기본 2x2 (할 일 목록)
              maxResizeWidth: '320dp',
              maxResizeHeight: '320dp',           // 세로로 키워 할 일 더 노출 가능
              resizeMode: 'horizontal|vertical',
              updatePeriodMillis: 1800000,        // 30분 주기 보조 갱신(자정 리셋 등)
            },
          ],
        },
      ],
      // iOS 홈 화면 위젯 (WidgetKit) — targets/widgets/ 의 Swift 코드를 익스텐션 타겟으로 추가.
      // Android에는 영향 없음(iOS prebuild 전용 플러그인).
      '@bacons/apple-targets',
      // androidx.work 중복 클래스 정렬 (SDK 56에서 발생 — 파일 주석 참고)
      './plugins/withAndroidWorkManagerFix',
      // androidx.datastore 1.3.0 — Firebase가 끌어오는 shared counter .so가 옛 NDK(r25c)라
      // Play 「16KB 기기에서 비정상 종료될 수 있음」 경고 (2026-11-19, 파일 주석 참고)
      './plugins/withDatastoreNdkFix',
      // 카메라를 선택 하드웨어로 선언 (CAMERA 권한이 카메라 필수를 암시해 Play 대상 기기가 줄던 문제)
      './plugins/withCameraNotRequired',
      // 마이크도 선택 하드웨어로 (RECORD_AUDIO가 마이크 필수를 암시 — 카메라와 같은 함정)
      './plugins/withMicrophoneNotRequired',
      // 세로 화면도 선택 하드웨어로 (세로 고정이 screen.portrait 필수를 암시 — 1.0.44 Play 빠른 검사, 파일 주석 참고)
      './plugins/withPortraitNotRequired',
      // 안드로이드 태블릿만 가로로 돌게 한다(폰은 세로 그대로) — 갤럭시탭에서 가로 배치를 볼 수 없던 것 (2026-12-27)
      './plugins/withTabletRotation',
      // 오답노트 첨부 폴더를 안드 클라우드 백업에서 제외 (25MB 상한 초과 시 백업 자체가
      // 실패해 재설치 후 uid·공부 데이터 복원이 조용히 깨지던 문제 — 파일 주석 참고)
      './plugins/withAttachmentsNotBackedUp',
    ],
    extra: {
      eas: {
        projectId: 'ff1ee02a-77f5-4799-96d9-accb8eab8b36',
      },
      // 스터디룸(같이 공부) — Firebase 웹 앱 설정 (웹 API 키는 공개 전제 — 보안은 RTDB rules).
      // 설계/설정 절차: docs/realtime-study-design.md. 비활성화하려면 null로.
      firebase: {
        apiKey: 'AIzaSyBXYFhftSloJTRClGPqdEugDLrfC-pjyqs',
        authDomain: 'yeolgong-1e5cf.firebaseapp.com',
        databaseURL: 'https://yeolgong-1e5cf-default-rtdb.firebaseio.com',
        projectId: 'yeolgong-1e5cf',
        appId: '1:495353537662:web:b87be3a2e0b86415c2642f',
      },
    },
  },
};

// 아이폰의 앱 이름·권한 문구를 폰의 언어로 (Expo가 <언어>.lproj를 만든다 — App Store의 「언어」 목록도 여기서 나온다).
// ★끌 때는 이 줄만 지우면 안 된다★ — 위의 CFBundleDevelopmentRegion·CFBundleLocalizations도 'ko'로 되돌릴 것
module.exports.expo.locales = nativeTexts.iosLocales(module.exports.expo);
