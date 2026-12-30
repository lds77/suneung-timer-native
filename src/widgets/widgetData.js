// src/widgets/widgetData.js
// 안드로이드 위젯 전용 데이터 헬퍼.
// 헤드리스(앱 꺼짐) 컨텍스트에서 돌기 때문에 앱 코드(useAppState/colors 등)를
// 무겁게 import하지 않고 AsyncStorage(@yeolgong/*)만 직접 읽는다.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { isTodayVisible, currentTodoDay, todoDayStartHourOf, todosForWidget } from '../utils/todoUtils'; // 순수 함수 — 헤드리스 안전
import { liveStreak, todoDayOf, getWeekStartStr } from '../utils/format'; // 순수 함수
import { dayOfWeekIndex } from '../utils/week';
import { COUNTUP_MAX_SEC, inStudyBreak, phaseEndRecord, runAlreadyEnded, wallElapsedSec } from '../utils/timerCore'; // 순수 모듈
import { advanceStreak, studyDaysOf } from '../utils/streak'; // 순수 모듈
import { I } from '../i18n/runtime';
import { pastName } from '../i18n/ownNames';
import { planOwns, isPlanInWeek } from '../screens/planner/helpers'; // 순수 모듈

const K = {
  SETTINGS: '@yeolgong/settings',
  SUBJECTS: '@yeolgong/subjects',
  SESSIONS: '@yeolgong/sessions',
  DDAYS: '@yeolgong/ddays',
  WEEKLY: '@yeolgong/weeklySchedule',
  TIMER_SNAPSHOT: '@yeolgong/timerSnapshot',
  TODOS: '@yeolgong/todos',
};

// 실행 중(work 페이즈) 타이머의 현재 경과(초) — 벽시계 기준이라 스냅샷이 오래돼도 정확.
// 쉬는시간(뽀모/연속 break)·일시정지·랩은 제외 (iOS runningAnchorMs와 동일 규칙).
export const activeRunningInfo = (t, nowMs = Date.now()) => {
  if (!t || t.status !== 'running' || t.type === 'lap') return null;
  if (inStudyBreak(t)) return null;
  const resumedAt = t.resumedAt || t.startedAt;
  if (!resumedAt) return null;
  // 앱의 완료 판정과 같은 식 — 따로 반올림하면 끝난 타이머를 집중 중으로 보거나 너무 일찍 끝낸다 (아스트라 P2-3)
  const sec = wallElapsedSec({ ...t, resumedAt }, nowMs);
  if (sec < 0 || sec > 24 * 3600) return null; // 시계 이상/좀비 스냅샷 방어
  // 현재 페이즈 목표를 넘겼으면 '실행 중' 아님 — 앱이 꺼진 채 타이머가 종료/페이즈 전환되면
  // 스냅샷은 그대로라, 이 가드가 없으면 다음 헤드리스 렌더(30분 주기/클릭)에서도
  // 끝난 타이머가 '집중 중'으로 계속 표시된다. (연속/뽀모는 실제로는 다음 항목이 진행 중일 수
  // 있지만 죽은 스냅샷으로는 알 수 없으므로 표시하지 않는 쪽이 안전)
  const targetSec = (t.type === 'countdown' || t.type === 'sequence') ? (t.totalSec || 0)
    : t.type === 'pomodoro' ? (t.pomoWorkMin || 25) * 60
    : t.type === 'free' ? COUNTUP_MAX_SEC : 0; // 자유도 상한(5시간)에서 '집중 중' 해제
  if (targetSec > 0 && sec >= targetSec) return null;
  return { sec, label: t.label || '' };
};

// 로컬 기준 YYYY-MM-DD (format.js의 toDateStr와 동일 규칙 — UTC 사용 금지)
const dateStr = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const todayStr = () => dateStr(new Date());

// 앱 테마 액센트 색상만 발췌 (colors.js ACCENT_COLORS와 동기화)
const ACCENT = {
  pink: '#FF6B9D', purple: '#6C5CE7', blue: '#4A90D9',
  mint: '#00B894', navy: '#2C5F9E', coral: '#E07050', slate: '#64748B',
};

// 초 → "Xh Ym" (format.js의 formatShort와 동일)
export const formatShort = (totalSec) => {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (!I.ko) return I.hm(h, m);
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
};

