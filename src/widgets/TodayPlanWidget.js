// src/widgets/TodayPlanWidget.js
// 오늘 계획 위젯 — 플래너의 오늘 계획 블록 + 달성률. 항목 탭 → 그 계획으로 타이머 바로 시작.
// 탭 → OPEN_URI 딥링크(yeolgong://start?planId=...) → App.js가 startFromPlan으로 남은 시간 카운트다운.
// 헤더/배경 탭 → 집중탭 계획 카드로 스크롤, 계획 없음 → 플래너탭(계획 세우기).
// iOS TodayPlanWidget.swift와 동일 구성 (done=80%, 집중탭 계획 카드와 같은 기준).
// 3칸 이상 너비면 과목바로시작처럼 2열 그리드(3x2=6개), 완료 계획은 하단 정렬.

import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { FlexText } from './FlexText';
import { fitRows, textHeight } from './fitRows';
import { columns, fitSize, labelStyle, textWidth, wrapStyle } from './fitText';
import { I } from '../i18n/runtime';

const OPEN_FOCUS_PLANS = { uri: 'yeolgong://open?tab=focus&section=plans' };
const OPEN_PLANNER = { uri: 'yeolgong://open?tab=planner' };

const theme = (darkMode) => darkMode
  ? { bg: '#1C1C1E', text: '#FFFFFF', sub: '#9A9AA0', chip: '#2C2C2E' }
  : { bg: '#FFFFFF', text: '#1A1A1A', sub: '#8A8A8E', chip: '#F2F2F5' };

const DONE_GREEN = '#4CAF50';
const GOLD = '#E6B800';

const planUri = (id) => ({ uri: `yeolgong://start?planId=${encodeURIComponent(id)}` });

// "45분" / 진행 중 "20/45분" / 완료 (집중탭 계획 카드와 동일 표기)
const planTimeText = (p) => {
  if (p.done) return I.ko ? '완료' : '✓';
  if (p.doneSec > 0) return I.ko ? `${Math.floor(p.doneSec / 60)}/${p.targetMin}분` : `${Math.floor(p.doneSec / 60)}/${p.targetMin}`;
  return `${p.targetMin}분`;
};

// 이름이 안 들어갈 때 쓰는 짧은 시간 (50 min → 50m). 한국어 「50분」은 이미 짧다
const shortTime = (p) => (I.ko || p.done || p.doneSec > 0 ? planTimeText(p) : I.hm(0, p.targetMin));
// 그래도 안 들어가면 진행 중인 계획의 「분」도 뺀다 (20/50분 → 20/50)
const bareTime = (p) => (!p.done && p.doneSec > 0 ? `${Math.floor(p.doneSec / 60)}/${p.targetMin}` : shortTime(p));
// 폭이 cell인 줄에서 이름이 쓸 수 있는 폭: 줄의 양옆 여백 20 · 점 9 · 이름 앞 7 · 시간 앞 5 · 재생 표시를 뺀 나머지
const nameRoom = (p, cell, time = shortTime(p), mark = !p.done) => cell - 41 - textWidth(time, 12) - (mark ? 7 + textWidth('▶', 9) : 0);
// 열 수를 정할 때 쓰는 폭 — 「50/50」이 그 계획에서 나올 수 있는 가장 긴 짧은 시간이다. 얼마를 했든 같다
const columnRoom = (p, cell) => nameRoom(p, cell, `${p.targetMin}/${p.targetMin}`, false);
// 이름이 안 들어가면 차례로: 시간을 짧게 → 글자를 11까지 → 재생 표시를 뺀다(줄을 누르면 시작하는 것은 같다) → 「분」을 뺀다
// → 시간을 통째로 뺀다. 홈 화면이 다섯 칸인 폰의 두 칸 위젯(폭 124dp)에서 「사… 120분」은 무슨 계획인지 모른다. 빼도 안 들어가는 긴 이름이면 시간을 남긴다
const fitRow = (p, cell) => {
  const time = planTimeText(p);
  if (!(cell > 0) || textWidth(p.label, 13) <= nameRoom(p, cell, time)) return { time, mark: !p.done, size: 13 };
  // 「9/50」은 들어가는데 「10/50」이 안 들어가는 폭이 있다 — 하던 중에 시간이 사라지지 않게 목표만이라도 보인다(50분)
  const goal = { ...p, done: false, doneSec: 0 };
  const tries = [[shortTime(p), !p.done], [shortTime(p), false], [bareTime(p), false], ...(p.done ? [] : [[shortTime(goal), false]])];
  const need = textWidth(p.label, 11), hit = tries.find(([t, m]) => need <= nameRoom(p, cell, t, m));
  if (!hit && need <= cell - 36) return { time: '', mark: false, size: fitSize(p.label, cell - 36, 13) };
  const [text, mark] = hit || tries[2];
  return { time: text, mark, size: fitSize(p.label, nameRoom(p, cell, text, mark), 13) };
};

