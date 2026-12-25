// 시험 타이머의 계산 (순수) — 표를 읽어 화면이 그릴 모양과 이어 재기(startSequence)에 넘길 항목을 만든다.
// 재는 일은 앱에 있던 이어 재기와 카운트다운이 그대로 한다. 여기서 시간을 세지 않는다.
//
// 표(examTable.json)의 modes[].type
//   run   차례가 정해진 시험. steps를 이어서 잰다(rest: 쉬는 시간, wait: 눌러야 시작 → 앱에서는 부를 나눠 따로 시작)
//   split 모두 total분을 parts로 나눠 쓰는 연습. 남는 시간은 spare 이름으로 맨 뒤에 붙는다
//   pick  과목을 골라 보는 시험. joins는 두 과목 사이에 정해져 있는 시간
// 앱이 더하는 것: day = pick의 과목을 하루 시간표(constants/exams EXAM_DAY)대로 이어 재기
import TABLE from '../constants/examTable.json';
import { SUBJECT_COLORS } from '../constants/colors';
import {
  EXAM_DAY, FIRST_EXAM, FIRST_GROUP, PLAIN_MODES, EXAM_SUBJECT_COLORS, EXAM_GAPS, EXAM_GAP_DEFAULT, EXAM_TEXT,
} from '../constants/exams';

export const CUSTOM_GROUP = 'custom';
// 이 색·이름은 seqFav가 「앱이 넣은 휴식」을 알아보는 값이다
const REST_COLOR = '#27AE60';
const LUNCH_MIN = 40; // 이만큼 비면 점심으로 부른다 (옛 수능 탭과 같은 기준)
const MODE_TYPES = ['run', 'split', 'pick'];

const toMin = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
const toHm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const sumMin = (list) => list.reduce((s, it) => s + it.min, 0);

export const minText = (min) => (min >= 60 ? EXAM_TEXT.hours(Math.floor(min / 60), min % 60) : EXAM_TEXT.minutes(min));

// 알던 과목은 제 색, 처음 보는 과목은 같은 시험 안에서 겹치지 않는 색
const withColors = (list) => {
  const used = new Set(list.map(it => EXAM_SUBJECT_COLORS[it.name]).filter(Boolean));
  let free = SUBJECT_COLORS.filter(c => !used.has(c));
  if (!free.length) free = SUBJECT_COLORS;
  let n = 0;
  return list.map(it => ({ ...it, color: it.rest ? REST_COLOR : EXAM_SUBJECT_COLORS[it.name] || free[n++ % free.length] }));
};

// 화면이 고를 수 있는 재는 방법들. 앱이 모르는 종류가 표에 더해져도 그 방법만 빠진다
export const examModes = (exam) => {
  const known = (exam?.modes || []).filter(m => MODE_TYPES.includes(m.type)).map(m => ({
    ...m,
    ...(m.steps ? { steps: withColors(m.steps) } : {}),
    ...(m.parts ? { parts: withColors(m.parts) } : {}),
    ...(m.subjects ? { subjects: withColors(m.subjects) } : {}),
  }));
  const day = EXAM_DAY[exam?.id];
  const pick = known.find(m => m.type === 'pick');
  if (!day || !pick) return known;
  const subjects = day.slots.map(slot => {
    const s = pick.subjects.find(x => x.name === slot.name);
    return s && { ...s, period: slot.period, start: slot.start, end: toHm(toMin(slot.start) + s.min) };
  }).filter(Boolean);
  return [{ id: 'day', type: 'day', name: day.name, note: day.note, timeNote: day.timeNote, joins: pick.joins, subjects }, ...known];
};

// 시험이 하나라도 있는 묶음(웹 표의 차례 그대로) + 맨 뒤에 직접 만들기
export const examGroups = (table = TABLE) => [
  ...table.groups
    .map(g => ({ ...g, exams: table.exams.filter(e => e.group === g.id && examModes(e).length > 0) }))
    .filter(g => g.exams.length > 0),
  { id: CUSTOM_GROUP, name: EXAM_TEXT.custom, exams: [] },
];

// 처음 펼칠 묶음과 시험 — 마지막에 시작한 시험, 없으면 학교급에 맞는 시험이나 묶음, 그것도 없으면 직접 만들기.
// 학교급을 바꾸면 옛 학교급에서 쓰던 시험은 따라오지 않는다(고3 → 공시생이면 9급이 먼저)
export const firstExam = (school, saved, table = TABLE) => {
  const find = (id) => id && table.exams.find(e => e.id === id && examModes(e).length > 0);
  const exam = find(saved?.school === school ? saved?.exam : null) || find(FIRST_EXAM[school]);
  if (exam) return { group: exam.group, exam: exam.id };
  const group = table.groups.find(g => g.id === FIRST_GROUP[school] && table.exams.some(e => e.group === g.id));
  return { group: group ? group.id : CUSTOM_GROUP, exam: null };
};

export const gapOf = (saved) => (EXAM_GAPS.includes(saved?.gap) ? saved.gap : EXAM_GAP_DEFAULT);

