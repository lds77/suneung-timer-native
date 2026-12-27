// 아래에서 올라오는 창(Modal 안의 카드)의 최대 높이 (2026-12-27)
//
// ★창의 최대 높이를 '85%'처럼 %로 적지 말 것★
// 안드로이드 15부터 창은 표시줄 뒤까지 그려진다. RN은 창이 뜨는 순간 「화면 - 위아래 표시줄」을 먼저 쓰고 곧 진짜 높이로 고치는데,
// %로 적은 최대 높이는 처음 값으로 셈한 것이 남아 있다가 **첫 터치 때** 다시 셈해진다. 그 순간 창이 40dp쯤 솟으면서 누르던 줄이
// 손가락 밑에서 달아나, 목록이 긴 창은 첫 터치가 먹지 않았다(사용자 폰의 언어 고르기, 가상 폰에서 똑같이 재현).
//
// 글자판이 올라와 자리가 줄면 flexShrink가 줄인다. 창의 위쪽 틈은 부모가 남긴다(paddingTop이나 바깥 막의 minHeight = SHEET_GAP).
import { Dimensions } from 'react-native';

export const SHEET_GAP = 40;
export const sheetMax = (ratio) => ({ maxHeight: Math.round(Dimensions.get('window').height * ratio), flexShrink: 1 });
