// src/utils/plannerNotif.js
// 플래너 알림 — 「오늘과 내일, 무엇을 몇 시에 울릴까」 계산 (순수, 테스트 有). 거는 것은 utils/notifSync.
// 하루치의 시각·문구 규칙은 2026-12-22에 useAppState에서 그대로 옮긴 것이다.
// ★내일 것까지만 건다★ (사용자 결정 2026-12-22) — 하루 안 열어도 오고, 오래 안 쓰는 사람에게 계속 가지는 않는다.
import { toDateStr } from './format';
import { DAY_KEYS, isPlanInWeek, weekStartOf } from '../screens/planner/helpers';

const MIN_MS = 60 * 1000;
const ID = 'planner-'; // 모든 플래너 알림 id의 앞머리 — 남은 예약을 지울 때 이것으로 찾는다
export const isPlannerNotifId = (id) => typeof id === 'string' && id.startsWith(ID);

/**
 * 아이폰은 앱 하나가 기다리게 둘 수 있는 알림이 64개까지고, 넘치면 무엇이 버려지는지 정해져 있지 않다.
 * 나머지 자리: 과목 16개짜리 연속모드가 31개, 이탈 알림 5 · 공부 리마인더 4 · 리포트 2. 그래서 플래너는 이만큼까지만
 * 채우고, 넘치면 내일의 늦은 것부터 뺀다. 오늘 것은 줄이지 않는다. 못 채운 내일 것은 내일 앱을 열면 걸린다
 */
export const PLANNER_NOTIF_MAX_IOS = 20;

/**
 * 예약해 둔 목록이 「어느 날에 만든 것인가」. 내일 것까지만 예약하므로 이 값이 달라지면 다시 걸어야 한다.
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

// 그날(ms가 든 날) 플래너에 보이는 것 — '이번 주만'(onlyWeek)·'이번 주만 삭제/휴무'(skipWeeks)는 플래너 화면과 같은 판정.
// 주는 그날이 든 주로 본다 — 토요일에 내일(일요일) 것을 만들면 다음 주다
const dayOf = (weeklySchedule, ms) => {
  const d = new Date(ms);
  const day = weeklySchedule?.enabled && weeklySchedule[DAY_KEYS[d.getDay()]];
  if (!day) return null;
  const date = toDateStr(d);
  // 깨진 백업에서 온 시간표는 목록에 빈 칸이 섞여 있을 수 있다. 그 칸만 건너뛴다
  const blocks = list => (Array.isArray(list) ? list : []).filter(b => b && isPlanInWeek(b, weekStartOf(date)));
  return { date, plans: blocks(day.plans), fixed: blocks(day.fixed) };
};

/** 오늘 끝낸 계획의 id 목록(한 줄) — 달라지면 알림을 다시 걸어, 끝낸 계획의 「공부 시작!」이 울리지 않게 한다 */
export const donePlansKey = ({ weeklySchedule, sessions, now = Date.now() }) => {
  const t = dayOf(weeklySchedule, now);
  return t ? t.plans.filter(p => isPlanDone(p, sessions, t.date)).map(p => p.id).join('|') : '';
};

// 취침은 끝나도 알리지 않는다 (사용자 결정 2026-12-22) — 앱을 안 연 날에도 울리므로, 늦잠 자는 날 아침을 깨운다.
// 이름도 본다: 플래너에서 직접 넣거나 '이번 주만' 고친 고정 일정에는 type이 없다
// 다른 언어에서는 기본 시간표의 이름이 그 언어로 저장된다 — SLEEP은 번역된 이름, 비교에 적은 '취침'은 언제나 한국어다
const SLEEP = '취침';
const isSleep = (f) => { const name = (f.label || '').trim(); return f.type === 'sleep' || name === '취침' || name === SLEEP; };

/**
 * 하루치 — 그날 0시에 앱을 열었을 때 걸릴 것과 같다.
 *  · 고정 일정 끝 + 10분 — 그날 남은 계획이 있을 때만. 취침은 뺀다. 자정을 넘기는 일정(19:00~01:00)은 다음 날 끝난다
 *  · 계획 시작 10분 전 + 정각 — 시간이 정해져 있고 아직 못 끝낸 계획만
 * id에 날짜를 붙인다 — 오늘 것과 내일 것이 서로 덮어쓰지 않고(id 없는 옛 고정 일정은 이름이 id라 요일끼리 같다),
 * 내일이 되어 다시 걸 때는 같은 id라 두 번 걸리지 않는다
 */
const specsOfDay = (weeklySchedule, sessions, ms) => {
  const t = dayOf(weeklySchedule, ms);
  if (!t) return [];
  const left = t.plans.filter(p => !isPlanDone(p, sessions, t.date));
  const at = (hhmm, plusMin) => {
    const [h, m] = String(hhmm).split(':').map(Number); // 읽을 수 없는 시각은 NaN이 되어 아래에서 빠진다
    const d = new Date(ms);
    d.setHours(h, m, 0, 0);
    return d.getTime() + plusMin * MIN_MS;
  };

  const specs = [];
  if (left.length) {
    t.fixed.filter(f => f.end && !isSleep(f)).forEach(f => specs.push({
      id: `${ID}fixedend-${f.id || f.label}-${t.date}`, atMs: at(f.end, at(f.end, 0) <= at(f.start, 0) ? 24 * 60 + 10 : 10),
      title: '공부 계획 알림', body: `${f.label} 끝! 오늘 남은 계획 확인해볼까요?`,
    }));
  }
  left.filter(p => p.start).forEach(p => specs.push({
    id: `${ID}pre-${p.id}-${t.date}`, atMs: at(p.start, -10),
    title: '공부 시작 10분 전', body: `${p.label} 시작 10분 남았어요! 준비해볼까요?`,
  }, {
    id: `${ID}start-${p.id}-${t.date}`, atMs: at(p.start, 0),
    title: '⏰ 공부 시작!', body: `${p.label} 시작 시간이에요! 지금 바로 시작해볼까요?`,
  }));
  return specs;
};

/**
 * 걸어 둘 플래너 알림 목록 — 오늘 남은 것 + 내일 것. 이미 지난 시각은 뺀다. max를 넘으면 내일의 늦은 것부터 뺀다.
 * 어제 것도 본다 — 밤늦게 끝나는 일정의 「끝나고 10분」은 0시를 넘긴다. 날이 바뀌어 다시 맞출 때 빠지면 울리기 직전에 지워진다
 */
export const buildPlannerNotifSpecs = ({ weeklySchedule, sessions, now = Date.now(), max = Infinity }) => {
  const ofDay = (plus) => {
    const d = new Date(now);
    d.setDate(d.getDate() + plus);
    return specsOfDay(weeklySchedule, sessions, d.getTime()).filter(s => s.atMs > now);
  };
  const near = [...ofDay(-1), ...ofDay(0)];
  const tomorrow = ofDay(1).sort((a, b) => a.atMs - b.atMs);
  return [...near, ...tomorrow.slice(0, Math.max(0, max - near.length))];
};
