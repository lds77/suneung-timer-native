// src/widgets/SubjectLauncherWidget.js
// 과목별 '이번 주' 공부시간 + 탭하면 그 과목 타이머 바로 시작.
// 0시간(이번 주 안 한) 과목은 흐리게 → 방치 신호. 순서는 고정(탭 위치 안정).
// 탭 → OPEN_URI 딥링크(yeolgong://start?subjectId=...) → 앱이 받아 집중탭에서 시작.

import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { FlexText } from './FlexText';
import { fitRows, fontScale, textHeight } from './fitRows';
import { columns, fitSize, labelStyle, textWidth } from './fitText';
import { formatShort } from './widgetData';
import { I } from '../i18n/runtime';

const theme = (darkMode) => darkMode
  ? { bg: '#1C1C1E', text: '#FFFFFF', sub: '#9A9AA0', chip: '#2C2C2E', dim: '#5A5A5E' }
  : { bg: '#FFFFFF', text: '#1A1A1A', sub: '#8A8A8E', chip: '#F2F2F5', dim: '#C2C2C8' };

const startUri = (id) => ({ uri: `yeolgong://start?subjectId=${encodeURIComponent(id)}` });

const weekTime = (s) => formatShort(s.weekSec || 0);
// 폭이 cell인 칩에서 이름이 쓸 수 있는 폭: 양옆 여백 20 · 점 9 · 이름 앞 7 · 시간 앞 5를 뺀 나머지
const nameRoom = (s, cell, time = weekTime(s)) => cell - 41 - textWidth(time, 12);
// 이름이 가장 작은 글자(11)로도 안 들어가면 시간에서 분을 뺀다 — 「생활… 4h 11m」보다 「생활과 윤리 4h」가 무엇을 누르는지 안다.
// 분은 늘 두 자리로 보고 잰다 — 「1h 9m」이 「1h」가 되었다가 「2h 5m」으로 돌아오지 않게
const fitTime = (s, cell) => {
  const sec = s.weekSec || 0, hours = sec - (sec % 3600);
  const need = textWidth(s.name, 11), time = cell > 0 && hours > 0 && need > nameRoom(s, cell, formatShort(hours + 58 * 60)) ? formatShort(hours) : weekTime(s);
  // 홈 화면이 다섯 칸인 폰의 두 칸 위젯(폭 124dp)은 그래도 「생활… 11h」다 — 시간까지 빼서 이름이 다 들어가면 뺀다.
  // 가장 긴 「58m」·「88h」로도 보는 것은 「9m」이나 「2h」에 보였다가 「10m」·「10h」에 사라지지 않게. 빼도 안 들어가는 긴 이름이면 시간을 남긴다
  return cell > 0 && need <= cell - 36 && need > Math.min(nameRoom(s, cell, time), columnRoom(s, cell)) ? '' : time;
};
// 열 수를 정할 때 쓰는 폭 — 분을 뺀 시간 가운데 가장 긴 것(「58m」이나 「88h」)으로 본다. 이번 주에 얼마를 했든 같다
const columnRoom = (s, cell) => Math.min(...[58 * 60, 88 * 3600].map(sec => nameRoom(s, cell, formatShort(sec))));

// 과목 칩 (그리드 셀). 폭 0 + flex 1 → 1열이면 온 폭, 2열이면 똑같이 반씩.
function SubjectChip({ subject, accent, t, pad, cell }) {
  const studied = (subject.weekSec || 0) > 0, time = fitTime(subject, cell);
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={startUri(subject.id)}
      style={{
        width: 0, flex: 1, height: 'wrap_content', flexDirection: 'row', alignItems: 'center',
        backgroundColor: t.chip, borderRadius: 11, paddingVertical: pad, paddingHorizontal: 10, margin: 3,
      }}
    >
      <FlexWidget style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: studied ? (subject.color || accent) : t.dim }} />
      <FlexText
        text={subject.name}
        marginLeft={7}
        style={{ fontSize: fitSize(subject.name, cell > 0 ? (time ? nameRoom(subject, cell, time) : cell - 36) : 0, 13), color: studied ? t.text : t.sub, fontWeight: '600' }}
      />
      {time !== '' && <TextWidget text={time} style={{ fontSize: 12, color: studied ? accent : t.dim, fontWeight: studied ? '700' : '500', marginLeft: 5 }} />}
    </FlexWidget>
  );
}

