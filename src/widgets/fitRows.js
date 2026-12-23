// src/widgets/fitRows.js
// 위젯 높이에 목록이 몇 줄 들어가는지, 그리고 그때 줄마다 위아래 여백을 얼마나 둘지.
//
// ★한 줄의 높이를 어림하지 않는다★ — 「한 줄 ≈ 38dp」로 잡아 두었더니 높이 193dp 위젯에서 넷째 줄이 반쯤 잘려 보였다
//   (2026-12-23 가상 기기). 게다가 위젯 글자는 시스템 글꼴 크기를 따라 커지므로(sp) 글꼴을 키운 폰에서는 더 잘렸다.
// ★자리가 조금 모자라면 줄을 빼기 전에 여백부터 줄인다★ — 삼성 글꼴은 한 줄이 낮아 넷째 줄이 딱 맞게 들어가 있었다.
//   넉넉한 글꼴에 맞춰 줄을 빼 버리면 멀쩡히 보이던 폰에서 할 일이 하나 사라진다.
// 지키는 것: __tests__/widgetRows.test.js 「어떤 높이·글꼴에서도 …」

import { PixelRatio } from 'react-native';

const LINE = 1.49; // 한글 한 줄 높이 ÷ 글자 크기 — 기본 안드로이드 글꼴에서 잰 값 (삼성은 1.34쯤)

export const fontScale = () => Math.min(2, Math.max(0.8, PixelRatio.getFontScale() || 1));
export const textHeight = (size) => size * fontScale() * LINE;

// used: 줄 말고 이미 쓰는 높이(바깥 여백 + 머리글) · line: 줄 안 내용의 높이 · gap: 줄 사이
// pad: 줄 위아래 여백(넉넉할 때) · minPad: 한 줄을 더 넣으려고 줄여도 되는 한도
export function fitRows(height, { used, line, gap, pad, minPad = 6, max = Infinity }) {
  if (!(height > 0)) return { rows: Math.min(3, max), pad }; // 높이를 모르면 세 줄
  const room = height - used;
  const rows = Math.min(max, Math.max(1, Math.floor(room / (line + gap + minPad * 2))));
  const roomy = Math.floor((room / rows - line - gap) / 2);
  return { rows, pad: Math.max(2, Math.min(pad, roomy)) };
}
