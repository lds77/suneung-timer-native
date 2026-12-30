// src/utils/backupCheck.js
// 백업 속 공부 기록을 복원 전에 고른다 (점검 1-8) — 순수 함수.
//
// ★빼는 것은 앱을 죽이거나 합계를 부풀리는 것뿐이다. 옛 기록을 새 기준으로 지우지 않는다 —
//   날짜 칸이 없는 옛 기록, 0초 기록은 그대로 남긴다.
//   - 객체가 아닌 항목(null 등) — 기록 목록을 도는 곳(s.date)에서 앱이 죽는다
//   - 공부 시간이 숫자가 아니거나 음수 — 합계가 NaN이 된다
//   - 날짜 칸이 있는데 실제 날짜가 아님 — 날짜별 묶음이 깨진다
//   - id가 문자열·숫자가 아님 — 지우기·고치기가 그 기록을 찾지 못한다
//   - 같은 id가 다시 나옴 — 같은 기록이 두 번 합산된다(첫 것만 남김)
//   - 앱이 만든 실행 열쇠(complete|·pomo|·seq|)가 다시 나옴 — 앱도 평소에 열쇠 하나로 겹침을 막는다.
//     모르는 모양의 열쇠는 열쇠·시작 시각·시간이 모두 같을 때만 겹침으로 본다
// 기록은 살리고 칸만 걷는 것: 평가 대기(pendingResult)·메모·이름의 모양이 틀린 경우 — 그 칸이
// 평가 화면·통계에서 앱을 죽인다(재검토 P1-4). 걷으면 그 기록의 평가 창만 안 뜬다

import { resultSessionId } from './pendingResults';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
// 앱이 만드는 실행 열쇠의 전체 모양 — complete|타이머|시작 · pomo|타이머|시작|세트 · seq|타이머|항목|시작.
// 앞부분만 맞는 깨진 열쇠는 옛 규칙(열쇠·시작·시간이 모두 같을 때만 겹침)으로 본다 (재검토 2 P2-C)
const APP_RUN_KEY = /^(complete\|[^|]+\|\d+|(pomo|seq)\|[^|]+\|\d+\|\d+)$/;

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const optString = (v) => v === undefined || v === null || typeof v === 'string';

// 평가 대기 정보가 소비 경로(pendingResults.resultSessionId 등)가 전제하는 모양인가
export const validPendingResult = (p) => {
  if (!isPlainObject(p)) return false;
  if (!optString(p.sessionId) || !optString(p.resultId) || !optString(p.label)) return false;
  if (p.seqSessionIds !== undefined && p.seqSessionIds !== null
    && !(Array.isArray(p.seqSessionIds) && p.seqSessionIds.every(x => typeof x === 'string'))) return false;
  if (p.result !== undefined && p.result !== null && !isPlainObject(p.result)) return false;
  return true;
};

// 기록에 붙은 평가 대기는 그 기록 자신을 가리켜야 한다 — 앱은 그렇게만 붙인다(pendingResults.enqueueResult).
// 빈 {}는 닫을 수 없는 평가 창을 띄우고, 남을 가리키면 그 창의 「기록 삭제」가 남의 기록을 지운다 (재검토 2 P1-A)
export const pendingFitsSession = (s) => {
  if (!s || !validPendingResult(s.pendingResult)) return false;
  const id = resultSessionId(s.pendingResult);
  // 양쪽이 다 비어 있어도 「같다」가 아니다 — id 없는 기록의 {}가 닫을 수 없는 평가 창을 띄웠다 (재검토 3 P1-1)
  if (id === undefined || id === null || id === '' || id !== s.id) return false;
  const seq = s.pendingResult.seqSessionIds;
  // 한 기록 평가(sessionId)와 연속모드 평가(seqSessionIds)가 섞이면 평가는 한 곳에, 삭제는 다른 곳에 간다 (재검토 3 P1-2)
  if (s.pendingResult.sessionId && Array.isArray(seq) && seq.length > 0) return false;
  return true;
};

// 연속모드 평가가 가리키는 기록이 전부 그 연속모드 타이머의 것인가 — 평가 창의 「기록 삭제」는 이 목록을 통째로 지운다.
// 앱은 연속모드 기록에 seq|타이머|… (항목 완주) 또는 complete|타이머|… (중간 종료) 열쇠를 단다.
// 열쇠가 없는 옛 기록이면 확인할 수 없으니 평가만 걷는다 — 공부 기록은 그대로 (재검토 3 P1-2)
const seqPendingFits = (s, byId) => {
  const p = s.pendingResult;
  const seq = p && p.seqSessionIds;
  if (!Array.isArray(seq) || seq.length === 0) return true;
  if (typeof p.timerId !== 'string' || !p.timerId) return false;
  const mine = [`seq|${p.timerId}|`, `complete|${p.timerId}|`];
  return seq.every(id => {
    const r = byId.get(id);
    const key = r && typeof r.dedupeKey === 'string' ? r.dedupeKey : '';
    return mine.some(m => key.startsWith(m));
  });
};

