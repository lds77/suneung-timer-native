// src/utils/saveQueue.js
// 공부 기록 쓰기와 타이머 스냅샷 쓰기를 한 줄로 묶는다 (점검 3-3 · 재검토 P1-1 · P2-1).
//
// 규칙
// - 스냅샷은 기록 쓰기가 성공한 뒤에만 앞으로 간다(storage.saveTimerSnapshot이 지킨다).
// - 그래서 기록 쓰기가 실패한 동안 들어온 스냅샷 요청(또는 정리)은 버리지 않고 가장 최근 것 하나를 들고 있다가,
//   기록 쓰기가 성공하는 순간 다시 쓴다. 일시정지한 뒤에는 틱이 없어 스냅샷 effect가 다시 돌지 않는다 —
//   들고 있지 않으면 디스크에 「달리는 중」이 남아 멈춘 동안이 공부로 더해진다.
// - 백그라운드·복귀 때는 화면이 든 기록이 아직 쓰기에 맡겨지지 않았거나 지난 쓰기가 실패했으면 먼저 맡긴다.
//   스냅샷 저장은 그때까지 맡겨진 기록 쓰기를 기다리므로, 기록 effect보다 먼저 온 백그라운드 저장도
//   그 기록과 함께 성공해야 앞으로 간다.
//
// 저장 함수는 주입받는다 — 테스트가 실제 storage 모듈로 실패를 넣어 본다.

export const createSaveQueue = ({ saveSessions, saveTimerSnapshot, clearTimerSnapshot }) => {
  let requested = null; // 마지막으로 쓰기를 맡긴 기록 목록 (null = 아직 한 번도 안 맡김 = 로딩 전)
  let dirty = false;    // 그 쓰기가 실패했다
  let pending = null;   // 아직 디스크에 못 쓴 최신 스냅샷 요청: { snapshot } | { clear: true }

  const flush = async () => {
    const req = pending;
    if (!req) return true;
    const ok = req.clear ? await clearTimerSnapshot() : await saveTimerSnapshot(req.snapshot);
    if (ok && pending === req) pending = null;
    return ok;
  };

  const requestSnapshot = (req) => {
    pending = req;
    return flush();
  };

  const persistSessions = async (list) => {
    requested = list;
    const ok = await saveSessions(list);
    if (requested === list) dirty = !ok;
    if (ok) await flush();
    return ok;
  };

  // 화면이 든 기록(list)이 맡긴 것과 다르거나 지난 쓰기가 실패했으면 지금 맡긴다. 맡겼으면 true
  const persistIfBehind = (list) => {
    if (requested === null || !Array.isArray(list)) return false;
    if (list === requested && !dirty) return false;
    persistSessions(list);
    return true;
  };

  return { persistSessions, requestSnapshot, flush, persistIfBehind, peek: () => ({ requested, dirty, pending }) };
};
