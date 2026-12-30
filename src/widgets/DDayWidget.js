// src/widgets/DDayWidget.js
// 시험(D-Day) 위젯. 높이에 따라 여러 시험을 임박 순으로 노출.
//  - 1x1: 라벨 + D-n (중앙)
//  - 2x1+: 모든 시험을 동일한 2줄 카드로 (윗줄 이름 / 아랫줄 날짜·D-n).
//          대표 시험은 맨 위 정렬로만 구분(폰트 크기 차이 없음).
// 탭 시 플래너탭 월간 뷰로 이동 (시험 일정 관리 화면).

import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { ddayLabel } from './widgetData';
import { FlexText } from './FlexText';
import { textHeight, fontScale } from './fitRows';
import { textWidth } from './fitText';
import { I } from '../i18n/runtime';

const OPEN_PLANNER_MONTHLY = { uri: 'yeolgong://open?tab=planner&view=monthly' };

const DOW = ['일', '월', '화', '수', '목', '금', '토'];

const theme = (darkMode) => darkMode
  ? { bg: '#1C1C1E', text: '#FFFFFF', sub: '#9A9AA0', line: '#2C2C2E' }
  : { bg: '#FFFFFF', text: '#1A1A1A', sub: '#8A8A8E', line: '#F0F0F3' };