export function SubjectLauncherWidget({ data, width = 0, height = 0 }) {
  const { launcherSubjects = [], accent = '#FF6B9D', darkMode = false } = data || {};
  const t = theme(darkMode);
  const isCompact = width > 0 && width < 110;

  // 1x1 컴팩트: 첫 과목 하나를 위젯 전체 버튼으로 (과목명만, 탭→시작)
  if (isCompact) {
    const s = launcherSubjects[0];
    const base = { height: 'match_parent', width: 'match_parent', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', backgroundColor: t.bg, borderRadius: 20, padding: 8 };
    if (!s) {
      return (
        <FlexWidget style={base}>
          <TextWidget text="과목 없음" style={{ fontSize: 12, color: t.sub, ...(I.ko ? null : { textAlign: 'center' }) }} />
        </FlexWidget>
      );
    }
    return (
      <FlexWidget clickAction="OPEN_URI" clickActionData={startUri(s.id)} style={base}>
        <FlexWidget style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: s.color || accent }} />
        <TextWidget text={s.name} style={{ fontSize: labelStyle(s.name, width - 16, 13).fontSize, color: t.text, fontWeight: '700', marginTop: 5 }} maxLines={1} truncate="END" />
      </FlexWidget>
    );
  }

  // 오른쪽 안내는 다 들어갈 때만 길게 — 두 칸 위젯(폭 153dp)에서 「이번 주 공부량」의 끝 글자가 잘려 「이번 주 공부」로 보였다
  const headRoom = width > 0 ? (width - 34) / fontScale() : Infinity; // 34 = 바깥 여백 22 + 글자 사이 12
  const weekLabel = headRoom >= (I.ko ? 132 : 215) ? '이번 주 공부량' : headRoom >= (I.ko ? 102 : 175) ? '이번 주' : '';

  return (
    <FlexWidget
      style={{
        height: 'match_parent', width: 'match_parent', flexDirection: 'column', justifyContent: 'center',
        backgroundColor: t.bg, borderRadius: 20, padding: 11,
      }}
    >
      {/* 헤더: 제목 + 칩 우측 숫자가 무엇인지 안내 */}
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <TextWidget text="과목 바로 시작" style={{ fontSize: 12, color: t.sub, fontWeight: '600', marginLeft: 3 }} maxLines={1} />
        {weekLabel !== '' && <TextWidget text={weekLabel} style={{ fontSize: 10, color: t.sub, fontWeight: '500', marginLeft: 6, paddingRight: 3 }} maxLines={1} />}
      </FlexWidget>
      {launcherSubjects.length === 0 ? (
        <TextWidget text="과목을 추가해보세요" style={{ fontSize: 13, color: t.sub, marginLeft: 3, marginTop: 6 }} maxLines={2} />
      ) : (() => {
        // 너비로 열 수(넓으면 2열). 행은 높이·글꼴 크기에 맞춰 최대 3 → 2x2=3, 4x2=6. 세 칸 폭에 한 줄로 서도 높이가 되면 여섯까지.
        // 두 줄이면 여섯만 보이므로 그 여섯의 이름만 본다
        const cols = columns(width, launcherSubjects.slice(0, 6), s => s.name, columnRoom);
        const { rows: rowsFit, pad } = fitRows(height, {
          used: 22 + textHeight(12), line: textHeight(13), gap: 6, pad: 9, max: cols === 1 && width >= 200 ? 6 : 3,
        });
        const shown = launcherSubjects.slice(0, cols * rowsFit);
        const rows = [];
        for (let i = 0; i < shown.length; i += cols) rows.push(shown.slice(i, i + cols));
        return rows.map((row, ri) => (
          <FlexWidget key={ri} style={{ width: 'match_parent', flexDirection: 'row' }}>
            {row.map((s) => <SubjectChip key={s.id} subject={s} accent={accent} t={t} pad={pad} cell={(width - 22) / cols - 6} />)}
            {row.length < cols && <FlexWidget style={{ width: 0, flex: 1, margin: 3 }} />}
          </FlexWidget>
        ));
      })()}
    </FlexWidget>
  );
}
