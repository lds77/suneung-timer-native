// 목표 페이스 한 줄 — 집중탭 '오늘' 진행 막대 아래 (2026-12-15, 사용자 관점 점검 4번)
// App Store 리뷰(2026-12-12): 「7시간 목표인데 지금 시작하면 몇 시에 끝나나」를 직접 계산해야 했다.
// ★'오늘'의 끝은 자정이다★ — 진행 막대가 쓰는 todayTotalSec(공부 기록·통계)이 자정 기준이라서다.
//   할 일의 하루(todoDayStartHour, 기본 새벽 4시)를 쓰면 자정 넘어 공부한 시간은 내일 기록인데
//   '오늘 안에 된다'고 말하게 된다. 휴식은 넣지 않는다(쉬지 않고 했을 때의 가장 이른 시각).

import { I } from '../i18n/runtime';

// 오전/오후 h시 m분 (정각이면 분 생략)
export const formatClockKo = (d) => {
  const h = d.getHours();
  const m = d.getMinutes();
  if (!I.ko) return I.clock(h, m); // 다른 언어의 시각 쓰는 법은 i18n/runtime.js
  const ap = h < 12 ? '오전' : '오후';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${ap} ${h12}시` : `${ap} ${h12}시 ${m}분`;
};

const durKo = (sec) => {
  const total = Math.max(1, Math.ceil(sec / 60)); // 남은 59초도 '1분'으로 (0분 남음 방지)
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h > 0 && m > 0) return `${h}시간 ${m}분`;
  if (h > 0) return `${h}시간`;
  return `${m}분`;
};

/**
 * @param {number} studiedSec  오늘 공부한 초 (실행 중 타이머 포함 — FocusScreen realToday)
 * @param {number} goalMin     settings.dailyGoalMin
 * @param {number} nowMs       Date.now()
 * @param {boolean} running    공부 타이머가 지금 도는 중인지 ('이대로 하면' / '지금 시작하면')
 * @returns {string|null}      목표가 없거나 이미 채웠으면 null (막대가 금색으로 바뀌는 것으로 충분)
 */
export function goalPaceLine(studiedSec, goalMin, nowMs, running) {
  const goalSec = Math.round((Number(goalMin) || 0) * 60);
  if (goalSec <= 0) return null;
  const leftSec = goalSec - Math.max(0, studiedSec || 0);
  if (leftSec <= 0) return null;
  const now = new Date(nowMs);
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0).getTime();
  const finishMs = nowMs + Math.ceil(leftSec / 60) * 60000;
  const left = `목표까지 ${durKo(leftSec)}`;
  if (finishMs > midnight) return `${left} · 오늘 안에는 어려워요`;
  return `${left} · ${running ? '이대로 하면' : '지금 시작하면'} ${formatClockKo(new Date(finishMs))}`;
}
