# 홍보 영상 만들기

실제 앱 화면 캡처와 자막 파일로 가로(1920×1080)와 세로(1080×1920) 영상을 만든다. 길이 22.8초, 60프레임, 소리 포함.
앱 코드와 `package.json`에는 손대지 않는다. 만든 영상은 깃에 넣지 않는다(`store/promo-video/out/`).

## 뽑기

그리는 도구 하나를 저장소 바깥에 깐다. `ffmpeg`는 PATH에 있어야 한다. Node 20 이상.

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

한쪽을 뽑는 데 코어 4개에서 1~2분 걸렸다.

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

## 지금 상태

- `student`: 가로와 세로가 나온다. 타이머 화면이 멈춘 그림이라, 초가 움직이는 녹화로 바꾸면 더 좋다.
- `gongsi`: 자막만 있다. 공시 과목이 담긴 화면과 `shots/gongsi.json`이 있어야 뽑힌다.
- `npm test`와 PC(윈도)에서 뽑기는 아직 해 보지 않았다(미검증).

## 쓴 것과 출처

- 글꼴 Pretendard: SIL Open Font License 1.1 (`store/promo-video/fonts/OFL.txt`)
- 곰: 앱 아이콘에서 오려 냄. 나머지 그림은 모두 이 저장소의 앱 화면이다.
