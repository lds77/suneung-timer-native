// src/utils/todoUtils.js
// 할일 순수 로직 — 오늘 탭 표시 판정(My Day), 기한 뱃지, 날짜 칩, 드래그 정렬, 일일 리셋 파이프라인.
// 날짜 문자열은 전부 'YYYY-MM-DD' (KST 로컬, format.js toDateStr 규칙). UTC 파싱 금지.

import { toDateStr, generateId, todoDayOf } from './format';
import { I } from '../i18n/runtime';
import { dayOfWeekIndex } from './week';

// 폼 전용: 끝 빈 칸 하나를 유지한다. 중간 빈 칸과 기존 행 객체/ID는 보존한다.
// makeId를 주입해 행 생성도 테스트 가능하게 한다. 저장 시에는 normalizeSubtasks 사용.
export const syncSubtaskRows = (rows, max, makeId) => {
  const filledCount = rows.filter(s => s.text.trim()).length;
  let lastFilled = rows.length - 1;
  while (lastFilled >= 0 && !rows[lastFilled].text.trim()) lastFilled--;
  const end = filledCount >= max ? lastFilled + 1 : Math.min(rows.length, lastFilled + 2);
  const next = end < rows.length ? rows.slice(0, end) : rows;
  if (filledCount < max && next.length === lastFilled + 1) {
    return [...next, { id: makeId(), text: '', done: false }];
  }
  return next;
};

// 읽기 경로에서는 손상된 항목만 제외하고 ID를 새로 발급하지 않는다.
export const getSubtasks = (todo) => {
  if (!Array.isArray(todo?.subtasks)) return [];
  const ids = new Set();
  return todo.subtasks.filter(s => {
    if (!s || typeof s.id !== 'string' || !s.id.trim() || ids.has(s.id)
      || typeof s.text !== 'string' || !s.text.trim()) return false;
    ids.add(s.id);
    return true;
  });
};

// 편집 폼의 완료 값 대신 현재 실행 항목의 체크를 보존한다. 새 항목은 미완료.
export const mergeSubtaskDone = (next, previous) => {
  const doneById = new Map(previous.map(s => [s.id, !!s.done]));
  return next.map(s => ({ ...s, done: doneById.get(s.id) ?? false }));
};

// 세부 항목은 부모 할 일에 포함해 저장한다. 완료는 부모와 독립적으로 관리한다.
export const normalizeSubtasks = (items, resetDone = false) => {
  if (!Array.isArray(items)) return [];
  const ids = new Set();
  return items.filter(item => typeof item?.text === 'string' && item.text.trim()).map(item => {
    const id = typeof item.id === 'string' && item.id && !ids.has(item.id) ? item.id : generateId('sub_');
    ids.add(id);
    return { id, text: item.text.trim(), done: resetDone ? false : !!item.done };
  });
};

// 저장하지 않고 닫으면 메모나 세부 항목이 사라지는가 (저장된 것 saved와 다르고, 적은 것이 남아 있으면)
export const todoNotesWouldBeLost = (form, saved) => {
  const memo = (t) => (typeof t?.memo === 'string' ? t.memo.trim() : '');
  const items = (t) => normalizeSubtasks(t?.subtasks).map((s) => s.text).join('\n');
  return (memo(form) !== memo(saved) && memo(form) !== '') || (items(form) !== items(saved) && items(form) !== '');
};

export const toggleTodoSubtask = (todos, todoId, subtaskId) => todos.map(todo => {
  if (todo.id !== todoId || todo.isTemplate) return todo;
  const target = getSubtasks(todo).find(s => s.id === subtaskId);
  if (!target) return todo;
  const targetIndex = todo.subtasks.indexOf(target);
  // 읽기에서 제외한 항목도 보존해, 다른 항목 체크만으로 원본이 삭제되지 않게 한다.
  return { ...todo, subtasks: todo.subtasks.map((s, index) => index === targetIndex ? { ...s, done: !s.done } : s) };
});

export const DAYS_KR = ['일', '월', '화', '수', '목', '금', '토'];

// 두 날짜 문자열의 일수 차 (to - from)
export const diffDays = (fromStr, toStr) => {
  const a = new Date(fromStr + 'T00:00:00');
  const b = new Date(toStr + 'T00:00:00');
  return Math.round((b - a) / 86400000);
};