// 목록 전체를 보고 맞지 않는 평가 대기만 걷는다. 기록은 하나도 빼지 않는다. 돌려주는 값: { sessions, repaired }
export const tidyPendingResults = (list) => {
  if (!Array.isArray(list)) return { sessions: list, repaired: 0 };
  const byId = new Map();
  for (const s of list) if (s && s.id != null && !byId.has(s.id)) byId.set(s.id, s);
  let repaired = 0;
  const sessions = list.map(s => {
    if (!s || typeof s !== 'object' || s.pendingResult == null) return s;
    if (pendingFitsSession(s) && seqPendingFits(s, byId)) return s;
    repaired++;
    const r = { ...s };
    delete r.pendingResult;
    return r;
  });
  return { sessions, repaired };
};

// 주간 시간표 — 「이번 주만」(onlyWeek)은 글자, 「이번 주만 휴무」(skipWeeks)는 글자의 목록, 시각은 「HH:MM」이다.
// 모양이 틀리면 그 칸만 걷고 일정은 남긴다. 목록인 줄 알고 돌다가 플래너·통계·위젯이 함께 멈췄다 (2026-12-29)
export const cleanBackupSchedule = (ws) => {
  const isText = v => typeof v === 'string';
  const badTime = v => v != null && !(isText(v) && /^\d{1,2}:\d{2}$/.test(v));
  const clean = (block) => {
    if (!isPlainObject(block)) return block; // 빈 칸은 앱을 켤 때 걷는다 (planner/helpers의 tidyWeeklySchedule)
    const b = { ...block };
    if (!optString(b.onlyWeek)) delete b.onlyWeek;
    if (Array.isArray(b.skipWeeks)) b.skipWeeks = b.skipWeeks.filter(isText);
    else if (b.skipWeeks != null) delete b.skipWeeks;
    if (badTime(b.start) || badTime(b.end)) { delete b.start; delete b.end; } // 계획은 「시간 미배치」로 남는다
    return b;
  };
  return Object.fromEntries(Object.entries(ws).map(([k, day]) => {
    if (!isPlainObject(day)) return [k, day];
    const next = { ...day };
    for (const list of ['fixed', 'plans']) if (Array.isArray(day[list])) next[list] = day[list].map(clean);
    // 고정 일정은 시각이 없으면 놓을 자리가 없다 — 요일별 편집이 시각으로 줄을 세우다 멈춘다
    if (Array.isArray(next.fixed)) next.fixed = next.fixed.filter(f => !isPlainObject(f) || (f.start && f.end));
    return [k, next];
  }));
};

export const isRealDateStr = (v) => {
  if (typeof v !== 'string') return false;
  const m = DATE_RE.exec(v);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = new Date(y, mo - 1, d);
  return t.getFullYear() === y && t.getMonth() === mo - 1 && t.getDate() === d;
};

export const cleanBackupSessions = (list) => {
  const sessions = [];
  const ids = new Set();
  const runs = new Set();
  let dropped = 0;
  let duplicates = 0;
  let repaired = 0;
  for (const s of Array.isArray(list) ? list : []) {
    if (!isPlainObject(s)) { dropped++; continue; }
    if (typeof s.durationSec !== 'number' || !Number.isFinite(s.durationSec) || s.durationSec < 0) { dropped++; continue; }
    if (s.date !== undefined && !isRealDateStr(s.date)) { dropped++; continue; }
    if (s.id != null && typeof s.id !== 'string' && typeof s.id !== 'number') { dropped++; continue; }
    if (s.id != null) {
      if (ids.has(s.id)) { duplicates++; continue; }
    }
    if (s.dedupeKey) {
      const key = String(s.dedupeKey);
      const run = APP_RUN_KEY.test(key) ? key : `${key}|${s.startedAt}|${s.durationSec}`;
      if (runs.has(run)) { duplicates++; continue; }
      runs.add(run);
    }
    if (s.id != null) ids.add(s.id);
    let rec = s;
    const drop = (field) => {
      if (rec === s) rec = { ...s };
      delete rec[field];
      repaired++;
    };
    if (!optString(rec.memo)) drop('memo');
    if (!optString(rec.label)) drop('label');
    // 실제 끝 시각(spanEndAt)은 숫자이고 시작보다 늦을 때만 — 손상된 값이 직접 입력 겹침 검사에서 예외를 냈다 (점검 묶음 2 재검토 2 P2-4)
    //   지나치게 큰 값(아직 오지 않은 시각)은 그 뒤 직접 입력을 영영 막는다 — 하루 넘게 미래면 버린다 (재검토 3 P2-2)
    if (rec.spanEndAt !== undefined && !(typeof rec.spanEndAt === 'number' && Number.isFinite(rec.spanEndAt)
      && typeof rec.startedAt === 'number' && rec.spanEndAt > rec.startedAt
      && rec.spanEndAt <= Date.now() + 24 * 3600 * 1000)) drop('spanEndAt');
    sessions.push(rec);
  }
  // 평가 대기는 목록 전체를 본 뒤에 고른다 — 연속모드 평가는 다른 기록을 가리킨다
  const tidy = tidyPendingResults(sessions);
  return { sessions: tidy.sessions, dropped, duplicates, repaired: repaired + tidy.repaired };
};
