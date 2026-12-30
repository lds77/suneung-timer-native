// src/hooks/useDayTurn.js
// 앱을 켜 둔 채 날이 바뀌면 화면을 한 번 다시 그리게 한다 (2026-12-30, 테스트 有).
// 타이머가 돌면 1초마다 그리지만, 안 돌면 그릴 일이 없어 「오늘」 합계와 과목의 이번 주 목표가 어제 것으로 남아 있었다.
// 나가 있는 동안에는 시계가 멈추므로 돌아올 때도 본다. 날짜가 그대로면 다시 그리지 않는다.
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { getToday } from '../utils/format';

export default function useDayTurn() {
  const [day, setDay] = useState(getToday);
  useEffect(() => {
    const look = () => setDay(getToday());
    const iv = setInterval(look, 60000);
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') look(); });
    return () => { clearInterval(iv); sub.remove(); };
  }, []);
  return day;
}
