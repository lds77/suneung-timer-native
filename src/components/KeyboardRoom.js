// src/components/KeyboardRoom.js
// 창(Modal)과 설정 탭에서 키보드만큼 자리를 비워 주는 부품 — KeyboardAvoidingView를 그대로 쓰되, 안드로이드에서 키보드가 닫히면 끈다.
//
// 화면 끝까지 그리는 요즘 안드로이드에서는 키보드를 닫아도 창이 바닥에서 떠 있었다(결과 창에서 메모를 적고 키보드를 내리면
// 창 아래로 탭 줄이 비쳤다). KeyboardAvoidingView가 안드로이드에서는 「닫힘」도 「바뀜」과 똑같이 받아, 그때 알려 주는
// 화면 높이(아래 내비게이션 줄을 뺀 값)로 다시 재는 바람에 그 줄만큼이 남는다. 닫혔으면 비울 자리가 없으므로 끈다.
//
// 가운데 창은 이 안에서 줄어들 수 있게(flexShrink: 1) 하고, 단추만 남기고 위쪽을 ScrollView로 감싼다. 그 ScrollView에는
// marginHorizontal: -4 / paddingHorizontal: 4를 함께 준다 — 배율이 정수가 아닌 기기에서 테두리의 오른쪽 끝 1~2픽셀이 잘린다.
import React, { useEffect, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform } from 'react-native';

export default function KeyboardRoom(props) {
  const [open, setOpen] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const subs = [
      Keyboard.addListener('keyboardDidShow', () => setOpen(true)),
      Keyboard.addListener('keyboardDidHide', () => setOpen(false)),
    ];
    return () => subs.forEach((s) => s.remove());
  }, []);
  return <KeyboardAvoidingView behavior="padding" {...props} enabled={Platform.OS !== 'android' || open} />;
}