// 두 과목 사이의 쉬는 칸 — 없으면 null.
// 하루 시간표는 시각의 차이 그대로다(사이 과목을 빼고 고르면 그만큼 길게 비는 것도 실제와 같다)
export const restBetween = (mode, a, b, gapMin = 0) => {
  const join = (mode.joins || []).find(j => j.after === a.name && j.before === b.name);
  if (mode.type === 'day') {
    const min = toMin(b.start) - toMin(a.end);
    if (min <= 0) return null;
    return { name: join ? join.name : min >= LUNCH_MIN ? EXAM_TEXT.lunch : EXAM_TEXT.rest, min };
  }
  if (join) return { name: join.name, min: join.min };
  return gapMin > 0 ? { name: EXAM_TEXT.rest, min: gapMin } : null;
};

// 「9급 필기」처럼 이미 시험 이름이 든 칸에는 시험 이름을 또 붙이지 않는다
export const examLabel = (exam, name) => (name.includes(exam.short) ? name : `${exam.short} ${name}`);

const workItem = (label, it) => ({ label, color: it.color, totalSec: it.min * 60, type: 'countdown' });
const restItem = (it) => ({ label: it.name, color: REST_COLOR, totalSec: it.min * 60, type: 'countdown', isBreak: true });

// 과목 고르기·하루 시간표 → 이어 잴 항목. picked는 고른 과목 이름들(고른 차례와 상관없이 시험 차례로 잰다)
export const pickItems = (exam, mode, picked, gapMin = 0) => {
  const chosen = mode.subjects.filter(s => picked.includes(s.name));
  const items = [];
  chosen.forEach((s, i) => {
    if (i > 0) {
      const rest = restBetween(mode, chosen[i - 1], s, gapMin);
      if (rest) items.push(restItem(rest));
    }
    // 하나만 고르면 교시를 붙이지 않는다 — ▶ 단추로 잴 때와 같은 이름으로 기록된다
    items.push(workItem(mode.type === 'day' && chosen.length > 1 ? `${s.period} ${s.name}` : examLabel(exam, s.name), s));
  });
  return items;
};

// 차례가 정해진 시험 → 부마다 이어 잴 항목. 보통은 한 부, wait가 있으면 거기서 새 부가 시작된다
export const runParts = (exam, mode) => {
  const parts = [[]];
  mode.steps.forEach(s => {
    if (s.wait && parts[parts.length - 1].length) parts.push([]);
    parts[parts.length - 1].push(s.rest ? restItem(s) : workItem(examLabel(exam, s.name), s));
  });
  // 부의 앞뒤에 남은 쉬는 칸은 잴 까닭이 없다
  return parts.map(items => {
    let a = 0; let b = items.length;
    while (a < b && items[a].isBreak) a++;
    while (b > a && items[b - 1].isBreak) b--;
    return items.slice(a, b);
  }).filter(items => items.length > 0);
};

// 나눠 풀기에서 쓸 과목과 분 — 저장해 둔 값이 지금 표와 맞을 때만 쓴다(과목이 바뀌었거나 시간이 넘치면 표의 예시로)
export const splitPlan = (mode, saved) => {
  const ok = Array.isArray(saved) && saved.length === mode.parts.length
    && saved.every(p => Number.isInteger(p?.min) && p.min >= 1)
    && mode.parts.every(p => saved.filter(x => x.name === p.name).length === 1)
    && sumMin(saved) <= mode.total;
  if (!ok) return mode.parts;
  return saved.map(p => ({ ...mode.parts.find(x => x.name === p.name), min: p.min }));
};
export const splitLeft = (mode, plan) => mode.total - sumMin(plan); // 음수면 시험 시간을 넘긴 것
export const movePartUp = (plan, i) => {
  if (i <= 0 || i >= plan.length) return plan;
  const next = [...plan];
  [next[i - 1], next[i]] = [next[i], next[i - 1]];
  return next;
};
export const splitItems = (exam, mode, plan) => {
  const left = splitLeft(mode, plan);
  if (left < 0) return [];
  const items = plan.map(p => workItem(examLabel(exam, p.name), p));
  if (left > 0 && mode.spare) {
    // 남는 시간도 시험 시간이다 — 쉬는 칸으로 두면 110분 시험이 105분 공부로 남는다
    items.push(workItem(examLabel(exam, mode.spare), { min: left, color: '#6C5CE7' }));
  }
  return items;
};

// 시작 단추 위의 합계 (분)
export const totals = (items) => {
  const study = items.filter(it => !it.isBreak).reduce((s, it) => s + it.totalSec, 0) / 60;
  const rest = items.filter(it => it.isBreak).reduce((s, it) => s + it.totalSec, 0) / 60;
  return { study, rest, total: study + rest };
};

// 집중 화면과 즐겨찾기에 보이는 이름. 옛 수능 탭의 이름을 그대로 쓴다 — 별표로 저장해 둔 분의 이름과 맞는다
export const sequenceName = (exam, mode) => {
  if (mode.type === 'day') return `${EXAM_TEXT.simulation(exam.name)} ${EXAM_TEXT.daySuffix}`;
  if (mode.type === 'pick') return EXAM_TEXT.simulation(exam.name);
  return PLAIN_MODES.includes(mode.name) ? exam.name : `${exam.name} ${mode.name}`;
};
