// src/utils/plannerNotif.js
// 플래너 알림 — 「오늘 무엇을 몇 시에 울릴까」 계산 (순수, 테스트 有).
// 예약·취소는 useAppState.schedulePlannerReminders가 한다.
// 시각·문구·개수 규칙은 2026-12-22에 useAppState에서 그대로 옮긴 것이다.
import { toDateStr } from './format';
import { DAY_KEYS, isPlanInWeek, weekStartOf } from '../screens/planner/helpers';

const MIN_MS = 60 * 1000;
const ID = 'planner-'; // 모든 플래너 알림 id의 앞머리 — 남은 예약을 지울 때 이것으로 찾는다
export const isPlannerNotifId = (id) => typeof id === 'string' && id.startsWith(ID);

/**
 * 예약해 둔 목록이 「어느 날 것인가」. 오늘 것만 예약하므로 이 값이 달라지면 다시 걸어야 한다.
 * 시간대도 함께 본다 — 예약은 절대 시각이라, 시간대가 바뀌면 같은 날이어도 엉뚱한 시각에 울린다
 */
export const plannerDayKey = (now = Date.now()) => {
  const d = new Date(now);
  return `${toDateStr(d)}|${d.getTimezoneOffset()}`;
};

// 목표의 80%를 채운 계획은 끝낸 것으로 본다 (집중탭 계획 카드·위젯과 같은 기준)
const isPlanDone = (plan, sessions, today) => {
  const doneSec = (sessions || [])
    .filter(s => s.date === today && s.planId === plan.id)
    .reduce((sum, s) => sum + (s.durationSec || 0), 0);
  return doneSec >= (plan.targetMin || 0) * 60 * 0.8;
};

// 오늘(now가 든 날) 플래너에 보이는 것 — '이번 주만'(onlyWeek)·'이번 주만 삭제/휴무'(skipWeeks)는 플래너 화면과 같은 판정
const todayOf = (weeklySchedule, now) => {
  const date = new Date(now);
  const day = weeklySchedule?.enabled && weeklySchedule[DAY_KEYS[date.getDay()]];
  if (!day) return null;
  const today = toDateStr(date);
  const inWeek = b => isPlanInWeek(b, weekStartOf(today));
  return { today, plans: (day.plans || []).filter(inWeek), fixed: (day.fixed || []).filter(inWeek) };
};

/** 오늘 끝낸 계획의 id 목록(한 줄) — 달라지면 알림을 다시 걸어, 끝낸 계획의 「공부 시작!」이 울리지 않게 한다 */
export const donePlansKey = ({ weeklySchedule, sessions, now = Date.now() }) => {
  const t = todayOf(weeklySchedule, now);
  return t ? t.plans.filter(p => isPlanDone(p, sessions, t.today)).map(p => p.id).join('|') : '';
};

/**
 * 오늘 울릴 플래너 알림 목록. 이미 지난 시각은 뺀다.
 *  · 고정 일정 끝 + 10분 — 오늘 남은 계획이 있을 때만
 *  · 계획 시작 10분 전 + 정각 — 시간이 정해져 있고 아직 못 끝낸 계획만
 */
export const buildPlannerNotifSpecs = ({ weeklySchedule, sessions, now = Date.now() }) => {
  const t = todayOf(weeklySchedule, now);
  if (!t) return [];
  const left = t.plans.filter(p => !isPlanDone(p, sessions, t.today));
  const at = (hhmm, plusMin) => {
    const [h, m] = hhmm.split(':').map(Number);
    const d = new Date(now);
    d.setHours(h, m, 0, 0);
    return d.getTime() + plusMin * MIN_MS;
  };

  const specs = [];
  if (left.length) {
    t.fixed.filter(f => f.end).forEach(f => specs.push({
      id: `${ID}fixedend-${f.id || f.label}`, atMs: at(f.end, 10),
      title: '공부 계획 알림', body: `${f.label} 끝! 오늘 남은 계획 확인해볼까요?`,
    }));
  }
  left.filter(p => p.start).forEach(p => specs.push({
    id: `${ID}pre-${p.id}`, atMs: at(p.start, -10),
    title: '공부 시작 10분 전', body: `${p.label} 시작 10분 남았어요! 준비해볼까요?`,
  }, {
    id: `${ID}start-${p.id}`, atMs: at(p.start, 0),
    title: '⏰ 공부 시작!', body: `${p.label} 시작 시간이에요! 지금 바로 시작해볼까요?`,
  }));
  return specs.filter(s => s.atMs > now);
};
