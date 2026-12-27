// src/components/RunningTimersBar.js
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../hooks/useAppState';
import { LIGHT, DARK } from '../constants/colors';
import { formatTime } from '../utils/format';
import { pomoPhaseTargetSec } from '../utils/pomo';

export default function RunningTimersBar() {
  const app = useApp();
  const T = app.settings.darkMode ? DARK : LIGHT;
  const active = app.timers.filter(t => t.status === 'running' || t.status === 'paused');

  if (active.length === 0) return null;

  return (
    <View style={[styles.container, { backgroundColor: T.card, borderBottomColor: T.border }]}>
      <View style={styles.scroll}>
        {active.map(t => {
          const display = (t.type === 'free' || t.type === 'lap') ? t.elapsedSec
            : t.type === 'pomodoro' ? Math.max(0, pomoPhaseTargetSec(t) - t.elapsedSec)
            : t.type === 'sequence' ? Math.max(0, (t.seqPhase === 'break' ? t.seqBreakSec : t.totalSec) - t.elapsedSec)
            : Math.max(0, t.totalSec - t.elapsedSec);
          const icon = t.type === 'pomodoro' ? (t.pomoPhase === 'work' ? 'nutrition-outline' : 'cafe-outline')
            : t.type === 'sequence' ? (t.seqPhase === 'break' ? 'cafe-outline' : 'clipboard-outline')
            : (t.type === 'free' || t.type === 'lap') ? 'stopwatch-outline'
            : 'alarm-outline';

          return (
            <View key={t.id} style={[styles.chip, { backgroundColor: t.color + '18', borderColor: t.color + '40' }]}>
              <Ionicons name={icon} size={12} color={t.color} />
              <Text style={[styles.chipLabel, { color: T.text }]} numberOfLines={1}>{t.label}</Text>
              <Text style={[styles.chipTime, { color: t.status === 'paused' ? T.sub : t.color }]}>{formatTime(display)}</Text>
              {t.status === 'paused' ? (
                <TouchableOpacity style={[styles.chipBtn, { backgroundColor: t.color }]} onPress={() => app.resumeTimer(t.id)}>
                  <Text style={styles.chipBtnT}>▶</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={[styles.chipBtn, { backgroundColor: T.surface2 }]} onPress={() => app.pauseTimer(t.id)} accessibilityLabel="일시정지">
                  <Ionicons name="pause" size={12} color={T.text} />
                </TouchableOpacity>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { borderBottomWidth: 1, paddingVertical: 5, paddingHorizontal: 8 },
  scroll: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 8, borderWidth: 1, flexBasis: '47%', flexGrow: 1 },
  chipLabel: { fontSize: 9, fontWeight: '700', flexShrink: 1 }, // 자리가 남으면 이름을 다 보인다(50으로 묶어 두면 한 줄을 혼자 써도 잘렸다)
  chipTime: { fontSize: 12, fontWeight: '900', fontVariant: ['tabular-nums'], minWidth: 38 },
  chipBtn: { width: 20, height: 20, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  chipBtnT: { color: 'white', fontSize: 9, fontWeight: '800' },
});
