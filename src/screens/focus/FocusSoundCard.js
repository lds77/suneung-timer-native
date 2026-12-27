import React, { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DEFAULT_MIX, FOCUS_MIXES } from '../../constants/focusMixes';
import { I } from '../../i18n/runtime';
import { sheetMax } from '../../utils/sheetMax';

function VolumeControl({ value, onChange, T }) {
  const width = useRef(0);
  const startX = useRef(0);
  const setFromX = x => {
    if (width.current) onChange(Math.round(Math.max(0, Math.min(1, x / width.current)) * 20) * 5);
  };
  return (
    <View style={styles.volume}>
      <Ionicons name={value === 0 ? 'volume-mute-outline' : 'volume-low-outline'} size={17} color={T.sub} />
      <View accessible accessibilityRole="adjustable" accessibilityLabel="집중 사운드 음량"
        accessibilityValue={{ min: 0, max: 100, now: value, text: I.pct(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) => onChange(Math.max(0, Math.min(100, value + (nativeEvent.actionName === 'increment' ? 5 : -5))))}
        style={styles.slider} onLayout={e => { width.current = e.nativeEvent.layout.width; }}
        onStartShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
        onResponderGrant={({ nativeEvent: e }) => { startX.current = e.pageX - e.locationX; setFromX(e.locationX); }}
        onResponderMove={({ nativeEvent: e }) => setFromX(e.pageX - startX.current)}>
        <View pointerEvents="none" style={[styles.track, { backgroundColor: T.border }]}>
          <View style={[styles.fill, { width: value + '%', backgroundColor: T.accent }]} />
          <View style={[styles.thumb, { left: value + '%', backgroundColor: T.accent }]} />
        </View>
      </View>
    </View>
  );
}

export default function FocusSoundCard({ app, T }) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const mix = FOCUS_MIXES.find(item => item.id === app.settings.focusMixId) ?? DEFAULT_MIX;
  const playing = app.focusSoundPlaying;
  const close = () => setOpen(false);
  return (
    <View style={[styles.card, { backgroundColor: T.card, borderColor: T.border }]}>
      <Text style={[styles.heading, { color: T.sub, fontSize: 12 * T.fontScale }]}>집중 사운드</Text>
      <View style={styles.controls}>
        <Pressable accessibilityRole="button" accessibilityLabel={mix.name + (playing ? ' 일시정지' : ' 재생')}
          style={[styles.play, { backgroundColor: T.surface2 }]}
          onPress={() => playing ? app.pauseFocusMix() : app.playFocusMix(mix)}>
          <Ionicons name={playing ? 'pause' : 'play'} size={21} color={T.accent} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={'집중 사운드 선택, ' + mix.name}
          accessibilityState={{ expanded: open }} style={styles.selector} onPress={() => setOpen(true)}>
          <Text style={[styles.title, { color: T.text, fontSize: 15 * T.fontScale }]}>{mix.name}</Text>
          <Ionicons name="chevron-down" size={16} color={T.sub} />
        </Pressable>
        <VolumeControl T={T} value={app.settings.soundVolume} onChange={n => app.updateSettings({ soundVolume: n })} />
      </View>
      <Modal transparent visible={open} animationType="slide" onRequestClose={close} statusBarTranslucent>
        <View style={styles.overlay}>
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
          <View accessibilityViewIsModal style={[styles.sheet, sheetMax(0.84), { backgroundColor: T.card, paddingBottom: Math.max(8, insets.bottom) }]}>
            <View style={styles.sheetHeader}>
              <Text accessibilityRole="header" style={[styles.heading, { color: T.text, fontSize: 18 * T.fontScale }]}>집중 사운드</Text>
              <Pressable accessibilityRole="button" onPress={close} style={styles.done}>
                <Text style={{ color: T.accent, fontSize: 15 * T.fontScale, fontWeight: '700' }}>완료</Text>
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled">
              {FOCUS_MIXES.map(item => {
                const selected = item.id === mix.id;
                return (
                  <Pressable key={item.id} accessibilityRole="radio" accessibilityState={{ checked: selected }}
                    accessibilityLabel={item.name + ', ' + item.detail} onPress={() => app.playFocusMix(item)}
                    style={[styles.option, { backgroundColor: selected ? T.surface2 : T.card }]}>
                    <Ionicons name={item.icon} size={23} color={selected ? T.accent : T.sub} />
                    <View style={styles.description}>
                      <Text style={{ color: T.text, fontSize: 15 * T.fontScale, fontWeight: '600' }}>{item.name}</Text>
                      <Text style={{ color: T.sub, fontSize: 12 * T.fontScale }}>{item.detail}</Text>
                    </View>
                    {selected && <Ionicons name="checkmark" size={21} color={T.accent} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: 10, marginBottom: 8 },
  heading: { fontWeight: '700' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  play: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  selector: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 },
  title: { flexShrink: 1, fontWeight: '700' },
  volume: { width: '30%', maxWidth: 150, flexDirection: 'row', alignItems: 'center', gap: 7, paddingRight: 6 },
  slider: { height: 44, flex: 1, justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, justifyContent: 'center' },
  fill: { height: 4, borderRadius: 2 },
  thumb: { position: 'absolute', width: 12, height: 12, borderRadius: 6, marginLeft: -6 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 600, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 14 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 8, paddingTop: 6 },
  done: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  option: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  description: { flex: 1, gap: 2 },
});