// 고아 시험 할일 청소 — 삭제된 D-Day에 매달린 exam 할일 제거 (기한 지난 고아는
// isTodayVisible 규칙상 오늘 목록에 매일 표시되는 유령이 됨). ddays가 배열이 아니면
// (로드 실패 등) 오판 방지를 위해 원본 그대로 반환
export const sweepOrphanExamTodos = (todos, ddays) => {
  if (!Array.isArray(ddays)) return { todos, swept: false };
  const ids = new Set(ddays.map(d => d.id));
  const kept = (todos || []).filter(t => !(t.scope === 'exam' && !ids.has(t.ddayId)));
  return kept.length === (todos || []).length ? { todos, swept: false } : { todos: kept, swept: true };
};

// ── 할 일의 하루 (2026-12-02 Play 리뷰 — 새벽까지 공부하면 전날 할 일을 체크하지 못했다) ──
// 할 일은 「하루가 바뀌는 시각」(0~6시)이 지나야 다음 날로 넘어간다. 그 전에 체크한 일은 전날 한 일이다.
// ★할 일만 해당한다★ 공부 기록·통계·스터디룸 날짜는 자정 기준 그대로(getToday).
export const TODO_DAY_START_HOURS = [0, 1, 2, 3, 4, 5, 6];
export const DEFAULT_TODO_DAY_START_HOUR = 4;
export const todoDayStartHourOf = (settings) => {
  const h = settings?.todoDayStartHour;
  return TODO_DAY_START_HOURS.includes(h) ? h : DEFAULT_TODO_DAY_START_HOUR;
};
export const todoDayStartLabel = (h) => (h === 0 ? '자정' : `새벽 ${h}시`);

// 지금 할 일의 하루. 자정에 이미 오늘로 넘긴 뒤 새벽에 설정을 늦추면(0시→4시) 계산상 하루가 어제로
// 돌아가는데, 그때는 이미 넘어간 날(lastTodoResetDate)을 그대로 쓴다 — 뒤로 가게 두면 이미 만든
// 오늘 반복 항목이 「지난날 것」으로 지워지고 어제 것이 다시 생긴다. 새 시각은 다음 날부터 적용된다.
// ★그 새벽(달력 날짜가 마지막으로 넘긴 날과 같을 때)에만 붙잡는다★ — 폰 시계를 앞으로 돌려 확인한 뒤
// 되돌린 경우까지 붙잡으면 목록이 하루 넘게 「내일」에 묶인다. 그때는 예전처럼 지금 날짜를 따른다.
export const currentTodoDay = (settings, now = Date.now()) => {
  const day = todoDayOf(now, todoDayStartHourOf(settings));
  const last = settings?.lastTodoResetDate;
  return last && diffDays(day, last) === 1 && todoDayOf(now) === last ? last : day;
};

// '오늘' 탭 표시 판정 (My Day 모델):
// - 오늘 목록 소속(scope today/null)은 기한이 없거나 도래했을 때 표시 (미래 기한은 '예정' 섹션으로 분리)
// - 다른 목록 소속은 기한이 도래(지남 포함)하면 오늘 탭에도 등장.
//   완료된 것은 완료한 그날만 표시 (오래전 완료가 계속 쌓이는 것 방지).
//   「그날」은 할 일의 하루다 — startHour는 todoDayStartHourOf(settings)
export const isTodayVisible = (t, todayStr, startHour = 0) => {
  if (t.isTemplate) return false;
  const inTodayList = t.scope === 'today' || t.scope == null;
  if (inTodayList) return !t.dueDate || t.dueDate <= todayStr;
  if (!t.dueDate || t.dueDate > todayStr) return false;
  if (t.done) return !!t.completedAt && todoDayOf(t.completedAt, startHour) === todayStr;
  return true;
};

// ── 앱을 아직 열지 않은 아침의 위젯 (2026-12-30) ──
// 하루 정리(applyDailyTodoReset)는 앱을 열어야 돈다. 그 전에 위젯이 저장된 목록을 그대로 읽으면 어제 끝낸 매일 할 일은
// 빠져 있고 못 끝낸 것은 어제 것이 떴다. 그것을 체크하고 앱을 열면 하루 정리가 지우거나 풀었다 — 날마다 한 체크가 사라진 셈이다.
// 그래서 위젯은 ★하루 정리를 미리 해 본 목록★을 그리고(저장은 하지 않는다 — 못 한 일을 남기는 것은 앱의 몫이다),
// 거기서 체크한 것에는 어느 날의 것인지(doneDay)를 적는다. 하루 정리는 그날 것을 지우거나 풀지 않는다.
const WIDGET_NEW = 'new:'; // 아직 만들어지지 않은 오늘의 반복 할 일 — 뒤에 템플릿 id

