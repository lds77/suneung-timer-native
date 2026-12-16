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
import { isStudying, recordStartedAt } from './timerCore';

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
export const validateManualEntry = ({ date, start, end, sessions = [], liveSpans = [], now = Date.now() }) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return { ok: false, reason: '날짜를 확인해 주세요' };
  // 없는 날짜(2026-02-30·2026-13-01)는 Date가 다음 달로 넘기거나 NaN을 낸다 — 그 날 0시를 다시 날짜로 바꿔 같은지 본다
  const dayStart = atLocal(date, 0);
  if (!Number.isFinite(dayStart) || toDateStr(new Date(dayStart)) !== date) return { ok: false, reason: '날짜를 확인해 주세요' };
  const sMin = hmToMin(start); const eMin = hmToMin(end);
  if (!Number.isFinite(sMin) || !Number.isFinite(eMin) || sMin >= 24 * 60) return { ok: false, reason: '시각을 확인해 주세요' };
  if (eMin <= sMin) return { ok: false, reason: '끝 시각이 시작 시각보다 늦어야 해요' };
  const startedAt = atLocal(date, sMin);
  const endedAt = atLocal(date, eMin);
  const durationSec = Math.round((endedAt - startedAt) / 1000);
  if (!Number.isFinite(durationSec)) return { ok: false, reason: '시각을 확인해 주세요' };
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
  // 아직 기록되지 않은 타이머 구간(돌고 있거나 멈춘 타이머·뽀모도로 보류 세트)과도 겹치면 막는다 —
  // 타이머가 끝나면 그 시간이 기록되어 같은 시간을 두 번 세게 된다 (2026-12-16 아스트라 검토 P1-2)
  const live = (liveSpans || []).find(sp => sp && Number.isFinite(sp.startedAt) && Number.isFinite(sp.endedAt)
    && sp.startedAt < endedAt && startedAt < sp.endedAt);
  if (live) return { ok: false, reason: '지금 돌고 있는 타이머와 시간이 겹쳐요' };
  return { ok: true, startedAt, endedAt, durationSec };
};

/**
 * 아직 기록되지 않은 공부 구간 — 직접 입력 겹침 검사용.
 * 돌고 있거나 멈춘 공부 타이머는 「기록될 시작 시각부터 지금까지」를 통째로 본다.
 * 멈춘 동안을 빼지 않는 이유: 기록은 시작 시각 + 공부한 초로만 남아 멈춘 구간을 보존하지 않으므로
 * 나중에 기록이 그 구간의 어디에 걸릴지 미리 알 수 없다. 넉넉히 막는 편이 두 번 세는 것보다 낫다.
 * 휴식 중인 뽀모도로·연속모드의 지금 페이즈와 랩 타이머는 공부가 아니라 뺀다(isStudying).
 * 뽀모도로가 모아 둔 세트(heldSets — 답하면 기록된다)는 휴식 중이어도 구간에 넣는다.
 * @returns {{startedAt:number, endedAt:number}[]}
 */
export const liveStudySpans = (timers, nowMs = Date.now()) => {
  const spans = [];
  for (const t of timers || []) {
    if (!t || (t.status !== 'running' && t.status !== 'paused')) continue;
    for (const h of t.heldSets || []) {
      if (h && Number.isFinite(h.startedAt)) spans.push({ startedAt: h.startedAt, endedAt: h.startedAt + (h.durationSec || 0) * 1000 });
    }
    if (!isStudying(t)) continue;
    const st = recordStartedAt(t);
    if (Number.isFinite(st) && st < nowMs) spans.push({ startedAt: st, endedAt: nowMs });
  }
  return spans;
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
