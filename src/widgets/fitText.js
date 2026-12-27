// src/widgets/fitText.js
// 위젯의 이름이 한 줄에 다 안 들어가면 자르기 전에 글자부터 조금 줄인다 — 「Engli…」보다 조금 작은 「English」가 낫다.
//
// 두 칸 위젯(폭 152dp)에서 한국어 과목 이름은 두세 글자라 들어갔지만, 다른 나라 말은 이름이 길어 거의 다 잘렸다 (2026-12-26 가상 기기).
// ★위젯은 그린 뒤에 잴 수 없다★ — 안드로이드 기본 글꼴(Roboto·Noto) 굵은 글씨에서 잰 폭으로 셈한다. 삼성 글꼴도 비슷하고,
//   틀려도 한 글자쯤 덜 보일 뿐 뒤의 시간·숫자는 밀리지 않는다(FlexText).
// 줄여도 안 들어가는 긴 글은 그대로 두고 끝을 자른다 — 작아지기만 하고 여전히 잘리면 읽기만 나빠진다.

import { fontScale } from './fitRows';

const HANGUL = /[\u1100-\u11ff\uac00-\ud7af]/, WIDE = /[\u2e80-\ua4cf\uf900-\ufaff\uff00-\uffef]/, HINDI = /[\u0900-\u097f]/, THAI = /[\u0e00-\u0e7f]/;
const EM = new Map([
  [0.27, " ijlI.,:;'’!|[]\"·łіІı"], [0.36, 'frt()/•-гเ'], [0.5, 'csvxyz?зстухэєงรวะาำโใไๆฯ'], [0.64, 'ABCDKPRSTUVXYZ&–đĐßцдъАБВЗКРСТУХЭЯ'],
  [0.72, 'GHNOQØw%—мфИЛНОПЧДЦ'], [0.88, 'mMW@жшщыюФМЖШЩЮ'], [1, '▶'],
].flatMap(([w, chars]) => [...chars].map((ch) => [ch, w])));

/** 글자 하나의 폭 ÷ 글자 크기 */
function em(ch) {
  if (/\p{Mn}/u.test(ch)) return ch === '\u094d' ? -0.25 : 0; // 위아래 부호. 힌디어 비라마는 앞뒤 자음을 붙여 좁힌다
  if (/\p{Mc}/u.test(ch)) return 0.3;                         // 옆에 서는 힌디어 모음 부호
  if (ch === '\u200d' || ch === '\ufe0f') return 0;            // 이모지를 잇는 글자
  const [base] = ch.normalize('NFD');                         // é → e, й → и (이모지는 두 칸짜리 글자라 [0]으로 자르지 않는다)
  if (HANGUL.test(base)) return 0.92;
  if (WIDE.test(base)) return 1;
  return EM.get(base) ?? (HINDI.test(base) ? 0.74 : THAI.test(base) ? 0.69 : /\p{Extended_Pictographic}/u.test(base) ? 1.25 : 0.56);
}

/** 한 줄의 폭(dp). 위젯 글자는 시스템 글꼴 크기를 따라 커진다. 2%는 여유 */
export const textWidth = (text, size) => [...String(text ?? '')].reduce((n, ch) => n + em(ch), 0) * size * fontScale() * 1.02;

/** room(dp)에 들어갈 글자 크기 — size에서 min까지만 줄인다. min으로도 안 들어가면 size 그대로 */
export function fitSize(text, room, size, min = size - 2) {
  const need = textWidth(text, size);
  if (!(room > 0) || need <= room) return size;
  const fit = Math.floor((size * room * 2) / need) / 2;
  return fit >= min ? fit : size;
}

/**
 * 목록을 몇 줄로 세울지. 두 칸(200dp 밑)은 한 줄, 네 칸(270dp부터)은 두 줄.
 * 세 칸은 이름이 다 들어갈 때만 두 줄 — 반으로 나누면 이름 자리가 20dp뿐이라 「국…」처럼 첫 글자만 남는다.
 * items: 목록 · nameOf(항목) · roomFor(항목, 한 칸의 폭): 그 이름이 쓸 수 있는 폭
 * ★roomFor는 공부하는 동안 바뀌지 않는 값이어야 한다★ — 그때그때의 시간 글자(1h 9m → 1h 10m)로 셈하면 두 줄과 한 줄을 오가고,
 *   늘 누르던 자리가 다른 과목이 된다.
 */
export function columns(width, items, nameOf, roomFor) {
  if (width < 200) return 1;
  if (width >= 270) return 2;
  const cell = (width - 22) / 2 - 6;
  return items.every((it) => textWidth(nameOf(it), 11) <= roomFor(it, cell)) ? 2 : 1;
}
