// src/utils/format.js
// 시간 포맷 헬퍼
import { I } from '../i18n/runtime';
import { asciiDigits } from './timeInput';
import { dayOfWeekIndex } from './week';

/**
 * 초를 HH:MM:SS 또는 MM:SS 형태로 변환
 */
export const formatTime = (totalSec) => {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

/**
 * 초를 "Xh Ym" 형태로 변환 (통계용)
 */
export const formatDuration = (totalSec) => {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0 && m > 0) return `${h}시간 ${m}분`;
  if (h > 0) return `${h}시간`;
  if (m > 0) return `${m}분`;
  return '0분';
};

/**
 * 종료 안내용 — 1분 미만은 초로 말한다. 45초를 기록하고도 「0분 기록했어요」라고 하면 저장이 안 된 줄 안다 (점검 5-2)
 */
export const formatRecordedDuration = (totalSec) => {
  const sec = Math.max(0, Math.floor(totalSec));
  return sec < 60 ? `${sec}초` : formatDuration(sec);
};

/**
 * 초를 간단하게 "Xh Ym" (영문 약어)
 */
// 사람이 적은 시간 수 — 소수점으로 쉼표를 쓰는 나라의 아이폰 숫자판에는 점이 없다(「1,5」 = 1.5)
export const parseHours = (text) => parseFloat(asciiDigits(text).replace(',', '.'));

export const formatShort = (totalSec) => {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (!I.ko) return I.short(h, m);
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
};

/**
 * Date → YYYY-MM-DD (로컬 시간대 기준)
 * toISOString()은 UTC라 KST 00:00~08:59에 하루 전 날짜가 나옴 — 날짜 문자열은 반드시 이 함수 사용
 */
export const toDateStr = (d) => {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * 오늘 날짜를 YYYY-MM-DD 형태로
 */
export const getToday = () => toDateStr(new Date());

/** 백업에 적힌 만든 때(세계 표준시 글) → 이 폰의 날짜. 앞 열 글자를 자르면 한국에서 아침 9시 전에 만든 백업이 전날로 나온다. 못 읽으면 빈 글 */
export const backupDay = (iso) => (Number.isFinite(Date.parse(iso)) ? toDateStr(new Date(iso)) : '');

/**
 * 할 일의 하루 — 「하루가 바뀌는 시각」(startHour시, 0~6) 전이면 전날로 본다.
 * 새벽까지 공부하다 자정을 넘겨도 그 전에 체크한 할 일이 전날 한 일로 남게 하려는 것
 * (2026-12-02 Play 리뷰: 날짜가 넘어가 전날 할 일을 체크하지 못했다).
 * ★할 일 전용이다★ — 공부 기록(세션)·통계·스터디룸 날짜는 자정 기준 getToday()를 그대로 쓴다.
 * 시각을 빼는 것은 로컬 시각 연산(setHours)이라 toDateStr 규칙(로컬 날짜)과 맞는다.
 */
export const todoDayOf = (at, startHour = 0) => {
  const d = new Date(at);
  if (startHour > 0) d.setHours(d.getHours() - startHour);
  return toDateStr(d);
};

/**
 * 어제 날짜를 YYYY-MM-DD 형태로 (로컬 기준)
 */
export const getYesterday = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return toDateStr(d);
};

/**
 * 지금도 이어지고 있는 연속 일수 — 어제나 오늘 공부한 사람만 이어지고 있다.
 * 저장된 값(settings.streak · ultraStreak)은 쉬는 날에 스스로 줄지 않고 다음 공부 때 1로 돌아간다. 그대로 보여 주면
 * 나흘을 쉰 사람에게 「13일 연속」이 남는다 (2026-12-23). ★화면·위젯·알림은 모두 이 함수를 지난 값을 쓴다★
 */
export const liveStreak = (count, lastDate, today = getToday()) => {
  const d = new Date(today + 'T00:00:00');
  d.setDate(d.getDate() - 1);
  return lastDate >= toDateStr(d) ? count || 0 : 0;
};

/**
 * 주 시작일(한국어는 일요일 — utils/week.js, 로컬)을 YYYY-MM-DD로 — weekOffset만큼 주 단위 이동
 * 플래너의 주 식별자('이번 주만' 계획, 임시 배치 저장 키)로 사용
 */
export const getWeekStartStr = (weekOffset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - dayOfWeekIndex(d) + weekOffset * 7);
  return toDateStr(d);
};

/**
 * D-Day 계산 (남은 일수)
 */
export const calcDDay = (dateStr) => {
  if (!dateStr) return null;
  const target = new Date(dateStr + 'T00:00:00');
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  // 둘 다 자정이라 날수는 정수다. 서머타임이 끝나는 나라에서는 하루가 25시간이라 올림하면 하루가 더 나온다 (2026-12-24)
  return Math.round((target - now) / (1000 * 60 * 60 * 24));
};

/**
 * D-Day 표시 문자열
 */
export const formatDDay = (dateStr) => {
  const days = calcDDay(dateStr);
  return days === null ? '' : I.dday(days);
};

/**
 * 고유 ID 생성
 */
export const generateId = (prefix = '') => {
  return `${prefix}${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
};

// 주간 계획 칸의 이름 — 폰에서는 한 칸이 34dp 남짓이라 다른 언어의 긴 낱말이 「Scien…」으로 잘렸다 (2026-12-26)
// 가장 긴 낱말이 드는 크기로 줄이고(7까지), 두 낱말이 넘고 칸이 높으면 두 줄로. 한국어는 그대로다
// 한 줄에 다 안 들어가는데 앞말이 같은 과목이 또 있으면 뒷말만 보인다 — 「Tiếng Anh」과 「Tiếng Hàn」이 둘 다 「Tiếng…」이었다 (2026-12-29)
// 태국어·힌디어의 위아래 부호는 옆으로 자리를 차지하지 않는다 — 글자로 세면 이름이 읽기 힘들 만큼 작아진다
const emOf = (word) => [...word].reduce((n, c) => n + (/\p{Mn}/u.test(c) ? 0 : /\p{Mc}/u.test(c) ? 0.35 : /[\u0900-\u097f]/.test(c) ? 0.78 : /[\u0e00-\u0e7f]/.test(c) ? 0.68 : /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7a3\uf900-\ufaff\uff00-\uffef]/.test(c) ? 1 : /[MWmwШЩЖЮФшщжюфЫы]/.test(c) ? 0.86 : /[ iljtfIr.,:;'’!|()[\]]/.test(c) ? 0.38 : 0.6), 0);
export const weekBlockName = (label, width, height, subjects = []) => {
  if (I.ko) return { text: label, style: null, lines: 1 };
  const sizeOf = (list) => Math.max(7, Math.min(10, Math.floor((width / Math.max(1, ...list.map(emOf))) * 2) / 2));
  let words = String(label || '').trim().split(/\s+/);
  let size = sizeOf(words);
  const lines = words.length > 1 && height >= 20 + size * 2.5 ? 2 : 1;
  const rest = words.slice(1);
  if (lines === 1 && emOf(words.join(' ')) * size > width && /\p{L}/u.test(rest.join('')) && subjects.some((n) => n !== label && n.split(/\s+/)[0] === words[0])) {
    words = rest;
    size = sizeOf(rest);
  }
  return { text: words.join(' '), style: { fontSize: size, lineHeight: Math.round(size * 1.25) }, lines };
};