export const todosForWidget = (list, settings, now = Date.now()) => {
  const today = currentTodoDay(settings, now);
  // 마지막으로 넘긴 날을 모르면(설정을 못 읽음) 있는 그대로 그린다
  if (!settings?.lastTodoResetDate || settings.lastTodoResetDate === today) return list;
  return applyDailyTodoReset(list, {
    today, needsReset: true, startHour: todoDayStartHourOf(settings), newId: (tmpl) => WIDGET_NEW + tmpl.id,
  }).todos;
};

/** 위젯의 체크 하나를 저장된 목록에 얹는다. 돌려주는 값: { todos, todo, done, day } — 오늘 목록에 없는 것이면 null */
export const toggleTodoFromWidget = (list, id, settings, now = Date.now()) => {
  const day = currentTodoDay(settings, now);
  const shown = todosForWidget(list, settings, now);
  const saved = list.find(t => t.id === id);
  // 어제 그려 둔 위젯을 눌렀거나 그사이 앱이 하루를 넘겼으면 그 번호는 지난 것이다 — 같은 반복 할 일의 오늘 것으로 옮긴다
  const templateId = saved ? saved.templateId : String(id).startsWith(WIDGET_NEW) ? id.slice(WIDGET_NEW.length) : null;
  const t = shown.find(x => x.id === id)
    || (templateId ? shown.find(x => x.templateId === templateId && x.createdDate === day) : null);
  if (!t) return null;
  const done = !t.done;
  const isNew = !list.some(x => x.id === t.id);
  const todo = { ...t, id: isNew ? generateId('todo_') : t.id, done, completedAt: done ? now : null, doneDay: done ? day : null };
  return { todos: isNew ? [...list, todo] : list.map(x => (x.id === t.id ? todo : x)), todo, done, day };
};

// 완료 이력(todoLog) 갱신 — 앱 체크(useAppState.toggleTodo)와 안드 위젯 체크(widgetTaskHandler)가 같이 쓴다.
// 같은 할 일을 다른 날 또 완료할 수 있다(고정 반복 할 일은 매일 같은 id). 그래서 체크는 그날 기록만 바꾸고,
// 해제는 가장 최근 완료 기록 하나만 거둔다. ★예전엔 id로 전부 지워, 고정 할 일을 오늘 체크하면 어제 완료가 통계에서 사라졌다★
export const TODO_LOG_MAX = 1000;
export const recordTodoLog = (log, todo, done, day) => {
  const list = Array.isArray(log) ? log.filter(Boolean) : [];
  if (!done) {
    let last = -1;
    list.forEach((e, i) => { if (e.id === todo.id) last = i; });
    return last < 0 ? list : [...list.slice(0, last), ...list.slice(last + 1)];
  }
  const next = [...list.filter(e => !(e.id === todo.id && e.date === day)), {
    id: todo.id, date: day, text: todo.text,
    subjectLabel: todo.subjectLabel ?? null, subjectColor: todo.subjectColor ?? null, scope: todo.scope ?? 'today',
  }];
  return next.length > TODO_LOG_MAX ? next.slice(next.length - TODO_LOG_MAX) : next;
};

// 못 한 일 기록(todoMissed)에 이번에 넘어간 날의 항목을 더한다. 같은 날·같은 할 일은 하나만 둔다.
// 매일 미루는 일이 많으면 빨리 쌓이므로 상한을 완료 이력보다 넉넉히 둔다.
export const TODO_MISSED_MAX = 2000;
export const mergeTodoMissed = (log, entries) => {
  const base = Array.isArray(log) ? log.filter(Boolean) : [];
  if (!entries?.length) return Array.isArray(log) ? log : base;
  const keyOf = (e) => `${e.date}|${e.id}`;
  const fresh = new Set(entries.map(keyOf));
  const next = [...base.filter(e => !fresh.has(keyOf(e))), ...entries];
  return next.length > TODO_MISSED_MAX ? next.slice(next.length - TODO_MISSED_MAX) : next;
};

