import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { seatBorderWidths, themeOf } from '../utils/studyRoomCore';
import { roomSeatPair, seatAppearance, seatViewKey } from '../utils/roomSeatAppearance';
import StudySeatDesk, { DeskTop } from './StudySeatDesk';

function MiniSeat({ seat, mine, T, theme }) {
  if (!seat) return (
    <View style={[styles.seat, styles.vacant, { borderColor: T.border }]}>
      <DeskTop compact color={T.border} opacity={0.45} />
    </View>
  );
  const { frame, desk } = seatAppearance(seat, T, theme, mine);
  return <View style={[styles.seat, frame]}>
    <StudySeatDesk compact character={seat.character} {...desk} />
  </View>;
}

export default function LoungeSeats({ snapshot, hidden, T, arrival, publicRoom, groupFocus, color, muted, fontScale = 1, onPress }) {
  const [, tick] = useState(0);
  const [notice, setNotice] = useState(false);
  const ready = !!snapshot;
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => tick(n => n + 1), 5000);
    return () => clearInterval(timer);
  }, [ready]);
  useEffect(() => {
    const left = (arrival || 0) + 4500 - Date.now();
    setNotice(left > 0);
    if (left > 0) {
      const timer = setTimeout(() => setNotice(false), left);
      return () => clearTimeout(timer);
    }
  }, [arrival]);

  const pair = roomSeatPair(snapshot, hidden, Date.now());
  const theme = themeOf(snapshot?.layout.theme);
  const name = publicRoom ? '열공라운지' : '우리 방';
  let text = name + ' · 내 자리';
  if (!pair) text = name + ' · 자리 확인 중';
  else if (groupFocus) text = '우리 방 다같이 집중 진행 중';
  else if (pair.neighbor?.studying && !pair.neighbor.resting) text = notice && pair.mine.studying ? '같은 방에서 누군가 공부를 시작했어요' : '같은 방에서 누군가 함께 공부 중';
  else if (pair.neighbor?.warm) text = '옆자리에 온기가 남아 있어요';

  const Container = onPress ? Pressable : View;
  const frame = [styles.frame, { borderColor: color + '44', backgroundColor: color + '0D' }];
  return (
    <Container accessible accessibilityLabel={text} accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityHint={onPress ? '현재 참여 중인 방을 열어요' : undefined}
      onPress={onPress} style={onPress ? ({ pressed }) => [frame, pressed && styles.pressed] : frame}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.pair}>
        {pair ? <>
          <MiniSeat key={`mine:${seatViewKey(pair.mine)}`} seat={pair.mine} mine T={T} theme={theme} />
          <MiniSeat key={`neighbor:${seatViewKey(pair.neighbor)}`} seat={pair.neighbor} T={T} theme={theme} />
        </> : <Text style={{ color: muted }}>···</Text>}
      </View>
      <Text style={[styles.text, { color: muted, fontSize: Math.round(13 * fontScale) }]}>{text}</Text>
      {onPress && <Ionicons name="chevron-forward" size={15} color={muted} />}
    </Container>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 9,
    minHeight: 44, borderRadius: 10, borderWidth: 1, paddingHorizontal: 11,
    paddingVertical: 5, marginHorizontal: 10, marginTop: 2, marginBottom: 6,
  },
  pair: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, width: 65 },
  seat: { width: 31, height: 30, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 7 },
  vacant: { ...seatBorderWidths(), justifyContent: 'flex-end', paddingBottom: 3, borderStyle: 'dashed' },
  text: { flex: 1, fontWeight: '600' },
  pressed: { opacity: 0.72 },
});
