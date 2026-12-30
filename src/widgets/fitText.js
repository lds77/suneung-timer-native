// src/widgets/fitText.js
// 위젯의 이름이 한 줄에 다 안 들어가면 자르기 전에 글자부터 조금 줄인다 — 「Engli…」보다 조금 작은 「English」가 낫다.
//
// 두 칸 위젯(폭 152dp)에서 한국어 과목 이름은 두세 글자라 들어갔지만, 다른 나라 말은 이름이 길어 거의 다 잘렸다 (2026-12-26 가상 기기).
// ★위젯은 그린 뒤에 잴 수 없다★ — 안드로이드 기본 글꼴(Roboto·Noto) 굵은 글씨에서 잰 폭으로 셈한다. 삼성 글꼴도 비슷하고,
//   틀려도 한 글자쯤 덜 보일 뿐 뒤의 시간·숫자는 밀리지 않는다(FlexText).
// 줄여도 안 들어가는 긴 글은 그대로 두고 끝을 자른다 — 작아지기만 하고 여전히 잘리면 읽기만 나빠진다.

import { fontScale, textHeight } from './fitRows';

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
 * 앱이 적어 둔 이름(머리글 · 「이번 주」)의 글자 크기. 「Heute g…」보다 조금 작은 「Heute gelernt」가 낫다.
 * min은 눈에 보이는 크기(dp)다 — 글꼴을 키운 폰에서도 보통 폰만큼은 줄여 본다. 사람이 적은 글(과목·할 일)에는 쓰지 않는다
 * (한 칸짜리만 예외 — 「Kore…」만 남으면 무슨 과목인지 모른다).
 * 그래도 안 들어가면 폭을 못박아 끝을 자른다. 폭을 안 주면 이름이 남은 자리를 다 차지해 뒤의 점(도는 중)이 밀려나 안 보인다.
 */
export function labelStyle(text, room, size, min = 9.5) {
  const floor = Math.floor((Math.min(size, min) / Math.max(1, fontScale())) * 100) / 100;
  const cut = s => room > 0 && textWidth(text, s) > room;
  const fitted = fitSize(text, room * 0.97, size, floor); // 글꼴에 따라 조금 넓을 수 있어 3%를 비운다
  const fontSize = cut(fitted) && !cut(floor) ? floor : fitted; // fitSize는 반 칸씩 줄여 min 바로 위에서 멈춘다
  return cut(fontSize) ? { fontSize, width: Math.floor(room) } : { fontSize };
}

// 낱말 사이에서 나누면 몇 줄인지. 한자·가나는 아무 데서나 나뉜다. 한 낱말이 폭보다 길면 들어갈 수 없다.
// 태국어는 띄어 쓰지 않지만 안드로이드가 낱말 사전으로 나눈다 — 우리는 그 자리를 모르니 줄마다 끝을 조금 비워 셈한다
function linesOf(text, width, size) {
  const thai = THAI.test(text), room = thai ? width * 0.8 : width;
  const words = WIDE.test(text) || thai ? [...text] : text.split(' ').map((w, i) => (i ? ` ${w}` : w));
  let lines = 1, used = 0;
  for (const word of words) {
    const w = textWidth(word, size), alone = textWidth(word.trimStart(), size);
    if (alone > room) return Infinity;
    if (used + w <= room) used += w; else { lines += 1; used = alone; }
  }
  return lines;
}

/**
 * 한 칸짜리의 이름 — room × tall에 max줄까지로 들어가는 가장 큰 글자와, 그때 내줄 수 있는 줄 수.
 * 줄 수는 어림이 아니라 높이로 정한다 — 글꼴이 어림보다 조금 넓으면 한 줄로 못박은 「Today’s plan」에서 「plan」이 통째로 사라진다.
 * 글꼴을 두 배로 키운 폰에서도 눈에 보이는 크기 7.5까지는 줄여 본다. 그래도 안 들어가면 그 크기로 높이에 드는 만큼만 보인다
 */
export function wrapStyle(text, room, tall, size, max = 2) {
  const floor = Math.min(6, 7.5 / fontScale());
  const style = (fontSize) => ({ fontSize, lines: max > 1 ? Math.max(1, Math.floor(tall / textHeight(fontSize))) : 1 });
  for (let s = size; s >= floor; s -= 0.5) {
    const lines = linesOf(text, room * 0.97, s); // 글꼴에 따라 조금 넓을 수 있어 3%를 비운다
    if (lines <= max && lines * textHeight(s) <= tall) return style(s);
  }
  return style(Math.max(1, Math.min(floor, Math.floor(tall / textHeight(1)))));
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
