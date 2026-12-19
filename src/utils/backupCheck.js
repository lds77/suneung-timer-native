// src/utils/backupCheck.js
// 백업 속 공부 기록을 복원 전에 고른다 (점검 1-8) — 순수 함수.
//
// ★빼는 것은 앱을 죽이거나 합계를 부풀리는 것뿐이다. 옛 기록을 새 기준으로 지우지 않는다 —
//   날짜 칸이 없는 옛 기록, 0초 기록은 그대로 남긴다.
//   - 객체가 아닌 항목(null 등) — 기록 목록을 도는 곳(s.date)에서 앱이 죽는다
//   - 공부 시간이 숫자가 아니거나 음수 — 합계가 NaN이 된다
//   - 날짜 칸이 있는데 실제 날짜가 아님 — 날짜별 묶음이 깨진다
//   - 같은 id가 다시 나옴 — 같은 기록이 두 번 합산된다(첫 것만 남김)
//   - 같은 실행 열쇠(dedupeKey)·같은 시작 시각·같은 시간의 다른 id — 한 번의 공부가 두 번 기록된 것

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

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
  for (const s of Array.isArray(list) ? list : []) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) { dropped++; continue; }
    if (typeof s.durationSec !== 'number' || !Number.isFinite(s.durationSec) || s.durationSec < 0) { dropped++; continue; }
    if (s.date !== undefined && !isRealDateStr(s.date)) { dropped++; continue; }
    if (s.id != null) {
      if (ids.has(s.id)) { duplicates++; continue; }
      ids.add(s.id);
    }
    if (s.dedupeKey) {
      const run = `${s.dedupeKey}|${s.startedAt}|${s.durationSec}`;
      if (runs.has(run)) { duplicates++; continue; }
      runs.add(run);
    }
    sessions.push(s);
  }
  return { sessions, dropped, duplicates };
};
