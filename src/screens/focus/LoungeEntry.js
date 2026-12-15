import React, { useRef, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { joinLoungeFromTimer } from '../../utils/studyRoom';

export default function LoungeEntry({ app, T }) {
  const [setup, setSetup] = useState(false);
  const [nickname, setNickname] = useState(app.settings.nickname || '');
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  async function join() {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      const r = await joinLoungeFromTimer(setup ? { nickname, character: app.settings.mainCharacter || 'toru' } : null);
      if (r.needsProfile) setSetup(true);
      else if (r.ok) {
        app.updateSettings({ studyRoomEnabled: true });
        app.showToastCustom('열공라운지에 자리를 잡았어요');
      } else if (r.hasRoom) {
        // ★공유를 켜지 않는다 (2026-12-02 아스트라 검증) — 라운지에 앉으려고 누른 사람의 공부 상태가
        //   친구 방으로 나가게 된다(설정은 꺼졌는데 서버에 친구 방 소속이 남은 경우: 재설치·백업 복원).
        //   그 방을 다시 쓰려면 스터디룸에서 연다 — 그 화면이 공유를 켠다
        Alert.alert('스터디룸', '이미 참여 중인 방이 있어요. 방을 옮기려면 스터디룸에서 선택해 주세요.');
      } else Alert.alert('같이 앉기', r.reason);
    } catch { Alert.alert('같이 앉기', '연결하지 못했어요. 잠시 후 다시 시도해 주세요.'); }
    finally { working.current = false; setBusy(false); }
  }
  return <View style={{ borderWidth: 1, borderColor: T.border, backgroundColor: T.card, borderRadius: 12, paddingHorizontal: 12, marginBottom: 6 }}>
    <Pressable accessibilityRole="button" disabled={busy || setup} onPress={join} style={{ flexDirection: 'row', gap: 8, minHeight: 44, alignItems: 'center' }}>
      <Ionicons name="book-outline" size={18} color={T.accent} />
      <Text style={{ flex: 1, color: T.text, fontWeight: '600' }}>열공라운지</Text>
      <Text style={{ color: T.accent }}>{busy ? '확인 중…' : '같이 앉기'}</Text>
      {/* 숨기기 — 되돌리기는 설정 > 공부 모드 '집중 탭에 열공라운지 카드 보이기' */}
      {!busy && !setup && <Pressable accessibilityRole="button" accessibilityLabel="열공라운지 카드 숨기기" hitSlop={10}
        onPress={() => Alert.alert('라운지 카드를 숨길까요?', '집중 탭에서 「열공라운지 · 같이 앉기」 카드가 사라져요.', [
          { text: '취소', style: 'cancel' },
          { text: '숨기기', onPress: () => { app.updateSettings({ loungeEntryHidden: true }); app.showToastCustom('라운지 카드를 숨겼어요. 설정 > 공부 모드에서 다시 켤 수 있어요'); } },
        ])}
        style={{ paddingLeft: 6, paddingVertical: 8 }}>
        <Ionicons name="close" size={16} color={T.sub} />
      </Pressable>}
    </Pressable>
    {setup && <View style={{ gap: 8, paddingBottom: 8 }}>
      <Text style={{ color: T.sub }}>옆자리에는 닉네임과 캐릭터, 공부 상태·시간이 보여요.</Text>
      <TextInput accessibilityLabel="라운지 닉네임" placeholder="닉네임 (2~12자)" placeholderTextColor={T.sub}
        value={nickname} onChangeText={setNickname} maxLength={12} style={{ color: T.text, borderBottomWidth: 1, borderColor: T.border, minHeight: 44 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 18 }}>
        <Pressable disabled={busy} onPress={() => setSetup(false)} accessibilityRole="button" style={{ paddingVertical: 10 }}><Text style={{ color: T.sub }}>취소</Text></Pressable>
        <Pressable disabled={busy} onPress={join} accessibilityRole="button" style={{ paddingVertical: 10 }}><Text style={{ color: T.accent, fontWeight: '700' }}>이 이름으로 앉기</Text></Pressable>
      </View>
    </View>}
  </View>;
}