// '오늘' 탭의 예정 섹션: 오늘 목록 소속인데 기한이 미래인 항목
export const isUpcoming = (t, todayStr) =>
  !t.isTemplate && (t.scope === 'today' || t.scope == null) && !!t.dueDate && t.dueDate > todayStr;

// 기한 뱃지 스펙 — dueDate 없으면 null. tone: 'overdue' | 'due' | 'normal'
export const dueBadge = (t, todayStr) => {
  if (!t.dueDate) return null;
  const diff = diffDays(todayStr, t.dueDate);
  const md = I.ko ? `${parseInt(t.dueDate.slice(5, 7), 10)}/${parseInt(t.dueDate.slice(8, 10), 10)}`
    : I.md(parseInt(t.dueDate.slice(5, 7), 10), parseInt(t.dueDate.slice(8, 10), 10));
  if (diff < 0) return t.done ? { label: md, tone: 'normal' } : { label: `${-diff}일 지남`, tone: 'overdue' };
  if (diff === 0) return { label: '오늘까지', tone: 'due' };
  if (diff === 1) return { label: '내일까지', tone: 'normal' };
  return { label: `${md}까지`, tone: 'normal' };
};

// 날짜 선택 칩용: 내일부터 n일치 'YYYY-MM-DD' 배열
export const nextDates = (todayStr, n) => {
  const base = new Date(todayStr + 'T00:00:00');
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(base);
    d.setDate(d.getDate() + i + 1);
    return toDateStr(d);
  });
};

// 날짜 칩 라벨: 내일은 '내일', 그 외 'M/D(요일)'
export const dateChipLabel = (dateStr, todayStr) => {
  if (diffDays(todayStr, dateStr) === 1) return '내일';
  const d = new Date(dateStr + 'T00:00:00');
  if (!I.ko) return I.mdw(dateStr); // 괄호 모양도 말마다 다르다 — 「12/31（四）」「12/31(木)」
  return `${d.getMonth() + 1}/${d.getDate()}(${DAYS_KR[d.getDay()]})`;
};

// 같은 목록(scope+ddayId)·과목 안에 같은 텍스트의 미완료 할일이 이미 있는지 (자기 자신 selfId 제외).
// addTodo 내부 중복 가드와 동일 기준 — 저장 전 사전 판정으로 "왜 안 되는지" 안내 + 시트 유지에 사용.
// 반복 템플릿(isTemplate)은 addTodo가 중복 검사를 건너뛰므로 여기서도 항상 false.
export const isTodoDuplicate = (todos, fields, selfId = null) => {
  if (!fields || fields.isTemplate) return false;
  const trimmed = (fields.text || '').trim();
  if (!trimmed) return false;
  return (todos || []).some(t => t.id !== selfId && !t.isTemplate && !t.done
    && t.text === trimmed
    && (t.subjectId ?? null) === (fields.subjectId ?? null)
    && (t.scope ?? 'today') === (fields.scope ?? 'today')
    && (t.ddayId ?? null) === (fields.ddayId ?? null));
};

// 반복 설정과 오늘의 실행 항목을 한 번에 수정한다. 세션이 참조하는 실행 항목 ID는
// 템플릿으로 바꾸거나 재발급하지 않는다. 완료 여부/완료 시각도 편집으로 초기화하지 않는다.
// 반복 요일에서 오늘을 빼도 이미 생성된 오늘 항목은 유지한다. 변경된 요일은 이후 생성에 적용한다.
export const findEditableTodoInstance = (todos, original, today) => original.isTemplate
  ? todos.find(t => t.templateId === original.id && t.createdDate === today)
    || todos.find(t => t.templateId === original.id && t.createdDate < today)
  : original;

