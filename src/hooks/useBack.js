// src/hooks/useBack.js — 안드로이드의 뒤로 가기를 그 창이 받는다 (2026-12-31)
// Modal은 스스로 받지만 화면 위에 얹은 창(absolute View)은 받지 않는다. 그대로 두면 창만 닫히지 않고 앱이 통째로 내려간다.
import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';

export default function useBack(on, onBack) {
  const last = useRef(onBack);
  last.current = onBack;
  useEffect(() => {
    if (!on) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { last.current(); return true; });
    return () => sub.remove();
  }, [on]);
}
