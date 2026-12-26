// src/widgets/FlexText.js
// 한 줄에서 「남는 폭을 차지하고, 모자라면 자기가 줄어드는」 글자.
//
// ★TextWidget에 준 flex는 아무 일도 하지 않는다★ — react-native-android-widget은 FlexWidget의 flex만
//   안드로이드 weight로 바꾼다. 그래서 [이름 flex:1][숫자] 줄에서 이름이 제 폭을 다 쓰고, 뒤의 숫자가 남은
//   자리에 잘려 들어갔다. D-Day 위젯에서 「수능 2027 11월 18일 (목) D-330」이 **「D-3」**으로 보였다
//   (2026-12-23 가상 기기, 2칸 위젯 154dp). 글자를 FlexWidget으로 감싸면 뒤의 숫자를 먼저 재고 이쪽이 준다.
//   → 줄 안에서 뒤에 숫자·시간이 오는 글자는 반드시 이것으로. 지키는 것: __tests__/widgetRows.test.js
//
// ★이것이 든 줄에 justifyContent: 'space-between'을 주지 말 것★ — 라이브러리는 그 자리에 flex 1짜리 빈칸을 끼워 넣는다.
//   모자란 폭을 그 빈칸과 반씩 나누어, 이쪽이 절반만 줄고 뒤의 숫자가 밖으로 밀린다. 네덜란드어 「67%」가 「67」로 보였다
//   (2026-12-26). 이것이 남는 폭을 다 차지하므로 숫자는 저절로 오른쪽 끝에 선다.

import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';

export function FlexText({ text, style, marginLeft = 0 }) {
  return (
    <FlexWidget style={{ flex: 1, marginLeft }}>
      <TextWidget text={text} style={style} maxLines={1} truncate="END" />
    </FlexWidget>
  );
}
