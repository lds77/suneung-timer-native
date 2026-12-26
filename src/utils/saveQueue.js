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
// - 스냅샷 쓰기 자체가 실패해도(디스크 잠깐 막힘) 들고 있다가 2·5·15초 뒤, 그리고 복귀·백그라운드에서 다시 쓴다 (재검토 2 P1-B)
// - 첫 기록 쓰기를 맡기기 전(앱을 켜고 복원 직후의 짧은 틈)에는 스냅샷을 들고만 있는다 — 복원이 만든
//   세트 기록이 디스크에 가기 전에 스냅샷만 휴식으로 넘어가면 안 된다 (재검토 2 P2-A)
//
// 저장 함수는 주입받는다 — 테스트가 실제 storage 모듈로 실패를 넣어 본다.

const RETRY_MS = [2000, 5000, 15000];

// onSnapshotSaved: 스냅샷이 디스크에 남은 순간 그 스냅샷으로 부른다 (정리에는 안 부른다)

export const createSaveQueue = ({ saveSessions, saveTimerSnapshot, clearTimerSnapshot, onSnapshotSaved, schedule = setTimeout, cancelSchedule = clearTimeout }) => {
  let requested = null; // 마지막으로 쓰기를 맡긴 기록 목록 (null = 아직 한 번도 안 맡김 = 로딩 전)
  let dirty = false;    // 그 쓰기가 실패했다
  let inflight = null;  // requested를 쓰는 중인 약속 — 같은 목록을 겹쳐 쓰지 않는다
  let pending = null;   // 아직 디스크에 못 쓴 최신 스냅샷 요청: { snapshot } | { clear: true }
  let retryTimer = null;
  let retryN = 0;

  const scheduleRetry = () => {
    if (retryTimer || retryN >= RETRY_MS.length) return;
    retryTimer = schedule(() => { retryTimer = null; retryN++; flush(); }, RETRY_MS[retryN]);
  };
  // 옛 요청의 재시도 예약을 걷는다 — 남겨 두면 새 요청이 실패해도 2초 재시도를 못 걸고 15초를 기다렸다 (재검토 3 P2-1)
  const resetRetry = () => {
    if (retryTimer) cancelSchedule(retryTimer);
    retryTimer = null;
    retryN = 0;
  };

  const flush = async () => {
    const req = pending;
    if (!req) return true;
    if (requested === null) return false; // 첫 기록 쓰기 전 — 들고만 있는다
    const ok = req.clear ? await clearTimerSnapshot() : await saveTimerSnapshot(req.snapshot);
    if (ok) {
      if (!req.clear) onSnapshotSaved?.(req.snapshot);
      if (pending === req) {
        pending = null;
        resetRetry();
      }
    } else if (pending === req) {
      scheduleRetry(); // 더 새 요청이 왔으면 그 요청의 flush가 제 재시도를 건다
    }
    return ok;
  };

  const requestSnapshot = (req) => {
    pending = req;
    resetRetry();
    return flush();
  };

  const persistSessions = (list) => {
    if (list === requested && inflight) return inflight;
    requested = list;
    const run = (async () => {
      const ok = await saveSessions(list);
      if (requested === list) dirty = !ok;
      if (ok) await flush();
      return ok;
    })();
    inflight = run;
    run.finally(() => { if (inflight === run) inflight = null; });
    return run;
  };

  // 화면이 든 기록(list)이 맡긴 것과 다르거나 지난 쓰기가 실패했으면 지금 맡긴다. 맡겼으면 true.
  // 기록이 밀리지 않았어도 못 쓴 스냅샷이 남았으면 다시 쓴다 (재검토 2 P1-B — 정리 요청 포함)
  const persistIfBehind = (list) => {
    if (requested === null || !Array.isArray(list)) return false;
    if (list === requested && !dirty) {
      if (pending) flush();
      return false;
    }
    persistSessions(list);
    return true;
  };

  return { persistSessions, requestSnapshot, flush, persistIfBehind, peek: () => ({ requested, dirty, pending }) };
};