const loadJSON = async (key, fallback) => {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

// 자정 기준 날짜 차이(일). 양수=미래, 0=오늘, 음수=과거
const daysUntil = (dateStr) => {
  if (!dateStr) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + 'T00:00:00');
  if (isNaN(target.getTime())) return null;
  return Math.round((target.getTime() - today.getTime()) / 86400000);
};

// D-Day 라벨: D-142 / D-DAY / D+3
export const ddayLabel = (n) => {
  if (n === null || n === undefined) return '';
  return I.ko ? I.dday(n).toUpperCase() : I.dday(n); // 「24 DAYS」처럼 외치지 않는다
};

/**
 * 위젯 렌더에 필요한 모든 '오늘' 데이터 묶음을 AsyncStorage에서 직접 계산.
 * 세 위젯(StudyTime/DDay/SubjectLauncher)이 공유한다.
 * ahead: 앞으로 며칠의 값을 미리 셈해 next에 담는다(아이폰만 — 아래 next의 설명)
 * run·endMs: 지금 도는 타이머와 그 페이즈가 끝나는 시각. 그때의 값을 after에 담는다(아이폰만)
 */
export const getWidgetData = async ({ ahead = 0, run = null, endMs = 0 } = {}) => {
  const [sessions, settings, subjects, ddays, weekly, timerSnap, todosRaw] = await Promise.all([
    loadJSON(K.SESSIONS, []),
    loadJSON(K.SETTINGS, null),
    loadJSON(K.SUBJECTS, []),
    loadJSON(K.DDAYS, []),
    loadJSON(K.WEEKLY, null),
    loadJSON(K.TIMER_SNAPSHOT, null),
    loadJSON(K.TODOS, []),
  ]);
  const saved = Array.isArray(sessions) ? sessions : [];
  // 기록 몇 개를 더 남긴 뒤의 자료 — 앱이 기록할 때처럼 연속 일수도 함께 잇는다
  const withRecords = (records) => {
    let s = settings;
    records.forEach(r => {
      const next = s && advanceStreak(s.streak, s.lastStudyDate, studyDaysOf(r), todayStr());
      if (next) s = { ...s, streak: next.count, lastStudyDate: next.lastDate };
    });
    return dataFrom({ sessArr: [...saved, ...records], settings: s, subjects, ddays, weekly, timerSnap, todosRaw, ahead });
  };

  // 앱이 꺼진 채 끝난 카운트다운과 5시간을 채운 자유 타이머는 앱을 열어야 기록된다(스냅샷 복원). 그 전에는 여기서 기록된 것으로 친다.
  // 앱 실행 중 끝나면 스냅샷이 바로 지워지고(useAppState), 이미 기록한 실행이 스냅샷에 뒤처져 남았으면 뺀다 (점검 4-1).
  // 연속·뽀모도로는 그 뒤의 페이즈가 이어지고 있어 뺀다 (앱을 열 때 정산)
  const ended = snapTimersOf(timerSnap)
    .filter(t => (t?.type === 'countdown' || t?.type === 'free') && !runAlreadyEnded(t, saved))
    .map(t => phaseEndRecord(t, Date.now())).filter(Boolean);
  const data = withRecords(ended);

  // ★타이머가 끝나는 때에 앱은 대개 잠들어 있다★ — 아이폰 위젯은 그 뒤로도 이 자료로 그리므로, 끝난 뒤의 값을 미리 적어 둔다.
  // 위젯이 스스로 더하면 앱의 셈(기록 기준·시작한 날·연속 일수)과 어긋난다. 달라지는 칸만 담고, 기록되지 않을 타이머면 빈 것이다
  if (run && endMs) {
    const last = phaseEndRecord(run, endMs);
    // 자료를 읽는 사이에 끝났으면 위에서 이미 넣었다 — 같은 공부를 두 번 얹지 않는다
    const counted = [...saved, ...ended].some(r => r?.dedupeKey && r.dedupeKey === last?.dedupeKey);
    const then = last && !counted ? withRecords([...ended, last]) : {};
    data.after = Object.fromEntries(Object.entries(then).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(data[k])));
  }
  return data;
};

const snapTimersOf = (snap) => (Array.isArray(snap?.timers) ? snap.timers : []);

