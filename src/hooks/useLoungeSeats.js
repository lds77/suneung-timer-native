import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getCachedRoomId, getMyUid, subscribeMembershipChanges } from '../utils/studyRoom';
import { isLoungeCode } from '../utils/studyRoomCore';
import { createLoungeLedger, loungePeers, workKey, LATE_CREDIT_MS } from '../utils/loungeOverlap';

const KEY = '@yeolgong/loungeOverlap';
const EMPTY = { active: 0, warm: 0, arrival: 0, ready: false };
export default function useLoungeSeats(timersRef) {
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
    if (!value.online) {
      ledger.sample(room, new Map(), timersRef.current, now);
      setSeats(EMPTY); previous.current = null; save(); return;
    }
    const peers = loungePeers(value.status, getMyUid(), now);
    const credited = ledger.sample(room, peers.active, timersRef.current, now, value.status, getMyUid(), fresh);
    for (const key of credited || []) {
      const rec = recordedRef.current.get(key);
      if (rec && rec.until > now) lateRef.current?.(rec.sessionId, ledger.seconds(key, rec.durationSec, now));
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
  const timerSig = timersRef.current.map(t => [t.id, t.status, t.startedAt, t.resumedAt, t.pomoPhase, t.pomoSet, t.seqPhase, t.seqIndex].join(':')).join('|');
  useEffect(() => {
    sample();
    ledger.prune(new Set(timersRef.current.filter(t => t.status !== 'completed').map(workKey).filter(Boolean)));
    save();
  }, [timerSig, sample, ledger, timersRef, save]);
  const reset = useCallback(() => { ledger.restore({}); recordedRef.current.clear(); save(); }, [ledger, save]);
  // 세션을 기록한 뒤 부른다 — 그 키의 보류 구간을 LATE_CREDIT_MS 동안 남겨 두고, 확인되면 lateRef로 알린다
  const recorded = useCallback((key, sessionId, durationSec) => {
    if (!key || !sessionId) return;
    const until = Date.now() + LATE_CREDIT_MS;
    const map = recordedRef.current;
    map.set(key, { sessionId, durationSec, until });
    for (const [k, rec] of map) if (rec.until <= Date.now() || map.size > 50) map.delete(k); else break;
    ledger.hold(key, until);
  }, [ledger]);
  return { membership, seats: seats.room === membership ? seats : EMPTY, receive, sample, hydrate, ledger, reset, recorded, lateRef };
}
