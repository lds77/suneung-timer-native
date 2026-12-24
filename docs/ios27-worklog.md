# Claude Duet 작업 기록 — iOS 27 대비 정리 (열공메이트)

가지: `claude/ios27-prep` · 기준: `sdk56` `bd7140b` · 작성: 2026-12-24 (KST)
**main·sdk56에는 아무것도 합치거나 올리지 않았다.** 앱 코드·`app.config.js`·`plugins/`·`patches/`도 그대로다. 글만 있다.
(같은 날 다른 `claude/` 가지가 `docs/claude-duet-worklog.md`를 쓰고 있어, 부딪히지 않게 따로 둔 파일이다.)

## 이번에 가져갈 것

### 1. 받는 법

```
git fetch origin claude/ios27-prep
git log --oneline origin/sdk56..origin/claude/ios27-prep
```

문서 커밋뿐이고 모두 새 파일이라 `cherry-pick`해도 안 부딪힌다.
(`.gitignore`가 `docs/` 바로 아래의 글만 허락해서 글은 `docs/`에, 패치는 `docs/ios27/`에 두었다.)

| 파일 | 무엇 |
|---|---|
| `docs/ios27-prep-2026-12-24.md` | 본문. `docs/sdk58-upgrade-research-2026-12-14.md`에서 틀렸거나 낡은 곳, 새로 찾은 것과 고칠 코드, 순서, 허락받을 것, 폰 확인 목록, 확인 못 한 것 |
| `docs/ios27/01-sdk58.patch` | `app.config.js`, `plugins/withAndroidWorkManagerFix.js`, `package.json`, `App.js`, `src/hooks/useAppState.js`, `eas.json`, `codemagic.yaml`. **SDK 58과 함께만** |
| `docs/ios27/.gitattributes` | 윈도우에서도 패치를 LF로 받게 |

**언제**: 사용자 결정(12/24 통화) — 먼저 할 다른 일 **뒤**, 늦어도 3월에는 시작. 지금은 읽어만 두면 된다.

### 2. 못 한 검증

- `npm ci`·`npm test`·`expo export`·prebuild·모든 빌드: **못 돌림**(부품 설치는 사용자 허락이 필요해서 안 했다).
- 폰 확인 안 함.
- 한 것: 패치가 `sdk56`, `claude/small-fixes-1224`, `claude/planner-reminder-daychange`에 각각 `git apply --check`로 붙음 · 고친 `app.config.js`가 읽히고 보존 규칙 세 줄이 나옴 · 고친 플러그인을 대역으로 돌려 봄 · `apple-targets` 패치가 5.0.0에도 붙음 · 부품의 npm 원본과 우리가 쓰는 함수를 대조.

### 3. 바꾼 것

앱에는 없음. 제안만 있다.

### 4. 위험한 곳 (제안을 넣을 때)

1. **안드로이드 스토어 판만 켜자마자 죽는 사고**(본문 3-1). 디버그 판과 Expo 개발 앱으로는 안 보인다. R8을 켠 APK를 폰에서 완전히 닫았다 켜 보기 전에는 믿지 말 것.
2. 위젯 라이브러리가 0.20에서 0.26으로 여섯 판을 건너뛴다. 크기와 누름 처리가 바뀌었다(본문 3-3).
3. 새 빌드는 앱 버전을 반드시 올릴 것 — 같은 버전이면 옛 사용자용 OTA가 새 네이티브로 간다.

### 5. PC에 부탁

- 지금: 없음. 읽어 두고 아래 「열린 질문」의 답변 칸만 채워 주면 된다.
- 시작할 때: 본문 5절의 「그때 다시 확인할 것」부터.
- `docs/sdk58-upgrade-research-2026-12-14.md` 맨 위에 「틀린 곳과 채운 곳은 `docs/ios27-prep-2026-12-24.md`」 한 줄을 적어 두면 좋겠다(Duet는 그 글을 안 고쳤다).

### 6. 폰 확인 순서

본문 7절(먼저 볼 것) → 조사 12절(전체 목록). 안드로이드는 R8을 켠 판으로.

### 7. 미룬 것과 이유

- 창 크기가 바뀔 때 켤 때 폭에 굳는 네 곳(본문 3-7): 지금도 보통 폰에서는 문제가 없고 시험하지 못해, 코드만 적고 패치에는 안 넣었다.
- `apple-targets` 5.0.0, `react-native-zip-archive` 새 판: 지금 판으로 막히는 것이 없어 이번 일과 섞지 않는다.

### 8. 열린 질문

- 질문: 안 쓰는 부품 여섯(본문 3-8)을 이 판에서 함께 뺄까? 특히 `react-native-gesture-handler`(2 → 3 큰 판). Duet의 추천은 빼기.
  > **PC 답변:** (대기 중)
- 질문: 57 중간 단계를 거칠까, 바로 58로 갈까? 시작이 3월이면 바로 가는 쪽이 현실적이라고 본다.
  > **PC 답변:** (대기 중)
