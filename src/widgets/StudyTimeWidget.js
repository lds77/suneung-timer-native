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

export function StudyTimeWidget({ data, width = 0, height = 0 }) {
  const { totalSec = 0, goalSec = 0, goalPct = 0, accent = '#FF6B9D', darkMode = false, subjects = [], streak = 0, weekTotalSec = 0, weekAvgSec = 0, runningSec = 0 } = data || {};
  const t = theme(darkMode);
  const isCompact = width > 0 && width < COMPACT_MAX_WIDTH;
  const hasGoal = goalSec > 0;
  // 아래 요약(이번 주·하루 평균·연속)은 남는 높이에 들어가는 줄까지만 — 글꼴을 키운 폰에서 마지막 줄이 잘렸다. 높이 모르면 너비로 폴백.
  const above = 24 + textHeight(13) + 4 + textHeight(26) + (hasGoal ? 15 : 0) + 9;
  const lines = height === 0 ? (width >= 200 ? 3 : 0) : Math.max(0, Math.min(3, Math.floor((height - above + 3) / (textHeight(12) + 3))));
  const isMedium = lines > 0;
  // 실행 중 타이머 경과 포함 (렌더 시점 기준) — 시작/정지 때마다 위젯이 갱신돼 최신 유지
  const isRunning = runningSec > 0;
  const liveTotalSec = totalSec + runningSec;
  const livePct = hasGoal ? Math.min(999, Math.round((liveTotalSec / goalSec) * 100)) : goalPct;
  const timeText = liveTotalSec > 0 ? formatShort(liveTotalSec) : '0m';

  // 1x1 컴팩트: 총시간만 (+목표%)
  if (isCompact) {
    return (
      <FlexWidget clickAction="OPEN_APP" style={rootStyle(t, 'center', 'center')}>
        <TextWidget text={timeText} style={{ fontSize: 22, color: t.text, fontWeight: '800' }} />
        {hasGoal && <TextWidget text={I.ko ? `목표 ${livePct}%` : `${livePct}%`} style={{ fontSize: 11, color: accent, fontWeight: '700', marginTop: 2 }} />}
      </FlexWidget>
    );
  }

  // 헤더 라벨은 항상 짧게 — 길면 좁은 폭에서 goal%를 밀어 % 잘림. 연속일은 아래 별도 줄.
  const headerLabel = '오늘 공부';

  return (
    <FlexWidget clickAction="OPEN_APP" style={rootStyle(t, 'center')}>
      {/* 헤더 (라벨 flex:1로 폭 제약 → 좁은 폭에서 줄바꿈/밀림 방지) */}
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <FlexWidget style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
          <TextWidget text={headerLabel} style={{ fontSize: 13, color: t.sub, fontWeight: '600' }} maxLines={1} truncate="END" />
          {isRunning && <FlexWidget style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: accent, marginLeft: 5 }} />}
        </FlexWidget>
        {hasGoal && <TextWidget text={I.ko || width >= 200 ? `목표 ${livePct}%` : `${livePct}%`} style={{ fontSize: 12, color: accent, fontWeight: '700', marginLeft: 6, paddingRight: 3 }} maxLines={1} />}
      </FlexWidget>

      {/* 총 시간 */}
      <TextWidget text={timeText} style={{ fontSize: isMedium ? 26 : 26, color: t.text, fontWeight: '800', marginTop: 4 }} maxLines={1} />

      {/* 목표 진행바 */}
      {hasGoal && (
        <FlexWidget style={{ width: 'match_parent', marginTop: 7 }}>
          <ProgressBar pct={livePct} accent={accent} trackColor={t.track} height={isMedium ? 8 : 7} />
        </FlexWidget>
      )}

      {/* 중형: 이번 주 누적 · 하루 평균 (좁은 폭에서 잘리지 않도록 두 줄로 분리) */}
      {isMedium && (
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', marginTop: 9 }}>
          <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            {I.ko ? <TextWidget text="이번 주" style={{ fontSize: 12, color: t.sub, fontWeight: '600' }} maxLines={1} /> : <FlexText text="이번 주" style={{ fontSize: 12, color: t.sub, fontWeight: '600' }} />}
            <TextWidget text={formatShort(weekTotalSec)} style={{ fontSize: 12, color: t.text, fontWeight: '700', marginLeft: 6, paddingRight: 3 }} maxLines={1} />
          </FlexWidget>
          {lines > 1 && (
            <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 3 }}>
              {I.ko ? <TextWidget text="하루 평균" style={{ fontSize: 12, color: t.sub, fontWeight: '600' }} maxLines={1} /> : <FlexText text="하루 평균" style={{ fontSize: 12, color: t.sub, fontWeight: '600' }} />}
              <TextWidget text={formatShort(weekAvgSec)} style={{ fontSize: 12, color: t.text, fontWeight: '700', marginLeft: 6, paddingRight: 3 }} maxLines={1} />
            </FlexWidget>
          )}
          {lines > 2 && streak > 0 && (
            <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 3 }}>
              {I.ko ? <TextWidget text="연속" style={{ fontSize: 12, color: t.sub, fontWeight: '600' }} maxLines={1} /> : <FlexText text="연속" style={{ fontSize: 12, color: t.sub, fontWeight: '600' }} />}
              <TextWidget text={`${streak}일째`} style={{ fontSize: 12, color: accent, fontWeight: '700', marginLeft: 6, paddingRight: 3 }} maxLines={1} />
            </FlexWidget>
          )}
        </FlexWidget>
      )}
    </FlexWidget>
  );
}

function rootStyle(t, justify = 'center', align) {
  return {
    height: 'match_parent',
    width: 'match_parent',
    flexDirection: 'column',
    justifyContent: justify,
    ...(align ? { alignItems: align } : {}),
    backgroundColor: t.bg,
    borderRadius: 20,
    padding: 12,
  };
}