export const editTodoInPlace = (todos, id, fields, today = toDateStr(new Date())) => {
  const original = todos.find(t => t.id === id);
  if (!original) return todos;
  const parent = original.isTemplate ? original : todos.find(t => t.id === original.templateId);
  const instance = findEditableTodoInstance(todos, original, today);
  const targetId = instance?.id || id;
  if (isTodoDuplicate(todos, fields, targetId)) return todos;
  const content = { ...fields, text: fields.text.trim(),
    subtasks: normalizeSubtasks(fields.subtasks ?? instance?.subtasks ?? original.subtasks) };
  const instanceSubtasks = mergeSubtaskDone(content.subtasks, getSubtasks(instance));
  if (!fields.isTemplate) {
    return todos.filter(t => !(parent && t.id === parent.id && t.id !== targetId)).map(t => {
      if (t.id === targetId) return { ...t, ...content, id: targetId, isTemplate: false,
        repeatDays: null, templateId: null, subtasks: instanceSubtasks };
      return parent && t.templateId === parent.id ? { ...t, templateId: null } : t;
    });
  }
  const templateId = parent?.id || generateId('todo_');
  const template = { ...parent, ...content, id: templateId, isTemplate: true,
    done: false, completedAt: null, templateId: null, createdDate: null,
    subtasks: normalizeSubtasks(content.subtasks, true) };
  const instanceFields = { ...content, isTemplate: false, repeatDays: null,
    templateId, scope: 'today', ddayId: null, dueDate: null };
  let next = todos.map(t => {
    if (t.id === templateId) return template;
    // 자정 후 리셋 전의 전날 항목도 ID를 유지해 오늘 항목으로 이어간다.
    // 날짜를 갱신해야 다음 포그라운드 복귀 리셋이 다시 지우고 새 ID를 만들지 않는다.
    if (t.id === instance?.id) return { ...t, ...instanceFields, id: t.id, createdDate: today,
      subtasks: instanceSubtasks };
    return t;
  });
  if (!parent) next = [...next, template];
  if (!instance && fields.repeatDays?.includes(new Date(today + 'T00:00:00').getDay())) {
    next = [...next, { ...instanceFields, id: generateId('todo_'), done: false,
      completedAt: null, repeat: false, createdDate: today,
      subtasks: normalizeSubtasks(content.subtasks, true) }];
  }
  return next;
};

// 드래그 정렬 커밋: orderedIds에 해당하는 항목들을 배열 내 기존 자리(슬롯)에 새 순서로 재배치.
// 그룹 밖 항목들의 위치는 그대로 유지 — 과목 그룹 안에서만 순서를 바꾸는 용도
export const applyReorder = (list, orderedIds) => {
  const idSet = new Set(orderedIds);
  const slots = [];
  list.forEach((t, i) => { if (idSet.has(t.id)) slots.push(i); });
  if (slots.length !== orderedIds.length) return list; // id 불일치(삭제 등) 시 무시
  const byId = new Map(list.filter(t => idSet.has(t.id)).map(t => [t.id, t]));
  const next = [...list];
  slots.forEach((slot, k) => { next[slot] = byId.get(orderedIds[k]); });
  return next;
};

// 드래그 중 목표 인덱스: 행 높이 배열(표시 순서)과 드래그 이동량(dy)으로 계산.
// 이웃 행의 절반을 넘게 지나면 한 칸 이동 — 가변 높이 행 대응
export const computeDropIndex = (heights, fromIndex, dy) => {
  let idx = fromIndex;
  let acc = 0;
  if (dy > 0) {
    while (idx < heights.length - 1 && dy - acc >= heights[idx + 1] / 2) {
      acc += heights[idx + 1];
      idx++;
    }
  } else {
    while (idx > 0 && -dy - acc >= heights[idx - 1] / 2) {
      acc += heights[idx - 1];
      idx--;
    }
  }
  return idx;
};

