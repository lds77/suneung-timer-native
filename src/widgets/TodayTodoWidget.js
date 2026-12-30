// src/widgets/TodayTodoWidget.js
// 오늘 할 일 위젯 — 앱 오늘 탭과 같은 목록(My Day 판정), 행을 누르면 위젯에서 바로 체크/해제.
// 체크는 widgetTaskHandler의 TODO_TOGGLE이 AsyncStorage에 직접 반영(헤드리스) 후 재렌더.
// 헤더/빈 영역 탭 → 집중탭 할일 카드로 스크롤. iOS TodayTodoWidget.swift는 보기 전용(탭 → 동일 딥링크)으로 동일 데이터 사용.

import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { FlexText } from './FlexText';
import { fitRows, textHeight } from './fitRows';
import { columns, fitSize, labelStyle, textWidth, wrapStyle } from './fitText';
import { I } from '../i18n/runtime';

const OPEN_FOCUS_TODOS = { uri: 'yeolgong://open?tab=focus&section=todos' };

const theme = (darkMode) => darkMode
  ? { bg: '#1C1C1E', text: '#FFFFFF', sub: '#9A9AA0', chip: '#2C2C2E', border: '#48484D' }
  : { bg: '#FFFFFF', text: '#1A1A1A', sub: '#8A8A8E', chip: '#F2F2F5', border: '#C7C7CC' };

const DONE_GREEN = '#4CAF50';
const GOLD = '#E6B800';

// 폭이 cell인 줄에서 글이 쓸 수 있는 폭: 양옆 여백 20 · 체크박스 18 · 과목 점 14 · 글 앞 7을 뺀 나머지
const textRoom = (todo, cell) => cell - 45 - (todo.color !== '' ? 14 : 0);

function TodoRow({ todo, accent, t, pad, grid = false, cell }) {
  return (
    <FlexWidget
      clickAction="TODO_TOGGLE"
      clickActionData={{ id: todo.id }}
      style={{
        height: 'wrap_content', flexDirection: 'row', alignItems: 'center',
        backgroundColor: t.chip, borderRadius: 11, paddingVertical: pad, paddingHorizontal: 10,
        ...(grid ? { width: 0, flex: 1, margin: 3 } : { width: 'match_parent', marginTop: 5 }),
      }}
    >
      {/* 체크박스 */}
      <FlexWidget style={{
        width: 18, height: 18, borderRadius: 5, alignItems: 'center', justifyContent: 'center',
        backgroundColor: todo.done ? DONE_GREEN : t.bg,
        borderWidth: 2, borderColor: todo.done ? DONE_GREEN : t.border,
      }}>
        {todo.done && <TextWidget text="✓" style={{ fontSize: 11, color: '#FFFFFF', fontWeight: '800' }} />}
      </FlexWidget>
      {todo.color !== '' && (
        <FlexWidget style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: todo.color, marginLeft: 7 }} />
      )}
      <TextWidget
        text={todo.text}
        style={{ fontSize: fitSize(todo.text, cell > 0 ? textRoom(todo, cell) : 0, 13), color: todo.done ? t.sub : t.text, fontWeight: '600', marginLeft: 7 }}
        maxLines={1}
        truncate="END"
      />
    </FlexWidget>
  );
}