const dataFrom = ({ sessArr, settings, subjects, ddays, weekly, timerSnap, todosRaw, ahead }) => {
  const today = todayStr();
  const subjArr = Array.isArray(subjects) ? subjects : [];
  const todaySessions = sessArr.filter(s => s && s.date === today);
  const totalSec = todaySessions.reduce((acc, s) => acc + (s.durationSec || 0), 0);

  // 세션 → 과목 매칭: subjectId 우선, 없으면 라벨=과목명 폴백.
  // 연속모드 항목은 subjectId 없이 라벨만 있어서(예: '국어') 폴백 없이는 과목별 합산에서 빠진다.
  const subjById = {};
  const subjIdByName = {};
  const subjIdByFirst = {}; // 언어를 바꾸기 전의 처음 이름(i18n/ownNames의 own)
  subjArr.forEach(sub => {
    if (!sub?.id) return;
    subjById[sub.id] = sub;
    const nm = (sub.name || '').trim();
    if (nm && !subjIdByName[nm]) subjIdByName[nm] = sub.id;
    if (sub.own?.n && sub.own.as === sub.name && !subjIdByFirst[sub.own.n]) subjIdByFirst[sub.own.n] = sub.id;
  });
  const sessionSubjectId = (s) => {
    if (s.subjectId && subjById[s.subjectId]) return s.subjectId;
    const label = (s.label || '').trim();
    return subjIdByName[label] || subjIdByName[pastName(label)] || subjIdByFirst[label] || null;
  };

  const goalMin = settings?.dailyGoalMin || 0;
  const goalSec = goalMin * 60;
  const goalPct = goalSec > 0 ? Math.min(999, Math.round((totalSec / goalSec) * 100)) : 0;

  const accent = ACCENT[settings?.accentColor] || ACCENT.pink;
  const darkMode = !!settings?.darkMode;
  const streak = liveStreak(settings?.streak, settings?.lastStudyDate, today);

  // 과목별 오늘 합계 top3 (StudyTime 중형용)
  const subjMap = {};
  todaySessions.forEach(s => {
    const sid = sessionSubjectId(s);
    if (!sid) return;
    const sub = subjById[sid];
    if (!subjMap[sid]) subjMap[sid] = { name: sub.name, color: sub.color, sec: 0 };
    subjMap[sid].sec += (s.durationSec || 0);
  });
  const topSubjects = Object.values(subjMap).sort((a, b) => b.sec - a.sec).slice(0, 3);

  // D-Day 목록: 대표(isPrimary) 먼저 → 임박한 미래 순 → 과거(가까운 순). 최대 6개.
  // 아이폰(ahead)에는 넉넉히 적어 둔다 — 앱을 안 연 사이에 시험이 지나면 그다음 시험이 올라온다 (SharedData.swift의 rank)
  const ddSorted = (Array.isArray(ddays) ? ddays : [])
    .filter(d => d && d.date)
    .map(d => ({ label: d.label || '', date: d.date, n: daysUntil(d.date), isPrimary: !!d.isPrimary }))
    .filter(d => d.n !== null)
    .sort((a, b) => {
      if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1; // 대표 최상단
      const au = a.n >= 0, bu = b.n >= 0;
      if (au !== bu) return au ? -1 : 1;                            // 미래 우선
      return au ? a.n - b.n : b.n - a.n;                            // 임박/최근 순
    })
    .slice(0, ahead > 0 ? 12 : 6);
  const dday = ddSorted[0] || null;

  // 이번 주(한국어는 일요일 시작 — utils/week.js) 합계 — 총량/하루평균 + 과목별
  const wkStartStr = getWeekStartStr(0);
  const weekSecBySubj = {};
  let weekTotalSec = 0;
  sessArr.forEach(s => {
    if (!s?.date || s.date < wkStartStr || s.date > today) return;
    weekTotalSec += (s.durationSec || 0);
    const sid = sessionSubjectId(s);
    if (sid) weekSecBySubj[sid] = (weekSecBySubj[sid] || 0) + (s.durationSec || 0);
  });
  const daysElapsed = dayOfWeekIndex(new Date()) + 1;   // 첫날=1 … 마지막 날=7 (이번 주 경과 일수)
  const weekAvgSec = Math.round(weekTotalSec / daysElapsed);

  // 과목 바로 시작: 즐겨찾기 우선, 없으면 앞에서부터 (최대 6개, 2열×3행). 순서 고정(탭 위치 안정).
  const favs = subjArr.filter(s => s?.id && s.isFavorite);
  const launcherSubjects = (favs.length ? favs : subjArr)
    .slice(0, 6)
    .map(s => ({ id: s.id, name: s.name, color: s.color, weekSec: weekSecBySubj[s.id] || 0 }));

  // 오늘 계획 (플래너) — useAppState.getTodaySchedule과 동일 규칙
  // (onlyWeek '이번 주만' 노출 + skipWeeks '이번 주만 삭제/휴무' 제외, order 정렬)
  // d의 계획. doneByPlan은 그날 계획마다 한 공부(초) — 앞날은 비어 있다. planPct -1 = 계획 없음/플래너 미사용
  const plansOn = (d, weekStart, doneByPlan) => {
    if (!weekly || !weekly.enabled) return { plans: [], planPct: -1 };
    const dayKey = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][d.getDay()];
    const inWeek = (b) => isPlanInWeek(b, weekStart, dayKey);
    const rawPlans = ((weekly[dayKey] && weekly[dayKey].plans) || [])
      .filter(p => p && p.id && inWeek(p))
      .sort((a, b) => (a.order || 0) - (b.order || 0));
    // '이번 주만' 고친 계획은 고치기 전에 한 공부도 센다 — 앱과 같은 셈이라야 앱은 「완료」인데 위젯만 덜 했다고 하지 않는다
    const doneOf = (p) => Object.entries(doneByPlan).reduce((sum, [pid, sec]) => (planOwns(p, pid) ? sum + sec : sum), 0);
    const plans = rawPlans.slice(0, 6).map(p => {
      const targetSec = (p.targetMin || 0) * 60;
      const doneSec = doneOf(p);
      return {
        id: p.id, label: p.label || '', color: p.color || '',
        targetMin: p.targetMin || 0, doneSec,
        done: targetSec > 0 && doneSec >= targetSec * 0.8, // 집중탭 계획 카드와 동일 기준
      };
    });
    const totalTargetSec = rawPlans.reduce((s, p) => s + (p.targetMin || 0) * 60, 0);
    const totalDoneSec = rawPlans.reduce((s, p) => s + doneOf(p), 0);
    return { plans, planPct: totalTargetSec > 0 ? Math.min(100, Math.round((totalDoneSec / totalTargetSec) * 100)) : -1 };
  };
  const doneToday = {};
  todaySessions.forEach(s => {
    if (s.planId) doneToday[s.planId] = (doneToday[s.planId] || 0) + (s.durationSec || 0);
  });

  // 오늘 할 일 — 앱 오늘 탭과 동일 판정(isTodayVisible, My Day 규칙).
  // 표시 순서도 앱과 동일: 미완료 먼저(배열 순서 = 수동 정렬), 완료는 뒤로. 최대 8개.
  // 앱을 아직 안 연 날은 일일 리셋이 안 돈 목록이라 미리 해 본 것을 그린다(todosForWidget).
  // 완료 항목은 '완료한 그날'만 표시: 설정을 못 읽어 그 정리를 못 하면 아침 위젯에 어제 체크가 그대로 남는다
  // ★「오늘」은 할 일의 하루다★ — 설정한 시각(기본 새벽 4시) 전이면 전날 (앱 currentTodoDay와 같은 판정).
  // 위의 공부 시간·계획은 자정 기준 today 그대로
  const sObj = settings && typeof settings === 'object' && !Array.isArray(settings) ? settings : null;
  const todoToday = currentTodoDay(sObj);
  const todoHour = todoDayStartHourOf(sObj);
  const savedTodos = (Array.isArray(todosRaw) ? todosRaw : []).filter(t => t && t.id);
  const todosOn = (day, now) => {
    const doneThatDay = (t) => !t.done || (t.completedAt && todoDayOf(t.completedAt, todoHour) === day);
    const list = todosForWidget(savedTodos, sObj, now).filter(t => isTodayVisible(t, day, todoHour) && doneThatDay(t));
    return {
      todos: [...list.filter(t => !t.done), ...list.filter(t => t.done)]
        .slice(0, 8)
        .map(t => ({ id: t.id, text: t.text || '', done: !!t.done, color: t.subjectColor || '' })),
      todoDone: list.filter(t => t.done).length,
      todoTotal: list.length,
    };
  };

  // ★아이폰 위젯은 스스로 다시 셈하지 못한다★ — 앱이 적어 둔 자료로만 그린다. 앱을 안 연 아침이면 어제 자료뿐이라 「오늘 계획」이 비고,
  // 어제 끝낸 매일 할 일이 안 보이고, 며칠을 쉬어도 「13일 연속」이 남았다. 그래서 날이 바뀌면 달라지는 것을 며칠치 미리 적어 둔다
  // (안드로이드 위젯은 그때그때 저장소를 읽는다). 할 일의 하루 다음 날부터 센다 — 새벽 1시라면 그 「다음 날」은 달력의 오늘이다.
  // 낮 12시로 셈한다: 할 일의 하루가 몇 시에 바뀌든 그날이다
  const nextWeek = getWeekStartStr(1);
  const days = ahead > 0 && todoToday !== today ? ahead + 1 : ahead; // 새벽에 적을 때도 내일부터 이레가 있게
  const next = Array.from({ length: days }, (_, i) => {
    const d = new Date(todoToday + 'T12:00:00'); d.setDate(d.getDate() + i + 1);
    const day = dateStr(d);
    const newWeek = day >= nextWeek;
    return {
      day,
      streak: liveStreak(settings?.streak, settings?.lastStudyDate, day),
      weekAvgSec: newWeek ? 0 : Math.round(weekTotalSec / (dayOfWeekIndex(d) + 1)),
      ...plansOn(d, newWeek ? nextWeek : wkStartStr, day === today ? doneToday : {}),
      ...todosOn(day, d.getTime()),
    };
  });

  // 실행 중 타이머 (강제종료 대비 스냅샷 기반 — 앱이 꺼진 헤드리스 갱신에서도 '집중 중' 표시).
  // 앱에서 직접 호출할 땐 updateAllWidgets가 메모리 타이머로 이 값을 덮어쓴다(스냅샷은 5초 스로틀).
  // 이미 끝내 기록한 실행은 빼고 고른다 — 남은 스냅샷이 「집중 중 10분」을 오늘 합계에 한 번 더 얹었다 (재검토 P2-3)
  const runInfo = activeRunningInfo(snapTimersOf(timerSnap).find(t => t && t.type !== 'lap' && t.status === 'running' && !runAlreadyEnded(t, sessArr)));
  const runningSec = runInfo ? runInfo.sec : 0;
  const runningLabel = runInfo ? runInfo.label : '';

  return {
    date: today,          // 스냅샷 계산 기준일 — iOS 위젯이 자정 경과 감지에 사용
    // 앱을 안 열면 iOS 위젯은 이 자료로 계속 그린다 — 새 주와 할 일의 새 하루는 이 셋으로 안다 (SharedData.swift)
    nextWeek,             // 다음 주의 첫날. 이날부터 주간 숫자는 0
    todoDay: todoToday,   // 이 목록의 할 일의 하루
    todoHour,             // 그 하루가 바뀌는 시각(0~6시)
    totalSec, goalSec, goalPct, accent, darkMode, streak,
    subjects: topSubjects,
    weekTotalSec,         // 이번 주(일~오늘) 누적
    weekAvgSec,           // 이번 주 하루 평균(경과일 기준)
    dday,                 // { label, date, n } | null (목록 첫 항목 = 대표/최근접)
    ddays: ddSorted,      // [{ label, date, n, isPrimary }] 정렬·최대 6
    launcherSubjects,     // [{ id, name, color, weekSec }]
    // plans: 오늘 계획 [{ id, label, color, targetMin, doneSec, done }] 최대 6 · planPct: 전체 달성률 0~100, -1이면 계획 없음
    ...plansOn(new Date(), wkStartStr, doneToday),
    // todos: 오늘 할 일 [{ id, text, done, color }] 미완료 먼저, 최대 8 · todoDone·todoTotal: 완료 수와 전체 수(8개 제한과 무관)
    ...todosOn(todoToday, Date.now()),
    ...(ahead > 0 ? { next } : null), // 할 일의 하루 다음 날부터 ahead일 — 날이 바뀌면 달라지는 것만
    runningSec,           // 실행 중 타이머 현재 경과(초), 0이면 없음 — 안드 위젯 '집중 중' 표시용
    runningLabel,         // 실행 중 타이머 라벨
  };
};
