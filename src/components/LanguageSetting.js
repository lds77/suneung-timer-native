// 설정 > 테마의 「언어」 줄과 고르는 창 (2026-12-24)
// 폰이나 화면이 한국어가 아닐 때만 나온다 — 한국 사용자의 설정 화면은 그대로다.
// 번역과 상관없이 찾을 수 있게 지구 그림과 그 나라 글자 이름을 쓴다.
import React, { useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { changeLanguage, currentChoice, currentLanguage, languageChoices, showLanguageSetting } from '../i18n/language';
import { languageOf } from '../i18n/languages';

export default function LanguageSetting({ T, running }) {
  const [open, setOpen] = useState(false);
  if (!showLanguageSetting()) return null;
  const now = languageOf(currentLanguage());
  const choice = currentChoice();

  const pick = (id) => {
    if (id === choice) { setOpen(false); return; }
    // 앱을 다시 열어야 바뀐다. 도는 타이머가 있으면 먼저 끝내게 한다
    if (running) { Alert.alert('언어', '타이머를 먼저 종료해 주세요. 언어를 바꾸면 앱이 다시 열려요.'); return; }
    setOpen(false);
    changeLanguage(id).then((ok) => { if (!ok) Alert.alert('언어', '앱을 완전히 닫았다가 다시 열면 바뀐 언어로 보여요.'); })
      .catch(() => Alert.alert('언어', '언어를 저장하지 못했어요. 다시 시도해 주세요.'));
  };

  const row = (id, name, sub) => (
    <TouchableOpacity key={id} onPress={() => pick(id)} accessibilityRole="button" accessibilityState={{ selected: choice === id }}
      style={[styles.item, { borderColor: choice === id ? T.accent : T.border, backgroundColor: choice === id ? T.accent + '12' : 'transparent' }]}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: '700', color: choice === id ? T.accent : T.text }}>{name}</Text>
        {!!sub && <Text style={{ fontSize: 12, color: T.sub, marginTop: 1 }}>{sub}</Text>}
      </View>
      {choice === id && <Text style={{ fontSize: 18, color: T.accent }}>✓</Text>}
    </TouchableOpacity>
  );

  return (
    <>
      <TouchableOpacity style={styles.row} onPress={() => setOpen(true)} activeOpacity={0.6}>
        <Ionicons name="globe-outline" size={18} color={T.accent} />
        <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: T.text }}>언어</Text>
        <Text style={{ fontSize: 14, fontWeight: '700', color: T.accent }}>{now?.name}</Text>
        <Text style={{ fontSize: 16, color: T.sub }}>›</Text>
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <TouchableOpacity style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} activeOpacity={1} onPress={() => setOpen(false)} />
        <View style={[styles.sheet, { backgroundColor: T.card }]}>
          <View style={styles.head}>
            <Text style={{ fontSize: 16, fontWeight: '900', color: T.text }}>언어</Text>
            <TouchableOpacity onPress={() => setOpen(false)}><Text style={{ fontSize: 14, color: T.sub }}>닫기</Text></TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 36, gap: 8 }}>
            {row('auto', '폰 언어 따라가기')}
            {languageChoices().map(l => row(l.id, l.name))}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 13 },
  item: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1 },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '85%', borderTopLeftRadius: 20, borderTopRightRadius: 20, width: '100%', maxWidth: 640, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, paddingBottom: 14 },
});
