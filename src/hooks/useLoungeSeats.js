import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getCachedRoomId, getMyUid, subscribeMembershipChanges } from '../utils/studyRoom';
import { isLoungeCode } from '../utils/studyRoomCore';
import { createLoungeLedger, loungePeers, workKey, LATE_CREDIT_MS } from '../utils/loungeOverlap';

const KEY = '@yeolgong/loungeOverlap';
const EMPTY = { active: 0, warm: 0, arrival: 0, ready: false };
// ★실시간 좌석과 닫힌 공부 구간에 같은 숨김 목록을 적용한다. 목록을 읽는 동안에는 확인을 미룬다.
function visibleStatus(value, hidden) {
  if (!value?.online || !hidden) return null;
  if (!hidden.length) return value.status;
  return Object.fromEntries(Object.entries(value.status).filter(([uid]) => !hidden.includes(uid)));
}

export default function useLoungeSeats(timersRef, blockedUids) {
  const hiddenRef = useRef(blockedUids); hiddenRef.current = blockedUids;
  const membership = useSyncExternalStore(subscribeMembershipChanges, getCachedRoomId, getCachedRoomId);
  const ledger = useMemo(createLoungeLedger, []);
  const [seats, setSeats] = useState(EMPTY);
  const previous = useRef(null);
  const statusRef = useRef(null);
  const lastSave = useRef(null);
  const hydrated = useRef(false);
  // 이미 기록된 세션 — 보지 못한 구간이 나중에 확인되면 그 세션의 함께한 시간을 올린다(useAppState가 lateRef에 꽂는다)
  const recordedRef = useRef(new Map());
  const lateRef = useRef(null);
  const save = useCallback(() => {
    if (!hydrated.current) return;
    const serialized = JSON.stringify(ledger.snapshot());
    if (lastSave.current === serialized) return;
    lastSave.current = serialized;
    AsyncStorage.setItem(KEY, serialized).catch(() => { if (lastSave.current === serialized) lastSave.current = null; });
  }, [ledger]);
  const hydrate = useCallback(async () => {
    try { ledger.restore(JSON.parse(await AsyncStorage.getItem(KEY))); } catch {}
    hydrated.current = true;
  }, [ledger]);
  const sample = useCallback((fresh = false) => {
    const value = statusRef.current;
    const room = value?.room;
    const now = Date.now();
    if (!isLoungeCode(room) || room !== getCachedRoomId() || !getMyUid()) {
      ledger.sample(null, new Map(), [], now);
      previous.current = null;
      setSeats(prev => prev === EMPTY ? prev : EMPTY);
      save();
      return;
    }
    const status = visibleStatus(value, hiddenRef.current);
    if (!status) {
      ledger.sample(room, new Map(), timersRef.current, now);
      setSeats(EMPTY); previous.current = null; save(); return;
    }
    const peers = loungePeers(status, getMyUid(), now);
    const credited = ledger.sample(room, peers.active, timersRef.current, now, status, getMyUid(), fresh);
    for (const key of credited || []) {
      const rec = recordedRef.current.get(key);
      if (rec && rec.until > now) lateRef.current?.(rec.sessionId, ledger.seconds(key, Infinity, now));
    }
    const prev = previous.current;
    const arrived = prev?.room === room && timersRef.current.some(t => t.status === 'running' && workKey(t))
      && prev.peers.size === 0 && peers.active.size > 0;
    previous.current = { room, peers: peers.active };
    setSeats(old => {
      const arrival = arrived ? now : old.arrival;
      return old.ready && old.room === room && old.active === peers.active.size && old.warm === peers.warm && old.arrival === arrival
        ? old : { room, ready: true, active: peers.active.size, warm: peers.warm, arrival };
    });
    save();
  }, [ledger, timersRef, save]);
  const receive = useCallback((room, status, online = true) => {
    statusRef.current = room ? { room, status: status ?? {}, online } : null;
    sample(true);
  }, [sample]);
  const beginPhase = useCallback(timer => {
    const value = statusRef.current;
    if (value && value.room === getCachedRoomId() && getMyUid()) {
      ledger.beginPhase(value.room, timer, Date.now(), visibleStatus(value, hiddenRef.current), getMyUid());
    }
  }, [ledger]);
  useEffect(() => { sample(true); }, [blockedUids, sample]);
  const timerSig = timersRef.current.map(t => [t.id, t.status, t.startedAt, t.resumedAt, t.pomoPhase, t.pomoSet, t.seqPhase, t.seqIndex].join(':')).join('|');
  useEffect(() => {
    sample();
    ledger.prune(new Set(timersRef.current.filter(t => t.status !== 'completed').map(workKey).filter(Boolean)));
    save();
  }, [timerSig, sample, ledger, timersRef, save]);
  const reset = useCallback(() => { ledger.restore({}); recordedRef.current.clear(); save(); }, [ledger, save]);
  // ★상태 갱신이 밀려도 종료 단추를 누른 시각에 닫는다. 뒤늦은 실행 표본은 이 키를 다시 열 수 없다.
  const endWork = useCallback(timer => {
    if (timer && timer.status !== 'completed') ledger.hold(workKey(timer), Date.now() + LATE_CREDIT_MS);
  }, [ledger]);
  // 세션을 기록한 뒤 부른다 — 그 키의 보류 구간을 LATE_CREDIT_MS 동안 남겨 두고, 확인되면 lateRef로 알린다
  const recorded = useCallback((key, sessionId) => {
    if (!key || !sessionId) return;
    const until = Date.now() + LATE_CREDIT_MS;
    const map = recordedRef.current;
    map.set(key, { sessionId, until });
    for (const [k, rec] of map) if (rec.until <= Date.now()) map.delete(k); else break;
    ledger.hold(key, until);
  }, [ledger]);
  return { membership, seats: seats.room === membership ? seats : EMPTY, receive, sample, beginPhase, endWork, hydrate, ledger, reset, recorded, lateRef };
}
