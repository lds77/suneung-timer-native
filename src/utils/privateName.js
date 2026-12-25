// src/utils/privateName.js
// 이름이 「이 폰에서만 보는 글」인 타이머를 가려낸다 (순수, 테스트 有).
//
// 타이머 이름은 거의 앱이 정한다(과목 이름 · 「30분」 · 「뽀모 25+5」). 할 일·계획에서 시작한 타이머만 사용자가 적은 글이
// 그대로 이름이 된다. 스터디룸은 「플래너·할 일은 공유되지 않아요」라고 안내하므로 그 글은 다른 사람 화면에 보내지 않는다
// (studyRoomCore.presenceLabelOf). ★그런 타이머를 즐겨찾기에 넣으면 글이 즐겨찾기 이름이 된다★ — 표시(privateName)를
// 함께 남겨, 거기서 다시 시작한 타이머도 가린다 (2026-12-24)
import { DAY_KEYS } from '../screens/planner/helpers';

/** 할 일로 시작한 타이머의 이름 — 긴 글은 18자까지만 */
export const todoTimerName = (text) => {
  const s = String(text ?? '');
  return s.length > 18 ? `${s.slice(0, 18)}…` : s;
};

/** 타이머(또는 즐겨찾기)의 이름이 할 일·계획에 적은 글인가 */
export const hasPrivateName = (t) => !!(t && (t.todoId || t.planId || t.privateName));

/** 타이머를 즐겨찾기에 넣을 때 함께 남길 칸. 해당이 없으면 아무 칸도 만들지 않는다 */
export const privateNameField = (t) => (hasPrivateName(t) ? { privateName: true } : {});

/**
 * 즐겨찾기로 타이머를 시작할 때 넘길 칸.
 * 표시를 남기기 전(~1.0.47)에 넣은 즐겨찾기에는 표시가 없다 — 남아 있는 할 일·완료 이력·계획의 글과 이름이 같으면 거기서 온 것으로 본다.
 * 과목 이름과 같은 글이라 잘못 짚어도 과목 이름은 그대로 보인다(presenceLabelOf)
 */
export const favNameField = (fav, { todos, todoLog, weeklySchedule } = {}) => {
  if (hasPrivateName(fav)) return { privateName: true };
  const name = fav?.label;
  if (!name) return {};
  const some = (list, nameOf) => Array.isArray(list) && list.some(x => x && nameOf(x) === name);
  const fromTodo = [todos, todoLog].some(list => some(list, x => todoTimerName(x.text)));
  const fromPlan = DAY_KEYS.some(k => some(weeklySchedule?.[k]?.plans, p => p.label));
  return fromTodo || fromPlan ? { privateName: true } : {};
};
