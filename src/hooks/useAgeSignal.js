/**
 * useAgeSignal — 앱을 켠 뒤 한 번, 나이 확인 신호가 필요한 지역인지 본다 (2026-12-25).
 *
 * 순서와 까닭은 utils/ageSignalCore 머리 주석. 여기는 **언제**만 정한다.
 * ★ 앱의 어떤 동작도 이것을 기다리지 않는다. 답이 늦거나 영영 안 와도 타이머는 그대로다.
 * ★ 타이머가 돌거나 집중모드일 때는 하지 않는다(ready가 꺼진다). 창이 뜨면 집중이 깨지고 이탈로 잡힐 수 있다.
 * ★ 업데이트(OTA)로 이 코드만 옛 앱에 가도 괜찮다 — 네이티브 모듈이 없으면 null이라 아무 일도 하지 않는다.
 */

import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

import ageSignals from '../../modules/age-signals';
import { runAgeCheck } from '../utils/ageSignalCore';

export const AGE_MARK_KEY = '@yeolgong/age_signal';
/** 첫 화면이 다 그려지고 손이 가는 때를 비킨다. */
export const AGE_CHECK_DELAY_MS = 3000;

/** 앱이 한 번 켜진 동안 한 번만. 화면을 오가며 다시 불리지 않게 모듈에 둔다. */
let started = false;

export function useAgeSignal({ ready }) {
  const readyRef = useRef(ready);
  useEffect(() => { readyRef.current = ready; }, [ready]);

  useEffect(() => {
    if (!ready || started) return undefined;
    const timer = setTimeout(() => {
      started = true;
      runAgeCheck({
        native: ageSignals,
        load: () => AsyncStorage.getItem(AGE_MARK_KEY),
        save: (text) => AsyncStorage.setItem(AGE_MARK_KEY, text),
        now: Date.now,
        version: Constants.expoConfig?.version ?? '',
        isInFront: () => readyRef.current && AppState.currentState === 'active',
      }).catch(() => {}); // 실패를 알리지 않는 까닭은 ageSignalCore 머리 주석
    }, AGE_CHECK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ready]);
}
