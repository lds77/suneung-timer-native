// src/widgets/StudyTimeWidget.js
// "오늘 공부시간" 위젯. 크기에 따라 반응형:
//  - 1x1(아주 작게): 총시간만 크게
//  - 2x1: 총시간 + 목표 막대
//  - 2x2: + 과목 top2 + 이번 주 누적/하루 평균
// 헤드리스 컨텍스트라 react-native가 아닌 Flex/Text 위젯만 사용.

import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { FlexText } from './FlexText';
import { textHeight } from './fitRows';
import { fitSize, labelStyle, textWidth } from './fitText';
import { formatShort } from './widgetData';
import { I } from '../i18n/runtime';

// 안드로이드 위젯 dp 기준: 1셀 ≈ 70dp. 2x2 위젯은 너비/높이 ≈ 140dp 안팎.
const COMPACT_MAX_WIDTH = 110;   // 이보다 좁으면 1x1 컴팩트(시간만)

const theme = (darkMode) => darkMode
  ? { bg: '#1C1C1E', text: '#FFFFFF', sub: '#9A9AA0', track: '#3A3A3C' }
  : { bg: '#FFFFFF', text: '#1A1A1A', sub: '#8A8A8E', track: '#ECECEF' };

// flex 비율 가로 진행바 (filled : remainder)
function ProgressBar({ pct, accent, trackColor, height = 8 }) {
  const filled = Math.max(0, Math.min(100, pct));
  const remainder = 100 - filled;
  return (
    <FlexWidget style={{ height, width: 'match_parent', flexDirection: 'row', backgroundColor: trackColor, borderRadius: height / 2 }}>
      {filled > 0 && <FlexWidget style={{ flex: filled, height, backgroundColor: accent, borderRadius: height / 2 }} />}
      {remainder > 0 && <FlexWidget style={{ flex: remainder, height }} />}
    </FlexWidget>
  );
}

// 타이머가 도는 중이라는 점. 앞의 이름이 쓸 폭에서 DOT만큼 빼 둔다
const DOT = 11;
const LiveDot = ({ color }) => <FlexWidget style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color, marginLeft: DOT - 7 }} />;

// 요약(이번 주·하루 평균·연속)의 글자 크기 [이름, 숫자] — 두 칸에서 「Diese W…  18h 40min」처럼 이름이 끊겼다.
// 이름부터 줄이고 그래도 모자라면 숫자도 조금 줄인다. 모든 줄이 같은 크기를 쓴다. 9 = 숫자의 앞뒤
function statsSize(stats, room) {
  for (let number = 12; number >= 8; number -= 0.5) {
    const names = stats.map(([name, value]) => { const left = (room - 9 - textWidth(value, number)) * 0.97; return left > 0 || !(room > 0) ? labelStyle(name, left, 12) : { width: 1 }; });
    if (names.every(n => !n.width)) return [Math.min(...names.map(n => n.fontSize)), number];
  }
  return [12, 12];
}

// 과목 한 줄 (점 + 이름 + 시간), 막대 없이 컴팩트
function SubjectLine({ subject, accent, t }) {
  return (
    <FlexWidget style={{ width: 'match_parent', height: 'wrap_content', flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
      <FlexWidget style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: subject.color || accent }} />
      <FlexText text={subject.name} marginLeft={6} style={{ fontSize: 12, color: t.text }} />
      <TextWidget text={formatShort(subject.sec)} style={{ fontSize: 12, color: t.sub, marginLeft: 6 }} />
    </FlexWidget>
  );
}

