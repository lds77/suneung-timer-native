// src/widgets/widgetTaskHandler.js
// 위젯 생명주기 이벤트(추가/갱신/리사이즈/클릭) 처리.
// 앱이 꺼져 있어도 호출되는 헤드리스 핸들러 — getWidgetData가 AsyncStorage를 직접 읽는다.

import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StudyTimeWidget } from './StudyTimeWidget';
import { DDayWidget } from './DDayWidget';
import { SubjectLauncherWidget } from './SubjectLauncherWidget';
import { TodayPlanWidget } from './TodayPlanWidget';
import { TodayTodoWidget } from './TodayTodoWidget';
import { getWidgetData } from './widgetData';
import { headlessHeartbeat } from '../utils/studyRoom';
import { currentTodoDay, recordTodoLog } from '../utils/todoUtils'; // 순수 함수 — 헤드리스 안전
import { withTodoStore } from '../utils/todoStore'; // 순수 — 헤드리스 안전

const nameToWidget = {
  StudyTime: StudyTimeWidget,
  DDay: DDayWidget,
  SubjectLauncher: SubjectLauncherWidget,
  TodayPlan: TodayPlanWidget,
  TodayTodo: TodayTodoWidget,
};

const TODOS_KEY = '@yeolgong/todos';
const TODO_LOG_KEY = '@yeolgong/todoLog';
const SETTINGS_KEY = '@yeolgong/settings';
export const WIDGET_TODO_DIRTY_KEY = '@yeolgong/widgetTodoDirty';

// 위젯에서 할일 체크/해제 — 앱이 꺼진 헤드리스에서 storage에 직접 반영.
// useAppState.toggleTodo와 동일 규칙: done/completedAt + 완료 로그(todoUtils.recordTodoLog — 체크는 그날 기록만,
// 해제는 가장 최근 완료 하나만 회수, cap 1000). 날짜는 할 일의 하루(설정한 시각 전이면 전날 — currentTodoDay).
// dirty 플래그를 남겨 앱이 살아 있으면 복귀 시 todos를 재로드하게 한다 (자동저장이 덮어쓰는 것 방지).
// ★읽고 고쳐 표시를 남기기까지를 한 덩어리로★ — 그 사이 앱의 자동 저장이 끼어들면 체크가 풀린다 (withTodoStore)
export const toggleTodoInStorage = (id) => withTodoStore(async () => {
  try {
    const raw = await AsyncStorage.getItem(TODOS_KEY);
    const todos = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(todos)) return;
    const t = todos.find(x => x && x.id === id);
    if (!t) return;
    const done = !t.done;
    const completedAt = done ? Date.now() : null;
    const next = todos.map(x => (x && x.id === id) ? { ...x, done, completedAt } : x);

    let log = [];
    try {
      const logRaw = await AsyncStorage.getItem(TODO_LOG_KEY);
      log = logRaw ? JSON.parse(logRaw) : [];
      if (!Array.isArray(log)) log = [];
    } catch { return; } // 이력을 못 읽었는데 쓰면 완료 이력이 방금 한 건만 남는다 — 체크를 반영하지 않는다
    let settings = null;
    try {
      const sRaw = await AsyncStorage.getItem(SETTINGS_KEY);
      settings = sRaw ? JSON.parse(sRaw) : null;
    } catch { settings = null; } // 못 읽으면 기본 시각(todoDayStartHourOf 기본값)으로
    log = recordTodoLog(log, t, done, currentTodoDay(settings, completedAt ?? Date.now()));

    await AsyncStorage.setItem(TODOS_KEY, JSON.stringify(next));
    await AsyncStorage.setItem(TODO_LOG_KEY, JSON.stringify(log));
    await AsyncStorage.setItem(WIDGET_TODO_DIRTY_KEY, '1');
  } catch {
    // storage 손상 등은 조용히 무시 — 다음 렌더에서 현재 상태 그대로 표시
  }
});

export async function widgetTaskHandler(props) {
  const { widgetInfo, widgetAction, renderWidget } = props;
  const Widget = nameToWidget[widgetInfo.widgetName];
  if (!Widget) return;

  switch (widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED':
    case 'WIDGET_CLICK': {
      // 오늘할일 위젯의 행 클릭 → 체크 토글 후 재렌더
      if (widgetAction === 'WIDGET_CLICK' && props.clickAction === 'TODO_TOGGLE' && props.clickActionData?.id) {
        await toggleTodoInStorage(String(props.clickActionData.id));
      }
      const data = await getWidgetData();
      renderWidget(<Widget data={data} width={widgetInfo.width} height={widgetInfo.height} />);
      // 스터디룸 하트비트 — 앱 JS 인터벌은 bg에서 멈추므로 30분 주기 위젯 갱신에 실어 보낸다.
      // (렌더 후 실행 — 위젯 표시를 지연시키지 않음. 내부에서 방 미참여/15분 스로틀 가드)
      await headlessHeartbeat();
      break;
    }
    case 'WIDGET_DELETED':
    default:
      break;
  }
}
