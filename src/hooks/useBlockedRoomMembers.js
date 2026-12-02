import { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@yeolgong/studyRoomBlocked';
export default function useBlockedRoomMembers() {
  const [uids, setUids] = useState(null);
  const current = useRef(null);
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(KEY).then(raw => {
      const list = JSON.parse(raw);
      return Array.isArray(list) ? list : [];
    }).catch(() => []).then(list => {
      if (alive) { current.current = list; setUids(list); }
    });
    return () => { alive = false; };
  }, []);
  function save(next) {
    if (current.current === null) return;
    current.current = next;
    setUids(next);
    AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  }
  return {
    uids,
    hide: uid => { if (current.current && !current.current.includes(uid)) save([...current.current, uid]); },
    unhide: uid => save((current.current || []).filter(id => id !== uid)),
    clear: () => save([]),
  };
}