// ── 일일 리셋 파이프라인 ──
// useAppState 로드 시와 자정 넘김 감지(AppState active) 시 공용. 규칙:
// 1) 지난날 미완료 반복 인스턴스는 항상 정리 — 템플릿이 매일 새로 생성하므로 미완료 이월과
//    겹치면 못 한 날마다 하나씩 쌓인다 (완료된 지난 인스턴스는 리셋 때 오늘 목록 규칙으로 정리)
// 2) needsReset(마지막 리셋일 != today)이면: 오늘 목록의 완료된 일반 항목 삭제
//    (커스텀 목록/시험/템플릿은 유지), repeat(고정) 항목은 done만 리셋
// 3) 오늘 요일에 해당하는 반복 템플릿의 인스턴스 생성 (같은 날 것이 이미 있으면 스킵 — 멱등)
// 4) 못 한 일: 넘어가는 날(endedDay = 마지막으로 넘긴 날)에 오늘 탭에 있었는데 끝내 체크하지 못한 항목을
//    missed로 돌려준다 — 호출부가 todoMissed에 남기고 통계 탭 날짜 상세가 보여 준다.
//    carried는 지워지지 않고 다음 날로 넘어가는 항목(일반 할 일·기한 지난 목록 할 일)
// 5) 앱을 열기 전에 위젯에서 오늘 것으로 체크한 항목(doneDay)은 2)에서 지우거나 풀지 않는다
// today는 할 일의 하루(currentTodoDay), startHour는 todoDayStartHourOf(settings). newId는 새 반복 항목의 번호
// 반환: { todos, changed, missed } — changed면 저장 필요
export const applyDailyTodoReset = (list, { today, needsReset, endedDay = null, startHour = 0, newId = () => generateId('todo_') }) => {
  const todayDay = new Date(today + 'T00:00:00').getDay();
  const checkedToday = (t) => t.done && t.doneDay === today;
  const isStaleTemplateInstance = (t) =>
    !t.isTemplate && t.templateId && t.createdDate !== today && !t.done;

  let next = list.filter(t => !isStaleTemplateInstance(t));
  if (needsReset) {
    next = next
      .filter(t => t.isTemplate || !t.done || checkedToday(t) || t.repeat || (t.scope != null && t.scope !== 'today'))
      .map(t => (!t.isTemplate && t.repeat && !checkedToday(t) && (t.done || getSubtasks(t).some(s => s.done)))
        ? { ...t, done: false, completedAt: null, subtasks: normalizeSubtasks(t.subtasks, true) } : t);
  }
  const generated = [];
  next.forEach(tmpl => {
    if (!(tmpl.isTemplate && tmpl.repeatDays && tmpl.repeatDays.length > 0)) return;
    if (!tmpl.repeatDays.includes(todayDay)) return;
    if (next.some(t => !t.isTemplate && t.templateId === tmpl.id && t.createdDate === today)) return;
    generated.push({
      id: newId(tmpl), text: tmpl.text, done: false, completedAt: null,
      repeat: false, subjectId: tmpl.subjectId ?? null, subjectLabel: tmpl.subjectLabel ?? null,
      subjectColor: tmpl.subjectColor ?? null, subjectIcon: tmpl.subjectIcon ?? null,
      priority: tmpl.priority ?? 'normal', scope: 'today', ddayId: null,
      memo: tmpl.memo ?? '', isTemplate: false, repeatDays: null,
      subtasks: normalizeSubtasks(tmpl.subtasks, true),
      templateId: tmpl.id, createdDate: today,
    });
  });
  const todos = generated.length > 0 ? [...next, ...generated] : next;
  const changed = todos.length !== list.length || todos.some((t, i) => t !== list[i]);
  // 앞으로 넘어갈 때만 남긴다 — 폰 시계를 되돌려 endedDay가 today보다 늦으면 그날은 끝난 날이 아니다
  let missed = [];
  if (needsReset && endedDay && endedDay < today) {
    const kept = new Set(todos.map(t => t.id));
    const missedOn = (t) => !t.isTemplate && !t.done
      // 반복 실행 항목은 그날 만들어진 것만 — 다른 날 것은 그날의 할 일이 아니었다
      && (t.templateId ? t.createdDate === endedDay : isTodayVisible(t, endedDay, startHour));
    // 오늘 위젯에서 체크한 일도 어제로는 못 한 일이다. 고정(repeat)은 어제 했는지 여기서 알 수 없어 남기지 않는다
    const asOfEnded = list.map(t => (checkedToday(t) && !t.repeat ? { ...t, done: false } : t));
    missed = asOfEnded.filter(missedOn).map(t => ({
      id: t.id, date: endedDay, text: t.text,
      subjectLabel: t.subjectLabel ?? null, subjectColor: t.subjectColor ?? null, scope: t.scope ?? 'today',
      carried: kept.has(t.id) && !t.repeat && !t.templateId,
    }));
  }
  return { todos, changed, missed };
};

// 월 캘린더 셀: 앞쪽 빈칸(null) + { date: 'YYYY-MM-DD', day: n } — 한국어는 일요일 시작(utils/week.js)
export const buildMonthCells = (year, monthIdx) => {
  const first = new Date(year, monthIdx, 1);
  const cells = Array.from({ length: dayOfWeekIndex(first) }, () => null);
  const lastDay = new Date(year, monthIdx + 1, 0).getDate();
  for (let d = 1; d <= lastDay; d++) {
    cells.push({ date: toDateStr(new Date(year, monthIdx, d)), day: d });
  }
  return cells;
};