export function TodayTodoWidget({ data, width = 0, height = 0 }) {
  const { todos = [], todoDone = 0, todoTotal = 0, accent = '#FF6B9D', darkMode = false } = data || {};
  const t = theme(darkMode);
  const isCompact = width > 0 && width < 110;
  const allDone = todoTotal > 0 && todoDone === todoTotal;
  const rootStyle = {
    height: 'match_parent', width: 'match_parent', flexDirection: 'column', justifyContent: 'center',
    backgroundColor: t.bg, borderRadius: 20, padding: 11,
  };

  // 1x1 컴팩트: 완료 카운트만 (탭 → 앱)
  if (isCompact) {
    // 이름(다른 나라 말은 두 줄까지)과 숫자가 높이를 나눠 쓴다. 19 = 위아래 여백 16 + 사이 3. 숫자는 줄이지 않는다
    const head = height > 0 ? wrapStyle('오늘 할 일', width - 16, height - 19 - textHeight(16), I.ko ? 12 : 10, I.ko ? 1 : 2) : null;
    return (
      <FlexWidget clickAction="OPEN_URI" clickActionData={OPEN_FOCUS_TODOS} style={{ ...rootStyle, alignItems: 'center', padding: 8 }}>
        <TextWidget text="오늘 할 일" style={{ fontSize: head ? head.fontSize : I.ko ? 12 : 10, fontWeight: '700', color: t.text, ...(I.ko ? null : { textAlign: 'center' }) }} maxLines={head ? head.lines : I.ko ? 1 : 2} />
        <TextWidget
          text={todoTotal > 0 ? `${todoDone}/${todoTotal}` : I.ko ? '없음' : '0'}
          style={{ fontSize: 16, fontWeight: '800', color: allDone ? GOLD : accent, marginTop: 3 }}
          maxLines={1}
        />
      </FlexWidget>
    );
  }

  // 제목은 자르기 전에 줄인다(9.5까지) — 25 = 바깥 여백 22 + 글자 앞 3, 9 = 숫자의 앞뒤
  const title = '오늘 할 일', titleRoom = width > 0 ? width - 25 - (todoTotal > 0 ? 9 + textWidth(`${todoDone}/${todoTotal}`, 12) : 0) : 0;
  return (
    <FlexWidget style={rootStyle}>
      {/* 헤더: 제목(탭 → 앱) + 완료 카운트 */}
      <FlexWidget clickAction="OPEN_URI" clickActionData={OPEN_FOCUS_TODOS} style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center' }}>
        <FlexText text={title} marginLeft={3} style={{ fontSize: labelStyle(title, titleRoom, 12).fontSize, color: t.sub, fontWeight: '600' }} />
        {todoTotal > 0 && (
          <TextWidget
            text={`${todoDone}/${todoTotal}`}
            style={{ fontSize: 12, color: allDone ? GOLD : accent, fontWeight: '800', marginLeft: 6, paddingRight: 3 }}
            maxLines={1}
          />
        )}
      </FlexWidget>
      {todos.length === 0 ? (
        <FlexWidget clickAction="OPEN_URI" clickActionData={OPEN_FOCUS_TODOS} style={{ width: 'match_parent', height: 'wrap_content' }}>
          <TextWidget text="오늘 할 일을 추가해보세요" style={{ fontSize: 13, color: t.sub, marginLeft: 3, marginTop: 6 }} maxLines={I.ko ? 2 : 3} />
        </FlexWidget>
      ) : (() => {
        // 넓으면 2열 그리드 (과목바로시작/오늘계획과 동일 기준)
        const cols = columns(width, todos, d => d.text, textRoom);
        // 줄 수와 줄 여백은 높이·글꼴 크기로 (체크박스가 18dp)
        const { rows: rowsFit, pad } = fitRows(height, {
          used: 22 + textHeight(12), line: Math.max(18, textHeight(13)), gap: cols === 1 ? 5 : 6, pad: 8,
        });
        if (cols === 1) {
          return todos
            .slice(0, rowsFit)
            .map((todo) => <TodoRow key={todo.id} todo={todo} accent={accent} t={t} pad={pad} cell={width - 22} />);
        }
        const shown = todos.slice(0, cols * rowsFit);
        const rows = [];
        for (let i = 0; i < shown.length; i += cols) rows.push(shown.slice(i, i + cols));
        return rows.map((row, ri) => (
          <FlexWidget key={ri} style={{ width: 'match_parent', flexDirection: 'row' }}>
            {row.map((todo) => <TodoRow key={todo.id} todo={todo} accent={accent} t={t} pad={pad} grid cell={(width - 22) / cols - 6} />)}
            {row.length < cols && <FlexWidget style={{ width: 0, flex: 1, margin: 3 }} />}
          </FlexWidget>
        ));
      })()}
    </FlexWidget>
  );
}