// 한 칸의 높이는 폰마다 80~110dp다. 낮은 칸에서는 글자와 여백이 목표 막대를 밀어내 1px로 눌리거나(영어) 아예 사라졌다
// (한글·한자·태국어처럼 줄이 높은 글 — 2026-12-28 가상 기기, 높이 88dp). 막대가 제 두께로 보이도록 여백부터, 그다음 시간 글자를 줄인다.
const FITS = [
  { pad: 12, gap: 4, size: 26, top: 7, bar: 7 },
  { pad: 10, gap: 2, size: 26, top: 5, bar: 6 },
  { pad: 8, gap: 0, size: 26, top: 4, bar: 5 },
  { pad: 8, gap: 0, size: 22, top: 4, bar: 5 },
  { pad: 6, gap: 0, size: 19, top: 3, bar: 4 },
];
function fitLow(height, hasGoal) {
  if (!(height > 0)) return FITS[0];
  const need = f => f.pad * 2 + textHeight(13) + f.gap + textHeight(f.size) + (hasGoal ? f.top + f.bar : 0);
  const found = FITS.find(f => need(f) <= height);
  if (found) return found;
  // 그래도 모자라면(글꼴을 아주 키운 폰) 눌린 막대 대신 막대를 빼고 시간을 잘리지 않을 만큼 키운다.
  // 시간이 14보다 작아질 만큼 낮으면 머리글까지 뺀다 — 이 위젯에서 맨 나중까지 보여야 하는 것은 시간이다
  const sizeFor = (room) => Math.min(26, Math.floor(room / textHeight(1)));
  const size = sizeFor(height - 12 - textHeight(13));
  return { pad: 6, gap: 0, size: size >= 14 ? size : Math.max(8, sizeFor(height - 12)), top: 0, bar: 0, bare: size < 14 };
}

