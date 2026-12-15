// src/utils/manualSession.js
// 공부 시간 직접 입력 (타이머 없이 공부한 시간을 나중에 넣는 기록) — 순수 로직, 테스트 대상.
// 2026-12-15 사용자 결정: 메이트는 남과 겨루기보다 자기 시간을 있는 그대로 남기는 앱이라
// 타이머 없이 공부한 시간도 넣을 수 있게 한다. 대신 ★어디서 보이든 「직접 입력」 표시가 붙어야 한다★.
//
// 반영 범위:
//  - 들어간다: 하루·과목 합계, 목표 달성률, 잔디, 목표 페이스 한 줄
//  - 빠진다: 집중밀도 평균(calcAverageDensity), 역대 최장 세션, 열공라운지 공부 시간(todayStudySec),
//    울트라 스트릭, 함께한 시간(loungeTogetherSec)
// 레코드 표식은 manual:true 하나뿐이다 — focusDensity/tier는 null(점수 없음)로 둔다.

import { toDateStr, generateId } from './format';

export const MANUAL_MIN_SEC = 60;          // 1분
export const MANUAL_MAX_SEC = 5 * 3600;    // 한 번에 5시간까지 (결과 창 '시간 수정' 상한과 같은 값)
export const MANUAL_LABEL = '직접 입력';

export const isManualSession = (s) => !!(s && s.manual === true);

// 'HH:MM' → 그날 0시부터의 분. 종료 칸은 '24:00'(하루 끝)을 허용한다.
const hmToMin = (hm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || ''));
  if (!m) return NaN;
  const h = Number(m[1]); const mm = Number(m[2]);
  if (h > 24 || mm > 59 || (h === 24 && mm !== 0)) return NaN;
  return h * 60 + mm;
};

// date('YYYY-MM-DD') + 'HH:MM' → 그 날 로컬 시각의 ms
const atLocal = (date, min) => {
  const d = new Date(date + 'T00:00:00');
  d.setMinutes(min);
  return d.getTime();
};

/**
 * 입력 검사 — 저장 전에 반드시 통과해야 한다.
 * @returns {{ok:true,startedAt,endedAt,durationSec} | {ok:false,reason}}
 */
export const validateManualEntry = ({ date, start, end, sessions = [], now = Date.now() }) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return { ok: false, reason: '날짜를 확인해 주세요' };
  const sMin = hmToMin(start); const eMin = hmToMin(end);
  if (!Number.isFinite(sMin) || !Number.isFinite(eMin) || sMin >= 24 * 60) return { ok: false, reason: '시각을 확인해 주세요' };
  if (eMin <= sMin) return { ok: false, reason: '끝 시각이 시작 시각보다 늦어야 해요' };
  const startedAt = atLocal(date, sMin);
  const endedAt = atLocal(date, eMin);
  const durationSec = Math.round((endedAt - startedAt) / 1000);
  if (endedAt > now) return { ok: false, reason: '아직 오지 않은 시각은 넣을 수 없어요' };
  if (durationSec < MANUAL_MIN_SEC) return { ok: false, reason: '1분 이상부터 넣을 수 있어요' };
  if (durationSec > MANUAL_MAX_SEC) return { ok: false, reason: '한 번에 5시간까지 넣을 수 있어요' };
  // 다른 기록(타이머·직접 입력 모두)과 시간이 겹치면 막는다 — 같은 시간을 두 번 세지 않게
  const clash = (sessions || []).find(s => {
    if (!s || !Number.isFinite(s.startedAt)) return false;
    const sEnd = s.startedAt + (s.durationSec || 0) * 1000;
    return s.startedAt < endedAt && startedAt < sEnd;
  });
  if (clash) return { ok: false, reason: '이미 있는 기록과 시간이 겹쳐요', clashId: clash.id };
  return { ok: true, startedAt, endedAt, durationSec };
};

/** 직접 입력 세션 레코드 — 타이머 세션과 같은 모양에 manual:true, 점수 없음 */
export const buildManualSession = ({ startedAt, endedAt, durationSec, subjectId = null, label = '', schoolLevel = 'high', id }) => ({
  id: id || generateId('m_'),
  date: toDateStr(new Date(startedAt)),   // 불변식 4와 같이 시작일 기준
  subjectId, label,
  startedAt, endedAt, durationSec,
  mode: 'manual', timerType: 'manual', focusMode: 'manual',
  manual: true,
  focusDensity: null, tier: null, verified: false,
  pausedCount: 0, exitCount: 0,
  schoolLevel, ultraFocusLevel: null,
});

/** 목록·이미지에 붙일 '직접 입력 N분 포함' 합계 */
export const manualSecOf = (sessions) =>
  (sessions || []).reduce((sum, s) => sum + (isManualSession(s) ? (s.durationSec || 0) : 0), 0);
