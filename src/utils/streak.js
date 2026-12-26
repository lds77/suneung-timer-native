// src/utils/streak.js
// 연속 공부일을 「공부한 날」로 잇는다 (순수, 테스트 有). 화면에 보이는 값은 format.liveStreak를 지난 것이다.
//
// 전에는 기록을 남기는 **순간의 오늘**로 셌다 (2026-12-26). 그래서
//  · 금요일에 공부하고 토요일 23:50~일요일 00:10에 공부한 사람은 하루도 거르지 않았는데 연속이 1로 돌아갔다
//    (기록은 토요일에 남는데 연속은 금요일 다음을 일요일로 봤다)
//  · 앱이 꺼진 채 끝난 타이머를 며칠 뒤에 이어 받으면, 공부하지 않은 오늘이 공부한 날이 됐다
// ★걸친 두 날을 모두 센다★ — 자정을 넘긴 사람에게서 일요일을 빼앗지 않는다. 전에도 일요일로 셌다.
import { toDateStr } from './format';
import { sessionSpanEnd } from './timerCore';

const dayBefore = (date) => {
  const d = new Date(date + 'T12:00:00'); // 한낮 — 서머타임으로 하루가 23·25시간이어도 날짜가 안 밀린다
  d.setDate(d.getDate() - 1);
  return toDateStr(d);
};

/** 그 기록으로 공부한 날 — 시작한 날과 실제로 끝난 날 (이른 날부터). 사이의 날은 공부했는지 모르므로 넣지 않는다. */
export const studyDaysOf = (session) => {
  if (!session?.date) return [];
  // 딱 자정에 끝났으면 다음 날은 공부한 적이 없다 — 끝나기 1ms 전의 날을 본다
  const end = toDateStr(new Date(Math.max(session.startedAt || 0, sessionSpanEnd(session) - 1)));
  return end > session.date ? [session.date, end] : [session.date];
};

/**
 * 연속 일수에 공부한 날들을 더한다. 바뀐 것이 없으면 null.
 *  · 이미 센 날이나 그보다 이른 날은 지나간다 (지난 날의 구멍을 메우지는 않는다)
 *  · 마지막 날이 딱 내일이면 그대로 둔다 — 서쪽으로 여행해 폰의 날짜가 하루 뒤로 간 것이다(서울에서 공부하고 하와이에 내린 사람)
 *  · 마지막 날이 그보다 더 뒤면(시계를 앞으로 돌려 놓고 공부한 적이 있으면) 1부터 다시 센다 — 그날이 올 때까지 멈춰 있지 않게
 */
export const advanceStreak = (count, lastDate, days, today) => {
  let n = count || 0;
  let last = lastDate || '';
  if (last > today && dayBefore(last) !== today) { n = 0; last = ''; }
  let changed = false;
  let best = n; // 이틀을 한꺼번에 셀 때 지나간 가장 긴 값 — 울트라 최장 기록이 쓴다
  for (const day of days) {
    if (last && day <= last) continue;
    n = !last || last === dayBefore(day) ? n + 1 : 1;
    last = day;
    best = Math.max(best, n);
    changed = true;
  }
  return changed ? { count: n, lastDate: last, best } : null;
};
