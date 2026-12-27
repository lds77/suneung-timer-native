// 설정 > 테마와 첫 안내 화면(App.js)의 「언어」 줄, 고르는 창 (2026-12-24)
// 번역과 상관없이 찾을 수 있게 지구 그림과 그 나라 글자 이름을 쓴다. 한국어 화면에서는 「언어 (Language)」 — 한국어를 못 읽는 사람도 찾게.
import React, { useRef, useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { changeLanguage, currentChoice, currentLanguage, languageChoices } from '../i18n/language';
import { languageOf } from '../i18n/languages';
import { I } from '../i18n/runtime';
import { sheetMax } from '../utils/sheetMax';

// 첫 안내 화면의 줄 — 설정의 Row는 설정 화면이 열려야 쓸 수 있다
const PlainRow = ({ T, label, right, onPress }) => (
  <TouchableOpacity style={styles.row} onPress={onPress} activeOpacity={0.6}>
    <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: T.text }}>{label}</Text>
    {right}
  </TouchableOpacity>
);

// Row는 설정 화면의 줄 그대로 — 위아래 줄(테마 컬러 · 글꼴)과 왼쪽 끝과 글자 크기가 같아야 한다.
// ★ 안 넘기는 곳(App.js 첫 안내)이 있으므로 기본값을 빼지 말 것 — 빠지면 다른 나라에서 처음 켜자마자 앱이 꺼진다
export default function LanguageSetting({ T, Row = PlainRow, running }) {
  const [open, setOpen] = useState(false);
  const fresh = useRef(false); // 줄을 누른 손이 막 뜨는 창의 바깥을 눌러 도로 닫는 것을 막는다(설정의 다른 창들의 backdropLocked와 같다)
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
      <Row T={T} label={I.ko ? '언어 (Language)' : '언어'} onPress={() => { fresh.current = true; setOpen(true); }}
        right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="globe-outline" size={18} color={T.accent} />
          <Text style={{ fontSize: 14, fontWeight: '700', color: T.accent }}>{now?.name}</Text>
          <Text style={{ fontSize: 16, color: T.sub }}>›</Text>
        </View>}
      />
      <Modal visible={open} transparent animationType="slide" onShow={() => { fresh.current = false; }} onRequestClose={() => setOpen(false)}>
        <TouchableOpacity style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} activeOpacity={1} onPress={() => { if (!fresh.current) setOpen(false); }} />
        <View style={[styles.sheet, sheetMax(0.85), { backgroundColor: T.card }]}>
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
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 20, borderTopRightRadius: 20, width: '100%', maxWidth: 640, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, paddingBottom: 14 },
});