function PlanRow({ plan, accent, t, pad, grid = false, cell }) {
  const { time, mark, size } = fitRow(plan, cell);
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={planUri(plan.id)}
      style={{
        height: 'wrap_content', flexDirection: 'row', alignItems: 'center',
        backgroundColor: t.chip, borderRadius: 11, paddingVertical: pad, paddingHorizontal: 10,
        ...(grid ? { width: 0, flex: 1, margin: 3 } : { width: 'match_parent', marginTop: 5 }),
      }}
    >
      <FlexWidget style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: plan.done ? DONE_GREEN : (plan.color || accent) }} />
      <FlexText
        text={plan.label}
        marginLeft={7}
        style={{ fontSize: size, color: plan.done ? t.sub : t.text, fontWeight: '600' }}
      />
      {time !== '' && (
        <TextWidget
          text={time}
          style={{ fontSize: 12, color: plan.done ? t.sub : accent, fontWeight: '700', marginLeft: 5 }}
        />
      )}
      {/* 미완료 항목엔 재생 표시 → '눌러서 실행' 어포던스 */}
      {mark && (
        <TextWidget text="▶" style={{ fontSize: 9, color: accent, marginLeft: 4, paddingRight: 3 }} />
      )}
    </FlexWidget>
  );
}

export function TodayPlanWidget({ data, width = 0, height = 0 }) {
  const { plans = [], planPct = -1, accent = '#FF6B9D', darkMode = false } = data || {};
  const t = theme(darkMode);
  const isCompact = width > 0 && width < 110;
  const rootStyle = {
    height: 'match_parent', width: 'match_parent', flexDirection: 'column', justifyContent: 'center',
    backgroundColor: t.bg, borderRadius: 20, padding: 11,
  };

  // 1x1 컴팩트: 다음 할 계획 하나 (탭 → 그 계획 시작)
  if (isCompact) {
    const next = plans.find(p => !p.done) || null;
    const base = { ...rootStyle, alignItems: 'center', padding: 8 };
    if (!next) {
      // 이름(다른 나라 말은 두 줄까지)과 숫자가 높이를 나눠 쓴다. 19 = 위아래 여백 16 + 사이 3. 숫자는 줄이지 않는다
      const name = plans.length > 0 ? '계획 완료!' : '오늘 계획', number = planPct >= 0 ? textHeight(15) : 0;
      const head = height > 0 ? wrapStyle(name, width - 16, height - 19 - number, I.ko ? 12 : 10, I.ko ? 1 : 2) : null;
      return (
        <FlexWidget clickAction="OPEN_URI" clickActionData={plans.length > 0 ? OPEN_FOCUS_PLANS : OPEN_PLANNER} style={base}>
          <TextWidget text={name} style={{ fontSize: head ? head.fontSize : I.ko ? 12 : 10, fontWeight: '700', color: t.text, ...(I.ko ? null : { textAlign: 'center' }) }} maxLines={head ? head.lines : I.ko ? 1 : 3} />
          {planPct >= 0 && <TextWidget text={I.pct(planPct)} style={{ fontSize: 15, fontWeight: '800', color: planPct >= 100 ? GOLD : accent, marginTop: 3 }} />}
        </FlexWidget>
      );
    }
    return (
      <FlexWidget clickAction="OPEN_URI" clickActionData={planUri(next.id)} style={base}>
        <FlexWidget style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: next.color || accent }} />
        <TextWidget text={next.label} style={{ fontSize: labelStyle(next.label, width - 16, 13).fontSize, color: t.text, fontWeight: '700', marginTop: 5 }} maxLines={1} truncate="END" />
        <TextWidget text={planTimeText(next)} style={{ fontSize: 11, color: accent, fontWeight: '700', marginTop: 2 }} maxLines={1} />
      </FlexWidget>
    );
  }

  // 제목도 이름처럼 자르기 전에 줄인다(9.5까지) — 다른 말의 긴 제목이 「Programme du …」로 끊겼다. 25 = 바깥 여백 22 + 글자 앞 3, 9 = 숫자의 앞뒤
  const title = '오늘 계획', titleRoom = width > 0 ? width - 25 - (planPct >= 0 ? 9 + textWidth(I.pct(planPct), 12) : 0) : 0;
  return (
    <FlexWidget style={rootStyle}>
      {/* 헤더: 제목 + 전체 달성률 (탭 → 집중탭 계획 카드) */}
      <FlexWidget clickAction="OPEN_URI" clickActionData={OPEN_FOCUS_PLANS} style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center' }}>
        <FlexText text={title} marginLeft={3} style={{ fontSize: labelStyle(title, titleRoom, 12).fontSize, color: t.sub, fontWeight: '600' }} />
        {planPct >= 0 && (
          <TextWidget text={I.pct(planPct)} style={{ fontSize: 12, color: planPct >= 100 ? GOLD : accent, fontWeight: '800', marginLeft: 6, paddingRight: 3 }} maxLines={1} />
        )}
      </FlexWidget>
      {plans.length === 0 ? (
        <FlexWidget clickAction="OPEN_URI" clickActionData={OPEN_PLANNER} style={{ width: 'match_parent', height: 'wrap_content' }}>
          <TextWidget text="플래너에서 오늘 계획을 세워보세요" style={{ fontSize: 13, color: t.sub, marginLeft: 3, marginTop: 6 }} maxLines={I.ko ? 2 : 4} />
        </FlexWidget>
      ) : (() => {
        // 완료 계획은 하단으로 (남은 할 일이 먼저, 원래 순서 유지)
        const sorted = [...plans.filter(p => !p.done), ...plans.filter(p => p.done)];
        // 너비로 열 수 결정 (과목바로시작과 동일 기준) — 2열이면 최대 3행 = 6개
        const cols = columns(width, sorted, p => p.label, columnRoom);
        // 줄 수와 줄 여백은 높이·글꼴 크기로
        const { rows: rowsFit, pad } = fitRows(height, {
          used: 22 + textHeight(12), line: textHeight(13), gap: cols === 1 ? 5 : 6, pad: 8, max: cols === 1 ? Infinity : 3,
        });
        if (cols === 1) {
          return sorted
            .slice(0, rowsFit)
            .map((p) => <PlanRow key={p.id} plan={p} accent={accent} t={t} pad={pad} cell={width - 22} />);
        }
        const shown = sorted.slice(0, cols * rowsFit);
        const rows = [];
        for (let i = 0; i < shown.length; i += cols) rows.push(shown.slice(i, i + cols));
        return rows.map((row, ri) => (
          <FlexWidget key={ri} style={{ width: 'match_parent', flexDirection: 'row' }}>
            {row.map((p) => <PlanRow key={p.id} plan={p} accent={accent} t={t} pad={pad} grid cell={(width - 22) / cols - 6} />)}
            {row.length < cols && <FlexWidget style={{ width: 0, flex: 1, margin: 3 }} />}
          </FlexWidget>
        ));
      })()}
    </FlexWidget>
  );
}