export function StudyTimeWidget({ data, width = 0, height = 0 }) {
  const { totalSec = 0, goalSec = 0, goalPct = 0, accent = '#FF6B9D', darkMode = false, subjects = [], streak = 0, weekTotalSec = 0, weekAvgSec = 0, runningSec = 0 } = data || {};
  const t = theme(darkMode);
  const isCompact = width > 0 && width < COMPACT_MAX_WIDTH;
  const hasGoal = goalSec > 0;
  // 아래 요약(이번 주·하루 평균·연속)은 남는 높이에 들어가는 줄까지만 — 글꼴을 키운 폰에서 마지막 줄이 잘렸다. 높이 모르면 너비로 폴백.
  const above = 24 + textHeight(13) + 4 + textHeight(26) + (hasGoal ? 15 : 0) + 9;
  const lines = height === 0 ? (width >= 200 ? 3 : 0) : Math.max(0, Math.min(3, Math.floor((height - above + 3) / (textHeight(12) + 3))));
  const isMedium = lines > 0;
  const fit = isMedium ? FITS[0] : fitLow(height, hasGoal);
  // 실행 중 타이머 경과 포함 (렌더 시점 기준) — 시작/정지 때마다 위젯이 갱신돼 최신 유지
  const isRunning = runningSec > 0;
  const liveTotalSec = totalSec + runningSec;
  const livePct = hasGoal ? Math.min(999, Math.round((liveTotalSec / goalSec) * 100)) : goalPct;
  const timeText = formatShort(liveTotalSec);

  // 1x1 컴팩트: 총시간만 (+목표%). 한 줄에 들어가게 줄인다 — 한 시간을 넘기면 「2h 30m」이 두 줄로 꺾여 아래의 목표가 잘렸다 (2026-12-28)
  if (isCompact) {
    const room = width - 24, tall = height > 0 ? height - 24 : 0; // 바깥 여백을 뺀 자리
    const goalLong = I.ko ? `목표 ${livePct}%` : I.pct(livePct), goalText = textWidth(goalLong, 11) > room ? I.pct(livePct) : goalLong, goalSize = fitSize(goalText, room, 11, 8);
    const wide = fitSize(timeText, room, 22, 4), withGoal = Math.floor((tall - 2 - textHeight(goalSize)) / textHeight(1));
    // 둘 다 못 서는 크기면 목표를 뺀다. 시간을 조금(4분의 1까지) 줄여 둘 다 설 수 있으면 줄인다
    const both = hasGoal && textWidth(goalText, goalSize) <= room && (tall === 0 || withGoal >= wide * 0.75);
    const size = tall === 0 ? wide : Math.min(wide, both ? withGoal : Math.max(6, Math.floor(tall / textHeight(1))));
    return (
      <FlexWidget clickAction="OPEN_APP" style={rootStyle(t, 'center', 'center')}>
        <TextWidget text={timeText} style={{ fontSize: size, color: t.text, fontWeight: '800' }} maxLines={1} />
        {both && <TextWidget text={goalText} style={{ fontSize: goalSize, color: accent, fontWeight: '700', marginTop: 2 }} maxLines={1} />}
      </FlexWidget>
    );
  }

  // 헤더 라벨은 항상 짧게 — 길면 좁은 폭에서 goal%를 밀어 % 잘림. 연속일은 아래 별도 줄.
  const headerLabel = '오늘 공부';
  // 「목표」라는 말은 라벨 옆에 다 들어갈 때만 — 글꼴을 키운 폰에서는 「오… 목표 67%」가 되었다. 33 = 바깥 여백 24 + 글자 앞뒤 9
  const goalLong = `목표 ${livePct}%`;
  const goalText = width > 0 && textWidth(headerLabel, 13) + textWidth(goalLong, 12) > width - 33 ? I.pct(livePct) : goalLong;
  // 라벨은 그래도 안 들어가면 자르기 전에 줄인다(9.5까지)
  const labelRoom = width > 0 ? width - 24 - (hasGoal ? 9 + textWidth(goalText, 12) : 0) - (isRunning ? DOT : 0) : 0;
  const stats = [['이번 주', formatShort(weekTotalSec)], ['하루 평균', formatShort(weekAvgSec)], ...(streak > 0 ? [['연속', `${streak}일째`]] : [])].slice(0, lines);
  const [statName, statNumber] = statsSize(stats, width > 0 ? width - 24 : 0);

  return (
    <FlexWidget clickAction="OPEN_APP" style={rootStyle(t, 'center', undefined, fit.pad)}>
      {/* 헤더 (라벨 flex:1로 폭 제약 → 좁은 폭에서 줄바꿈/밀림 방지) */}
      {!fit.bare && <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center' }}>
        <FlexWidget style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
          <TextWidget text={headerLabel} style={{ ...labelStyle(headerLabel, labelRoom, 13), color: t.sub, fontWeight: '600' }} maxLines={1} truncate="END" />
          {isRunning && <LiveDot color={accent} />}
        </FlexWidget>
        {hasGoal && <TextWidget text={goalText} style={{ fontSize: 12, color: accent, fontWeight: '700', marginLeft: 6, paddingRight: 3 }} maxLines={1} />}
      </FlexWidget>}

      {/* 총 시간 */}
      <TextWidget text={timeText} style={{ fontSize: fitSize(timeText, width > 0 ? width - 24 : 0, fit.size, 8), color: t.text, fontWeight: '800', marginTop: fit.gap }} maxLines={1} />

      {/* 목표 진행바 */}
      {hasGoal && fit.bar > 0 && (
        <FlexWidget style={{ width: 'match_parent', marginTop: fit.top }}>
          <ProgressBar pct={livePct} accent={accent} trackColor={t.track} height={isMedium ? 8 : fit.bar} />
        </FlexWidget>
      )}

      {/* 중형: 이번 주 누적 · 하루 평균 (좁은 폭에서 잘리지 않도록 두 줄로 분리) */}
      {isMedium && (
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', marginTop: 9 }}>
          {stats.map(([name, value], i) => (
            <FlexWidget key={i} style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', ...(i ? { marginTop: 3 } : {}) }}>
              <FlexText text={name} style={{ fontSize: statName, color: t.sub, fontWeight: '600' }} />
              <TextWidget text={value} style={{ fontSize: statNumber, color: i === 2 ? accent : t.text, fontWeight: '700', marginLeft: 6, paddingRight: 3 }} maxLines={1} />
            </FlexWidget>
          ))}
        </FlexWidget>
      )}
    </FlexWidget>
  );
}

function rootStyle(t, justify = 'center', align, padV = 12) {
  return {
    height: 'match_parent',
    width: 'match_parent',
    flexDirection: 'column',
    justifyContent: justify,
    ...(align ? { alignItems: align } : {}),
    backgroundColor: t.bg,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: padV,
  };
}