// "11월 14일 (목)"
const fmtDateFull = (dateStr) => {
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`;
};

// "11/14(목)" — 두 칸 위젯에서 「11월 18일 (목)」과 「D-330」이 한 줄에 다 들어가지 않는다 (글자를 키운 폰은 더)
const fmtDateShort = (dateStr) => {
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d.getTime())) return '';
  if (!I.ko) return I.md(d.getMonth() + 1, d.getDate()); // 남은 날이 세 자리면 요일까지는 안 들어간다
  return `${d.getMonth() + 1}/${d.getDate()}(${DOW[d.getDay()]})`;
};
// "11/14"
const fmtDateBare = (dateStr) => {
  const d = new Date(dateStr + 'T00:00:00');
  return isNaN(d.getTime()) ? '' : I.ko ? `${d.getMonth() + 1}/${d.getDate()}` : I.md(d.getMonth() + 1, d.getDate());
};
const SHORT_DATE_MAX_WIDTH = 200;

function rootStyle(t, justify = 'center', align) {
  return {
    height: 'match_parent', width: 'match_parent', flexDirection: 'column',
    justifyContent: justify, ...(align ? { alignItems: align } : {}),
    backgroundColor: t.bg, borderRadius: 20, padding: 14,
  };
}

// 남은 날의 글자 크기 — 한국어는 그대로. 다른 언어는 「24 days」·「Còn 324 ngày」처럼 길어서 들어갈 만큼 줄인다.
// min은 화면에 그려지는 크기(dp) — 글꼴을 키운 폰에서는 그만큼 더 줄여도 같은 크기로 보인다
const labelSize = (label, room, size, min) => (I.ko || room === null ? size
  : Math.max(Math.ceil((min * 2) / fontScale()) / 2, Math.min(size, Math.floor((size * 2 * Math.max(room, 0)) / textWidth(label, size)) / 2)));

// 시험 한 항목: 윗줄 이름 / 아랫줄 날짜(왼쪽) · D-n(오른쪽). 모든 항목 동일 크기.
// ★D-n은 어떤 폭에서도 잘리면 안 된다 — 「D-330」이 「D-3」으로 보이면 다른 날짜가 된다. 줄어드는 쪽은 날짜다
function DDayItem({ item, accent, t, gap, showDate, shortDate, room }) {
  const label = ddayLabel(item.n);
  // 글꼴을 키운 폰에서 날짜가 D-n 옆에 다 안 들어가면 짧은 날짜로, 요일을 빼고, 그래도 안 되면 날짜를 뺀다 — 「11/1…」은 다른 날로 읽힌다
  const dates = !showDate ? [] : [...(shortDate ? [] : [fmtDateFull(item.date)]), fmtDateShort(item.date), fmtDateBare(item.date)];
  const least = I.ko ? 19 : Math.ceil((10.5 * 2) / fontScale()) / 2; // D-n이 줄어들 수 있는 가장 작은 글자
  const date = (room === null ? dates[0] : dates.find(s => textWidth(s, 12) + 8 + textWidth(label, least) <= room)) || '';
  return (
    <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', marginTop: gap }}>
      <TextWidget text={item.label || '시험'} style={{ fontSize: 14, color: t.text, fontWeight: '700' }} maxLines={1} truncate="END" />
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
        {date !== ''
          ? <FlexText text={date} style={{ fontSize: 12, color: t.sub }} />
          : <FlexWidget style={{ flex: 1 }} />}
        <TextWidget text={label} style={{ fontSize: labelSize(label, room === null ? null : room - 8 - textWidth(date, 12), 19, 10.5), color: accent, fontWeight: '800', marginLeft: 8 }} maxLines={1} />
      </FlexWidget>
    </FlexWidget>
  );
}

export function DDayWidget({ data, width = 0, height = 0 }) {
  const { ddays = [], dday = null, accent = '#FF6B9D', darkMode = false } = data || {};
  const t = theme(darkMode);
  const isCompact = width > 0 && width < 110;
  const list = ddays.length ? ddays : (dday ? [dday] : []);

  // 비어있음
  if (list.length === 0) {
    return (
      <FlexWidget style={rootStyle(t, 'center', isCompact ? 'center' : undefined)} clickAction="OPEN_URI" clickActionData={OPEN_PLANNER_MONTHLY}>
        <TextWidget text={isCompact ? '시험 없음' : '시험 일정을 추가해보세요'} style={{ fontSize: isCompact ? (I.ko ? 12 : 10) : 13, color: t.sub, ...(isCompact && !I.ko ? { textAlign: 'center' } : null) }} maxLines={I.ko ? 2 : 3} />
      </FlexWidget>
    );
  }

  // 1x1: 라벨 + D-n. 패딩 최소화 + 작은 고정 폰트로 'D-141' 잘림 방지.
  if (isCompact) {
    const d = list[0], label = ddayLabel(d.n);
    const size = labelSize(label, width - 12, 15, 10);
    const oneLine = I.ko || textWidth(label, size) <= width - 12; // 10으로도 안 들어가면 낱말에서 나눠 두 줄로 — 끝을 자르면 다른 날수로 읽힌다
    return (
      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={OPEN_PLANNER_MONTHLY}
        style={{ height: 'match_parent', width: 'match_parent', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', backgroundColor: t.bg, borderRadius: 20, padding: 6 }}
      >
        <TextWidget text={d.label || '시험'} style={{ fontSize: 9, color: t.sub, fontWeight: '600', textAlign: 'center', width: 'match_parent' }} maxLines={1} truncate="END" />
        <TextWidget text={label} style={{ fontSize: oneLine ? size : Math.ceil(12 / fontScale()), color: accent, fontWeight: '800', marginTop: 1, textAlign: 'center', width: 'match_parent' }} maxLines={oneLine ? 1 : 2} />
      </FlexWidget>
    );
  }

  // 표시 개수: 높이·글꼴 크기 기준. 각 항목이 2줄 카드로 동일 크기 — 빠듯하면 항목 사이(11)를 5까지 줄여 하나를 더 넣는다.
  const item = textHeight(14) + 2 + textHeight(19);
  const room = height - 28; // 바깥 여백
  const fit = height ? Math.max(1, Math.floor((room + 5) / (item + 5))) : 3;
  const total = Math.max(1, Math.min(list.length, fit));
  const gap = height && total > 1 ? Math.max(5, Math.min(11, Math.floor((room - total * item) / (total - 1)))) : 11;
  const shown = list.slice(0, total);
  const showDate = height === 0 || height >= 96;  // 아주 낮으면 날짜 생략(공간)
  const shortDate = width > 0 && width < SHORT_DATE_MAX_WIDTH;

  return (
    <FlexWidget style={rootStyle(t, 'center', 'flex-start')} clickAction="OPEN_URI" clickActionData={OPEN_PLANNER_MONTHLY}>
      {shown.map((d, i) => (
        <DDayItem key={i} item={d} accent={accent} t={t} gap={i === 0 ? 0 : gap} showDate={showDate} shortDate={shortDate} room={width > 0 ? width - 28 : null} />
      ))}
    </FlexWidget>
  );
}
