// src/screens/focus/WidgetOffer.js — 「홈 화면에 위젯을 놓아 볼까요?」 (안드로이드, 2026-12-28)
// 첫 기록이 남은 뒤 한 번. 놓거나 X를 누르면 다시 안 뜬다 — 그 뒤로는 설정 > 홈 화면 위젯에서 놓는다.
import React, { useEffect, useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PIN_WIDGETS, askToPin, canPinWidget, countPlacedWidgets, shouldOfferWidget } from '../../utils/widgetPin';
import { withPhoneName } from '../../i18n/links';

export default function WidgetOffer({ app, T, busy, style }) {
  const [can] = useState(canPinWidget);
  const [placed, setPlaced] = useState(null); // null = 아직 모른다 → 안 띄운다(떴다가 사라지지 않게)
  const seen = !!app.settings.widgetOfferSeen;
  const sessions = app.sessions.length;
  const waiting = can && !seen && sessions > 0;

  // 폰의 창에서 놓고 돌아오면(또는 손으로 놓고 오면) 다시 센다. 홈 앱이 위젯을 늦게 붙이는 폰도 있어 조금 뒤에 한 번 더
  useEffect(() => {
    if (!waiting) return undefined;
    let alive = true, later;
    const read = () => { countPlacedWidgets().then((n) => { if (alive) setPlaced(n); }); };
    read();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') { read(); clearTimeout(later); later = setTimeout(read, 1500); } });
    return () => { alive = false; clearTimeout(later); sub.remove(); };
  }, [waiting]);
  useEffect(() => {
    if (waiting && placed > 0) app.updateSettings({ widgetOfferSeen: true });
  }, [waiting, placed]);

  if (!shouldOfferWidget({ can, seen, sessions, placed, busy })) return null;

  const put = (name) => {
    askToPin(name, () => app.showToastCustom(withPhoneName('홈 화면 빈 곳을 길게 누르고 「위젯」에서 열공메이트를 찾아 주세요'), 'toru'));
  };
  const close = () => {
    app.updateSettings({ widgetOfferSeen: true });
    app.showToastCustom('설정 > 홈 화면 위젯에서 언제든 놓을 수 있어요', 'toru');
  };
  return (
    <View style={[{ backgroundColor: T.card, borderWidth: 1, borderColor: T.accent + '55', borderRadius: 16, padding: 14, marginBottom: 10 }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: T.accent + '20', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="apps-outline" size={19} color={T.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontWeight: '800', color: T.text }}>홈 화면에 위젯을 놓아 볼까요?</Text>
          <Text style={{ fontSize: 12, color: T.sub, lineHeight: 18, marginTop: 2 }}>앱을 열지 않아도 오늘 공부한 시간이 보이고, 과목을 눌러 바로 시작할 수 있어요.</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="위젯 권유 닫기" hitSlop={12} onPress={close} style={{ paddingLeft: 4, paddingBottom: 6 }}>
          <Ionicons name="close" size={18} color={T.sub} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        <Pressable accessibilityRole="button" onPress={() => put(PIN_WIDGETS.study)}
          style={{ flexGrow: 1, minHeight: 44, borderRadius: 12, backgroundColor: T.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 }}>
          <Text style={{ fontSize: 14, fontWeight: '800', color: '#fff' }}>오늘 공부시간 놓기</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => put(PIN_WIDGETS.subject)}
          style={{ flexGrow: 1, minHeight: 44, borderRadius: 12, backgroundColor: T.surface2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 }}>
          <Text style={{ fontSize: 14, fontWeight: '700', color: T.text }}>과목 바로 시작 놓기</Text>
        </Pressable>
      </View>
    </View>
  );
}
