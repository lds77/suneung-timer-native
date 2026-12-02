import React from 'react';
import { View, StyleSheet } from 'react-native';
import CharacterAvatar from './CharacterAvatar';

export function DeskTop({ compact, color, opacity = 1 }) {
  return <View style={[styles.desk, compact && styles.smallDesk, { backgroundColor: color, opacity }]} />;
}

// 방 도면과 타이머 상태줄에서 같은 캐릭터와 책상 상판을 쓴다.
export default function StudySeatDesk({ character, compact = false, avatarOpacity = 1, deskColor, deskOpacity = 1 }) {
  return <>
    <View style={{ opacity: avatarOpacity }}>
      <CharacterAvatar characterId={character} size={compact ? 18 : 24} />
    </View>
    <DeskTop compact={compact} color={deskColor} opacity={deskOpacity} />
  </>;
}

const styles = StyleSheet.create({
  desk: { alignSelf: 'stretch', height: 5, borderRadius: 3, marginTop: 2, marginHorizontal: 5 },
  smallDesk: { height: 3, marginTop: 1, marginHorizontal: 3 },
});
