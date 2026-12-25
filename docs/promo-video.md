# 홍보 영상 만들기

실제 앱 화면 캡처와 자막 파일로 가로(1920×1080)와 세로(1080×1920) 영상을 만든다. 길이 22.8초, 60프레임, 소리 포함.
앱 코드와 `package.json`에는 손대지 않는다. 만든 영상은 깃에 넣지 않는다(`store/promo-video/out/`).

## 뽑기

`ffmpeg`가 PATH에 있거나 `FFMPEG`에 그 위치를 적어야 한다. Node 22 이상. 그리는 길은 둘이고 그림은 같은 코드(`promo-video-stage.mjs`·`promo-video-story.mjs`)가 그린다.

**이 PC(윈도)에서 — 깔린 크롬으로 그린다. 새로 깔 것이 없다.**

```
CANVAS=chrome TEMP='C:\tmp\pvtmp' TMP='C:\tmp\pvtmp' node scripts/promo-video.mjs student wide --jobs=3
```

- 화면 없는 크롬을 띄워 이 컴퓨터 안(127.0.0.1)에서만 주고받는다. 크롬이 다른 곳에 있으면 `CHROME`에 위치를 적는다. 하는 일은 `scripts/promo-video-chrome.mjs`에 있다.
- 임시 폴더는 한글이 없는 자리로, 1GB쯤 비어 있어야 한다. 한 편에 2분 30초쯤 걸렸다(코어 4개).

**리눅스나 맥에서 — 그리는 도구 하나를 저장소 바깥에 깐다.**

```
mkdir ../promo-tools && cd ../promo-tools && npm init -y && npm i @napi-rs/canvas
CANVAS=../promo-tools/node_modules/@napi-rs/canvas node scripts/promo-video.mjs student
```

| 하고 싶은 것 | 덧붙일 것 |
|---|---|
| 한쪽만 | `wide` 또는 `tall` |
| 그 순간의 그림만 | `--still=1.8,9.8` |
| 썸네일 | `--thumb --scale=2` |
| 4K(유튜브에 올릴 때) | `--scale=2` |
| 화면이 아직 없는 판의 글자리 보기 | `--draft --still=1` (DRAFT가 찍힌다) |

판은 `student`(학생)와 `gongsi`(공시생) 둘이다. 한쪽을 뽑는 데 코어 4개에서 1~2분 걸렸다.

## 고치기

| 무엇 | 어디 |
|---|---|
| 자막 | `store/promo-video/captions/<판>.json` (`/`는 줄 바꿈, `{ }`는 형광펜) |
| 앱 화면과 자를 자리 | `store/promo-video/shots/<판>.json` (자리는 모두 너비 1080 기준) |
| 장면 순서와 박자 | `scripts/promo-video-story.mjs`의 `AT`, `CUE` (한 박 0.6초) |
| 그리는 법 | `scripts/promo-video-stage.mjs` |
| 소리 | `scripts/promo-video-sound.mjs` (모두 계산으로 만든다. 가져온 음원이 없다) |

화면은 그림(`file`)이나 녹화(`file`이 mp4, `from`·`dur`·`fps`·`at`)로 넣는다. 캡처가 빠지면 만들지 않고 멈춘다.

## 지킬 것

- 화면을 지어내지 않는다. 자르고 확대하고 누른 표시만 얹는다.
- 화면 속 이름과 기록은 지어낸 것만 쓴다.
- 가격, 순위, 합격 약속, 다른 앱 이름을 자막에 넣지 않는다.
- 새로 뽑으면 휴대폰 크기로 줄여서 글자가 잘리거나 가려지지 않는지 본다.
- 영상은 사용자가 먼저 보고, 올리는 일은 따로 허락받는다.

## 지금 상태

2026-12-24 밤 PC(윈도)에서 네 편을 뽑았다. 넷 다 22.8초·60프레임, 소리 크기 -14 LUFS.

- `student`: 움직이는 타이머 화면(`raw/student`의 녹화)으로 바꿨다. 폰 잠금 장면은 50:00에서 초가 줄어드는 녹화, 점수 장면은 평가를 누르기 앞뒤 두 장(89점 → 92점)이다.
- `gongsi`: 공시 과목과 100분 계획으로 채운 화면. 점수는 95점 → 98점.
- 잔디 화면은 12/25 업데이트에 들어가는 판으로 찍었다. 그 전 판은 「10월」이 두 줄로 나뉘어 보인다.
- 화면은 가상 폰에서 `scripts/promo-video-shots.cjs`와 `scripts/promo-video-flows.cjs`로 찍었다. 이름과 기록은 모두 지어낸 것이다.

- 유튜브에 붙일 글, 고를 설정, 쓸 곳은 `docs/promo-video-youtube.md` (2026-12-25).

## 쓴 것과 출처

- 글꼴 Pretendard: SIL Open Font License 1.1 (`store/promo-video/fonts/OFL.txt`)
- 곰: 앱 아이콘에서 오려 냄. 나머지 그림은 모두 이 저장소의 앱 화면이다.
