// 한 주의 첫날 (2026-12-26)
//
// 한국어 화면은 언제나 일요일부터다. 다른 말의 화면은 폰의 지역을 따른다 — 미국·일본은 일요일, 유럽·튀르키예·베트남은 월요일
// (i18n/languages.js의 weekStartFor가 정하고 I.week0에 담는다. 0 일요일 · 1 월요일).
//
// ★ 「이번 주만」 계획과 임시 배치는 주의 첫날 날짜를 열쇠로 저장한다. 주를 셈하는 곳은 모두 여기를 지날 것 —
//   한 곳이라도 getDay()를 그대로 쓰면 그 화면만 다른 주를 본다.
import { I } from '../i18n/runtime';

// 그 주의 며칠째인가 (0이 첫날)
export const dayOfWeekIndex = d => (d.getDay() - I.week0 + 7) % 7;
// 일요일부터 적은 일곱 개를 그 주의 순서로
export const weekOrder = list => (I.week0 ? [...list.slice(I.week0), ...list.slice(0, I.week0)] : list);
// i번째 칸이 무슨 요일인가 (0 일요일 … 6 토요일)
export const dowAt = i => (i + I.week0) % 7;
