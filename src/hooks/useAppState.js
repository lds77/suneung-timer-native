// src/hooks/useAppState.js
import React, { createContext, useContext, useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { AppState, Vibration, Platform, Alert } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Brightness from 'expo-brightness';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

import useLoungeSeats from './useLoungeSeats';
import useBlockedRoomMembers from './useBlockedRoomMembers';
import { workKey } from '../utils/loungeOverlap';
import { readRoomStatus, subscribeRoomConnection, subscribeRoomLayout } from '../utils/studyRoom';
import { DEFAULT_MIX, migrateSoundSettings } from '../constants/focusMixes';
import { createFocusMixPlayer } from '../utils/focusMixPlayer';
import { saveSettings, loadSettings, saveSubjects, loadSubjects, saveSessions, loadSessions, saveDDays, loadDDays, saveTodos, loadTodos, saveTodoLog, loadTodoLog, saveTodoMissed, loadTodoMissed, saveCountupFavs, loadCountupFavs, saveFavs, loadFavs, saveWeeklySchedule, loadWeeklySchedule, saveTimerSnapshot, loadTimerSnapshot, clearTimerSnapshot, consumeWidgetTodoDirty, saveReviewNotes, loadReviewNotes, getUnreadableKeys, isUnreadable, resetReadState, reloadWidgetTodos, holdTimerSnapshot } from '../utils/storage';
import { getToday, toDateStr, getWeekStartStr, generateId, formatDuration, formatRecordedDuration } from '../utils/format';
import { currentStreak, reportDayKey, streakAfterSession } from '../utils/studyDayCore';
import { isTodayVisible, applyReorder, applyDailyTodoReset, sweepOrphanExamTodos, editTodoInPlace, normalizeSubtasks, toggleTodoSubtask, currentTodoDay, todoDayStartHourOf, DEFAULT_TODO_DAY_START_HOUR, recordTodoLog, mergeTodoMissed } from '../utils/todoUtils';
import { makeNoteFromTodo } from '../utils/reviewNotes';
import { deleteFiles as deleteAttachmentFiles } from '../utils/attachments';
import { shouldNudgeBackup } from '../utils/backupNudge';
import { validateManualEntry, buildManualSession, isManualSession, liveStudySpans, durationEditClash, durationEditMessage, MANUAL_LABEL } from '../utils/manualSession';
import { createNotifAsker, turnsOnNotifSetting, shouldAskNotifPermission, notifDismissedUnanswered } from '../utils/notifAsk';
import { askedHereAsync, markAskedHereAsync, clearAskedHereAsync } from '../utils/notifAskMarker';
import { updateAllWidgets } from '../widgets/updateStudyWidget';
import { pomoPhaseTargetSec } from '../utils/pomo';
import { initLiveActivity, syncLiveActivity, setLiveActivityAway } from '../utils/liveActivity';
import { syncOngoingNotif } from '../utils/ongoingNotif';
import { pinScreen, unpinScreen, isScreenPinned, scheduleLockAlarm, cancelLockAlarm, scheduleWidgetRefresh, cancelWidgetRefresh, isScreenOff, awayMsSinceScreenOn, screenWentOffAround, screenStateSupported, armAwayWatch, disarmAwayWatch, isInCall, msSinceCall } from '../utils/screenPin';
import { isRealAwayAfterScreenOn, awayMinMs, IOS_AWAY_NOTIF_DELAY_SEC, ANDROID_AWAY_NOTIF_DELAY_SEC, AWAY_NOW_ID, AWAY_NOTIF_IDS, wasIdleBeforeBackground, awayMsAfterCall, awayMsAfterBreak, iosAwayBeforeLockMs } from '../utils/focusAway';
import { setShield, shieldSupported, setLockWatch, consumeScreenLock, lockDetectSupported, callDetectSupported, isInCallIOS, msSinceCallIOS, consumeCallHeldIOS } from '../utils/focusShield';
import { createSaveQueue } from '../utils/saveQueue';
import { inStudyBreak, isStudying, recordStartedAt, realRemainingSec, wallElapsedSec, pomoFlipCore, seqFlipCore, buildPhaseNotifSpecs, calcTimerResult, buildSessionRecord, COUNTUP_MAX_SEC, restoreTimerCore, settleElapsed, pauseCarrySec, pauseForUltra, runningAt, preciseElapsedSec, reachedPhaseTarget, phaseEndAtMs, spanEndFields, studyEndAt, freshHeldSets, staleHeldStop, breakEndAt, breakEndsAtMs, shouldHoldPomoSet, heldSetsReady, restartsFresh, freshStartPatch, runAlreadyEnded, snapshotShape } from '../utils/timerCore';
import { syncPresence as syncStudyRoomPresence, forcePresenceResync, heartbeatPresence, subscribeRoomStatus as subscribeStudyRoomStatus, subscribeFocusSession as subscribeStudyFocusSession, subscribeMyCheers as subscribeStudyMyCheers, reconcileMembership as reconcileStudyRoomMembership, getMyUid as getMyStudyRoomUid, getCachedRoomId as getCachedStudyRoomId, saveMyEnded as saveStudyEnded, loadMyEnded as loadStudyEnded } from '../utils/studyRoom';
import { buildPresence as buildStudyPresence, todayStudySec as studyRoomTodaySec, trackPresence as trackStudyPresence, EMPTY_PRESENCE_TRACK as EMPTY_STUDY_PRESENCE_TRACK, focusSessionView as studyFocusSessionView, cheerView as studyCheerView, isLoungeCode as isStudyLoungeCode } from '../utils/studyRoomCore';
import { getRandomMessage } from '../constants/characters';
import { spanMinutes } from '../screens/planner/helpers';
import { enqueueResult, nextPendingResult, resultSessionId, updatePendingResult, sequenceResultData } from '../utils/pendingResults';

// 이탈 인정 최소 시간 — 플랫폼의 첫 알림 시각에서 파생된다(focusAway.awayMinMs 주석 참조).
// 안드 15초 / iOS 30초. ★숫자를 여기에 다시 박지 말 것★ — 예전에 그렇게 해서
// 경로마다 기준이 갈렸고(2026-07-30), iOS는 알림과 판정의 순서가 뒤집혀 있었다(2026-08-01)
const AWAY_MIN_MS = awayMinMs(Platform.OS);

// 아이폰은 집중 사운드가 나는 동안에는 화면을 꺼도 앱이 멈추지 않는다(백그라운드 오디오, 1.0.47~).
// 타이머·이탈 판정은 「배경에서는 JS가 돌지 않는다」는 전제로 짜여 있다(돌아올 때 벽시계로 따라잡는다).
// 그래서 주기 작업은 전처럼 쉰다 — 안 쉬면 울트라집중에서 나가 있던 시간이 공부로 남고, 끝 알림·진동이 겹친다
const iosInBackground = () => Platform.OS === 'ios' && AppState.currentState === 'background';

const UNREAD_START_MSG = '공부 기록을 읽지 못했어요. 앱을 다시 실행한 뒤 시작해 주세요';

// 저장된 것을 읽지 못했을 때 — 덮어쓰지 않으려고 그 항목의 저장을 막았다는 것을 알린다.
// 알리지 않으면 「기록이 사라졌다」고 여기고 다시 쌓다가, 그 내용이 저장되지 않는다
const warnUnreadable = () => {
  if (!getUnreadableKeys().length) return;
  Alert.alert(
    '저장된 내용을 불러오지 못했어요',
    '저장돼 있던 내용은 지워지지 않았어요. 덮어쓰지 않으려고 지금은 저장하지 않으니, 앱을 완전히 닫았다가 다시 열어 주세요.',
  );
};

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const type = notification.request.content.data?.type;
    if (type === 'weeklyReport' || type === 'monthlyReport') {
      return { shouldShowAlert: false, shouldPlaySound: false, shouldSetBadge: false };
    }
    return { shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: false };
  },
});

// Android 8+ 필수: Notification Channel 설정 (없으면 백그라운드 알림이 조용히 실패)
// 채널은 한번 만들면 수정 불가 → 삭제 후 재생성
if (Platform.OS === 'android') {
  Notifications.deleteNotificationChannelAsync('timer-complete').catch(() => {});
  Notifications.setNotificationChannelAsync('timer-complete', {
    name: '타이머 알림',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 500, 200, 500],
    sound: 'default',
    enableVibrate: true,
    showBadge: true,
  });
  Notifications.setNotificationChannelAsync('report', {
    name: '주간·월간 리포트',
    importance: Notifications.AndroidImportance.DEFAULT,
    sound: 'default',
    enableVibrate: true,
  });
  // 이탈 중 상태 알림용 무음 채널 (즉시 알림 fireNotif와 사운드 중복 방지)
  Notifications.setNotificationChannelAsync('focus-status', {
    name: '집중 상태',
    importance: Notifications.AndroidImportance.LOW,
    enableVibrate: false,
  });
}

// 앱 시작 시 이전 세션의 잔여 예약 알람 제거 플래그 (강제종료/재부팅 후 유령 알람 방지).
// 모듈 스코프에서 바로 실행하면 위젯 헤드리스 실행(번들 로드)에서도 돌아
// 실행 중 타이머의 예약 알람을 지워버리므로, 첫 마운트의 로드 effect에서 1회만 실행한다
// (JS 컨텍스트당 1회 — 액티비티 재생성 리마운트에서는 재실행하지 않음).
let staleNotifCleanupDone = false;

// 완료 결과(자기평가) 모달을 띄우는 최소 공부시간.
// 세션 기록 기준(불변식 7)과 일부러 다르다 — 계획·할일 연결 세션은 30초부터 기록해서
// 짧은 할일도 누적 시간에 반영되지만, 1분 공부에 밀도 점수·자기평가 모달까지 뜨면
// 사용자가 의아해한다(2026-07-25 사용자 판단). 기록은 조용히 남기고 모달만 5분부터.
const RESULT_MODAL_MIN_SEC = 300;
// 기록 쓰기가 실패했을 때 같은 목록으로 다시 해 보는 간격 (점검 3-3)
const SESSION_SAVE_RETRY_MS = [2000, 5000, 15000];

const DEFAULT_SETTINGS = {
  mainCharacter: 'toru', dailyGoalMin: 360, pomodoroWorkMin: 25, pomodoroBreakMin: 5,
  focusMixId: DEFAULT_MIX.id, soundVolume: 70, darkMode: false, notifEnabled: true,
  timerOngoingNotif: true, // 안드: 타이머 실행 중 상단바/잠금화면 상시 알림 (iOS Live Activity 대응물)
  appBlockEnabled: false, // iOS 울트라모드 앱 차단 (Screen Time) — 설정탭에서 켬
  // 'normal' | 'focus' | 'exam' (🔥모드 공부 모드) — 타이머 시작 팝업의 기본 선택값이자 마지막 선택.
  // 기본을 'focus'로 두는 이유: 온보딩에 선택 단계가 없어 기본값에 머무르는 사용자가 대부분인데,
  // 'normal'이면 집중모드를 한 번도 안 해보게 된다 (2026-07-29 변경, modeAskIntro로 1회 이관)
  ultraFocusLevel: 'focus',
  focusDimBrightness: true, // 집중 모드 잠금 화면에서 기본으로 밝기를 낮춘다.
  modeAskIntro: true,   // 위 1회 이관을 이미 마쳤다는 표시 (신규 설치는 처음부터 true — 재이관 방지)
  // 시작 팝업을 건너뛰고 위 ultraFocusLevel로 바로 시작한다 (팝업의 '다음부터 묻지 않기').
  // ★기본은 false — 매번 고르는 게 기본 동작이다★ 켜면 팝업이 아예 안 뜨므로,
  // 끄는 길은 설정탭 '공부 모드' 섹션의 토글 하나뿐이다(첫 자동 시작 때 토스트로 안내)
  modeAutoStart: false,
  guideAutoStart: false, // 자동 시작이 처음 걸릴 때 1회 안내 토스트
  guideUltraPick: false, // 울트라모드를 처음 고를 때 1회 확인 안내
  ultraStreak: 0, ultraStreakBest: 0, ultraStreakDate: '', // 울트라모드 연속 기록
  challengeText: '', // 커스텀 챌린지 문구 (빈 값이면 기본 문구 사용)
  streak: 0, lastStudyDate: '', onboardingDone: false,
  schoolLevel: 'high', elemGrade: 'upper', accentColor: 'pink', fontScale: 'medium', fontFamily: 'default', stylePreset: 'minimal',
  // 가이드 플래그 (한 번 보면 다시 안 뜸)
  guideMode: false,     // 🔥/📖 모드 선택 설명
  guideDensity: false,  // 집중밀도 설명
  guideHeatmap: false,  // 잔디 설명
  guideLock: false,     // 잠금 화면 설명
  widgetGuideSeen: false, // 홈 화면 위젯 1회성 안내 표시 여부 (Android)
  iosWidgetGuideSeen: false, // 홈 화면 위젯 1회성 안내 표시 여부 (iOS) — 기존 사용자도 1회 노출되도록 별도 플래그
  exactAlarmGuideShown: false, // Android 12+ 정확한 알람 권한 안내 표시 여부
  giveUpCount: 0, giveUpDate: '', // 오늘 그만하기 횟수 추적
  lastTodoResetDate: '', // 할일 자동 초기화 날짜 추적 (할 일의 하루 — currentTodoDay)
  // 할 일의 하루가 바뀌는 시각 0~6시 (2026-12-02 Play 리뷰: 새벽까지 공부하면 전날 할 일을 체크 못 했다).
  // 이 시각 전에 체크한 할 일은 전날 한 일이다. ★할 일만★ — 공부 기록·통계는 자정 기준 그대로. 설정 탭 '할 일'
  todoDayStartHour: DEFAULT_TODO_DAY_START_HOUR,
  // 집중탭 '반복 할 일 템플릿' 목록 접기 (사용자 요청 2026-08-10 — 개수가 늘면 메인이 어수선하다).
  // ★설정에 두는 이유★: 계획 카드 접기(planCardCollapsed)처럼 로컬 state로 두면 앱을 껐다 켤
  // 때마다 다시 펼쳐진다. 접어둔 사람은 계속 접혀 있길 원하므로 기기에 남긴다. 기본은 펼침(기존 동작)
  todoTemplatesCollapsed: false,
  // 집중탭 '열공라운지 · 같이 앉기' 카드 숨기기 (2026-12-12 App Store 리뷰: 「열공라운지 숨기는 기능… 가끔 떠서 불편해요」).
  // 카드의 X로 켜고, 설정탭 '공부 모드'의 토글로 되돌린다. 방에 앉아 있을 때의 좌석 표시(LoungeSeats)는 상관없다
  loungeEntryHidden: false,
  // 공부 리마인더
  dailyReminderEnabled: false, // 매일 공부 리마인더 (기본 OFF — 공부 안 했을 때 잔소리성, 필요시 켜기)
  dailyReminderHour: 20,       // 리마인더 시각 (시)
  dailyReminderMin: 0,         // 리마인더 시각 (분)
  streakReminderEnabled: false, // 연속 끊김 위기 알림 (기본 OFF)
  plannerNotifEnabled: false,  // 플래너 알림 — 고정일정 종료/공부 시작 알림 (기본 OFF)
  weeklyReportEnabled: true,   // 주간 공부 리포트 (매주 토요일 밤 23시 = 일~토 주의 마지막 날, 0분 주는 자동 스킵)
  monthlyReportEnabled: true,  // 월간 공부 리포트 (매월 마지막 날 밤, 0분 달은 자동 스킵)
  nickname: '',  // 사용자 닉네임
  motto: '',     // 오늘의 한마디
  headerBgPreset: 0, // 집중탭 헤더 배경 프리셋 인덱스
  // 해야할일 목록 구성 — '오늘'(매일 초기화·반복 생성처)과 '시험대비'(D-Day 연동)는 동작 고정이라 라벨만 변경 가능,
  // 커스텀 목록은 자유 추가/이름변경/삭제 (항목은 매일 초기화 없이 유지). 기존 '이번주'는 id 'week' 커스텀 목록으로 승계
  todoLists: [{ id: 'week', name: '이번주' }],
  todoLabelToday: '오늘',
  todoLabelExam: 'D-Day',
};

const DEFAULT_COUNTUP_FAVS = [
  { id: 'cf_kor', label: '국어', icon: '📘', color: '#E8575A' },
  { id: 'cf_math', label: '수학', icon: '📐', color: '#4A90D9' },
  { id: 'cf_eng', label: '영어', icon: '📗', color: '#5CB85C' },
  { id: 'cf_exp', label: '탐구', icon: '🔬', color: '#F5A623' },
  { id: 'cf_free', label: '자유', icon: '✨', color: '#9B6FC3' },
];

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [loading, setLoading] = useState(true);
  // 백업 복원 중 — 자동 저장만 멈추는 플래그. ★loading을 재사용하지 말 것★
  // App.js가 app.loading일 때 화면 전체를 '로딩 중...'으로 갈아끼우므로(app.loading 분기),
  // 복원에 그걸 쓰면 네비게이션이 통째로 언마운트돼 보고 있던 탭이 초기화된다.
  // (같은 이유로 폰트 로딩도 MainApp을 언마운트하지 않고 오버레이만 씌운다 — App.js 주석)
  const [restoring, setRestoring] = useState(false);
  const restoringRef = useRef(false);
  restoringRef.current = restoring;
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [subjects, setSubjects] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [ddays, setDDays] = useState([]);
  const [todos, setTodos] = useState([]);
  const [todoLog, setTodoLog] = useState([]); // 완료 이력 (통계용 — 리셋 삭제와 무관하게 보존)
  // 못 한 일 — 하루가 넘어갈 때 그날 체크하지 못한 할 일 (통계 탭 날짜 상세). ★todos보다 뒤에 선언★:
  // 자정 넘김 리셋이 setTodos 계산 결과를 이 상태의 갱신으로 넘긴다(같은 렌더에서 훅은 선언 순서대로 갱신된다)
  const [todoMissed, setTodoMissed] = useState([]);
  const [reviewNotes, setReviewNotes] = useState([]); // 오답노트 (영구 학습 노트 — 일일 리셋과 독립)
  // 즐겨찾기 설정 (FocusScreen에서 사용)
  const [favs, setFavs] = useState([]);
  const [countupFavs, setCountupFavs] = useState(DEFAULT_COUNTUP_FAVS);

  // ═══ 주간 플래너 ═══
  const [weeklySchedule, setWeeklySchedule] = useState(null);

  // ═══ 타이머 ═══
  const [timers, setTimers] = useState([]);
  const timersRef = useRef([]); timersRef.current = timers;
  const blockedRoomMembers = useBlockedRoomMembers();
  const lounge = useLoungeSeats(timersRef, blockedRoomMembers.uids);
  // ★늦은 확인은 이미 저장한 시간을 보존하되, 수정된 공부 시간 상한은 옛 기록에도 적용한다.
  lounge.lateRef.current = (sessionId, sec) => setSessions(prev => prev.map(s => {
    if (s.id !== sessionId) return s;
    const cap = Number.isFinite(s.durationSec) ? s.durationSec : sec;
    const together = Math.min(cap, Math.max(s.loungeTogetherSec || 0, sec));
    return together === (s.loungeTogetherSec || 0) ? s : { ...s, loungeTogetherSec: together };
  }));

  // 완료 결과 모달 데이터 (null이면 모달 숨김)
  // { timerId, label, totalSec, result, seqSummary? }
  const completedResultRef = useRef(null);
  // 경과 초 변경은 평가 대상 선정에 영향을 주지 않는다.
  const reviewTimerSignature = JSON.stringify(timers.map(t => ({
    id: t.id, startedAt: t.startedAt, status: t.status, pendingResult: t.pendingResult,
  })));
  const completedResultData = useMemo(() => loading ? null
    : nextPendingResult(sessions, JSON.parse(reviewTimerSignature), resultSessionId(completedResultRef.current)),
  [sessions, reviewTimerSignature, loading]);
  useLayoutEffect(() => { completedResultRef.current = completedResultData; }, [completedResultData]);
  // 객체 전달은 추가, null/함수 전달은 현재 표시 중인 한 건만 처리한다.
  const setCompletedResultData = useCallback(update => {
    if (update && typeof update !== 'function') {
      setSessions(prev => enqueueResult(prev, update));
    } else {
      const id = resultSessionId(completedResultRef.current);
      if (id) {
        setSessions(prev => updatePendingResult(prev, id, update));
        setTimers(prev => updatePendingResult(prev, id, update));
      }
    }
  }, []);

  // 전역 집중모드 선택 대기 콜백
  const [pendingModeAction, setPendingModeAction] = useState(null);
  const [showExactAlarmModal, setShowExactAlarmModal] = useState(false);
  const [pendingReportTab, setPendingReportTab] = useState(null);
  // 스터디룸 초대 딥링크(yeolgong://join?code=)로 받은 코드 — StatsScreen이 모달을 열고
  // StudyRoomScreen이 소비(입장 제안)한 뒤 클리어. 클립보드 감지와 같은 joinByCode 경로 사용
  const [pendingStudyRoomCode, setPendingStudyRoomCode] = useState(null);
  // '우리 방 N명 집중 중' — 나 말고 방에서 지금 공부 중인 인원 (집중 화면/잠금 오버레이 표시용)
  const [roomSeatsSnapshot, setRoomSeatsSnapshot] = useState(null);
  // 집중탭 pill 등에서 '스터디룸 바로 열기' 요청 (타임스탬프 — StatsScreen이 감지해 모달 오픈)
  const [openStudyRoomAt, setOpenStudyRoomAt] = useState(0);
  // 방에서 '다같이 집중' 세션이 진행 중인지 (방 화면 밖에서도 인지 — pill 문구 확장)
  const [roomFocusActive, setRoomFocusActive] = useState(false);
  const lastFsToastRef = useRef(0);  // 이미 알린 세션의 startedAt (중복 토스트 방지)
  const lastCheerAtRef = useRef(0);  // 마지막으로 알린 응원 시각
  const cheerReadyRef = useRef(false); // 기준값 확보 여부 (첫 스냅샷 침묵용 — 응원 0건 방과 구분)

  // 100ms 틱 (anyChanged 최적화로 실제 렌더는 ~1000ms마다만 발생, 단 1초 경계 감지가 100ms 이내로 정확해져 연속 이중 렌더 방지)
  // 실행 중 타이머가 있을 때만 인터벌 가동 — 없을 때도 10Hz로 JS를 깨우면 대기 배터리를 소모한다
  // ※**백그라운드에서는 이 인터벌이 아예 안 돈다** (RN 안드로이드는 액티비티 onPause에서 JS
  //   타이머를 멈춘다 — `JavaTimerManager.onHostPause`). 그래서 경과 시간은 틱 누적이 아니라
  //   벽시계로 재고(불변식 1), 배경에서 시간이 걸린 판단이 필요하면 네이티브로만 가능하다
  //   (focusAway.js 하단 주석 참조 — JS 폴링으로 시도했다가 실패한 기록)
  const hasRunningTimer = timers.some(t => t.status === 'running');
  useEffect(() => {
    if (!hasRunningTimer) return undefined;
    const id = setInterval(() => {
      // 화면 잠금 뒤 첫 틱이 active보다 앞서면 아직 이탈 시작을 모른다. 먼저 완료해 버리지 않는다.
      if (iosInBackground() || bgTime.current != null) return;
      const tickNow = Date.now();
      // 일반 타이머 틱
      setTimers(prev => {
        if (!prev.some(t => t.status === 'running')) return prev;
        let anyChanged = false;
        const mapped = prev.map(t => {
          if (t.status !== 'running') return t;
          // resumedAt 없는 running 타이머 방어 (엣지케이스 → 즉시 기준점 설정)
          if (!t.resumedAt) {
            return { ...t, resumedAt: Date.now(), elapsedSecAtResume: t.elapsedSec };
          }
          // 누적(소수 포함)과 이번 구간을 더한 뒤 한 번만 내린다 (점검 1-6, timerCore.wallElapsedSec)
          const newElapsed = wallElapsedSec(t, tickNow);
          // elapsedSec 변화 없으면 스킵 (불필요한 리렌더 방지) — 단 목표에 닿아 있으면 완료·전환까지 간다
          if (newElapsed === t.elapsedSec && !reachedPhaseTarget(t, tickNow)) return t;
          anyChanged = true;
          const next = { ...t, elapsedSec: newElapsed };
          // 랩 스톱워치: 상한(5시간)까지만 — 세션은 원래 기록하지 않으므로 조용히 종료
          if (t.type === 'lap') {
            if (next.elapsedSec >= COUNTUP_MAX_SEC) {
              const capped = { ...next, elapsedSec: COUNTUP_MAX_SEC };
              return { ...capped, status: 'completed', result: calcResult(capped, COUNTUP_MAX_SEC) };
            }
            return next;
          }
          if (t.type === 'countdown' && next.elapsedSec >= t.totalSec) {
            // overshoot > 2초: bg 복귀 직후 stale 상태 → OS 예약 알림이 이미 발송됨 → skipNotif (sequence와 동일 가드)
            // 결과는 목표에서 자른다 — 기록(목표 상한)과 결과 창의 시간이 갈리지 않게 (아스트라 P2-4)
            const done = { ...next, elapsedSec: t.totalSec };
            const sessId = fireComplete(done, next.elapsedSec - t.totalSec > 2);
            return { ...done, status: 'completed', result: calcResult(done, t.totalSec), ...(sessId ? { memoSessionId: sessId } : {}) };
          }
          if (t.type === 'pomodoro') {
            const target = pomoPhaseTargetSec(t); // 긴 휴식(4세트마다)은 15분
            // overshoot > 2초: bg 복귀/복원 직후 stale 상태 → OS 예약 알림이 이미 발송됨 → 진동 스킵 (countdown/sequence와 동일 가드)
            if (next.elapsedSec >= target) return pomoFlip(next, next.elapsedSec - target > 2);
          }
          if (t.type === 'sequence') {
            const target = t.seqPhase === 'work' ? t.totalSec : t.seqBreakSec;
            // overshoot > 2초: bg 복귀 직후 stale 상태 (ticker 100ms 기준 정상은 ≤1초) → OS가 이미 알림 발송 → skipNotif
            if (next.elapsedSec >= target) return seqFlip(next, next.elapsedSec - target > 2);
          }
          if (t.type === 'free' && next.elapsedSec >= COUNTUP_MAX_SEC) {
            // 카운트업 상한(5시간) 도달 → 카운트다운 완료와 동일하게 자동 종료 + 세션 기록.
            // overshoot > 2초: bg 복귀 직후 stale 상태 → OS 예약 상한 알림이 이미 발송됨 → skipNotif
            const capped = { ...next, elapsedSec: COUNTUP_MAX_SEC };
            const sessId = fireComplete(capped, next.elapsedSec - COUNTUP_MAX_SEC > 2);
            return { ...capped, status: 'completed', result: calcResult(capped, COUNTUP_MAX_SEC), ...(sessId ? { memoSessionId: sessId } : {}) };
          }
          return next;
        });
        return anyChanged ? mapped : prev;
      });
    }, 100);
    return () => clearInterval(id);
  }, [hasRunningTimer]);

  // seqFlip 페이즈 전환 후 실제 resumedAt 기준으로 남은 알림 재예약
  useEffect(() => {
    if (seqRescheduleQueue.current.length === 0) return;
    // 큐에 담긴 것은 전환 순간의 모습이다. 배경에서 돌아와 여러 구간을 한꺼번에 넘기면 그 휴식은 이미 끝나 있어
    // 예약이 하나도 안 만들어진 채 기존 예약만 지워졌다 — 어느 타이머인지만 보고 지금 모습으로 예약한다
    const ids = new Set(seqRescheduleQueue.current.splice(0).map(t => t.id));
    timers.filter(t => ids.has(t.id) && t.status === 'running').forEach(t => scheduleAllPhaseNotifs(t));
  }, [timers]);

  // 연속모드 시작 (단일 sequence 타이머 생성)
  const startSequence = useCallback(({ items, breakSec = 600, seqName = '', seqIcon = 'clipboard-outline', seqColor = '#6C5CE7' }) => {
    if (!items.length) return;
    // 기록을 못 읽은 실행에서는 시작하지 않는다 — 공부한 것을 저장할 수 없다
    if (isUnreadable('SESSIONS')) { showToastCustom(UNREAD_START_MSG, 'paengi'); return false; }
    // 단일 타이머 제약
    const hasActive = timersRef.current.some(t => t.type !== 'lap' && (t.status === 'running' || t.status === 'paused'));
    if (hasActive) { showToastCustom('실행 중인 타이머가 있어요!', 'paengi'); return false; }
    const startAction = () => {
      const firstItem = items[0];
      const timerId = generateId('tmr_');
      const seqStartedAt = Date.now();
      const timer = {
        id: timerId, type: 'sequence', label: firstItem.label,
        subjectId: firstItem.subjectId || null, color: firstItem.color, totalSec: firstItem.totalSec,
        elapsedSec: 0, status: 'running', pauseCount: 0, createdAt: seqStartedAt, startedAt: seqStartedAt,
        result: null, laps: [], resumedAt: seqStartedAt, elapsedSecAtResume: 0,
        seqItems: items, seqIndex: 0, seqTotal: items.length,
        seqBreakSec: breakSec, seqPhase: 'work',
        seqName, seqIcon, seqColor, seqSessionIds: [],
      };
      setTimers(prev => [...prev, timer]);
      scheduleAllPhaseNotifs(timer);
      showToast('start');
    };
    // 모드 미선택이면 3지 선택 팝업 (requestModeSelect와 같은 규칙 — 세션당 1회)
    // 알림 권한을 아직 안 물었으면 그보다 먼저 묻는다 (askNotifThen, 2026-12-15)
    // 묻는 중이라 버려졌으면 false — 부르는 쪽(수능 시뮬레이션)이 「시작됐다」고 보고 화면을 넘기지 않게
    return askNotifThen(() => {
      if (!focusModeRef.current) setPendingModeAction(() => startAction);
      else startAction();
    });
  }, []);

  // 연속모드 중도 종료 — 완주(seqFlip)·stopTimer와 같은 대접을 한다.
  // 예전엔 세션만 기록하고 결과 모달을 안 띄워, 5분 넘게 공부해도 자기평가를 못 해
  // 밀도 보너스(최대 +3)를 놓쳤다 (계획 타이머 80% 게이트를 없앤 2026-08-01과 같은 문제)
  const cancelSequence = useCallback(() => {
    // 모달이 안 뜨는 종료(5분 미만·휴식 중)에 아무 피드백이 없던 문제 — stopTimer와 같은 처리
    const timer = timersRef.current.find(t => t.type === 'sequence' && t.status !== 'completed');
    const now = Date.now();
    lounge.endWork(timer);
    stopFeedbackToast(timer, now);
    setTimers(prev => prev.map(t0 => {
      if (t0.type !== 'sequence' || t0.status === 'completed') return t0;
      const t = settleElapsed(t0, now); // 안내와 같은 시각까지 경과를 확정 (점검 1-6)
      cancelTimerNotif(t.id);
      const result = calcResult(t, t.elapsedSec, { seqPartial: true });
      // 휴식 페이즈 중 종료는 기록하지 않는다 (불변식 5 — 직전 work는 seqFlip이 이미 기록)
      // ★사용자가 넣은 「쉬는시간」 항목(isBreak)도 휴식이다 — 페이즈는 work라 6분째 종료가 6분 공부로 기록됐다
      //   (2026-12-02 아스트라 검증). 완주 경로(seqFlip)는 이미 isBreak를 본다
      if (!inStudyBreak(t) && t.elapsedSec >= 300) {
        const mode = focusModeRef.current || 'screen_off';
        const ufState = ultraRef.current;
        const sessId = recordSessionInternal({ subjectId: t.subjectId, label: t.label, startedAt: t.startedAt, durationSec: t.elapsedSec, mode: 'countdown', pauseCount: t.pauseCount, focusMode: mode, exitCount: mode === 'screen_on' ? (ufState.exitCount || 0) : 0, timerType: 'countdown', completionRatio: Math.min(1, t.elapsedSec / Math.max(1, t.totalSec)), dedupeKey: `complete|${t.id}|${t.startedAt}`, ...spanEndFields(studyEndAt(t, now)) });
        // 기록 기준 300초 = RESULT_MODAL_MIN_SEC이라 추가 게이트 불필요.
        // 완주 모달과 달리 대상은 방금 끝낸 항목 하나 — isSeq:false여야 문구가 맞고 시간 수정도 열린다
        setCompletedResultData({ timerId: t.id, result, isSeq: false, sessionId: sessId });
        return { ...t, status: 'completed', result, memoSessionId: sessId };
      }
      return { ...t, status: 'completed', result };
    }));
  }, []);

  // ═══ 집중 모드 (🔥 폰 내려놓고 집중모드 / 📖 일반모드) ═══
  // 'screen_on' = 🔥모드: 잠금 오버레이 + 이탈감지 + 다크 + 최소밝기
  //   (이름은 남아 있지만 2026-07-29부터 화면을 계속 켜 두지 않는다 — 시스템 화면 꺼짐에 맡김)
  // 'screen_off' = 📖모드: 조용히 타이머만
  // null = 모드 미선택 (타이머 안 돌아가는 상태)
  const [focusMode, setFocusMode] = useState(null);
  const focusModeRef = useRef(null);
  focusModeRef.current = focusMode;

  // 🔥모드 원래 밝기 저장 (복원용) — 다크모드는 FocusScreen screenLocked로 처리
  const originalBrightness = useRef(null);
  const brightnessRequest = useRef(0);
  // FocusScreen 잠금화면 상태 — Context에서 관리해 MainApp 리마운트 시에도 유지 (iOS Modal 투명 버그 방지)
  const [screenLocked, setScreenLockedState] = useState(false);
  const screenLockedRef = useRef(false);

  // ── 🔥모드 화면 꺼짐은 시스템에 맡긴다 (2026-07-29) ──────────────────────
  // 예전에는 🔥모드가 keep-awake로 화면을 계속 켜 뒀지만, 잠금화면을 덮어놓고 공부하는 동안
  // 화면이 안 꺼져 배터리 부담이 컸다(사용자 요청). 이제 keep-awake를 잡지 않고 무동작 감지·
  // 터치 리셋을 전부 OS에 맡긴다 — 시스템의 화면 시간 초과가 그대로 적용된다.
  // 화면이 꺼져 백그라운드로 내려가도 이탈이 아니다 (2026-07-28 규칙, focusAway.js 참조).
  // 단, 안드 구빌드(네이티브 screenState 없음)는 그 규칙이 없어 화면 끄기가 아직 이탈로 잡히므로
  // 예전처럼 화면을 계속 켜 둔다 — 안 그러면 화면이 꺼질 때마다 스스로 이탈을 만들어낸다.
  const keepScreenAwake = () => Platform.OS === 'android' && !screenStateSupported();
  const keepAwakeOn = useRef(false);
  const setKeepAwake = async (on) => {
    if (keepAwakeOn.current === on) return;
    keepAwakeOn.current = on;
    try {
      if (on) await activateKeepAwakeAsync('focus');
      else deactivateKeepAwake('focus');
    } catch {}
  };

  // 마지막으로 화면을 만진 시각 — iOS에서 '화면이 꺼진 것'과 '사람이 나간 것'을 가르는 유일한 단서
  // (App.js 루트/잠금 오버레이의 터치 capture가 갱신)
  const lastTouchAt = useRef(0);
  const noteUserTouch = useCallback(() => { lastTouchAt.current = Date.now(); }, []);

  const setScreenLocked = useCallback((locked) => {
    screenLockedRef.current = locked;
    setScreenLockedState(locked);
    // 시험 강도(안드): 수동으로 화면 고정을 푼 뒤 잠금화면을 다시 켜면 재고정
    if (locked && Platform.OS === 'android'
        && (settingsRef.current.ultraFocusLevel || 'normal') === 'exam'
        && focusModeRef.current === 'screen_on' && !isScreenPinned()) {
      pinScreen();
    }
  }, []);
  const notifyScreenLocked = setScreenLocked; // 하위 호환 유지

  // 울트라 포커스 상태 (🔥모드 전용)
  const [ultraFocus, setUltraFocus] = useState({
    isAway: false, awayAt: null, exitCount: 0,
    totalAwayMs: 0, showWarning: false, showChallenge: false,
    challengeAwayMs: 0, gaveUp: false, pauseAllowed: false,
  });
  const ultraRef = useRef(ultraFocus);
  ultraRef.current = ultraFocus;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const notifIdMap = useRef(new Map()); // timerId → 예약 알림 identifier
  const phaseNotifMap = useRef(new Map()); // timerId → [id1, id2, ...] 페이즈 전환 알림
  const phaseNotifRunId = useRef(new Map()); // timerId → 마지막 scheduleAllPhaseNotifs runId (race condition 방지)
  const seqRescheduleQueue = useRef([]); // seqFlip 페이즈 전환 후 알림 재예약 큐
  const bgTime = useRef(null);
  // 안드: 직전 백그라운드 전환이 '화면 끄기' 때문이었는가 (이탈로 치지 않고, 복귀 시 화면 켠 시점부터만 이탈 계산)
  // iOS도 화면 잠금이 감지되면 같은 플래그를 세운다 (판별이 약 10초 늦게 나올 뿐 처리는 동일)
  const screenOffBg = useRef(false);
  // iOS: 이탈 판정을 복귀 시점으로 미뤘음 (백그라운드에선 잠금/앱전환 구분이 안 됨)
  const iosDeferAway = useRef(false);
  // 배경 진입 당시 휴식의 종료 시각은 이탈 알림 예약용이다. 복귀 판정은 실제 이탈 시각의 페이즈를 본다.
  const breakEndsAtBg = useRef(null);
  const plannerNotifIds = useRef([]); // 플래너 리마인더 알림 id 목록
  // 공부 리마인더/리포트 알림은 고정 identifier('reminder-*'/'report-*')로 예약·취소 — id 보관 불필요

  // ref: 최신 weeklySchedule / sessions (schedulePlannerReminders에서 사용)
  const weeklyScheduleRef = useRef(null);
  const sessionsRef = useRef([]);
  weeklyScheduleRef.current = weeklySchedule;
  sessionsRef.current = sessions;
  // 기록 쓰기와 타이머 스냅샷 쓰기를 한 줄로 (utils/saveQueue — 점검 3-3·재검토 P1-1·P2-1)
  const saveQueueRef = useRef(null);
  if (!saveQueueRef.current) saveQueueRef.current = createSaveQueue({ saveSessions, saveTimerSnapshot, clearTimerSnapshot });
  const saveQueue = saveQueueRef.current;
  // 직접 입력이 과목 이름을 레코드에 남길 때 최신 목록을 보려고 (addManualSession)
  const subjectsRef = useRef([]);
  subjectsRef.current = subjects;

  const applyFocusBrightness = useCallback(async () => {
    if (settingsRef.current.focusDimBrightness === false) return;
    const request = ++brightnessRequest.current;
    if (originalBrightness.current === null) {
      // 이미 어두운 값(≤0.06)을 원본으로 캡처하면 복원해도 계속 어두움 → 0.4 폴백
      let brightness = 0.4;
      try {
        const b = await Brightness.getBrightnessAsync();
        if (b > 0.06) brightness = b;
      } catch {}
      // 캡처 중 잠금을 풀거나 설정을 끄면 늦게 도착한 값으로 다시 어둡게 하지 않는다.
      if (request !== brightnessRequest.current || settingsRef.current.focusDimBrightness === false) return;
      originalBrightness.current = brightness;
    }
    try { await Brightness.setBrightnessAsync(0.05); } catch {}
  }, []);

  const restoreBrightness = useCallback(async () => {
    const request = ++brightnessRequest.current;
    const brightness = originalBrightness.current;
    originalBrightness.current = null;
    // 안드에서는 앱 창의 오버라이드를 걷어 자동 밝기에 제어권을 돌려준다.
    if (Platform.OS === 'android' && (brightness !== null || settingsRef.current.focusDimBrightness !== false)) {
      try { await Brightness.restoreSystemBrightnessAsync(); return; } catch {}
    }
    if (brightness !== null && request === brightnessRequest.current) {
      try { await Brightness.setBrightnessAsync(brightness); } catch {}
    }
  }, []);

  useEffect(() => {
    if (settings.focusDimBrightness === false) {
      restoreBrightness();
    } else if (focusModeRef.current === 'screen_on' && screenLockedRef.current && !ultraRef.current.showChallenge) {
      applyFocusBrightness();
    }
  }, [settings.focusDimBrightness, restoreBrightness, applyFocusBrightness]);

  // 🔥모드 활성화
  // levelOverride: 모드 선택 팝업이 방금 고른 잠금강도. updateSettings는 다음 렌더에 반영되므로
  // 여기서 settingsRef를 읽으면 아직 이전 값이다 → 고른 값을 인자로 직접 받는다
  const activateScreenOnMode = useCallback(async (levelOverride) => {
    const level = levelOverride || settingsRef.current.ultraFocusLevel || 'normal';
    try {
      // 화면 꺼짐은 시스템에 맡긴다 (구빌드 안드만 예전처럼 켜 둠 — keepScreenAwake 주석 참조)
      lastTouchAt.current = Date.now();
      await setKeepAwake(keepScreenAwake());
      await applyFocusBrightness();
    } catch {}
    setFocusMode('screen_on');
    setUltraFocus({ isAway: false, awayAt: null, exitCount: 0, totalAwayMs: 0, showWarning: false, showChallenge: false, challengeAwayMs: 0, gaveUp: false, pauseAllowed: false });
    // 시험 강도(안드로이드): OS 화면 고정 — 홈/최근앱 버튼 차단으로 무의식적 이탈 방지
    // (첫 호출 시 OS가 자체 확인 다이얼로그를 띄움. iOS/Expo Go는 no-op)
    if (Platform.OS === 'android' && level === 'exam') {
      pinScreen().then(ok => {
        if (ok && !settingsRef.current.guidePin) {
          updateSettings({ guidePin: true });
          showToastCustom('화면이 고정돼요. 해제: 뒤로+최근앱 동시에 길게', 'toru');
        }
      });
    }
    // iOS: 집중모드(🔥) 세션 동안 Screen Time 앱 차단 — 공부 모드와 무관하게
    // 설정에서 켠 경우 항상 적용 (미지원/entitlement 미포함 빌드에서는 no-op)
    // 시험 강도 + 전체 차단 옵션이 켜져 있으면 허용 앱 빼고 모두 차단(allowAll)
    if (Platform.OS === 'ios') {
      if (settingsRef.current.appBlockEnabled) {
        const allowAll = !!settingsRef.current.appBlockExamAll && level === 'exam';
        setShield(true, allowAll ? 'allowAll' : 'block');
      } else if (!settingsRef.current.guideAppBlock && shieldSupported()) {
        // 발견성: 설정 깊숙이 있는 앱 차단 기능을 첫 집중모드 시작 때 1회 안내
        updateSettings({ guideAppBlock: true });
        setTimeout(() => {
          Alert.alert(
            '앱 차단',
            '집중모드로 공부하는 동안 유튜브 등 선택한 앱을 실제로 잠글 수 있어요.\n설정 탭 > 공부 모드 > 앱 차단에서 켜보세요.',
          );
        }, 800);
      }
    }
  }, [applyFocusBrightness]);

  // 📖모드 활성화
  const activateScreenOffMode = useCallback(() => {
    setFocusMode('screen_off');
    setUltraFocus({ isAway: false, awayAt: null, exitCount: 0, totalAwayMs: 0, showWarning: false, showChallenge: false, challengeAwayMs: 0, gaveUp: false, pauseAllowed: false });
  }, []);

  // 모드 해제 (모든 타이머 완료/삭제 시)
  const deactivateFocusMode = useCallback(async () => {
    const wasScreenOn = focusModeRef.current === 'screen_on';
    if (wasScreenOn) {
      setKeepAwake(false);
      unpinScreen(); // 시험 강도 화면 고정 해제 (미고정 상태면 no-op)
      setShield(false); // iOS 앱 차단 방패 해제 (미적용 상태면 no-op)
    }
    // setFocusMode는 await 전에 호출 — focusModeRef가 빨리 null이 되도록 (race condition 방지)
    setFocusMode(null);
    setUltraFocus({ isAway: false, awayAt: null, exitCount: 0, totalAwayMs: 0, showWarning: false, showChallenge: false, challengeAwayMs: 0, gaveUp: false, pauseAllowed: false });
    if (wasScreenOn) await restoreBrightness();
  }, [restoreBrightness]);

  // 전역 집중모드 선택 요청 (어느 탭에서나 타이머 시작 시 호출)
  // 2026-07-29~ 잠금강도별 자동 진입을 없애고 **항상 3지 선택 팝업**을 띄운다.
  // 이유: 온보딩에 강도 선택 단계가 없어 기본값 normal에 머무른 사용자는 팝업을 볼 일이 없었고,
  // 결과적으로 3가지 모드(와 밀도 보너스 +5/+10/+15)의 존재 자체를 모른 채 쓰고 있었다.
  // 세션이 이미 시작된 뒤(focusMode 있음)에는 묻지 않으므로 '타이머마다'가 아니라 '세션마다'다.
  // 알림 권한은 첫 타이머를 시작할 때 묻는다 (2026-12-15).
  // OS가 허용 창을 띄울 수 있을 때만 한 줄 설명 → OS 허용 창 → 그다음 시작
  // (iOS는 아직 안 물었을 때, 안드로이드 13+는 canAskAgain일 때 — 판단은 utils/notifAsk.js notifPermView).
  // 이미 허용했거나 OS가 더는 창을 띄우지 않는 사람은 묻지 않고 바로 시작한다.
  // 시작(알림 예약)을 답이 나온 뒤로 미루는 이유: 허용 전에 예약하면 그 타이머의 끝 알림이 안 올 수 있다.
  // 설정의 알림 토글을 켤 때도 같은 규칙으로 묻는다(updateNotifSettings).
  // 진행 상태(묻는 중에 들어온 두 번째 시작은 버리고, 설정 변경은 모았다가 답 뒤에)는 createNotifAsker가 관리한다
  const notifAskerRef = useRef(null);
  if (!notifAskerRef.current) {
    notifAskerRef.current = createNotifAsker({
      // 이 설치에서 물었는지도 함께 읽는다 — expo의 「물었음」은 자동 백업으로 되살아나 믿을 수 없다(notifAskMarker)
      getPerm: () => Promise.all([Notifications.getPermissionsAsync(), askedHereAsync()])
        .then(([perm, askedHere]) => ({ ...perm, askedHere })),
      shouldAsk: (perm) => shouldAskNotifPermission(perm, { platform: Platform.OS, apiLevel: Platform.Version, askedHere: perm.askedHere }),
      ask: (body, isCurrent, pre) => new Promise((resolve) => {
        Alert.alert('알림을 켜 둘까?', body, [{
          text: '알겠어',
          onPress: () => {
            // 갇힌 요청을 새 요청으로 바꾼 뒤 옛 창의 버튼이 눌리면 OS에 묻지 않는다(새 창이 묻는다)
            if (isCurrent && !isCurrent()) { resolve(); return; }
            const marked = markAskedHereAsync();
            Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: false, allowSound: true } })
              .then(
                // 첫 OS 창을 답 없이 닫았으면 다음 시작에서 다시 묻는다(OS는 아직 물을 수 있다)
                (post) => notifDismissedUnanswered(pre, post, { platform: Platform.OS, apiLevel: Platform.Version })
                  && marked.then(() => clearAskedHereAsync()),
                () => marked.then(() => clearAskedHereAsync()), // 요청이 실패했으면 물은 것으로 치지 않는다
              )
              .catch(() => {})
              .then(() => resolve());
          },
        }], {
          cancelable: false,
          // 안드로이드: 다른 창이 이 설명 창을 덮어 닫히면 버튼 콜백 대신 이것이 온다 — 묻지 못한 채로 풀어 준다
          // (안 풀면 이후 시작이 모두 막혔다, 2026-12-16 아스트라 검토 P2). 다음 실행에서 다시 묻는다
          onDismiss: () => resolve(),
        });
      }),
      onError: (e) => console.warn('[notifAsk]', e),
    });
  }
  // 반환값: 받아들였으면 true, 묻는 중이라 버렸으면 false(같은 버튼을 두 번 누른 것)
  // 앱의 전체 알림을 꺼 둔 사람에게는 OS 권한을 묻지 않는다 — 허용해도 앱이 예약하지 않는다.
  // 그때는 「물었음」으로 치지 않아, 나중에 전체 알림을 켜면(updateNotifSettings) 그때 묻는다 (2026-12-16 재검토 P2)
  const askNotifThen = useCallback((action, body = '타이머가 끝나거나 딴짓할 때 알려줄게') => {
    const asker = notifAskerRef.current;
    if (settingsRef.current && settingsRef.current.notifEnabled === false) return asker.run(action);
    return asker.askThen(action, body);
  }, []);

  const requestModeSelect = useCallback((action) => {
    if (focusModeRef.current) { action(); return; }
    setPendingModeAction(() => action);
  }, []);

  // 팝업 선택 결과 — 잠금강도(normal|focus|exam)와 집중모드를 한 번에 정한다.
  //   일반(normal)=📖편하게 / 집중(focus)=🔥 / 울트라모드(exam)=🔥+엄격
  // 고른 강도는 설정에도 저장한다 — 잠금·화면고정·챌린지 판정이 전부 settings를 읽으므로
  // 세션 전용 상태를 따로 만들면 읽는 곳마다 분기가 생겨 어긋난다.
  const resolveModeSelect = useCallback((level) => {
    const lv = level === 'exam' || level === 'focus' ? level : 'normal';
    updateSettings({ ultraFocusLevel: lv });
    // setSettings는 다음 렌더에 반영되므로 즉시 쓰는 경로에는 값을 직접 넘긴다
    if (lv === 'normal') activateScreenOffMode();
    else activateScreenOnMode(lv);
    setPendingModeAction(prev => { if (prev) { setTimeout(prev, 50); } return null; });
  }, [activateScreenOnMode, activateScreenOffMode]);

  const cancelModeSelect = useCallback(() => {
    setPendingModeAction(null);
  }, []);

  // 챌린지 필요 여부
  const needsChallenge = (level, awayMs) => {
    if (level === 'normal') return false;
    if (level === 'focus') return awayMs >= 60000;
    if (level === 'exam') return awayMs >= 5000;
    return false;
  };

  // 챌린지 문구 (친근한 동기부여 + 커스텀 지원)
  const getChallengeText = (level, awayMs) => {
    // 커스텀 문구가 있으면 우선 사용
    const custom = settingsRef.current.challengeText?.trim();
    if (custom) return custom;

    const cnt = ultraRef.current.exitCount || 0;
    // 기본 문구 풀 (친근 + 동기부여)
    const SHORT = ['다시 열공!', '집중 고고!', '할 수 있어!', '파이팅!'];
    const MID = ['다시 집중해서 열공하자!', '잠깐 쉬었으니 다시 달려보자!', '폰 내려놓고 다시 공부하자!', '목표를 향해 다시 집중!'];
    const LONG = ['잠깐 쉬었으니까 이제 진짜 집중해서 열공하자 파이팅!', '지금 다시 시작하면 충분해 끝까지 집중하자 화이팅!', '포기하지 않는 내가 진짜 대단해 다시 열공 시작!'];
    const pick = (arr) => arr[cnt % arr.length];

    if (level === 'exam') {
      if (cnt >= 5) return pick(LONG);
      if (cnt >= 3) return pick(MID);
      return pick(SHORT);
    }
    if (cnt >= 5) return pick(MID);
    if (cnt >= 3) return pick(SHORT);
    return '집중!';
  };

  // 잠깐 쉬기 (60초간 이탈 허용)
  const pauseAllowRef = useRef(null);
  const allowPause = useCallback(() => {
    setUltraFocus(prev => ({ ...prev, pauseAllowed: true }));
    clearTimeout(pauseAllowRef.current);
    pauseAllowRef.current = setTimeout(() => {
      setUltraFocus(prev => ({ ...prev, pauseAllowed: false }));
      showToastCustom('쉬는 시간 끝! 다시 집중!', 'toru');
    }, 60000);
    showToastCustom('사전·검색 잠깐! 60초 안에 빠르게 다녀와~', 'taco');
  }, []);

  // 할 일의 하루가 바뀌었으면 일일 리셋 — 앱을 재시작하지 않고 하루를 넘긴 경우(앱 복귀 때 호출).
  // (리셋은 원래 로드 시에만 돌아 밤새 켜두면 어제 완료 잔존/반복 인스턴스 미생성이었음)
  // lastTodoResetDate가 비어 있으면 아직 초기 로드 전 — 로드 쪽 리셋에 맡긴다.
  // 할 일의 하루는 자정이 아니라 설정한 시각(기본 새벽 4시)에 바뀐다 — currentTodoDay
  const rolloverTodoDay = useCallback(() => {
    const s = settingsRef.current;
    const todayNow = currentTodoDay(s);
    if (!s.lastTodoResetDate || s.lastTodoResetDate === todayNow) return;
    // 못 읽은 것이 있으면 로드 때와 같이 넘기지 않는다 — 못 한 일은 저장되지 않는데 할 일만 지워진다
    if (isUnreadable('SETTINGS') || isUnreadable('TODOS') || isUnreadable('TODO_MISSED')) return;
    const resetOpts = { today: todayNow, needsReset: true, endedDay: s.lastTodoResetDate, startHour: todoDayStartHourOf(s) };
    // 리셋은 위젯 체크 재로드까지 반영된 최신 todos(prev)로 계산해야 해서 updater 안에서 돈다.
    // 그 계산이 낸 못 한 일을 아래 setTodoMissed가 받는다 — todos 훅이 todoMissed 훅보다 먼저
    // 선언돼 있어 같은 렌더에서 먼저 계산된다(updater가 다시 돌아도 같은 값, 병합은 날짜·id로 멱등)
    const missedBox = { entries: [] };
    setTodos(prev => {
      const r = applyDailyTodoReset(prev, resetOpts);
      missedBox.entries = r.missed;
      return r.todos;
    });
    setTodoMissed(prev => mergeTodoMissed(prev, missedBox.entries));
    setSettings(prev => ({ ...prev, lastTodoResetDate: todayNow }));
  }, []);

  // AppState 핸들링
  useEffect(() => {
    // 콜드스타트: 프로세스가 죽었다 살아난 경우 'active' 이벤트가 안 오므로 여기서 한 번 정리
    // (네이티브 armed 플래그는 프로세스와 함께 사라지지만, 이미 뜬 알림은 트레이에 남는다)
    if (Platform.OS === 'android') disarmAwayWatch();
    // 위 disarm은 **네이티브가 게시한** 알림만 지운다. JS가 직접 쏜 이탈 알림(fireNotif —
    // 안드 즉시 경로·iOS)은 프로세스가 죽어도 트레이에 남는데, 콜드스타트 sweep은
    // cancelAllScheduledNotificationsAsync라 **'예약분'만** 지운다(이미 뜬 것은 대상 아님).
    // 그래서 재실행 후에도 '돌아와' 알림이 유령으로 남아 있었다 → 이탈 알림 id만 골라 내린다
    // (전체 dismiss는 안드 상시 타이머 알림까지 지운다)
    AWAY_NOTIF_IDS.forEach(id => { Notifications.dismissNotificationAsync(id).catch(() => {}); });
    const sub = AppState.addEventListener('change', (state) => {
      const hasRunning = timersRef.current.some(t => t.status === 'running');
      const mode = focusModeRef.current;
      const uf = settingsRef.current;
      const level = uf.ultraFocusLevel || 'normal';
      const isStrict = level === 'exam';

      if (state === 'inactive') {
        // iOS: 백그라운드 진입 '후'에는 시스템 밝기 변경이 무시될 수 있어 inactive 시점에 미리 복원
        // (제어센터/알림센터 때문에 inactive가 온 경우엔 active 복귀 시 다시 어둡게 적용됨)
        if (Platform.OS === 'ios' && mode === 'screen_on' && screenLockedRef.current) {
          restoreBrightness();
        }
      }
      else if (state === 'background') {
        bgTime.current = Date.now();
        // 시간 수정이 ref에 먼저 반영되고 아직 렌더되지 않은 경우도 배경 전환 전에 갱신한다.
        const lastReport = reportRequest.current;
        if (lastReport && lastReport.sessions !== sessionsRef.current
          && lastReport.key !== reportDayKey(sessionsRef.current)) scheduleReports();

        // 백그라운드 진입 시 타이머 스냅샷 즉시 저장 (앱 종료 대비)
        // ★기록 effect보다 먼저 온 백그라운드면 화면이 든 기록부터 쓰기에 맡긴다 — 스냅샷은 그 쓰기가
        //   성공해야 앞으로 간다. 지난 쓰기가 실패한 채 남은 것도 여기서 다시 맡긴다 (재검토 P1-1·P2-1)
        if (!restoringRef.current) saveQueue.persistIfBehind(sessionsRef.current);
        const activeTimers = timersRef.current.filter(t => t.status === 'running' || t.status === 'paused');
        if (activeTimers.length > 0) {
          lastSnapshotSaveRef.current = Date.now();
          saveQueue.requestSnapshot({ snapshot: { savedAt: Date.now(), timers: timersRef.current, focusMode: focusModeRef.current } });
        }

        // 🔥모드에서만 이탈 감지 (background = 다른 앱으로 나갔거나 화면이 꺼진 것 — 아래에서 가른다)
        // 단, 안드 화면 고정 중의 배경 전환은 화면 끄기/전화 수신 등 OS 이벤트뿐이고
        // 다른 앱 사용이 불가능하므로 이탈로 치지 않는다 (고정 해제 후 나간 경우만 이탈)
        const awayCandidate = mode === 'screen_on' && hasRunning
          && !ultraRef.current.gaveUp && !ultraRef.current.pauseAllowed;
        // 전화(벨 울림·통화·보이스톡)도 이탈이 아니다 — 화면 고정과 같이 판정을 통째로 건너뛴다.
        // 예전엔 여기에 아무 처리가 없어 **통화 중에 '돌아와' 넛지가 울리고 끊고 나면 이탈 1회**가
        // 찍혔다(2026-07-30). 울트라모드가 멀쩡해 보였던 건 화면 고정이 이 경로를 막고 있어서다
        // iOS도 같은 규칙 (2026-08-01): CallKit 관측자로 셀룰러·인터넷 통화를 모두 본다.
        // iOS엔 화면 고정이 없어 이 경로를 막아주는 것이 아무것도 없었다 — 안드보다 오히려 잘 드러났다
        const inCallNow = awayCandidate
          && (Platform.OS === 'android' ? isInCall() : isInCallIOS());
        const awayExempt = (awayCandidate && Platform.OS === 'android' && isScreenPinned()) || inCallNow;
        // 고정을 거부한 경우에도 '화면 끄기'는 이탈이 아니다 — 다른 앱을 쓴 게 아니라 화면만 끈 것.
        // 화면을 다시 켠 뒤에도 앱으로 안 돌아오면 그때부터 이탈로 계산한다 (active 복귀 처리 참조).
        // iOS: 한동안 화면을 만지지 않은 상태에서 백그라운드로 내려갔다면 사람이 나간 게 아니라
        // 화면이 꺼진 것이다 — 다른 앱으로 나가려면 반드시 화면을 만져야 하기 때문(focusAway.js).
        // iOS는 안드처럼 화면 상태를 물어볼 수단이 없고 네이티브 잠금 감지는 암호 미설정 기기에서
        // 실패하므로, 이 판정이 없으면 화면이 꺼질 때마다 이탈로 잡힌다.
        // 안드는 네이티브 screenState()가 정확하므로 쓰지 않는다(우회 방지 10초 규칙 유지).
        // 휴식 페이즈였다면 그 종료 시각을 남긴다.
        breakEndsAtBg.current = awayCandidate
          ? breakEndsAtMs(timersRef.current.find(t => t.status === 'running'), Date.now())
          : null;
        // ★알림도 이탈 카운트와 같은 기준을 쓴다★ — 휴식이 끝난 뒤부터 울린다.
        // 카운트만 면제하고 알림을 그대로 뒀더니 **쉬는 중에 '돌아와'가 계속 울리는데
        // 정작 이탈은 0회**가 됐다(실기기 제보 2026-08-03). 이건 07-30에 결함으로 분류해
        // 고쳤던 '알림만 오고 카운트 없음'과 같은 어긋남이다 — 알림은 벌점 통보가 아니라
        // **돌아올 기회**여야 하므로, 이탈이 될 수 없는 구간엔 울리지 않는 게 맞다.
        const breakOffsetSec = breakEndsAtBg.current
          ? Math.max(0, Math.ceil((breakEndsAtBg.current - Date.now()) / 1000))
          : 0;
        const iosIdleOffNow = Platform.OS === 'ios' && wasIdleBeforeBackground(lastTouchAt.current);
        const screenOffNow = awayCandidate && !awayExempt && (iosIdleOffNow || isScreenOff());
        screenOffBg.current = screenOffNow;
        const charName = { toru: '토루', paengi: '팽이', taco: '타코', totoru: '토토루' }[uf.mainCharacter] || '토루';
        // confirmed: 이미 이탈이 확정된 시점(배경 폴링)이라 알림을 지연시킬 필요가 없다
        const markAway = ({ confirmed = false } = {}) => {
          setUltraFocus(prev => ({ ...prev, isAway: true, awayAt: Date.now() }));
          // 안드는 background 진입 시점엔 아직 이탈인지 모른다(10초 규칙) — 첫 알림도 넛지 목록의
          // 맨 앞 항목으로 12초 뒤에 예약해 두고 복귀 시 함께 취소한다. 즉시 쏘면 알림창을
          // 내렸다 올리는 몇 초짜리 배경 전환에도 '돌아와' 알림만 울리고 이탈은 안 잡힌다.
          // 첫 알림까지의 지연 = 플랫폼 기본 지연 + 남은 휴식. 0이면 즉시 띄운다
          const firstDelaySec = (Platform.OS === 'android' && !confirmed ? ANDROID_AWAY_NOTIF_DELAY_SEC : 0)
            + breakOffsetSec;
          // identifier를 붙여야 복귀 시 트레이에서 지울 수 있다 (안 붙이면 유령 알림으로 남음)
          if (firstDelaySec === 0) fireNotif(`${charName}랑 같이 열공하자!`, '타이머가 돌아가고 있어~', AWAY_NOW_ID);
          // 이탈이 길어지면 30초/1분/3분/5분 단계별 복귀 유도 (복귀 시 취소)
          scheduleAwayNudges(charName, { firstDelaySec, offsetSec: breakOffsetSec });
          // 안드: 이탈 중 상시 상태 알림 (복귀 시 제거) — 첫 알림과 같은 이유로 지연 게시
          presentAwaySticky(firstDelaySec);
          // Live Activity 부제를 '이탈 중' 문구로 전환 (아래 laTimerBg 동기화에서 반영)
          setLiveActivityAway(true);
          // 밝기/다크 복원 (다른 앱에서 어두우면 불편)
          restoreBrightness();
        };
        // 안드 '화면 끄기'로 내려간 경우: 여기서부터는 앱이 'active'를 한 번도 못 받을 수 있고
        // (잠금화면 알림창 → 다른 앱), 배경에선 JS 타이머도 멈춰 시간을 잴 수 없다.
        // 그래서 '화면 켜짐 + 잠금 해제가 10초 이어지면 이탈'이라는 판단만 네이티브에 맡긴다.
        // 이탈 카운트는 기존대로 복귀 시점에 JS가 확정한다 — 여기서 넘기는 건 알림뿐이다
        if (screenOffNow && Platform.OS === 'android' && settingsRef.current.notifEnabled) {
          const limitSec = awayNotifLimitSec();
          armAwayWatch(
            // 유예는 JS 예약 경로와 같은 값 — 어느 경로로 나가든 이탈 알림이 같은 체감으로 온다.
            // 휴식 중이면 남은 휴식만큼 더 민다. 네이티브의 후속 넛지는 **첫 알림 시점 기준
            // 상대 시각**이라(AwayWatch.onCheck) 유예만 늘리면 목록 전체가 함께 밀린다
            (ANDROID_AWAY_NOTIF_DELAY_SEC + breakOffsetSec) * 1000,
            Number.isFinite(limitSec) ? Date.now() + limitSec * 1000 : 0,
            [{ sec: 0, ...awayFirstNotif(charName) }, ...awayNudgeSteps(charName)],
          );
        }
        if (awayCandidate && !awayExempt && !screenOffNow) {
          if (Platform.OS === 'ios' && lockDetectSupported()) {
            // iOS: 화면 잠금과 앱 전환이 앱 입장에서 같은 이벤트라 지금은 구분할 수 없고,
            // 백그라운드에서는 JS 타이머도 멈춰 '10초 뒤에 판단'을 JS로 할 수 없다. 그래서
            //  · 이탈 알림을 즉시 띄우지 않고 20초 뒤로 예약 (네이티브가 잠금 감지 시 취소)
            //  · isAway/Live Activity '이탈 중'은 세우지 않음 (잠금화면 오표시 방지)
            //  · 이탈 여부는 복귀 시점에 확정 (아래 active 핸들러의 iosDeferAway)
            iosDeferAway.current = true;
            scheduleAwayNudges(charName, {
              firstDelaySec: IOS_AWAY_NOTIF_DELAY_SEC + breakOffsetSec, offsetSec: breakOffsetSec,
            });
          } else {
            markAway();
          }
        }
        // 📖모드는 아무것도 안 함

        // 연속모드/뽀모도로: 백그라운드 진입 시 페이즈 알림 재예약
        // break→work 전환 후 seqRescheduleQueue가 비어있는 경우 OS 알림이 누락될 수 있으므로 방어적으로 재예약
        timersRef.current
          .filter(t => t.status === 'running' && (t.type === 'sequence' || t.type === 'pomodoro'))
          .forEach(t => scheduleAllPhaseNotifs(t));

        // iOS Live Activity: 백그라운드 표시 모드로 갱신 (연속모드 → 전체 남은 시간 카운트다운)
        // bg 진입 시점엔 timers 상태가 안 바뀌어 동기화 effect가 안 돌므로 명시적으로 호출
        const laTimerBg = timersRef.current.find(t => t.type !== 'lap' && (t.status === 'running' || t.status === 'paused')) || null;
        if (laTimerBg) syncLiveActivity(laTimerBg, { darkMode: settingsRef.current.darkMode, accentColor: settingsRef.current.accentColor });
        // 안드 상시 알림도 백그라운드 표시 모드로 갱신 (연속모드 → 전체 남은 시간 카운트다운)
        if (laTimerBg) syncOngoingNotif(laTimerBg, { enabled: ongoingNotifEnabled() });
      }
      else if (state === 'active') {
        // 재시도를 다 쓰고도 실패한 기록 쓰기가 남았으면 돌아올 때 다시 맡긴다 (재검토 P1-1)
        if (!restoringRef.current) saveQueue.persistIfBehind(sessionsRef.current);
        // 네이티브 이탈 감시 해제 — 예약된 확인·넛지 알람과 이미 뜬 알림을 함께 정리
        if (Platform.OS === 'android') disarmAwayWatch();
        const returnedAt = Date.now();
        const bgAt = bgTime.current;
        let awayMs = bgAt ? returnedAt - bgAt : 0;
        const gap = Math.floor(awayMs / 1000);
        bgTime.current = null;
        let wasAway = ultraRef.current.isAway;

        // iOS: 네이티브가 백그라운드에서 기록해 둔 화면 잠금 감지 결과 소비 (0이면 앱 전환)
        const iosLockedAt = Platform.OS === 'ios' ? consumeScreenLock() : 0;
        // iOS: 관측이 끊길 때 통화 중이었는가 — 아래 통화 보정에서 쓴다.
        // ★wasAway와 무관하게 항상 소비한다★ (안 그러면 다음 배경 전환까지 남아 엉뚱한 구간을 면제한다)
        const iosCallHeld = Platform.OS === 'ios' ? consumeCallHeldIOS() : false;
        // iOS: 잠금이 감지됐어도 **배경 진입 ~ 잠금 사이는 다른 앱을 쓴 시간**이다.
        // 예전엔 잠금이면 그 구간을 통째로 면제해서, 다른 앱으로 나갔다가 알림이 오기 전에
        // 화면을 꺼 버리면 이탈이 아예 안 잡혔다(실기기 제보 2026-08-01).
        const iosAwayBeforeLock = Platform.OS === 'ios'
          ? iosAwayBeforeLockMs(bgAt, iosLockedAt) : 0;
        if (iosDeferAway.current) {
          // 미뤄둔 판정을 여기서 확정 — 잠금이었으면 잠금 전까지만, 아니면 배경 체류 전체
          iosDeferAway.current = false;
          const effective = iosLockedAt > 0 ? iosAwayBeforeLock : awayMs;
          if (effective >= AWAY_MIN_MS) { wasAway = true; awayMs = effective; }
        }
        // 잠금 전 구간이 이탈로 셀 만큼 길면 '화면 끄기 배경'으로 취급하지 않는다
        // (취급하면 아래 wasScreenOffBg 블록이 iOS에서 wasAway를 되돌린다 —
        //  awayMsSinceScreenOn은 안드 전용이라 iOS에선 항상 0을 준다)
        if (iosLockedAt > 0 && iosAwayBeforeLock < AWAY_MIN_MS) screenOffBg.current = true;

        // 안드 '화면 끄기'로 내려갔던 경우: 화면 끄고 있던 시간은 이탈이 아니다.
        // 다만 화면을 다시 켠 뒤(잠금화면에서 바로 다른 앱을 열었을 수 있다) 한참 만에
        // 돌아왔다면 그 구간만 이탈로 친다.
        // screenWentOffAround: 기기에 따라 SCREEN_OFF 신호가 AppState보다 늦게 와 이미
        // 이탈로 표시된 경우를 복귀 시점에 되돌리는 안전망
        const wasScreenOffBg = screenOffBg.current || (wasAway && screenWentOffAround(bgAt));
        screenOffBg.current = false;
        if (wasScreenOffBg) {
          const sinceOn = awayMsSinceScreenOn(bgAt, returnedAt);
          if (isRealAwayAfterScreenOn(sinceOn)) {
            awayMs = sinceOn;
            wasAway = true;
          } else {
            // 화면만 껐다 켠 것 → 이탈 아님 (레이스로 켜진 isAway를 되돌린다)
            if (wasAway) {
              setUltraFocus(prev => ({ ...prev, isAway: false, awayAt: null }));
              // 레이스 경로에서는 배경 진입 때 밝기를 복원했으므로 잠금화면이면 다시 어둡게
              if (screenLockedRef.current) applyFocusBrightness();
            }
            wasAway = false;
          }
        }

        // 통화 중이거나 방금 통화가 끝난 구간은 이탈이 아니다 (양 플랫폼).
        // 배경에 있는 동안 JS는 통화를 볼 수 없으므로(타이머가 멈춘다) 네이티브가 관측해 둔
        // '마지막 통화 시각'으로 되짚는다. 통화 자체는 배경 진입 시 awayExempt로 이미 걸러지고,
        // 여기서 거르는 건 **전화를 끊고 통화 종료 화면을 닫고 돌아오는 시간**이다
        // (실기기 확인 2026-07-30: 통화 87초는 면제됐는데 끊은 뒤 20초가 이탈로 찍혔다).
        //
        // iOS도 같은 규칙 (2026-08-01). 다만 iOS는 백그라운드에서 앱이 정지되면 관측이 끊겨
        // '통화가 언제 끝났는지'를 못 볼 수 있다. 끊길 때 통화 중이었으면(iosCallHeld) 그
        // 배경 구간을 통째로 면제한다 — 잠금 감지가 이미 하고 있는 것과 같은 양보다.
        // ※그래서 iOS는 '통화 후 다른 앱을 오래 쓰는 우회'를 안드만큼 막지 못한다(수용).
        const callAware = Platform.OS === 'android' || (Platform.OS === 'ios' && callDetectSupported());
        if (callAware && wasAway) {
          // 복귀 순간에도 한 번 관측 — 통화 중에 돌아온 경우 기준점을 최신으로
          if (Platform.OS === 'android') isInCall(); else isInCallIOS();
          const sinceCall = Platform.OS === 'android' ? msSinceCall() : msSinceCallIOS();
          const adjusted = iosCallHeld ? 0 : awayMsAfterCall(awayMs, sinceCall);
          if (adjusted < AWAY_MIN_MS) {
            setUltraFocus(prev => ({ ...prev, isAway: false, awayAt: null }));
            if (screenLockedRef.current) applyFocusBrightness();
            wasAway = false;
          } else {
            awayMs = adjusted;
          }
        }

        // 휴식 페이즈에 나갔던 구간은 이탈이 아니다 — '휴식이 끝난 뒤'만 센다.
        // 세션 기록이 이미 하고 있는 양보(불변식 5)를 이탈 카운트에도 맞춘 것.
        // ※알림·넛지는 그대로 둔다 — 넛지 예약은 세대 가드가 얽혀 있어 함께 손대면 위험하다.
        //   여기서 고치는 건 **영구히 기록되는 exitCount(=밀도 점수)** 쪽이다(체크리스트 4.12절)
        // iOS는 잠그기 전 이탈을 잰다. 이때 이탈 구간의 끝은 복귀 시각이 아니라 잠금 시각이다.
        const awayEnd = iosAwayBeforeLock >= AWAY_MIN_MS ? bgAt + iosAwayBeforeLock : returnedAt;
        const breakEnd = wasAway && breakEndAt(
          timersRef.current.find(t => t.status === 'running'), Math.max(bgAt, awayEnd - awayMs)
        );
        if (breakEnd) {
          const adjusted = awayMsAfterBreak(awayMs, awayEnd - breakEnd);
          if (adjusted < AWAY_MIN_MS) {
            setUltraFocus(prev => ({ ...prev, isAway: false, awayAt: null }));
            if (screenLockedRef.current) applyFocusBrightness();
            wasAway = false;
          } else {
            awayMs = adjusted;
          }
        }
        breakEndsAtBg.current = null;
        const awayStart = Math.max(bgAt, awayEnd - awayMs);
        const pauseCandidates = isStrict && wasAway && awayMs >= AWAY_MIN_MS
          ? timersRef.current.filter(t => runningAt(t, awayStart)) : null;

        // 이탈 넛지/상태 알림 정리 + Live Activity '이탈 중' 해제 (laTimerFg 동기화/틱에서 원래 부제로 복원)
        cancelAwayNudges();
        dismissAwaySticky();
        setLiveActivityAway(false);

        // 복귀 자체가 사용자 조작 — 다음 백그라운드 전환을 '무동작 화면 꺼짐'으로 오인하지 않도록 갱신
        lastTouchAt.current = Date.now();

        // 시험 강도(안드): 고정을 풀고 나갔다 돌아오면 자동 재고정 (세션이 살아있는 동안)
        if (Platform.OS === 'android'
            && (settingsRef.current.ultraFocusLevel || 'normal') === 'exam'
            && focusModeRef.current === 'screen_on'
            && !ultraRef.current.gaveUp
            && (!pauseCandidates || pauseCandidates.length > 0)
            && timersRef.current.some(t => t.status === 'running' || t.status === 'paused')
            && !isScreenPinned()) {
          pinScreen();
        }

        // iOS: inactive 시점에 복원했던 밝기를, 잠금화면이 유지 중이면 다시 어둡게
        // (제어센터/알림센터를 내렸다 올린 경우 등 — 챌린지 표시 중엔 입력해야 하므로 제외)
        if (Platform.OS === 'ios' && screenLockedRef.current && focusModeRef.current === 'screen_on'
            && !ultraRef.current.showChallenge) {
          applyFocusBrightness();
        }

        // 위젯에서 체크한 할 일 반영 + 자정 넘김 리셋 — 순서 보장을 위해 한 체인에서 처리
        // (재로드가 리셋 뒤에 resolve되면 리셋 결과를 pre-리셋 storage 값으로 되덮기 때문)
        consumeWidgetTodoDirty().then(async (dirty) => {
          if (dirty) {
            // 헤드리스 핸들러가 storage에 직접 썼으므로 재로드
            // (안 하면 다음 자동저장이 메모리 todos로 덮어써 위젯 체크가 사라짐)
            const fresh = await reloadWidgetTodos();
            if (fresh.log) setTodoLog(fresh.log);
            if (!fresh.todos) return; // 못 읽었으면 하루 넘김도 미룬다 — 옛 목록으로 넘기면 체크한 일이 못 한 일이 된다
            setTodos(fresh.todos);
          }
          // 하루 넘김: 할 일의 하루가 바뀌었으면 일일 리셋 (재로드 뒤 — 위 순서 주석)
          rolloverTodoDay();
        });

        // 홈 화면 위젯 갱신 (외부에서 자정 넘김/데이터 변동 반영, iOS는 실행 중 앵커 포함)
        updateAllWidgets(timersRef.current.find(t => t.type !== 'lap' && t.status === 'running') || null);

        // 이탈로 멈추는 경우 이탈 횟수를 올리기 전에 그 시각까지 끝난 세트부터 기록한다.
        const advanceTo = (until, pause) => {
          setTimers(prev => prev.map(t => {
            if (t.status !== 'running') return t;
            // wall clock 기반으로 실제 경과 시간 계산 (resumedAt 없으면 gap 방식 폴백)
            const e = t.resumedAt
              ? wallElapsedSec(t, until)
              : t.elapsedSec + Math.floor((until - bgAt) / 1000);
            if (t.type === 'countdown' && e >= t.totalSec) {
              const completedT = { ...t, elapsedSec: t.totalSec };
              const sessId = fireComplete(completedT, true);
              return { ...completedT, status: 'completed', result: calcResult(completedT, t.totalSec), ...(sessId ? { memoSessionId: sessId } : {}) };
            }
            // 카운트업 상한(5시간): bg 중 도달 → 자유는 세션 기록(OS 알림은 상한 시각에 이미 발송), 랩은 조용히 종료
            if ((t.type === 'free' || t.type === 'lap') && e >= COUNTUP_MAX_SEC) {
              const capped = { ...t, elapsedSec: COUNTUP_MAX_SEC };
              const sessId = t.type === 'free' ? fireComplete(capped, true) : null;
              return { ...capped, status: 'completed', result: calcResult(capped, COUNTUP_MAX_SEC), ...(sessId ? { memoSessionId: sessId } : {}) };
            }
            const advanced = fastForwardPhases({ ...t, elapsedSec: e });
            return pause ? pauseForUltra(advanced, until) : advanced;
          }));
        };

        // 🔥모드 복귀 처리
        let pausedOnReturn = false; // 이번 복귀에서 이탈로 타이머를 멈췄는가 (아래 알림 재예약이 본다)
        if (mode === 'screen_on' && wasAway && !ultraRef.current.gaveUp) {
          // 기준 시간 이내 복귀 → 시스템 알림/전화, 또는 이탈 알림 보고 바로 온 것 → 이탈 아님
          // ※예전엔 여기에 10000이 하드코딩돼 있어 화면 끄기 경로와 따로 놀았다.
          //   이탈 기준은 위 모듈 상수 AWAY_MIN_MS 하나뿐이고, 그건 **첫 알림에서 파생**된다
          //   (focusAway.awayMinMs — 안드 5+10=15초 / iOS 20+10=30초). 다시 숫자를 박지 말 것
          if (awayMs < AWAY_MIN_MS || pauseCandidates?.length === 0) {
            setUltraFocus(prev => ({ ...prev, isAway: false, awayAt: null }));
            // 잠금화면이 표시 중일 때만 밝기/다크 재적용 (해제 상태에서는 집중탭 그대로 유지)
            if (screenLockedRef.current) applyFocusBrightness();
          } else {
            // 기준 시간 이상 → 진짜 이탈
            if (isStrict) {
              pausedOnReturn = true;
              advanceTo(awayStart, true);
              pauseCandidates.forEach(t => cancelTimerNotif(t.id));
            }
            const challenge = needsChallenge(level, awayMs);
            setUltraFocus(prev => ({
              ...prev, isAway: false, awayAt: null,
              exitCount: prev.exitCount + 1,
              totalAwayMs: prev.totalAwayMs + awayMs,
              showWarning: !challenge, showChallenge: challenge, challengeAwayMs: awayMs,
            }));
            if (!challenge) setTimeout(() => setUltraFocus(prev => ({ ...prev, showWarning: false })), 4000);

            if (!challenge) {
              if (isStrict) showToastCustom('이탈 감지! 타이머가 멈췄어요', 'paengi');
              else { const m = Math.floor(awayMs / 60000); showToastCustom(m >= 1 ? `${m}분 이탈! 집중하자~` : '돌아왔구나! 집중하자~', 'toru'); }
            }
            // 챌린지 모달이 뜨면 밝기를 원래대로 복원 (문구 입력해야 하니까)
            if (challenge) restoreBrightness();
            // 챌린지 없이 복귀 → 잠금화면 표시 중일 때만 밝기/다크 재적용
            else if (screenLockedRef.current) applyFocusBrightness();
          }
        }

        // 잠깐 쉬기 중 복귀
        if (mode === 'screen_on' && ultraRef.current.pauseAllowed && wasAway) {
          setUltraFocus(prev => ({ ...prev, isAway: false, awayAt: null }));
          if (screenLockedRef.current) applyFocusBrightness();
        }

        // 백그라운드 복귀 시 countdown/자유(상한) 알림 재예약 (elapsedSec 보정 후 기존 알림이 부정확할 수 있음)
        // ★방금 멈춘 타이머는 빼야 한다 — timersRef는 아직 'running'이라, 걸면 멈춘 채로 「완료!」가 울린다
        if (gap > 1 && !pausedOnReturn) {
          timersRef.current.filter(t => t.status === 'running' && t.type === 'countdown').forEach(t => {
            const remain = getRealRemainingSec(t);
            if (remain > 0) scheduleTimerNotif(t.id, t.label, remain);
          });
          timersRef.current.filter(t => t.status === 'running' && t.type === 'free').forEach(t => scheduleCapNotif(t));
          advanceTo(returnedAt, false);
        }

        // iOS Live Activity: 포그라운드 복귀 즉시 항목별 표시로 복원
        // (페이즈 전환 보정은 위 setTimers 이후 동기화 effect가 마저 갱신)
        const laTimerFg = timersRef.current.find(t => t.type !== 'lap' && (t.status === 'running' || t.status === 'paused')) || null;
        if (laTimerFg) syncLiveActivity(laTimerFg, { darkMode: settingsRef.current.darkMode, accentColor: settingsRef.current.accentColor });
        // 안드 상시 알림: 포그라운드 복귀 시 강제 재게시 — 사용자가 지웠거나(안드 14+)
        // timeout으로 사라진 알림을 복구 (시그니처가 같아도 다시 게시)
        if (laTimerFg) syncOngoingNotif(laTimerFg, { enabled: ongoingNotifEnabled(), force: true });

        // 포그라운드 복귀 시 리포트 알림 재예약 (최신 공부 데이터 반영)
        scheduleReports();

        // 스터디룸: bg 진입 시 onDisconnect가 서버에 'bg'(자리비움 가능)를 남김 —
        // 복귀 즉시 시그니처 캐시를 비우고 현재 상태를 재전송해 표시를 되돌린다
        if (settingsRef.current.studyRoomEnabled) {
          forcePresenceResync();
          const activeT = timersRef.current.find(t => t.type !== 'lap' && t.status === 'running') || null;
          const todayStr2 = getToday();
          syncStudyRoomPresence(buildStudyPresence(activeT, {
            todaySec: studyRoomTodaySec(sessionsRef.current, todayStr2), today: todayStr2,
            focusMode: focusModeRef.current,
            ultraFocusLevel: settingsRef.current?.ultraFocusLevel || 'normal',
          }), activeT);
        }
      }
    });
    return () => sub.remove();
  }, []);

  // 리포트 알림 탭 처리: 알림 탭 → pendingReportTab 설정 + 토스트 안내
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(response => {
      const type = response.notification.request.content.data?.type;
      const char = settingsRef.current.mainCharacter || 'toru';
      if (type === 'weeklyReport') {
        setPendingReportTab('weekly');
        showToastCustom('이번 주 공부 리포트예요! 통계 탭에서 확인해봐요', char);
      } else if (type === 'monthlyReport') {
        setPendingReportTab('monthly');
        showToastCustom('이번 달 공부 리포트예요! 통계 탭에서 확인해봐요', char);
      }
    });
    return () => sub.remove();
  }, []);

  // 모든 타이머 완료/삭제 시 모드 자동 해제
  useEffect(() => {
    const hasActive = timers.some(t => t.status === 'running' || t.status === 'paused');
    if (!hasActive && focusMode) {
      deactivateFocusMode();
    }
  }, [timers]);

  // iOS 화면 잠금 감지 감시 on/off — 🔥모드 + 실행 중일 때만 (백그라운드 태스크를 세션 밖에서 안 쓰도록).
  // 불리언이라 100ms 틱으로는 다시 실행되지 않는다.
  const lockWatchOn = focusMode === 'screen_on' && timers.some(t => t.status === 'running');
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    setLockWatch(lockWatchOn);
  }, [lockWatchOn]);

  // 챌린지 성공
  const dismissChallenge = useCallback(() => {
    setUltraFocus(prev => ({ ...prev, showChallenge: false, challengeAwayMs: 0 }));
    if (settingsRef.current.ultraFocusLevel === 'exam') {
      // 정산 쓰기가 실패했다면 재개할 때 바로 재시도한다. 성공해야 재개 시각도 저장된다.
      if (!restoringRef.current) saveQueue.persistIfBehind(sessionsRef.current);
      // 재개 시각을 먼저 정하고 그 모양으로 알림을 예약한다 — 멈춰 있던 객체로 예약하면 시작 시각이 옛것이라
      // 나가 있던 시간만큼 알림이 일찍 울렸다
      const resumedAt = Date.now();
      const resume = t => ({ ...t, status: 'running', pausedByUltra: false, pausedAt: null,
        resumedAt, elapsedSecAtResume: preciseElapsedSec(t, resumedAt),
        ...(restartsFresh(t) ? freshStartPatch(t, resumedAt) : {}) });
      timersRef.current.filter(t => t.pausedByUltra && t.status === 'paused').map(resume).forEach(t => {
        if (t.type === 'countdown') {
          scheduleTimerNotif(t.id, t.label, getRealRemainingSec(t));
        } else if (t.type === 'pomodoro' || t.type === 'sequence') {
          scheduleAllPhaseNotifs(t);
        } else if (t.type === 'free') {
          scheduleCapNotif(t);
        }
      });
      setTimers(prev => prev.map(t => t.pausedByUltra && t.status === 'paused' ? resume(t) : t));
    }
    // 챌린지 해제 → 다시 최소밝기 + 다크모드
    applyFocusBrightness();
    showToastCustom('다시 집중! 할 수 있어!', 'toru');
  }, []);

  // 그만하기
  const giveUpFocus = useCallback(async () => {
    setUltraFocus(prev => ({ ...prev, showChallenge: false, gaveUp: true }));
    const today = getToday();
    const prevCount = settingsRef.current.giveUpDate === today ? (settingsRef.current.giveUpCount || 0) : 0;
    updateSettings({ giveUpCount: prevCount + 1, giveUpDate: today });
    // 모든 실행/일시정지 타이머의 예약 알림 취소
    timersRef.current.filter(t => t.status === 'running' || t.status === 'paused').forEach(t => {
      lounge.endWork(t);
      cancelTimerNotif(t.id);
    });
    const giveUpAt = Date.now();
    setTimers(prev => prev.map(t0 => {
      const t = settleElapsed(t0, giveUpAt); // 포기한 그 시각까지 경과를 확정 (점검 1-6)
      if (t.status === 'running' || t.status === 'paused') {
        const sessId = fireComplete(t);
        return { ...t, status: 'completed', result: calcResult(t, t.elapsedSec, { seqPartial: true }), gaveUp: true, ...(sessId ? { memoSessionId: sessId } : {}) };
      }
      return t;
    }));
    showToastCustom('오늘은 여기까지! 내일 다시 도전해봐요', 'totoru');
  }, []);

  // 타이머 결과 계산 — 순수 계산은 timerCore.calcTimerResult, 여기서는 현재 모드/이탈 상태만 주입
  // opts.seqPartial: 연속모드를 완주 전에 끝낸 경우 — 진행 중이던 항목 하나만 결과에 반영
  const calcResult = (t, dur, opts = {}) => {
    const mode = focusModeRef.current || 'screen_off';
    return calcTimerResult(t, dur, {
      ...opts,
      focusMode: mode,
      exitCount: mode === 'screen_on' ? (ultraRef.current.exitCount || 0) : 0,
      schoolLevel: settingsRef.current?.schoolLevel || 'high',
      ultraFocusLevel: mode === 'screen_on' ? (settingsRef.current?.ultraFocusLevel || 'normal') : 'normal',
    });
  };

  // 계획 타이머의 결과 모달에 얹을 것 — 라벨(계획 이름)과 '계획 달성' 여부.
  //
  // ★2026-08-01 변경: 계획 타이머도 다른 타이머와 똑같이 5분 이상이면 항상 모달을 띄운다★
  // 예전에는 **계획 목표의 80%에 도달했을 때만** 띄우고 그 계획의 오늘 세션 전부를
  // `planSessionIds`로 묶어 자기평가를 일괄 적용했다. '계획 단위 평가'라는 나름의 설계였지만
  // 실제로는 손해가 있었다(사용자 지적):
  //  · 목표 60분 계획에서 40분(66%)을 공부하면 **모달이 아예 안 뜬다** → 자기평가를 못 해
  //    밀도 보너스(최대 +3)를 못 받고 점수가 낮게 굳는다. 같은 40분을 계획 없이 돌리면 뜬다
  //  · 계획을 절반만 하고 끝낸 날은 그 계획의 어떤 세션도 영영 평가받지 못한다
  //  · 묶음이라 시간 수정도 막혀 있었다(ResultModal의 canEditTime은 sessionId가 있을 때만)
  // 이제 세션 단위(sessionId 단일)로 넘기므로 시간 수정·개별 삭제도 된다.
  // 80%는 '계획 달성' **축하 문구**에만 쓴다 — 집중탭 계획 카드·위젯의 완료 기준과 같은 값이다.
  // ※묶음 일괄 평가를 버린 이유: 쪼개 돌리면 이미 평가한 세션을 매번 덮어쓰고,
  //   '기록 삭제'가 이전 세션까지 지운다. 각 세션이 자기 평가를 갖는 게 밀도 계산과도 맞다
  const PLAN_ACHIEVED_RATIO = 0.8;
  const planResultExtras = (t, durationSec) => {
    if (!t.planId || t.todoId) return { label: t.label };
    const ws = weeklyScheduleRef.current;
    const dayKey = ['sun','mon','tue','wed','thu','fri','sat'][new Date().getDay()];
    const plan = ws?.[dayKey]?.plans?.find(p => p.id === t.planId);
    if (!plan) return { label: t.label };
    const today = getToday();
    const prevDoneSec = sessionsRef.current
      .filter(s => s.date === today && s.planId === t.planId)
      .reduce((sum, s) => sum + s.durationSec, 0);
    return {
      label: plan.label || t.label,
      planAchieved: prevDoneSec + durationSec >= plan.targetMin * 60 * PLAN_ACHIEVED_RATIO,
    };
  };

  // 뽀모도로 한 세트를 기록한다 — 바로 기록할 때와, 물어본 뒤 기록할 때가 같이 쓴다
  const recordPomoSet = (t, workSession, mode, exitCount) => {
    const sessionId = recordSessionInternal({ ...workSession, focusMode: mode, exitCount });
    if (workSession.durationSec >= RESULT_MODAL_MIN_SEC) {
      setCompletedResultData({
        timerId: t.id, timerStartedAt: t.startedAt, sessionId, isSeq: false,
        deferUntilTimerStops: true,
        result: calcResult({ ...t, pomoSet: workSession.pomoSets, pauseCount: workSession.pauseCount }, workSession.durationSec),
      });
    }
  };

  // 뽀모도로 페이즈 전환 — 순수 계산은 timerCore.pomoFlipCore, 여기서는 부수효과(세션 기록/진동)만
  const pomoFlip = (t, skipNotif = false) => {
    const { endedPhase, workSession, next } = pomoFlipCore(t);
    if (endedPhase !== 'work') lounge.beginPhase(next);
    let heldSets = null;
    if (workSession) {
      // 앱을 오래 보지 않은 동안 끝난 세트는 모아 두었다가 물어본다 (heldSetsReady를 보는 effect)
      // 이미 기록한 세트도 모은다 — 빼면 「오래 비웠다」가 끊겨 뒤 세트가 확인 없이 기록됐다 (재검토 3 P1-1).
      // 묻는 수·기록 수는 freshHeldSets로 이미 기록한 것을 빼고 센다
      if (shouldHoldPomoSet(t, workSession)) heldSets = [...(t.heldSets || []), workSession];
      else {
        const mode = focusModeRef.current || 'screen_off';
        recordPomoSet(t, workSession, mode, mode === 'screen_on' ? (ultraRef.current?.exitCount || 0) : 0);
      }
    }
    // 알림은 예약 알림(scheduleAllPhaseNotifs)이 처리 — fireNotif 제거(중복 방지)
    if (!skipNotif && settingsRef.current.notifEnabled) {
      Vibration.vibrate(endedPhase === 'work' ? [0, 300, 100, 300] : [0, 200, 100, 200]);
    }
    return heldSets ? { ...next, heldSets } : next;
  };

  // 연속모드 페이즈 전환 — 순수 계산은 timerCore.seqFlipCore, 여기서는 부수효과만
  // (세션 기록, 완료 result/모달, 진동, 즉시 알림, phase 알림 취소/재예약 큐)
  const seqFlip = (t, skipNotif = false) => {
    const core = seqFlipCore(t);
    const mode = focusModeRef.current || 'screen_off';
    const ufState = ultraRef.current;

    // 완료 경로면 세션 기록 전에 result 확정 → densityOverride로 모달/세션 밀도 일치
    // (work 완주 완료는 totalSec, break 안전장치 완료는 0 기준)
    const result = core.kind === 'completed'
      ? calcResult(t, core.endedPhase === 'work' ? t.totalSec : 0)
      : null;

    let updatedSeqSessionIds = t.seqSessionIds || [];
    if (core.session) {
      const sessId = recordSessionInternal({
        ...core.session,
        focusMode: mode,
        exitCount: mode === 'screen_on' ? (ufState.exitCount || 0) : 0,
        ...(result ? { densityOverride: result.density } : {}),
      });
      if (sessId) updatedSeqSessionIds = [...updatedSeqSessionIds, sessId];
    }

    if (core.kind === 'completed') {
      // 전체 완료 (예약 알림이 처리, 잔여 phase notif 정리)
      if (core.endedPhase === 'work') {
        if (!skipNotif && settingsRef.current.notifEnabled) Vibration.vibrate([0, 500, 200, 500]);
        phaseNotifMap.current.delete(t.id);
      }
      const data = sequenceResultData(t, result, updatedSeqSessionIds);
      if (updatedSeqSessionIds.length) setCompletedResultData(data);
      return { ...core.next, result, seqSessionIds: updatedSeqSessionIds,
        ...(!updatedSeqSessionIds.length ? { pendingResult: data } : {}) };
    }

    if (core.kind === 'toBreak' || core.kind === 'nextItem') {
      if (!skipNotif && settingsRef.current.notifEnabled) {
        Vibration.vibrate([0, 200, 100, 200]);
        // 휴식 길이와 관계없이 기존 예약 취소는 아래 재예약 큐에서만 기다린다.
        // 경계 시각(next.resumedAt) identifier — 같은 경계의 예약 알림이 이미 발화했어도 교체돼 1장만 남음
        if (core.notif) fireNotif(core.notif.title, core.notif.body, `phase-${t.id}-${core.next.resumedAt}`);
      }
      const next = { ...core.next, seqSessionIds: updatedSeqSessionIds };
      if (core.kind === 'nextItem') lounge.beginPhase(next);
      seqRescheduleQueue.current.push(next);
      return next;
    }

    // toWork (쉬는시간 끝 → 다음 항목 시작)
    lounge.beginPhase(core.next);
    // break→work 전환 시에는 재예약 하지 않음
    // (break 시작 시점에 이미 재예약됐고, 재예약하면 break-end 알림이 취소될 수 있음)
    if (!skipNotif && settingsRef.current.notifEnabled) {
      Vibration.vibrate([0, 200, 100, 200]);
      // 경계 시각(next.resumedAt) identifier — 같은 경계의 예약 알림을 교체 (중복 방지)
      if (core.notif) fireNotif(core.notif.title, core.notif.body, `phase-${t.id}-${core.next.resumedAt}`);
    }
    return core.next;
  };

  // bg 복귀·콜드스타트 복원 공용: 경과가 페이즈 목표를 넘긴 running 뽀모/연속을
  // 지난 페이즈만큼 전진 (중간 세션 기록 포함, 진동/즉시알림 스킵 — OS 예약분이 이미 발송됨).
  // 호출 전 elapsedSec에 벽시계 보정값을 넣을 것. 그 외 타입은 그대로 반환
  const fastForwardPhases = (t) => {
    if (t.type === 'pomodoro') {
      let tt = t;
      while (true) {
        const target = pomoPhaseTargetSec(tt);
        if (tt.elapsedSec < target) break;
        const leftover = tt.elapsedSec - target;
        tt = pomoFlip({ ...tt, elapsedSec: target }, true);
        tt = { ...tt, elapsedSec: leftover };
      }
      return tt;
    }
    if (t.type === 'sequence') {
      let tt = t;
      while (tt.status !== 'completed') {
        const target = tt.seqPhase === 'work' ? tt.totalSec : tt.seqBreakSec;
        if (tt.elapsedSec < target) break;
        const leftover = tt.elapsedSec - target;
        tt = seqFlip({ ...tt, elapsedSec: target }, true);
        if (tt.status === 'completed') break;
        tt = { ...tt, elapsedSec: leftover };
      }
      return tt;
    }
    return t;
  };

  const fireComplete = (t, skipNotif = false) => {
    // 자연 완료(카운트다운 목표 도달): 시작 시 예약한 OS 완료 알림·시험모드 진동 알람·위젯
    // 갱신 알람이 정확히 이 시각에 발화하도록 설계돼 있고, 취소/즉시발송은 발화와의 레이스를
    // 이길 수 없어 중복 알림이 떴다(같은 identifier 교체도 실기기에서 미동작 재현).
    // → 자연 완료는 아무것도 취소하지 않고 즉시 알림도 쏘지 않는다.
    //   완료 알림은 예약분이 단일 소스(뽀모도로 페이즈 알림과 동일 설계).
    // 중도 종료(포기 등)·상한 전 자유/랩 타이머는 기존대로: 예약분 취소(알람이 멀어 확실히 취소됨) + 즉시 알림.
    // 자유 타이머 상한(5시간) 도달도 자연 완료 — 시작/재개 시 상한 시각에 예약해 둔 알림이 단일 소스.
    const naturalEnd = (t.type === 'countdown' && t.totalSec > 0 && t.elapsedSec >= t.totalSec)
      || (t.type === 'free' && t.elapsedSec >= COUNTUP_MAX_SEC);
    if (!naturalEnd) cancelTimerNotif(t.id);
    const mode = focusModeRef.current || 'screen_off';
    const ufState = ultraRef.current;
    const isPerfect = mode === 'screen_on' && ufState.exitCount === 0 && !ufState.gaveUp;
    if (!skipNotif && !naturalEnd) {
      if (isPerfect && t.elapsedSec >= 300) {
        fireNotif('퍼펙트 집중!', `${t.label} 이탈 없이 완료! Verified!`, `complete-${t.id}`);
        if (settingsRef.current.notifEnabled) Vibration.vibrate([0, 300, 100, 300, 100, 500, 200, 800]);
        showToastCustom('이탈 0회! Verified!', 'taco');
      } else {
        fireNotif(`${t.label} 완료!`, '수고했어!', `complete-${t.id}`);
        if (settingsRef.current.notifEnabled) Vibration.vibrate([0, 500, 200, 500, 200, 500]);
      }
    } else {
      // 자연 완료(예약 알림이 표시) 또는 백그라운드 복귀(이미 발송됨) → 진동+토스트만
      if (isPerfect && t.elapsedSec >= 300) {
        if (settingsRef.current.notifEnabled) Vibration.vibrate([0, 300, 100, 300, 100, 500, 200, 800]);
        showToastCustom('이탈 0회! Verified!', 'taco');
      } else {
        if (settingsRef.current.notifEnabled) Vibration.vibrate([0, 500, 200, 500, 200, 500]);
        showToastCustom(`${t.label} 완료!`, 'toru');
      }
    }
    // 뽀모도로/연속모드 휴식 페이즈 중 종료(그만하기 등) → 휴식 시간을 공부로 기록하지 않음
    //   (이전 work 페이즈는 pomoFlip/seqFlip이 이미 세션으로 기록함)
    const inBreakPhase = inStudyBreak(t);
    if (t.type !== 'lap' && !inBreakPhase && (t.elapsedSec >= 300 || ((t.planId || t.todoId) && t.elapsedSec >= 30))) {
      const exitCnt = mode === 'screen_on' ? (ufState.exitCount || 0) : 0;
      // 카운트다운: 중도 종료(그만하기 등)도 이 경로로 올 수 있으므로 실제 경과 시간만 기록
      // 연속모드(그만하기 경로)는 항목 기준 카운트다운으로 기록 (seqFlip/stopTimer와 동일 규칙)
      const recType = t.type === 'sequence' ? 'countdown' : t.type;
      const realDurationSec = recType === 'countdown' ? Math.min(t.elapsedSec, t.totalSec) : t.elapsedSec;
      const sessId = recordSessionInternal({
        subjectId: t.subjectId, label: t.label, startedAt: recordStartedAt(t),
        durationSec: realDurationSec,
        mode: recType, pauseCount: t.pauseCount, exitCount: exitCnt,
        focusMode: mode, timerType: recType,
        completionRatio: recType === 'countdown' ? Math.min(1, t.elapsedSec / Math.max(1, t.totalSec)) : 1,
        pomoSets: t.pomoSet || 0, planId: t.planId || null, todoId: t.todoId || null,
        dedupeKey: `complete|${t.id}|${t.startedAt}`,
        // 실제로 끝난 시각 — 자연 완료는 목표에 닿은 시각, 그 밖(그만하기·포기)은 지금 (직접 입력 겹침 검사용)
        ...spanEndFields(naturalEnd && t.resumedAt ? phaseEndAtMs(t, t.type === 'countdown' ? t.totalSec : COUNTUP_MAX_SEC) : studyEndAt(t, Date.now())),
      });
      // 완료 결과 모달 트리거 (랩/시퀀스 제외)
      if (t.type !== 'sequence') {
        const result = calcResult(t, realDurationSec);
        const durationSec = realDurationSec;
        // 할일 타이머(todoId)는 planId가 주입돼 있어도 계획 80% 게이트를 건너뛰고 할일 결과 모달을 띄운다
        // — 세션은 이미 planId로 계획 진행에 반영되지만, 자기평가·완료토글·시간수정 UX는 할일 것을 유지.
        if (durationSec >= RESULT_MODAL_MIN_SEC) {
          setCompletedResultData({
            timerId: t.id, result, isSeq: false, sessionId: sessId, todoId: t.todoId || null,
            ...planResultExtras(t, durationSec),
          });
        }
      }
      return sessId;
    }
    return null;
  };

  // identifier: 예약 알림과 같은 id를 주면 OS가 트레이에서 교체 — 예약분 취소가 발화와
  // 레이스로 지더라도(완료 시각 ≈ 알람 시각) 중복 알림이 쌓이지 않는다
  const fireNotif = async (title, body, identifier) => {
    if (!settingsRef.current.notifEnabled) return;
    try {
      await Notifications.scheduleNotificationAsync({
        ...(identifier ? { identifier } : {}),
        content: { title, body, sound: 'default', vibrate: [0, 300, 100, 300],
          ...(Platform.OS === 'android' && { channelId: 'timer-complete' }),
        },
        trigger: null,
      });
    } catch {}
  };

  // 🔥모드 이탈 중 에스컬레이팅 넛지 — 이탈이 길어질수록 단계별 복귀 유도 알림 (복귀 시 전부 취소)
  // 백그라운드 진입 직후 OS에 미리 예약해 두므로 JS가 중단돼도 발송된다
  // 취소 세대 카운터 — 예약(await) 진행 중에 복귀(취소)가 끼어들면, 그 뒤에 완료된 예약을
  // 즉시 취소한다 (안 그러면 취소를 비껴간 넛지가 복귀 후 앱 사용 중에 발송됨)
  const awayNudgeCancelGen = useRef(0);
  // 이탈 알림 문구 — JS 예약(scheduleAwayNudges)과 네이티브 감시(armAwayWatch)가 같은 문구를
  // 쓰도록 단일 출처로 둔다. 한쪽만 고치면 경로에 따라 다른 말이 나온다
  const awayFirstNotif = (charName) => ({ title: `${charName}랑 같이 열공하자!`, body: '타이머가 돌아가고 있어~' });
  const awayNudgeSteps = (charName) => ([
    { sec: 30, title: '아직 집중 시간이에요', body: `${charName}가 기다리고 있어요. 타이머는 계속 가는 중!` },
    { sec: 60, title: '이탈 1분째', body: '집중이 끊기고 있어요. 얼른 돌아와요!' },
    { sec: 180, title: '이탈 3분째', body: '집중밀도가 떨어지고 있어요. 다시 시작해요!' },
    { sec: 300, title: '이탈 5분째', body: '오늘 목표를 잊지 않았죠? 지금 돌아오면 충분해요!' },
  ]);
  // countdown이 곧 끝나면 그 이후 알림은 보내지 않는다 (완료 알림 뒤 '타이머 진행 중' 거짓 문구 방지)
  const awayNotifLimitSec = () => {
    const cdRemains = timersRef.current
      .filter(t => t.status === 'running' && t.type === 'countdown')
      .map(t => getRealRemainingSec(t));
    return cdRemains.length ? Math.min(...cdRemains) : Infinity;
  };
  // firstDelaySec: 즉시 띄우던 첫 이탈 알림을 이만큼 뒤 예약으로 돌린다
  // (iOS는 잠금 판별 대기 20초, 안드는 순간 전환을 걸러낼 최소값 5초).
  // 별도 예약이 아니라 이 목록의 맨 앞 항목으로 넣어야 countdown 잔여시간 가드와
  // 취소 세대 가드를 똑같이 받는다
  // offsetSec: 목록 전체를 뒤로 민다 (휴식 페이즈 — 이탈이 될 수 없는 구간엔 울리지 않는다).
  //   ★identifier는 원래 초를 유지해야 한다★ — `away-nudge-${sec}`는 focusAway.AWAY_NOTIF_IDS와
  //   Swift 쪽 취소 목록의 단일 출처라, 밀린 초로 id를 만들면 복귀 시 취소도 iOS 네이티브
  //   취소도 빗나가 유령 알림이 남는다
  const scheduleAwayNudges = async (charName, { firstDelaySec = 0, offsetSec = 0 } = {}) => {
    if (!settingsRef.current.notifEnabled) return;
    const gen = awayNudgeCancelGen.current;
    const limitSec = awayNotifLimitSec();
    const NUDGES = [
      ...(firstDelaySec > 0 ? [{ sec: firstDelaySec, id: AWAY_NOW_ID, ...awayFirstNotif(charName) }] : []),
      ...awayNudgeSteps(charName).map(n => ({ ...n, id: `away-nudge-${n.sec}`, sec: n.sec + offsetSec })),
    ];
    for (const n of NUDGES) {
      if (n.sec >= limitSec) break;
      try {
        const trigger = Platform.OS === 'android'
          ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(Date.now() + n.sec * 1000), channelId: 'timer-complete' }
          : { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: n.sec };
        const id = await Notifications.scheduleNotificationAsync({
          // 고정 identifier: 리마운트로 id 목록이 유실돼도 재이탈 시 대체 + 복귀 시 항상 취소 가능
          identifier: n.id || `away-nudge-${n.sec}`,
          content: {
            title: n.title, body: n.body, sound: 'default',
            // iOS: 방해금지/집중모드도 뚫는 Time Sensitive (entitlement 필요 — app.config.js)
            ...(Platform.OS === 'ios' && { interruptionLevel: 'timeSensitive' }),
            ...(Platform.OS === 'android' && { channelId: 'timer-complete' }),
          },
          trigger,
        });
        if (awayNudgeCancelGen.current !== gen) {
          // 예약 도중 복귀함 → 방금 예약분 즉시 취소하고 중단
          Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
          return;
        }
      } catch {}
    }
  };
  const cancelAwayNudges = () => {
    awayNudgeCancelGen.current++;
    // 고정 identifier 전체를 취소 — 리마운트로 세션이 바뀌어도 이전 세션의 넛지까지 정리됨
    // (iOS 지연 이탈 알림 away-now 포함 — 발송 전에 돌아왔으면 취소)
    // 이미 발송된 건 예약 취소로 안 사라지므로 트레이에서도 함께 내린다
    AWAY_NOTIF_IDS.forEach(id => {
      Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
      Notifications.dismissNotificationAsync(id).catch(() => {});
    });
  };

  // 안드로이드: 이탈 중 상시(sticky) 상태 알림 — iOS Live Activity '이탈 중' 표시의 안드 대응물.
  // 스와이프로 지울 수 없고, 복귀하면 코드로 제거한다. 탭하면 앱이 열린다.
  const awayStickyCancelGen = useRef(0);
  // delaySec > 0: 아직 이탈로 확정되지 않은 배경 전환 — 첫 이탈 알림과 같은 시점으로 미뤄 둔다
  // (몇 초 만에 돌아오는 전환에 '집중 이탈 중'이 잠깐 떴다 사라지는 것 방지)
  const presentAwaySticky = async (delaySec = 0) => {
    if (Platform.OS !== 'android' || !settingsRef.current.notifEnabled) return;
    const gen = awayStickyCancelGen.current;
    try {
      const id = await Notifications.scheduleNotificationAsync({
        identifier: 'away-sticky',
        content: {
          title: '집중 이탈 중',
          body: '열공메이트로 돌아와서 집중을 이어가요',
          sticky: true,
          channelId: 'focus-status',
        },
        trigger: delaySec > 0
          ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(Date.now() + delaySec * 1000), channelId: 'focus-status' }
          : null,
      });
      if (awayStickyCancelGen.current !== gen) {
        // 게시 도중 복귀함 → sticky가 영구히 남지 않도록 즉시 제거
        Notifications.dismissNotificationAsync(id).catch(() => {});
      }
    } catch {}
  };
  const dismissAwaySticky = () => {
    awayStickyCancelGen.current++;
    // 고정 identifier로 제거 — 리마운트로 세션이 바뀌어도 sticky가 영구히 남지 않음
    // (지연 게시분은 아직 예약 상태일 수 있어 예약 취소도 함께)
    Notifications.cancelScheduledNotificationAsync('away-sticky').catch(() => {});
    Notifications.dismissNotificationAsync('away-sticky').catch(() => {});
  };

  // 실제 남은 초 정밀 계산 (wall clock 기반, 소수점 포함) — timerCore.realRemainingSec 위임
  const getRealRemainingSec = (t) => realRemainingSec(t);

  // 백그라운드 알림 예약 — 타이머 시작/재개 시 OS에 미리 등록
  // ★한 타이머의 알림 예약·취소는 한 줄로 세운다 (2026-12-16 아스트라 재검토 3 P2).
  //   완료 알림(complete-<id>)·페이즈 알림(phase-<id>-<시각>)은 identifier가 고정이라, 늦게 끝난 앞 작업이 뒤 작업이
  //   방금 건 같은 identifier를 지울 수 있었다 — 전체 알림을 빠르게 두 번 껐다 켜면 켜져 있는데 완료 알림이 없었다.
  //   안드로이드 expo-notifications는 요청마다 따로 스레드를 써서 끝나는 순서가 부른 순서와 같다는 보장도 없다.
  //   작업 하나가 끝나야 다음이 시작한다. 한 작업이 15초 넘게 안 끝나면 다음 작업을 막지 않고 넘어간다
  const notifOpChain = useRef(new Map()); // timerId → 마지막 작업 Promise
  const NOTIF_OP_TIMEOUT_MS = 15000;
  const queueNotifOp = (timerId, op, onLate) => {
    const prev = notifOpChain.current.get(timerId) || Promise.resolve();
    const run = () => new Promise((resolve) => {
      let expired = false;
      const timer = setTimeout(() => { expired = true; resolve(); }, NOTIF_OP_TIMEOUT_MS);
      Promise.resolve().then(op).catch(() => {}).then(() => {
        clearTimeout(timer);
        if (expired) onLate?.();
        resolve();
      });
    });
    const next = prev.then(run);
    notifOpChain.current.set(timerId, next);
    next.then(() => { if (notifOpChain.current.get(timerId) === next) notifOpChain.current.delete(timerId); });
    return next;
  };
  const scheduleTimerNotif = (...args) => queueNotifOp(args[0], () => scheduleTimerNotifNow(...args));
  const cancelTimerNotif = (timerId) => queueNotifOp(timerId, () => cancelTimerNotifNow(timerId));
  const scheduleAllPhaseNotifs = (timer, stillWanted) => queueNotifOp(timer.id, () => scheduleAllPhaseNotifsNow(timer, stillWanted));

  // stillWanted: 비동기 대기 뒤에도 이 예약이 여전히 필요한가(전체 알림 다시 켜기의 재예약이 넘긴다)
  const scheduleTimerNotifNow = async (timerId, label, seconds, customTitle, customBody, stillWanted) => {
    // 안드: 종료 시각에 홈 위젯 강제 갱신 알람 — 앱이 죽어 있어도 '집중 중' 해제/오늘합계 반영.
    // 알림 설정과 무관한 위젯 표시 정확성용이라 notifEnabled 가드보다 먼저 예약한다.
    if (Platform.OS === 'android' && seconds > 0) {
      scheduleWidgetRefresh(`widget-refresh-${timerId}`, Date.now() + Math.ceil(seconds) * 1000 + 2000);
    }
    if (!settingsRef.current.notifEnabled) return;
    try {
      const existingId = notifIdMap.current.get(timerId);
      if (existingId) {
        await Notifications.cancelScheduledNotificationAsync(existingId);
        notifIdMap.current.delete(timerId);
      }
      // 맵 유실(리마운트/복원) 시에도 이전 완료 알림이 중복 예약되지 않도록 저장소 스캔
      await cancelTaggedNotifs(timerId, ['complete']);
      if (seconds <= 0) return;
      // 지우는 동안 전체 알림이 꺼졌으면 걸지 않는다(2026-12-16 아스트라 재검토 2 P2: 다시 끈 뒤에 완료 알림이 살아났다)
      if (!settingsRef.current.notifEnabled || (stillWanted && !stillWanted())) return;
      const sec = Math.max(1, Math.ceil(seconds));
      // Android: DATE 트리거 → USE_EXACT_ALARM/SCHEDULE_EXACT_ALARM 권한 시 setExactAndAllowWhileIdle 사용
      // iOS: TIME_INTERVAL 트리거 → expo-notifications의 DATE→Int() ms 잘림 버그 우회 (최대 1초 오차 방지)
      const trigger = Platform.OS === 'android'
        ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(Date.now() + sec * 1000), channelId: 'timer-complete' }
        : { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: sec };
      const id = await Notifications.scheduleNotificationAsync({
        // 고정 identifier: 완료 순간 fireComplete의 즉시 알림이 같은 id로 발송돼
        // 이 알림을 교체한다 (취소 레이스에서 져도 중복 없음). 재예약 시 기존 예약 대체 덤
        identifier: `complete-${timerId}`,
        content: {
          title: customTitle || `${label} 완료!`,
          body: customBody || '타이머가 끝났어요!',
          data: { kind: 'complete', timerId },
          sound: 'default', vibrate: [0, 500, 200, 500, 200, 500],
          ...(Platform.OS === 'android' && { channelId: 'timer-complete' }),
        },
        trigger,
      });
      // 거는 동안 꺼졌으면 방금 건 것을 지운다 — 끄기의 전체 취소가 먼저 끝났을 수 있다
      if (!settingsRef.current.notifEnabled || (stillWanted && !stillWanted())) {
        Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
        return;
      }
      notifIdMap.current.set(timerId, id);

      // 시험 강도(안드): 화면 고정 중엔 OS가 알림 소리/진동을 차단 → 완료 시각에 네이티브 진동 알람 병행
      // (리시버가 고정 중일 때만 울리므로, 고정이 풀린 경우엔 일반 알림만 울림)
      if (Platform.OS === 'android' && (settingsRef.current.ultraFocusLevel || 'normal') === 'exam') {
        const aid = `pin-${timerId}`;
        scheduleLockAlarm(aid, Date.now() + sec * 1000);
        const prev = lockAlarmIds.current.get(timerId) || [];
        if (!prev.includes(aid)) lockAlarmIds.current.set(timerId, [...prev, aid]);
      }
    } catch {}
  };

  // 자유(카운트업) 타이머 상한(5시간) 도달 알림 — 카운트다운 완료 예약과 같은 identifier
  // 체계(complete-{id})라 취소/교체/위젯 갱신 알람을 그대로 탄다. 랩은 세션을 기록하지
  // 않으므로 알림 없이 틱/복귀 경로에서 조용히 종료된다.
  const scheduleCapNotif = (t, stillWanted) => {
    const remain = getRealRemainingSec(t);
    if (remain > 0) scheduleTimerNotif(t.id, t.label, remain, `${t.label} 자동 종료`, '5시간 연속 기록! 여기까지 저장하고 타이머를 종료했어요', stillWanted);
  };

  // OS 예약 저장소에서 이 타이머의 알림을 태그(content.data)로 찾아 일괄 취소.
  // 인메모리 id 맵(notifIdMap/phaseNotifMap)은 액티비티 재생성(프로세스 유지, JS 리마운트 —
  // 모듈 스코프 cancelAll도 다시 안 돎)이나 강제종료 후 복원 시 유실되므로,
  // 맵만 믿으면 이전 세션의 예약이 살아남아 같은 알림이 중복 발송된다 (2026-07 실기기 재현).
  // shouldAbort: getAll 이후 취소 직전에 검사 — 더 최신 예약 호출이 방금 만든 세트를 지우는 레이스 방지
  const cancelTaggedNotifs = async (timerId, kinds, shouldAbort, keep) => {
    try {
      const all = await Notifications.getAllScheduledNotificationsAsync();
      if (shouldAbort && shouldAbort()) return;
      const stale = all.filter(r => {
        const d = r?.content?.data;
        return d && d.timerId === timerId && kinds.includes(d.kind) && !keep?.has(r.identifier);
      });
      await Promise.all(stale.map(r => Notifications.cancelScheduledNotificationAsync(r.identifier).catch(() => {})));
    } catch {}
  };

  // 예약 알림 취소 — 일시정지/중지/삭제 시
  const lockAlarmIds = useRef(new Map()); // timerId -> [네이티브 진동 알람 id]
  const cancelTimerNotifNow = async (timerId) => {
    phaseNotifRunId.current.delete(timerId);
    try {
      // 위젯 강제 갱신 알람 취소 — 일시정지/중지/앱 내 완료 시 (앱이 살아 있으면 위젯 effect가 갱신함)
      cancelWidgetRefresh(`widget-refresh-${timerId}`);
      // 화면 고정용 네이티브 진동 알람도 함께 취소
      const alarmIds = lockAlarmIds.current.get(timerId) || [];
      lockAlarmIds.current.delete(timerId);
      alarmIds.forEach(aid => cancelLockAlarm(aid));

      const id = notifIdMap.current.get(timerId);
      if (id) {
        await Notifications.cancelScheduledNotificationAsync(id);
        notifIdMap.current.delete(timerId);
      }
      // 페이즈 전환 알림도 함께 취소
      const phaseIds = phaseNotifMap.current.get(timerId) || [];
      phaseNotifMap.current.delete(timerId);
      for (const pid of phaseIds) {
        try { await Notifications.cancelScheduledNotificationAsync(pid); } catch {}
      }
      // 맵에 없는 잔여 예약(리마운트/복원 이전 세션분)까지 저장소 스캔으로 청소
      await cancelTaggedNotifs(timerId, ['complete', 'phase']);
    } catch {}
  };

  // 뽀모도로·연속모드: 모든 미래 페이즈 알림 일괄 예약
  const scheduleAllPhaseNotifsNow = async (timer, stillWanted) => {
    const specs = buildPhaseNotifSpecs(timer);
    // 안드: 마지막 페이즈 종료 시각(연속모드는 전체 완료 시각)에 위젯 강제 갱신 알람.
    // 같은 id 재예약은 기존 알람 대체 — 페이즈 전환마다 호출돼도 1개만 유지된다.
    if (Platform.OS === 'android') {
      const lastSpec = specs[specs.length - 1];
      if (lastSpec) scheduleWidgetRefresh(`widget-refresh-${timer.id}`, lastSpec.absMs + 2000);
    }
    if (!settingsRef.current.notifEnabled) return;
    // race condition 방지: 같은 타이머에 거의 동시에 여러 번 호출될 때 최신 호출만 실행
    // 요청마다 새 Set을 만들어 세대와 이 요청이 소유할 identifier를 함께 구분한다.
    const runId = new Set(specs.map(s => `phase-${timer.id}-${s.absMs}`));
    phaseNotifRunId.current.set(timer.id, runId);
    // 같은 경계는 고정 ID로 교체한다. 취소를 보내면 15초가 지나 새 예약 뒤에 지워질 수 있다.
    const oldIds = phaseNotifMap.current.get(timer.id) || [];
    phaseNotifMap.current.delete(timer.id);
    for (const pid of oldIds) {
      if (phaseNotifRunId.current.get(timer.id) !== runId) return;
      if (runId.has(pid)) continue;
      try { await Notifications.cancelScheduledNotificationAsync(pid); } catch {}
    }
    // 맵에 없는 잔여 예약까지 저장소 스캔으로 청소 — 액티비티 재생성/강제종료 복원 후에는
    // 맵이 비어 있어 이전 세션의 예약 세트가 살아남고, 페이즈 시각은 벽시계 기준 결정적이라
    // 재예약마다 같은 시각의 알림이 한 장씩 쌓여 중복 발송됐다 (shouldAbort로 최신 호출 세트 보호)
    await cancelTaggedNotifs(timer.id, ['phase'], () => phaseNotifRunId.current.get(timer.id) !== runId, runId);
    // 취소하는 동안 더 최신 호출이 들어왔거나 전체 알림이 꺼졌으면 중단 (그쪽이 새로 예약함 / 끄기가 지움)
    if (phaseNotifRunId.current.get(timer.id) !== runId) return;
    if (!settingsRef.current.notifEnabled || (stillWanted && !stillWanted())) return;

    // 모든 알림을 병렬 예약 (Promise.all)
    // — 순차 await 시 scheduleNotificationAsync 호출마다 누적 지연이 발생해
    //   나중 페이즈 알림일수록 secFromNow/Date가 밀리는 문제를 방지
    // — 각 msFromNow/secFromNow를 동시(동기)에 계산하므로 기준 시각이 동일
    const now = Date.now(); // 모든 스펙의 기준 시각을 한 번에 고정
    const ids = (await Promise.all(
      specs.map(async ({ absMs, title, body }) => {
        const msFromNow = absMs - now;
        if (msFromNow <= 0) return null;
        // Android: DATE 절대시각 트리거 (exact alarm)
        // iOS: TIME_INTERVAL 트리거 → expo-notifications DATE→Int() ms 잘림 버그 우회
        const secFromNow = Math.max(1, Math.ceil(msFromNow / 1000));
        const trigger = Platform.OS === 'android'
          ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(absMs), channelId: 'timer-complete' }
          : { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: secFromNow };
        return Notifications.scheduleNotificationAsync({
          // 페이즈 경계 시각 기반 고정 identifier — 전환 순간의 즉시 알림(fireNotif)이 같은
          // id로 발송돼 이 알림을 교체한다 (예약분 취소가 발화와 레이스로 져도 중복 없음).
          // absMs와 전환의 next.resumedAt은 같은 산식(phaseEndAtMs, 불변식 2)이라 정확히 일치
          identifier: `phase-${timer.id}-${absMs}`,
          content: { title, body, data: { kind: 'phase', timerId: timer.id }, sound: 'default', vibrate: [0, 300, 100, 300], ...(Platform.OS === 'android' && { channelId: 'timer-complete' }) },
          trigger,
        }).catch(() => null);
      })
    )).filter(Boolean);

    // 15초 뒤 큐가 넘어가면 이전 응답이 새 예약보다 늦을 수 있다. 같은 경계의 ID는 새 요청 소유다.
    const current = phaseNotifRunId.current.get(timer.id);
    const superseded = current !== runId;
    const timerStillActive = timersRef.current.some(
      t => t.id === timer.id && (t.status === 'running' || t.status === 'paused')
    );
    const notWanted = !settingsRef.current.notifEnabled || (stillWanted && !stillWanted());
    if (superseded || !timerStillActive || notWanted) {
      const stale = ids.filter(id => !superseded || !current?.has(id));
      await Promise.all(stale.map(id => Notifications.cancelScheduledNotificationAsync(id).catch(() => {})));
      return;
    }

    if (ids.length > 0) phaseNotifMap.current.set(timer.id, ids);

    // 시험 강도(안드): 화면 고정 중 알림 소리/진동 차단 대비 — 각 페이즈 시각에 네이티브 진동 알람 병행
    // (리시버가 고정 중일 때만 울리므로 고정 해제 상태에선 일반 알림만 울림)
    if (Platform.OS === 'android' && (settingsRef.current.ultraFocusLevel || 'normal') === 'exam') {
      (lockAlarmIds.current.get(timer.id) || []).forEach(aid => cancelLockAlarm(aid));
      const aids = [];
      specs.forEach(({ absMs }, i) => {
        if (absMs <= now) return;
        const aid = `pin-${timer.id}#${i}`;
        scheduleLockAlarm(aid, absMs);
        aids.push(aid);
      });
      lockAlarmIds.current.set(timer.id, aids);
    }
  };

  // ═══ 플래너 리마인더 알림 예약 ═══
  // 고정 일정 종료 + 10분 후에 미완료 계획이 있으면 알림 예약
  const schedulePlannerReminders = useCallback(async () => {
    // 기존 플래너 알림 모두 취소
    for (const id of plannerNotifIds.current) {
      try { await Notifications.cancelScheduledNotificationAsync(id); } catch {}
    }
    plannerNotifIds.current = [];

    if (!settingsRef.current.notifEnabled) return;
    if (!settingsRef.current.plannerNotifEnabled) return;
    const ws = weeklyScheduleRef.current;
    if (!ws || !ws.enabled) return;

    const dayKeys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const dayKey = dayKeys[new Date().getDay()];
    const dayData = ws[dayKey];
    if (!dayData) return;

    const now = Date.now();
    const today = getToday();
    // '이번 주만' 계획은 해당 주에만 알림 대상 + '이번 주만 삭제'(skipWeeks)된 주는 제외
    const wkStart = getWeekStartStr(0);
    const activePlans = (dayData.plans || []).filter(p => (!p.onlyWeek || p.onlyWeek === wkStart) && !(p.skipWeeks && p.skipWeeks.includes(wkStart)));
    const activeFixed = (dayData.fixed || []).filter(f => (!f.onlyWeek || f.onlyWeek === wkStart) && !(f.skipWeeks && f.skipWeeks.includes(wkStart)));

    // 1) 고정 일정 종료 + 10분 후 알림 (미완료 계획 있을 때만, 이번 주 휴무 고정일정 제외)
    if (activeFixed.length && activePlans.length) {
      for (const fixed of activeFixed) {
        if (!fixed.end) continue;
        const [endH, endM] = fixed.end.split(':').map(Number);
        const endDate = new Date();
        endDate.setHours(endH, endM, 0, 0);
        const triggerMs = endDate.getTime() + 10 * 60 * 1000;
        if (triggerMs <= now) continue;

        const hasIncompletePlan = activePlans.some(plan => {
          const doneSec = sessionsRef.current
            .filter(s => s.date === today && s.planId === plan.id)
            .reduce((sum, s) => sum + (s.durationSec || 0), 0);
          return doneSec < (plan.targetMin || 0) * 60 * 0.8;
        });
        if (!hasIncompletePlan) continue;

        try {
          const trigger = Platform.OS === 'android'
            ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(triggerMs), channelId: 'timer-complete' }
            : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(triggerMs) };
          const id = await Notifications.scheduleNotificationAsync({
            // 고정 identifier: 리마운트로 id 목록이 유실돼도 재예약이 이전 예약을 대체 (중복 방지)
            identifier: `planner-fixedend-${fixed.id || fixed.label}`,
            content: {
              title: '공부 계획 알림',
              body: `${fixed.label} 끝! 오늘 남은 계획 확인해볼까요?`,
              sound: 'default',
              ...(Platform.OS === 'android' && { channelId: 'timer-complete' }),
            },
            trigger,
          });
          plannerNotifIds.current.push(id);
        } catch {}
      }
    }

    // 2) 공부 계획 시작 알림 — 시작 10분 전 + 정각 (시간 배치된 계획만)
    for (const plan of activePlans) {
      if (!plan.start) continue;
      const [startH, startM] = plan.start.split(':').map(Number);
      const startDate = new Date();
      startDate.setHours(startH, startM, 0, 0);
      const startMs = startDate.getTime();

      // 이미 완료한 계획은 알림 스킵
      const doneSec = sessionsRef.current
        .filter(s => s.date === today && s.planId === plan.id)
        .reduce((sum, s) => sum + (s.durationSec || 0), 0);
      if (doneSec >= (plan.targetMin || 0) * 60 * 0.8) continue;

      // 10분 전
      const tenMinBeforeMs = startMs - 10 * 60 * 1000;
      if (tenMinBeforeMs > now) {
        try {
          const trigger = Platform.OS === 'android'
            ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(tenMinBeforeMs), channelId: 'timer-complete' }
            : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(tenMinBeforeMs) };
          const id = await Notifications.scheduleNotificationAsync({
            identifier: `planner-pre-${plan.id}`,
            content: {
              title: '공부 시작 10분 전',
              body: `${plan.label} 시작 10분 남았어요! 준비해볼까요?`,
              sound: 'default',
              ...(Platform.OS === 'android' && { channelId: 'timer-complete' }),
            },
            trigger,
          });
          plannerNotifIds.current.push(id);
        } catch {}
      }

      // 정각
      if (startMs > now) {
        try {
          const trigger = Platform.OS === 'android'
            ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(startMs), channelId: 'timer-complete' }
            : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(startMs) };
          const id = await Notifications.scheduleNotificationAsync({
            identifier: `planner-start-${plan.id}`,
            content: {
              title: '⏰ 공부 시작!',
              body: `${plan.label} 시작 시간이에요! 지금 바로 시작해볼까요?`,
              sound: 'default',
              ...(Platform.OS === 'android' && { channelId: 'timer-complete' }),
            },
            trigger,
          });
          plannerNotifIds.current.push(id);
        } catch {}
      }
    }
  }, []);

  // ═══ 공부 리마인더 알림 예약 ═══
  // 매일 설정 시각에 "오늘 아직 공부 안 했어!" + 연속 끊김 위기 알림
  const scheduleStudyReminders = useCallback(async () => {
    // 기존 리마인더 취소 (고정 identifier — 리마운트로 세션이 바뀌어도 정리됨)
    for (const id of ['reminder-daily', 'reminder-streak']) {
      try { await Notifications.cancelScheduledNotificationAsync(id); } catch {}
    }

    const s = settingsRef.current;
    if (!s.notifEnabled) return;

    const now = new Date();
    const todayStr = getToday();
    const hasTodaySession = sessionsRef.current.some(sess => sess.date === todayStr && sess.durationSec > 0);
    const streak = currentStreak(s.streak, s.lastStudyDate, todayStr);

    // 1) 매일 공부 리마인더
    if (s.dailyReminderEnabled) {
      const triggerDate = new Date();
      triggerDate.setHours(s.dailyReminderHour, s.dailyReminderMin, 0, 0);
      // 이미 지난 시간이면 내일로
      if (triggerDate.getTime() <= now.getTime()) triggerDate.setDate(triggerDate.getDate() + 1);
      // 오늘 이미 공부했고 트리거가 오늘이면 스킵 (내일로)
      if (hasTodaySession && toDateStr(triggerDate) === todayStr) {
        triggerDate.setDate(triggerDate.getDate() + 1);
      }
      const dailyStreak = currentStreak(s.streak, s.lastStudyDate, toDateStr(triggerDate));
      try {
        const trigger = Platform.OS === 'android'
          ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: triggerDate, channelId: 'timer-complete' }
          : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: triggerDate };
        await Notifications.scheduleNotificationAsync({
          identifier: 'reminder-daily',
          content: {
            title: '오늘 공부 시작해볼까?',
            body: dailyStreak > 0 ? `${dailyStreak}일 연속 공부 중! 오늘도 이어가자!` : '잠깐이라도 좋으니 시작해봐!',
            sound: 'default',
            ...(Platform.OS === 'android' && { channelId: 'timer-complete' }),
          },
          trigger,
        });
      } catch {}
    }

    // 2) 연속 끊김 위기 알림 (streak >= 5일 이상이고, 오늘 아직 공부 안 했을 때)
    if (s.streakReminderEnabled && streak >= 5 && s.lastStudyDate !== todayStr && !hasTodaySession) {
      const triggerDate = new Date();
      triggerDate.setHours(21, 30, 0, 0); // 밤 9시 30분 고정
      if (triggerDate.getTime() <= now.getTime()) return; // 이미 지남
      try {
        const trigger = Platform.OS === 'android'
          ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: triggerDate, channelId: 'timer-complete' }
          : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: triggerDate };
        await Notifications.scheduleNotificationAsync({
          identifier: 'reminder-streak',
          content: {
            title: '연속 공부 끊길 위기!',
            body: `${streak}일 연속이 오늘 끊겨요! 잠깐이라도 공부하자!`,
            sound: 'default',
            ...(Platform.OS === 'android' && { channelId: 'timer-complete' }),
          },
          trigger,
        });
      } catch {}
    }
  }, []);

  // 주간 공부 리포트 알림 예약 — 이번 주(일~토) 토요일 밤 11시 발송 (설정 문구도 「토요일 밤」, 2026-11-24 정정)
  const scheduleWeeklyReport = useCallback(async () => {
    // 고정 identifier로 취소 — 리마운트로 세션이 바뀌어도 정리됨
    await Notifications.cancelScheduledNotificationAsync('report-weekly').catch(() => {});
    const sett = settingsRef.current;
    if (!sett.weeklyReportEnabled || !sett.notifEnabled) return;

    const now = new Date();
    const thisSunday = new Date(now);
    thisSunday.setDate(now.getDate() - now.getDay()); // 이번 주 일요일(주 시작) — 앱 전반 일요일 기준 통일
    thisSunday.setHours(0, 0, 0, 0);

    const thisWeekDates = []; // 일~토
    for (let i = 0; i < 7; i++) {
      const d = new Date(thisSunday);
      d.setDate(thisSunday.getDate() + i);
      thisWeekDates.push(toDateStr(d));
    }

    const thisWeekSessions = sessionsRef.current.filter(sess => thisWeekDates.includes(sess.date));
    const totalSec = thisWeekSessions.reduce((sum, sess) => sum + (sess.durationSec || 0), 0);
    if (totalSec === 0) return;

    const lastWeekDates = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(thisSunday);
      d.setDate(thisSunday.getDate() - 7 + i);
      lastWeekDates.push(toDateStr(d));
    }
    const lastWeekSessions = sessionsRef.current.filter(sess => lastWeekDates.includes(sess.date));
    const lastWeekTotal = lastWeekSessions.reduce((sum, sess) => sum + (sess.durationSec || 0), 0);

    const totalHours = Math.floor(totalSec / 3600);
    const totalMins = Math.floor((totalSec % 3600) / 60);
    const timeStr = totalHours > 0 ? `${totalHours}시간 ${totalMins}분` : `${totalMins}분`;
    const studyDays = thisWeekDates.filter(d =>
      sessionsRef.current.some(sess => sess.date === d && (sess.durationSec || 0) > 0)
    ).length;

    let compStr = '';
    if (lastWeekTotal > 0) {
      const diffMins = Math.round((totalSec - lastWeekTotal) / 60);
      if (diffMins > 0) compStr = ` · 지난주보다 ${diffMins}분 ↑`;
      else if (diffMins < 0) compStr = ` · 지난주보다 ${Math.abs(diffMins)}분 ↓`;
    }

    const fireAt = new Date(thisSunday);       // 주 시작(일) + 6 = 이번 주 토요일
    fireAt.setDate(thisSunday.getDate() + 6);
    fireAt.setHours(23, 0, 0, 0);              // 토요일 밤 23시 발송 (주 마지막 날)
    if (fireAt.getTime() <= Date.now()) return;

    try {
      const trigger = Platform.OS === 'android'
        ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: fireAt, channelId: 'report' }
        : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: fireAt };
      await Notifications.scheduleNotificationAsync({
        identifier: 'report-weekly',
        content: {
          title: '이번 주 공부 리포트',
          body: `총 ${timeStr} · ${studyDays}일 공부${compStr}`,
          data: { type: 'weeklyReport' },
          sound: 'default',
        },
        trigger,
      });
    } catch {}
  }, []);

  // 월간 공부 리포트 알림 예약 — 이번 달 마지막 날 밤 11시 발송
  const scheduleMonthlyReport = useCallback(async () => {
    // 고정 identifier로 취소 — 리마운트로 세션이 바뀌어도 정리됨
    await Notifications.cancelScheduledNotificationAsync('report-monthly').catch(() => {});
    const sett = settingsRef.current;
    if (!sett.monthlyReportEnabled || !sett.notifEnabled) return;

    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();

    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const thisMonthDates = [];
    for (let d = 1; d <= daysInMonth; d++) {
      thisMonthDates.push(`${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    }

    const thisMonthSessions = sessionsRef.current.filter(sess => thisMonthDates.includes(sess.date));
    const totalSec = thisMonthSessions.reduce((sum, sess) => sum + (sess.durationSec || 0), 0);
    if (totalSec === 0) return;

    const lastMonth = month === 0 ? 11 : month - 1;
    const lastMonthYear = month === 0 ? year - 1 : year;
    const daysInLastMonth = new Date(lastMonthYear, lastMonth + 1, 0).getDate();
    const lastMonthDates = [];
    for (let d = 1; d <= daysInLastMonth; d++) {
      lastMonthDates.push(`${lastMonthYear}-${String(lastMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    }
    const lastMonthSessions = sessionsRef.current.filter(sess => lastMonthDates.includes(sess.date));
    const lastMonthTotal = lastMonthSessions.reduce((sum, sess) => sum + (sess.durationSec || 0), 0);

    const studyDays = thisMonthDates.filter(d =>
      sessionsRef.current.some(sess => sess.date === d && (sess.durationSec || 0) > 0)
    ).length;

    const totalHours = Math.floor(totalSec / 3600);
    const totalMins = Math.floor((totalSec % 3600) / 60);
    const timeStr = totalHours > 0 ? `${totalHours}시간 ${totalMins}분` : `${totalMins}분`;

    let compStr = '';
    if (lastMonthTotal > 0) {
      const diffHours = Math.round((totalSec - lastMonthTotal) / 3600);
      if (diffHours > 0) compStr = ` · 지난달보다 ${diffHours}시간 ↑`;
      else if (diffHours < 0) compStr = ` · 지난달보다 ${Math.abs(diffHours)}시간 ↓`;
    }

    const lastDayOfMonth = new Date(year, month + 1, 0);
    lastDayOfMonth.setHours(23, 0, 0, 0);
    if (lastDayOfMonth.getTime() <= Date.now()) return;

    const MONTH_NAMES = ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'];
    try {
      const trigger = Platform.OS === 'android'
        ? { type: Notifications.SchedulableTriggerInputTypes.DATE, date: lastDayOfMonth, channelId: 'report' }
        : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: lastDayOfMonth };
      await Notifications.scheduleNotificationAsync({
        identifier: 'report-monthly',
        content: {
          title: `${MONTH_NAMES[month]} 공부 리포트`,
          body: `총 ${timeStr} · ${studyDays}일 공부${compStr}`,
          data: { type: 'monthlyReport' },
          sound: 'default',
        },
        trigger,
      });
    } catch {}
  }, []);

  // 타이머 조작
  const addTimer = useCallback((opts) => {
    // 랩타이머: 단일 제약 없이 바로 시작 (집중모드 불필요)
    if (opts.type === 'lap') {
      const startedAt = Date.now();
      const t = { id: generateId('tmr_'), type: 'lap', label: opts.label || '타이머', subjectId: null, color: opts.color || '#6C5CE7', totalSec: 0, elapsedSec: 0, status: 'paused', pauseCount: 0, createdAt: startedAt, startedAt, pomoPhase: 'work', pomoSet: 0, pomoWorkMin: 25, pomoBreakMin: 5, result: null, laps: [], resumedAt: null, elapsedSecAtResume: 0 };
      setTimers(prev => [...prev, t]);
      return t;
    }
    // 기록을 못 읽은 실행에서는 시작하지 않는다 — 공부한 것을 저장할 수 없다
    if (isUnreadable('SESSIONS')) { showToastCustom(UNREAD_START_MSG, 'paengi'); return null; }
    // 단일 타이머 제약
    const hasActive = timersRef.current.some(t => t.type !== 'lap' && (t.status === 'running' || t.status === 'paused'));
    if (hasActive) { showToastCustom('실행 중인 타이머가 있어요!', 'paengi'); return null; }

    const doStart = () => {
      const startedAt = Date.now();
      const t = {
        id: generateId('tmr_'), type: opts.type || 'free', label: opts.label || '타이머',
        subjectId: opts.subjectId || null, color: opts.color || '#FF6B9D', totalSec: opts.totalSec || 0,
        elapsedSec: 0, status: 'running', pauseCount: 0, createdAt: startedAt, startedAt,
        pomoPhase: 'work', pomoSet: 0, pomoWorkMin: opts.pomoWorkMin || 25, pomoBreakMin: opts.pomoBreakMin || 5,
        result: null, laps: [], planId: opts.planId || null, todoId: opts.todoId || null, resumedAt: startedAt, elapsedSecAtResume: 0,
      };
      if (t.type === 'countdown' && t.totalSec > 0) scheduleTimerNotif(t.id, t.label, t.totalSec);
      else if (t.type === 'pomodoro') scheduleAllPhaseNotifs(t);
      else if (t.type === 'free') scheduleCapNotif(t);
      setTimers(prev => [...prev, t]);
      showToast('start');
    };

    // 모드 미선택이면 3지 선택 팝업 (requestModeSelect와 같은 규칙 — 세션당 1회)
    // 알림 권한을 아직 안 물었으면 그보다 먼저 묻는다 (askNotifThen, 2026-12-15)
    // 받아들였으면 true, 묻는 중이라 버려졌으면 false — 부르는 쪽이 시작되지 않은 타이머 화면으로 넘어가지 않게
    // (2026-12-16 재검토 P3. 막혀서 시작 못 한 경우는 위처럼 null, 랩 타이머는 타이머 객체 그대로)
    return askNotifThen(() => {
      if (!focusModeRef.current) setPendingModeAction(() => doStart);
      else doStart();
    });
  }, []);

  const startFromPlan = useCallback((plan) => {
    const today = getToday();
    const doneSec = sessionsRef.current
      .filter(s => s.date === today && s.planId === plan.id)
      .reduce((sum, s) => sum + (s.durationSec || 0), 0);
    const targetSec = plan.targetMin * 60;
    const remainingSec = Math.max(0, targetSec - doneSec);
    if (remainingSec < 60) {
      showToastCustom('이미 목표 달성한 계획이에요!', 'toru');
      return;
    }
    addTimer({
      type: 'countdown',
      label: plan.label,
      color: plan.color,
      subjectId: plan.subjectId || null,
      totalSec: remainingSec,
      planId: plan.id,
    });
  }, [addTimer]);

  const pauseTimer = useCallback((id) => {
    // 울트라모드: 일시정지 차단
    if (settingsRef.current.ultraFocusLevel === 'exam' && focusModeRef.current === 'screen_on') {
      showToastCustom('울트라모드에서는 일시정지할 수 없어요!', 'toru');
      return;
    }
    // ★지금까지 경과를 확정하고 초 미만은 누적에 남긴다 — 마지막 틱 값을 쓰면 일시정지마다 최대 1초가 사라졌다 (점검 1-6)
    const now = Date.now();
    // 목표에 닿은 그 순간의 일시정지는 멈추지 않는다 — 틱이 곧 완료·전환을 처리한다. 멈추면 목표에 걸친 채
    // 멈춰 재개 뒤 완료가 늦고 뽀모도로 알림 예약이 비었다 (아스트라 P2-4)
    if (reachedPhaseTarget(timersRef.current.find(t => t.id === id), now)) return;
    cancelTimerNotif(id); // 예약 알림 취소
    const pauseOne = t => t.id === id && !reachedPhaseTarget(t, now) ? {
      // pausedAt: 멈춘 채 끝내면 이때가 공부의 실제 끝이다 (재검토 3 P2-1)
      ...t, status: 'paused', pauseCount: t.pauseCount + 1, pausedAt: now,
      elapsedSec: (settleElapsed(t, now) || t).elapsedSec, elapsedSecAtResume: pauseCarrySec(t, now), resumedAt: null,
    } : t;
    // ref에도 바로 반영한다 — 상태가 반영되기 전에 백그라운드로 들어가면 재예약이 옛 「실행 중」을 읽어
    // 멈춘 타이머에 페이즈 알림을 다시 걸었다 (점검 묶음 2 재검토 2 P2-1). 다음 렌더가 같은 값으로 덮는다
    timersRef.current = timersRef.current.map(pauseOne);
    setTimers(prev => prev.map(pauseOne));
  }, []);
  const resumeTimer = useCallback((id) => {
    // 남은 시간으로 알림 재예약 — 재개한 모습(재개 시각·누적)으로 건다. 멈춘 모습(resumedAt 없음)으로 걸면
    // 기준 시각이 예약을 실제로 계산하는 때가 되어, 예약 큐에서 기다린 만큼 알림이 늦게 울렸다 (점검 묶음 2 재검토 2 P2-2)
    const t = timersRef.current.find(t => t.id === id);
    const resumeAt = Date.now();
    if (t && t.status === 'paused') {
      const live = { ...t, status: 'running', resumedAt: resumeAt, elapsedSecAtResume: restartsFresh(t) ? 0 : preciseElapsedSec(t, resumeAt) };
      if (t.type === 'countdown') {
        scheduleTimerNotif(id, t.label, getRealRemainingSec(live));
      } else if (t.type === 'pomodoro' || t.type === 'sequence') {
        scheduleAllPhaseNotifs(live);
      } else if (t.type === 'free') {
        scheduleCapNotif(live);
      }
    }
    // ★리셋된(한 번도 안 돈) 타이머를 시작하면 시작 시각을 새로 찍는다 (2026-12-02 아스트라 검증).
    //   리셋은 pomoSet·seqIndex만 0으로 돌리고 startedAt을 남겨, 다시 완주한 세트가 앞 실행과 같은 dedupeKey
    //   (pomo|id|startedAt|0)를 받아 「이미 기록됨」으로 버려졌다 — 50분 공부가 25분 한 건으로 남았다(불변식 3).
    //   새 시각은 불변식 4(세션 날짜 = 시작일)에도 맞다. 일시정지했다 재개한 타이머는 resumedAt이 있어 그대로다
    const now = resumeAt;
    setTimers(prev => prev.map(t => t.id === id && t.status === 'paused' ? {
      // 남겨 둔 초 미만까지 이어 센다 (점검 1-6)
      ...t, status: 'running', resumedAt: now, pausedAt: null, elapsedSecAtResume: restartsFresh(t) ? 0 : preciseElapsedSec(t, now),
      ...(restartsFresh(t) ? freshStartPatch(t, now) : {}),
    } : t));
  }, []);

  // 결과 모달이 뜨지 않는 종료(5분 미만·휴식 페이즈)에는 아무 피드백도 없었다 (2026-08-04 제보).
  // 완료 카드('5분 미만 · 통계에 저장되지 않아요')를 그리던 `FocusScreen.renderTimer`가
  // 타이머 뷰 개편 때 호출부를 잃어 지금은 미사용이라, 화면에서 타이머만 조용히 사라진다.
  // 카드를 되살리는 건 별도 판단이고, 최소한 '왜 기록이 안 됐는지'는 알려준다.
  // ※판정은 timersRef(틱 캐시 ≤100ms)의 벽시계 경과 — 아래 setTimers 업데이터가 쓰는 값보다
  //   같거나 크므로, '미기록' 안내가 실제로는 기록된 세션에 뜨는 일은 없다
  // ★안내와 기록이 같은 값을 쓴다 — 호출부가 같은 now로 settleElapsed한 값을 기록에 쓴다 (점검 1-6)
  const stopFeedbackToast = (t, now = Date.now()) => {
    if (!t || t.type === 'lap' || t.status === 'completed') return;
    const inBreak = inStudyBreak(t);
    if (inBreak) { showToastCustom('휴식을 끝냈어요 · 휴식 시간은 기록하지 않아요', 'toru'); return; }
    const el = settleElapsed(t, now).elapsedSec;
    const minRec = (t.planId || t.todoId) ? 30 : 300; // 불변식 7
    // 1분 미만은 초로 말한다 — 45초를 기록하고 「0분 기록했어요」라고 하면 저장이 안 된 줄 안다 (점검 5-2)
    if (el < minRec) showToastCustom(`${formatRecordedDuration(el)} · ${minRec === 30 ? '30초' : '5분'} 미만이라 기록되지 않았어요`, 'paengi');
    else if (el < RESULT_MODAL_MIN_SEC) showToastCustom(`${formatRecordedDuration(el)} 기록했어요`, 'toru');
  };

  const stopTimer = useCallback((id, opts = {}) => {
    const timer = timersRef.current.find(t => t.id === id);
    const now = Date.now();
    // 앞 세트를 다 기록한 채 되살아난 뽀모도로는 멈춘 세트를 기록하기 전에 묻는다 (재검토 6 P1-1).
    // 모아 둔 세트가 없는 타이머(거의 전부)는 기록을 훑지 않는다
    const askSec = opts.asked || !timer?.heldSets?.length ? 0 : staleHeldStop(timer, sessionsRef.current, now);
    if (askSec > 0) {
      // 묻는 동안 멈춰 둔다 — 창을 보는 동안 시간이 더해지거나 다음 페이즈로 넘어가 다른 세트를 기록했다
      // (재검토 7 P1-1·P1-2). 사용자가 누른 일시정지가 아니라서 일시정지 횟수는 세지 않는다
      const freezing = timer.status === 'running' && !reachedPhaseTarget(timer, now);
      if (freezing) {
        cancelTimerNotif(id);
        const freeze = t => t.id === id && t.status === 'running' ? {
          ...t, status: 'paused', pausedAt: now,
          elapsedSec: settleElapsed(t, now).elapsedSec, elapsedSecAtResume: pauseCarrySec(t, now), resumedAt: null,
        } : t;
        timersRef.current = timersRef.current.map(freeze);
        setTimers(prev => prev.map(freeze));
      }
      const run = `${timer.startedAt}|${timer.pomoSet}|${timer.pomoPhase}`;
      // 물을 때 멈춰 둔 그 모습이어야 답을 쓴다 — 그사이 다시 재개했으면 그 뒤 공부까지 기록하거나 버렸다 (재검토 8 P2)
      const pausedAt = freezing ? now : timer.pausedAt;
      const answer = (skip) => {
        const cur = timersRef.current.find(t => t.id === id);
        if (!cur || cur.status === 'completed') return; // 그사이 다른 길로 끝났다 — 기록도 안내도 하지 않는다
        if (`${cur.startedAt}|${cur.pomoSet}|${cur.pomoPhase}` !== run || cur.status !== 'paused' || cur.pausedAt !== pausedAt) {
          showToastCustom('그사이 타이머가 바뀌었어요 · 종료를 다시 눌러 주세요', 'paengi');
          return;
        }
        stopTimer(id, { asked: true, skip });
      };
      Alert.alert(
        '이 세트도 기록할까요?',
        `앞 세트는 이미 기록했어요. 지금 멈춘 세트 ${formatRecordedDuration(askSec)}를 공부한 것으로 기록할까요?\n\n그사이 직접 넣은 공부 시간이 있다면 같은 시간이 두 번 들어갈 수 있어요.`,
        [
          { text: '기록 안 함', style: 'destructive', onPress: () => answer(true) },
          { text: '기록하기', onPress: () => answer(false) },
        ],
        { cancelable: false },
      );
      return;
    }
    lounge.endWork(timer);
    cancelTimerNotif(id);
    if (opts.skip) showToastCustom('이 세트는 기록하지 않고 멈췄어요', 'paengi');
    else stopFeedbackToast(timer, now);
    setTimers(prev => prev.map(t0 => {
      if (t0.id !== id) return t0;
      const t = settleElapsed(t0, now); // 안내와 같은 시각까지 경과를 확정 (점검 1-6)
      // 휴식 페이즈 중 중지 → 휴식 시간을 공부 세션으로 기록하지 않음 (work 페이즈는 flip 시 이미 기록됨)
      const inBreakPhase = inStudyBreak(t);
      if (!opts.skip && t.type !== 'lap' && !inBreakPhase && (t.elapsedSec >= 300 || ((t.planId || t.todoId) && t.elapsedSec >= 30)) && t.status !== 'completed') {
        const mode = focusModeRef.current || 'screen_off';
        const ufState = ultraRef.current;
        // 연속모드는 항목 기준 카운트다운으로 기록 (seqFlip/cancelSequence와 동일 규칙 — 밀도 공식·통계 라벨 일관)
        const recType = t.type === 'sequence' ? 'countdown' : t.type;
        const sessId = recordSessionInternal({ subjectId: t.subjectId, label: t.label, startedAt: recordStartedAt(t), durationSec: t.elapsedSec, mode: recType, pauseCount: t.pauseCount, focusMode: mode, exitCount: mode === 'screen_on' ? (ufState.exitCount || 0) : 0, timerType: recType, completionRatio: recType === 'countdown' ? Math.min(1, t.elapsedSec / Math.max(1, t.totalSec)) : 1, pomoSets: t.pomoSet || 0, planId: t.planId || null, todoId: t.todoId || null, dedupeKey: `complete|${t.id}|${t.startedAt}`, ...spanEndFields(studyEndAt(t, now)) });
        const result = calcResult(t, t.elapsedSec, { seqPartial: true });
        // 완료 결과 모달 트리거 (랩 제외)
        // 할일 타이머(todoId)는 planId가 주입돼 있어도 계획 게이트를 건너뛰고 할일 결과 모달을 띄운다 (위 stop 경로와 동일 규칙)
        if (t.elapsedSec >= RESULT_MODAL_MIN_SEC) {
          setCompletedResultData({
            timerId: t.id, result, isSeq: false, sessionId: sessId, todoId: t.todoId || null,
            ...planResultExtras(t, t.elapsedSec),
          });
        }
        return { ...t, status: 'completed', result, memoSessionId: sessId };
      }
      return { ...t, status: 'completed', result: t.result || calcResult(t, t.elapsedSec, { seqPartial: true }) };
    }));
  }, []);

  // 시퀀스 재시작/리셋 시 첫 항목 기준으로 되돌리는 필드 (label/totalSec 등은 진행하며 바뀜)
  const seqResetFields = (t) => t.type !== 'sequence' ? {} : {
    seqPhase: 'work', seqIndex: 0, seqSessionIds: [],
    label: t.seqItems?.[0]?.label ?? t.label, color: t.seqItems?.[0]?.color ?? t.color,
    subjectId: t.seqItems?.[0]?.subjectId ?? null, totalSec: t.seqItems?.[0]?.totalSec ?? t.totalSec,
  };

  const restartTimer = useCallback((id) => {
    const now = Date.now();
    const t = timersRef.current.find(t => t.id === id);
    if (t) {
      const restarted = { ...t, elapsedSec: 0, status: 'running', pauseCount: 0, pomoPhase: 'work', pomoSet: 0, result: null, laps: [], startedAt: now, resumedAt: now, elapsedSecAtResume: 0, ...seqResetFields(t) };
      if (t.type === 'countdown' && t.totalSec > 0) scheduleTimerNotif(id, t.label, t.totalSec);
      else if (t.type === 'pomodoro' || t.type === 'sequence') scheduleAllPhaseNotifs(restarted);
      else if (t.type === 'free') scheduleCapNotif(restarted);
    }
    setTimers(prev => prev.map(t => t.id === id ? { ...t, elapsedSec: 0, status: 'running', pauseCount: 0, pomoPhase: 'work', pomoSet: 0, heldSets: undefined, pausedAt: null, result: null, laps: [], startedAt: now, resumedAt: now, elapsedSecAtResume: 0, ...seqResetFields(t) } : t));
    showToast('start');
  }, []);

  const resetTimer = useCallback((id) => {
    cancelTimerNotif(id); // 예약 알림 취소
    setTimers(prev => prev.map(t => t.id === id ? { ...t, elapsedSec: 0, status: 'paused', pauseCount: 0, pomoPhase: 'work', pomoSet: 0, heldSets: undefined, pausedAt: null, result: null, laps: [], resumedAt: null, elapsedSecAtResume: 0, ...seqResetFields(t) } : t));
  }, []);

  const removeTimer = useCallback((id) => {
    const timer = timersRef.current.find(t => t.id === id);
    lounge.endWork(timer);
    cancelTimerNotif(id); // 예약 알림 취소
    // 삭제해도 ■ 종료와 같은 기준으로 기록한다 — 할 일·계획은 30초, 나머지는 5분(불변식 7).
    // 판단·안내·기록이 같은 시각까지 확정한 경과를 쓴다 (점검 1-6)
    const now = Date.now();
    const keeps = (t) => !!t && t.type !== 'lap' && !inStudyBreak(t)
      && (t.status === 'running' || t.status === 'paused')
      && settleElapsed(t, now).elapsedSec >= ((t.planId || t.todoId) ? 30 : 300);
    if (keeps(timer)) stopFeedbackToast(timer, now); // 결과 창이 안 뜨는 5분 미만 기록은 알려 준다
    setTimers(prev => {
      const t = settleElapsed(prev.find(timer => timer.id === id), now);
      if (keeps(t)) {
        const mode = focusModeRef.current || 'screen_off';
        const ufState = ultraRef.current;
        // 연속모드는 항목 기준 카운트다운으로 기록 (stopTimer/seqFlip과 동일 규칙)
        const recType = t.type === 'sequence' ? 'countdown' : t.type;
        const sessionId = recordSessionInternal({
          subjectId: t.subjectId, label: t.label, startedAt: recordStartedAt(t),
          durationSec: t.elapsedSec, mode: recType, pauseCount: t.pauseCount,
          focusMode: mode, exitCount: mode === 'screen_on' ? (ufState.exitCount || 0) : 0,
          timerType: recType, completionRatio: recType === 'countdown' ? Math.min(1, t.elapsedSec / Math.max(1, t.totalSec)) : 1,
          pomoSets: t.pomoSet || 0, planId: t.planId || null, todoId: t.todoId || null,
          dedupeKey: `complete|${t.id}|${t.startedAt}`,
          ...spanEndFields(studyEndAt(t, now)), // 실제로 끝난 시각 — 멈춘 채 지우면 멈춘 때 (직접 입력 겹침 검사용)
        });
        if (t.elapsedSec >= RESULT_MODAL_MIN_SEC) {
          setCompletedResultData({ timerId: t.id, sessionId, isSeq: false,
            todoId: t.todoId || null, result: calcResult(t, t.elapsedSec, { seqPartial: true }) });
        }
      }
      return prev.filter(timer => timer.id !== id);
    });
    // deps에 recordSessionInternal을 넣으면 선언(아래쪽 const) 전 TDZ 접근 — Hermes는 통과하지만 스펙상 크래시
  }, []);

  // 랩 기록
  const addLap = useCallback((id) => {
    setTimers(prev => prev.map(t => {
      if (t.id !== id) return t;
      const lapNum = (t.laps || []).length + 1;
      const prevLapTime = t.laps?.length > 0 ? t.laps[t.laps.length - 1].totalTime : 0;
      return { ...t, laps: [...(t.laps || []), { num: lapNum, splitTime: t.elapsedSec - prevLapTime, totalTime: t.elapsedSec }] };
    }));
  }, []);

  // 토스트
  const [toast, setToast] = useState({ visible: false, message: '', char: 'toru' });
  const toastRef = useRef(null);
  // 안 보이는 동안(아이폰 배경)에는 지우지 않는다 — 받은 응원 같은 안내가 못 본 채 사라진다
  const hideToastLater = (wasHidden = false) => {
    toastRef.current = setTimeout(() => {
      if (iosInBackground()) hideToastLater(true);
      else if (wasHidden) hideToastLater(); // 돌아온 직후 — 처음부터 3초를 다시 센다
      else setToast(p => ({ ...p, visible: false }));
    }, 3000);
  };
  const showToast = useCallback((type) => {
    const msg = getRandomMessage(type); clearTimeout(toastRef.current);
    setToast({ visible: true, message: msg.text, char: msg.char });
    hideToastLater();
  }, []);
  const showToastCustom = useCallback((message, char = 'toru') => {
    clearTimeout(toastRef.current);
    setToast({ visible: true, message, char });
    hideToastLater();
  }, []);

  const [focusSoundPlaying, setFocusSoundPlaying] = useState(false);
  const soundPlayer = useMemo(() => createFocusMixPlayer({
    prepare: () => setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true }),
    open: source => createAudioPlayer(source),
    onPlaying: setFocusSoundPlaying,
    onError: () => showToastCustom('소리를 재생하지 못했어요. 다시 눌러 주세요.'),
    // ★iOS는 버릴 플레이어를 pause()하지 않는다 — pause()가 오디오 세션 끄기를 예약해 바꾼 새 소리가 안 났다 (focusMixPlayer 주석, 2026-12-09)
    pauseOnRelease: Platform.OS !== 'ios',
  }), [showToastCustom]);
  useLayoutEffect(() => { soundPlayer.setVolume(settings.soundVolume); }, [soundPlayer, settings.soundVolume]);
  useEffect(() => () => soundPlayer.dispose(), [soundPlayer]);
  const playFocusMix = useCallback(mix => {
    setSettings(prev => prev.focusMixId === mix.id ? prev : { ...prev, focusMixId: mix.id });
    soundPlayer.play(mix);
  }, [soundPlayer]);

  // 초기 로드
  useEffect(() => {
    (async () => {
      // (2026-11-24) 「알림 미허용 = 재설치」로 보고 정확 알람 안내를 다시 띄우던 분기를 걷어냈다.
      // 알림을 거부한 사람은 켤 때마다 미허용이라, 「나중에 하기」를 눌러도 안내가 계속 되살아났다.
      // Android 13+는 USE_EXACT_ALARM(app.config.js)이 자동 허용이라 재설치 뒤 다시 안내할 필요가 작다.
      // (2026-12-15) 알림 권한은 여기서 묻지 않는다 — 첫 타이머를 시작할 때 askNotifThen이 한 줄 설명과 함께 묻는다.
      // 켜자마자 설명 없이 OS 창이 떠서 거절하는 학생이 많았고, 거절해도 온보딩은 「알림 설정 완료」라고 했다(사용자 관점 점검).
      await lounge.hydrate();
      let [s, subj, sess, dd, td, cuf, fv, tl, rn] = await Promise.all([loadSettings(), loadSubjects(), loadSessions(), loadDDays(), loadTodos(), loadCountupFavs(), loadFavs(), loadTodoLog(), loadReviewNotes()]);
      // 형태 방어: 손상된 저장값(비배열 등)이 있으면 그 키만 무시 — .filter/.map 크래시로 앱이 먹통되는 것 방지
      if (s && (typeof s !== 'object' || Array.isArray(s))) s = null;
      if (!Array.isArray(subj)) subj = null;
      if (!Array.isArray(sess)) sess = null;
      if (!Array.isArray(dd)) dd = null;
      if (!Array.isArray(td)) td = null;
      if (cuf && !Array.isArray(cuf)) cuf = null;
      if (!Array.isArray(fv)) fv = null;
      if (Array.isArray(tl)) setTodoLog(tl);
      if (Array.isArray(rn)) setReviewNotes(rn);
      if (s) {
        // 마이그레이션
        if (s.ultraFocusStrict !== undefined && !s.ultraFocusLevel) {
          s.ultraFocusLevel = s.ultraFocusStrict ? 'exam' : 'focus';
          delete s.ultraFocusStrict;
        }
        if (s.ultraFocusEnabled !== undefined) delete s.ultraFocusEnabled;
        // 모드 선택 팝업 도입(2026-07-29): 기존 사용자는 온보딩에 선택 단계가 없어 저장값이
        // 'normal'인 사람이 대부분인데, 이는 의도적 선택이 아니라 손대지 않은 기본값이다.
        // 1회만 'focus'로 올려 팝업의 기본 선택이 '집중'이 되게 한다 (exam은 의도적 선택이라 유지).
        if (!s.modeAskIntro) {
          if (!s.ultraFocusLevel || s.ultraFocusLevel === 'normal') s.ultraFocusLevel = 'focus';
          s.modeAskIntro = true;
        }
        // schoolLevel 마이그레이션: 'elementary' → 'elementary_upper'
        if (s.schoolLevel === 'elementary') s.schoolLevel = 'elementary_upper';
        s = migrateSoundSettings(s);
        // 할일 시험 탭 기본 라벨 개명: 시험대비 → D-Day (구 기본값 그대로인 경우만 — 직접 바꾼 사용자는 유지)
        if (s.todoLabelExam === '시험대비') s.todoLabelExam = 'D-Day';
        if (sess && !isUnreadable('SESSIONS')) s = streakAfterSession(s, sess, null);
        setSettings({ ...DEFAULT_SETTINGS, ...s });
      } if (subj) setSubjects(subj);
      if (sess) { sessionsRef.current = sess; setSessions(sess); } if (dd) setDDays(dd);
      // 할일 매일 자동 초기화: 완료된 일반 항목 삭제, 반복 항목은 done만 리셋.
      // 「오늘」은 할 일의 하루(설정한 시각에 바뀜, 기본 새벽 4시) — 공부 기록의 자정과 다르다
      const mergedSettings = s ? { ...DEFAULT_SETTINGS, ...s } : DEFAULT_SETTINGS;
      const today = currentTodoDay(mergedSettings);
      // 못 한 일 기록 — 할 일이 손상돼 아래 리셋을 건너뛰어도 먼저 읽어 둔다(빈 상태로 자동 저장되면 기록이 지워진다)
      const tmRaw = await loadTodoMissed();
      const prevMissed = Array.isArray(tmRaw) ? tmRaw : [];
      setTodoMissed(prevMissed);
      if (td) {
        // 새 필드 마이그레이션 (기존 todo에 없는 필드 기본값 추가)
        let migrated = td.map(t => ({
          ...t,
          completedAt:  t.completedAt  ?? null,
          subjectId:    t.subjectId    ?? null,
          subjectLabel: t.subjectLabel ?? null,
          subjectColor: t.subjectColor ?? null,
          subjectIcon:  t.subjectIcon  ?? null,
          priority:     t.priority     ?? 'normal',
          scope:        t.scope        ?? 'today',
          ddayId:       t.ddayId       ?? null,
          memo:         t.memo         ?? '',
          isTemplate:   t.isTemplate   ?? false,
          repeatDays:   t.repeatDays   ?? null,
          templateId:   t.templateId   ?? null,
          createdDate:  t.createdDate  ?? null,
          dueDate:      t.dueDate      ?? null,
        }));
        // 드래그 정렬 도입 마이그레이션(일회성): 화면 정렬이 [완료, 우선순위]에서 [완료, 배열순서]로
        // 바뀌므로, 기존 배열을 우선순위로 한 번 안정 정렬해 업데이트 직후에도 보이는 순서를 유지
        if (!mergedSettings.todoOrderMigrated) {
          const pOrd = { high: 0, normal: 1, low: 2 };
          migrated = [...migrated].sort((a, b) => (pOrd[a.priority] ?? 1) - (pOrd[b.priority] ?? 1));
          setSettings(prev => ({ ...prev, todoOrderMigrated: true }));
        }
        // 고아 시험 할일 청소 (자가 치유): 과거 removeDDay가 exam 할일을 안 지워
        // 삭제된 시험의 할일이 잔존 — 기한 지난 것은 오늘 목록에 유령으로 계속 표시됐음
        // ★못 읽은 것을 근거로 지우지 않는다★ — D-Day를 못 읽으면 시험 할일이 전부 고아로 보인다
        const sweep = isUnreadable('DDAYS') ? { todos: migrated, swept: false } : sweepOrphanExamTodos(migrated, dd);
        migrated = sweep.todos;
        const orphanSwept = sweep.swept;
        // 일일 리셋 파이프라인 (규칙/구현: todoUtils.applyDailyTodoReset, 테스트 有)
        // — 지난날 반복 인스턴스 정리 + (날 바뀌었으면) 완료 항목 리셋 + 오늘 반복 인스턴스 생성
        // 설정(하루가 바뀌는 시각·마지막 리셋 날짜)이나 할 일·못 한 일을 못 읽었으면 통째로 건너뛴다
        const skipReset = ['SETTINGS', 'TODOS', 'TODO_MISSED'].some(isUnreadable);
        const needsReset = !skipReset && mergedSettings.lastTodoResetDate !== today;
        const { todos: finalTodos, changed, missed } = skipReset
          ? { todos: migrated, changed: false, missed: [] }
          : applyDailyTodoReset(migrated, {
            today, needsReset, endedDay: mergedSettings.lastTodoResetDate || null,
            startHour: todoDayStartHourOf(mergedSettings),
          });
        setTodos(finalTodos);
        // 못 한 일 — 넘어간 날 체크하지 못한 일을 남긴다(통계 탭 날짜 상세)
        const nextMissed = mergeTodoMissed(prevMissed, missed);
        if (nextMissed !== prevMissed) setTodoMissed(nextMissed);
        if (needsReset) {
          await saveTodos(finalTodos); // 크래시 대비 즉시 저장
          if (nextMissed !== prevMissed) await saveTodoMissed(nextMissed);
          setSettings(prev => ({ ...prev, lastTodoResetDate: today }));
        } else if (changed || orphanSwept) {
          // 같은 날 재실행의 자가 치유(지난날 중복 정리 등)도 즉시 저장
          await saveTodos(finalTodos);
        }
      }
      if (Array.isArray(cuf)) setCountupFavs(cuf);
      if (Array.isArray(fv)) setFavs(fv);
      const ws = await loadWeeklySchedule();
      if (ws && typeof ws === 'object' && !Array.isArray(ws)) {
        // '이번 주만'(onlyWeek) 계획/고정일정 중 지난 주 항목 정리
        const wkStart0 = getWeekStartStr(0);
        let wsChanged = false;
        const cleaned = { ...ws };
        // 지난 주 일회성(onlyWeek) 블록 제거 + 지난 주 건너뛰기(skipWeeks) 기록 정리 (무한 증가 방지)
        const hasStale = (arr) => (arr || []).some(b => (b.onlyWeek && b.onlyWeek < wkStart0) || (b.skipWeeks && b.skipWeeks.some(w => w < wkStart0)));
        const pruneStale = (arr) => (arr || [])
          .filter(b => !b.onlyWeek || b.onlyWeek >= wkStart0)
          .map(b => b.skipWeeks ? { ...b, skipWeeks: b.skipWeeks.filter(w => w >= wkStart0) } : b);
        ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].forEach(k => {
          const day = cleaned[k];
          if (!day) return;
          if (!hasStale(day.plans) && !hasStale(day.fixed)) return;
          wsChanged = true;
          cleaned[k] = { ...day, plans: pruneStale(day.plans), fixed: pruneStale(day.fixed) };
        });
        setWeeklySchedule(cleaned);
        if (wsChanged) saveWeeklySchedule(cleaned);
      }
      // 콜드 스타트 1회: 이전 프로세스의 잔여 예약 알람 제거 — 복원 재예약 전에 await로 순서 보장
      // (기존 모듈 스코프 fire-and-forget은 위젯 헤드리스에서도 돌고, 복원 예약과 순서도 비보장이었음)
      if (!staleNotifCleanupDone) {
        staleNotifCleanupDone = true;
        await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
      }
      // 이전 세션 타이머 복원 (앱 강제종료 대비)
      // 기록을 못 읽은 실행에서는 복원하지 않고 스냅샷을 그대로 둔다 — 복원한 공부를 저장할 곳이 없다
      const sessionsUnread = isUnreadable('SESSIONS');
      if (sessionsUnread) holdTimerSnapshot();
      const snapshot = sessionsUnread ? null : await loadTimerSnapshot();
      if (snapshot && snapshot.timers && snapshot.timers.length > 0) {
        const gap = Math.floor((Date.now() - (snapshot.savedAt || Date.now())) / 1000);
        const activeTimers = snapshot.timers.filter(t => t.status === 'running' || t.status === 'paused' || t.pendingResult);
        if (activeTimers.length > 0) {
          const now = Date.now();
          // 분기 결정은 timerCore.restoreTimerCore(순수, 테스트 有) — 여기선 부수효과만 수행
          const restored = activeTimers.map(t => {
            if (t.status === 'completed' && t.pendingResult) return t;
            // 이미 끝내 기록한 실행 — 스냅샷이 종료보다 뒤처졌다. 되살리면 같은 공부를 다시 센다 (점검 3-2)
            if (runAlreadyEnded(t, sessionsRef.current)) return null;
            const plan = restoreTimerCore(t, gap, now);
            if (plan.kind === 'complete') {
              // 앱이 꺼져 있는 동안 목표/상한 도달: 세션 기록 후 제거 (기록 없이 버리면 공부시간 유실).
              // 완료 직후~스냅샷 정리 사이에 죽은 경우는 영속 dedupe로 재기록 방지 (불변식 3)
              if (plan.record) {
                const sessionId = recordSessionInternal({
                  subjectId: t.subjectId, label: t.label, startedAt: t.startedAt,
                  durationSec: plan.durationSec, mode: plan.timerType, pauseCount: t.pauseCount || 0,
                  focusMode: 'screen_off', exitCount: 0, timerType: plan.timerType,
                  completionRatio: 1, planId: t.planId || null, todoId: t.todoId || null,
                  dedupeKey: `complete|${t.id}|${t.startedAt}`,
                  // 앱이 꺼진 동안 목표에 닿은 시각 (직접 입력 겹침 검사용, 재검토 P1-2)
                  ...spanEndFields(phaseEndAtMs(t, plan.durationSec, now)),
                });
                if (plan.durationSec >= RESULT_MODAL_MIN_SEC) {
                  setCompletedResultData({
                    timerId: t.id, sessionId, isSeq: false, todoId: t.todoId || null,
                    result: calcTimerResult(t, plan.durationSec, {
                      focusMode: 'screen_off', schoolLevel: mergedSettings.schoolLevel,
                    }),
                  });
                }
                showToastCustom(plan.capped
                  ? `${t.label} 5시간 자동 종료! 공부 기록을 저장했어요`
                  : `${t.label} 완료! 공부 기록을 저장했어요`, 'toru');
              }
              return null;
            }
            // 뽀모/연속: 죽어 있던 동안 지난 페이즈를 전진 (중간 세트 세션 기록 포함)
            if (plan.kind === 'fastforward') {
              const advanced = fastForwardPhases(plan.timer);
              if (plan.pauseAt == null) return advanced;
              // 이탈 시각까지 전진한 뒤에야 실제로 멈춘 과목·세트의 기록 열쇠를 알 수 있다.
              const paused = pauseForUltra(advanced, plan.pauseAt);
              return runAlreadyEnded(paused, sessionsRef.current) ? null : paused;
            }
            return plan.timer; // 'resume' | 'pause'
          }).filter(Boolean);
          setTimers(restored);
          // running으로 복원된 타이머 알림 재예약
          restored.forEach(t => {
            if (t.status !== 'running') return;
            if (t.type === 'countdown' && t.totalSec > 0) scheduleTimerNotif(t.id, t.label, getRealRemainingSec(t));
            else if (t.type === 'pomodoro' || t.type === 'sequence') scheduleAllPhaseNotifs(t);
            else if (t.type === 'free') scheduleCapNotif(t);
          });
          // (2026-11-24, 사용자 결정 C) 집중·울트라 모드였는데 앱이 종료돼 일반 모드로 이어지면 한 번 알린다.
          // 모드는 메모리 상태라 복원하지 않고, 앱 종료를 이탈로 세지도 않는다(화면 끔·잠금은 이탈이 아니라는 원칙과 같은 쪽).
          // 말없이 「일반」으로 바뀌면 버그처럼 보였다.
          if (snapshot.focusMode === 'screen_on' && restored.some(t => t.status === 'running' || t.status === 'paused')) {
            setTimeout(() => showToastCustom('앱이 종료돼서 일반 모드로 이어서 기록하고 있어요'), 1500);
          }
        }
        // 복원 세션/평가 저장 뒤 아래 스냅샷 effect가 정리 또는 갱신한다.
        // loading 중 여기서 지우면 복원 기록 저장 전에 다시 종료될 때 기록이 유실된다.
      }
      // 이전 세션의 Live Activity id 복원 (iOS) — 동기화 effect가 재사용/정리
      await initLiveActivity();
      setLoading(false);
      warnUnreadable();
    })();
  }, []);

  // 기록과 평가 대기는 함께 즉시 저장한다. 다른 설정의 디바운스에 밀리지 않는다.
  // ★쓰기가 실패하면 같은 목록으로 몇 번 더 해 본다 — 그동안 스냅샷은 앞으로 가지 않는다(storage.saveTimerSnapshot).
  //   기록이 바뀌면 새 목록으로 다시 시작한다 (점검 3-3)
  useEffect(() => {
    if (loading || restoring) return undefined;
    let cancelled = false;
    let retry = null;
    const attempt = async (n) => {
      // 백업 복원이 시작됐으면 옛 목록을 다시 쓰지 않는다 — 대기 중이던 재시도도 (재검토 2 P2-B).
      // 화면의 기록이 이미 다른 목록이면(복원·새 기록) 그 목록의 effect가 쓴다 — 옛 목록으로 덮지 않는다 (재검토 3 P2-2)
      if (restoringRef.current) return;
      if (n > 0 && sessionsRef.current !== sessions) return;
      // 성공하면 그동안 못 쓴 최신 스냅샷(일시정지 등)도 이어서 쓴다(saveQueue.persistSessions)
      const ok = await saveQueue.persistSessions(sessions);
      if (ok || cancelled || n >= SESSION_SAVE_RETRY_MS.length) return;
      retry = setTimeout(() => attempt(n + 1), SESSION_SAVE_RETRY_MS[n]);
    };
    attempt(0);
    return () => { cancelled = true; clearTimeout(retry); };
  }, [sessions, loading, restoring]);

  // 자동 저장
  const saveRef = useRef(null);
  useEffect(() => {
    if (loading || restoring) return; clearTimeout(saveRef.current);
    saveRef.current = setTimeout(async () => {
      saveSettings(settings); saveSubjects(subjects); saveDDays(ddays);
      // 위젯이 storage의 todos를 직접 수정했으면(오늘할일 체크) 메모리로 덮어쓰지 않고 재로드.
      // 앱 JS가 백그라운드에 살아있는 동안(실행 중 타이머의 포그라운드 서비스) 다른 상태 변화로
      // autosave가 돌면, 이 가드 없이는 위젯 체크가 stale 메모리에 덮여 조용히 풀린다.
      // 재로드된 setTodos가 다음 사이클의 autosave를 다시 트리거하므로 저장 누락은 없다.
      if (await consumeWidgetTodoDirty()) {
        const fresh = await reloadWidgetTodos();
        if (fresh.todos) setTodos(fresh.todos);
        if (fresh.log) setTodoLog(fresh.log);
      } else {
        saveTodos(todos); saveTodoLog(todoLog);
      }
      saveTodoMissed(todoMissed); // 위젯은 못 한 일을 건드리지 않는다 — 재로드 대상 아님
      saveCountupFavs(countupFavs); saveFavs(favs); if (weeklySchedule) saveWeeklySchedule(weeklySchedule);
      saveReviewNotes(reviewNotes);
    }, 500);
  }, [settings, subjects, sessions, ddays, todos, todoLog, todoMissed, countupFavs, favs, weeklySchedule, reviewNotes, loading, restoring]);

  // 백업 넛지 — 로드 완료 후 1회 판정 (기록 20세션+, 마지막 백업/넛지에서 30일 경과 시 토스트)
  useEffect(() => {
    if (loading) return;
    const t = setTimeout(() => {
      if (shouldNudgeBackup(sessions.length, settings)) {
        showToastCustom('공부 기록이 오래 백업되지 않았어요. 설정 > 데이터 백업 추천!', settings.mainCharacter || 'toru');
        setSettings(prev => ({ ...prev, lastBackupNudgeAt: Date.now() }));
      }
    }, 4000);
    return () => clearTimeout(t);
  }, [loading]);

  // 홈 화면 위젯 갱신(Android/iOS 공통) — 위젯이 읽는 데이터(세션/과목/D-Day/설정) 변경 시.
  // Android는 AsyncStorage를 직접 읽고, iOS는 App Group에 스냅샷을 기록하므로
  // 자동저장(500ms 디바운스)보다 늦게 읽도록 여유를 두고 호출.
  // 실행 중 타이머의 상태 변화(시작/일시정지/페이즈 전환)도 시그니처로 감지해 갱신
  // — iOS는 실시간 카운팅 앵커, Android는 '집중 중' 표시 (elapsedSec 틱은 제외 → 초당 호출 없음).
  const widgetTimerSig = useMemo(() => {
    const t = timers.find(x => x.type !== 'lap' && (x.status === 'running' || x.status === 'paused'));
    if (!t) return '';
    const phase = t.type === 'pomodoro' ? t.pomoPhase : (t.type === 'sequence' ? t.seqPhase : '');
    return `${t.id}|${t.status}|${phase}|${t.resumedAt || 0}|${t.elapsedSecAtResume || 0}`;
  }, [timers]);
  const widgetUpdateRef = useRef(null);
  useEffect(() => {
    if (loading) return;
    clearTimeout(widgetUpdateRef.current);
    widgetUpdateRef.current = setTimeout(() => {
      const active = timersRef.current.find(t => t.type !== 'lap' && t.status === 'running') || null;
      updateAllWidgets(active);
    }, 900);
  }, [sessions, subjects, ddays, settings, todos, widgetTimerSig, loading]);

  // 안드 상시 타이머 알림 사용 여부 — 알림 전체 허용 + 상시 알림 토글(기본 켬)
  const ongoingNotifEnabled = () => !!settingsRef.current.notifEnabled && settingsRef.current.timerOngoingNotif !== false;

  // Live Activity 동기화 (iOS 잠금화면/Dynamic Island) — 활성 타이머 1개 기준
  // elapsedSec 틱은 시그니처에서 제외되므로 상태 변화 시에만 네이티브 호출 발생
  // 안드: 같은 트리거로 상시 알림(chronometer) 동기화 — 상단바/잠금화면에서 흐르는 시간 확인
  useEffect(() => {
    if (loading) return;
    const active = timers.find(t => t.type !== 'lap' && (t.status === 'running' || t.status === 'paused')) || null;
    syncLiveActivity(active, { darkMode: settings.darkMode, accentColor: settings.accentColor });
    syncOngoingNotif(active, { enabled: ongoingNotifEnabled() });
  }, [timers, loading, settings.darkMode, settings.accentColor, settings.notifEnabled, settings.timerOngoingNotif]);

  // 스터디룸 presence 동기화 — 타이머 상태 시그니처/세션(오늘 누적) 변화 시에만.
  // 초당 쓰기 금지(설계 8): elapsed 틱 제외, 모듈 내부 presenceSig 중복 가드가 재전송도 차단.
  // studyRoomEnabled를 켠 유저만 네트워크 사용 — 미사용자는 완전 로컬 유지
  // 온기(방금 전까지 공부한 자리)용 기억 — 언제 멈췄나, 그때 무슨 모드로 공부했나 (studyRoomCore.trackPresence).
  // 정한 값은 폰에 저장해, 앱을 다시 켜도 같은 값을 보낸다. 모르면 보내지 않는다 — 서버 값을 지우지 않는다 (2026-11-11)
  const presenceTrackRef = useRef(EMPTY_STUDY_PRESENCE_TRACK);
  useEffect(() => {
    loadStudyEnded().then(saved => {
      if (!saved) return;
      const cur = presenceTrackRef.current;
      // 그사이 이미 공부를 시작했으면 저장해 둔 옛 값은 버린다 — 남겨 두면 다음에 앱을 켤 때 되살아난다
      if (cur.wasRunning) { saveStudyEnded(null); return; }
      // 새로 멈춘 값이 있으면 덮지 않는다
      if (cur.endedAt == null) presenceTrackRef.current = { ...cur, endedAt: saved.at, endedMode: saved.mode };
    });
  }, []);
  // ★타이머 상태가 바뀐 **그 순간**에 부른다 — 멈춘 시각과 그때의 모드를 여기서 정한다 (2026-11-12).
  //   1초 뒤 전송(sendStudyPresence)에서 정하면 둘 다 틀린다:
  //   · 모드 — 타이머가 끝나면 focusMode가 곧바로 null이 된다. 집중·울트라로 공부해도 온기가 늘 녹색이었다(사용자 실기기)
  //   · 시각 — 멈추자마자 앱이 내려갔다 돌아오면 '돌아온 시각'이 멈춘 시각이 된다
  const noteStudyPresence = useCallback(() => {
    const active = timersRef.current.find(t => t.type !== 'lap' && t.status === 'running') || null;
    const prev = presenceTrackRef.current;
    const next = trackStudyPresence(prev, active, {
      nowMs: Date.now(),
      focusMode: focusModeRef.current,
      ultraFocusLevel: settingsRef.current?.ultraFocusLevel || 'normal',
    });
    presenceTrackRef.current = next;
    if (next.endedAt !== prev.endedAt || next.endedMode !== prev.endedMode) saveStudyEnded(next.endedAt, next.endedMode);
    return active;
  }, []);
  const sendStudyPresence = useCallback(() => {
    const active = noteStudyPresence();
    const today = getToday();
    const track = presenceTrackRef.current;
    syncStudyRoomPresence(buildStudyPresence(active, {
      todaySec: studyRoomTodaySec(sessionsRef.current, today), today,
      focusMode: focusModeRef.current,
      ultraFocusLevel: settingsRef.current?.ultraFocusLevel || 'normal',
      endedAt: track.endedAt, endedMode: track.endedMode,
    }), active);
  }, [noteStudyPresence]);
  useEffect(() => {
    // 스터디룸을 꺼 둔 동안 끝난 공부를 다시 켰을 때 '방금 멈춤'으로 뒤늦게 잡지 않는다 (아스트라 W-03)
    if (!settings.studyRoomEnabled) {
      if (presenceTrackRef.current.wasRunning) presenceTrackRef.current = { ...presenceTrackRef.current, wasRunning: false };
      return;
    }
    if (loading) return;
    noteStudyPresence();
    const h = setTimeout(sendStudyPresence, 1000);
    return () => clearTimeout(h);
  }, [widgetTimerSig, sessions, settings.studyRoomEnabled, focusMode, loading, sendStudyPresence, noteStudyPresence]);

  // 스터디룸 하트비트 — 자유/뽀모처럼 끝이 정해지지 않은 타이머의 장시간 공부 유지.
  // 안드는 타이머 실행 중 포그라운드 서비스가 JS를 살려둬 백그라운드에서도 동작 (10분 간격 소량 쓰기)
  useEffect(() => {
    if (loading || !settings.studyRoomEnabled) return;
    const iv = setInterval(() => {
      if (iosInBackground()) return;
      const running = timersRef.current.some(t => t.type !== 'lap' && t.status === 'running');
      if (running) heartbeatPresence();
    }, 10 * 60 * 1000);
    return () => clearInterval(iv);
  }, [settings.studyRoomEnabled, loading]);

  // '우리 방 N명 집중 중' 구독 — 방 화면을 닫아도 방의 집중 인원을 집중탭/잠금 오버레이에 표시.
  // 켠 유저만 리스너 1개. 스테일(60분 신뢰창) 판정이 시간에 따라 바뀌므로 30초마다 재계산.
  useEffect(() => {
    if (loading || !settings.studyRoomEnabled) { setRoomSeatsSnapshot(null); setRoomFocusActive(false); return; }
    let unsub = null;
    let unsubFs = null;    // 다같이 집중 세션 (방 밖 인지)
    let unsubCheer = null; // 내가 받은 응원 (토스트)
    let disconnect = null;
    let connected = false;
    let snapshotVersion = 0;
    let unsubLayout = null;
    let layout = null;
    let haveSnapshot = false;
    let readSnapshot = null;   // 지금 방의 상태 한 번 읽기 (trySubscribe가 만든다)
    let readingVersion = -1;   // 그 읽기가 날아가 있는 상태 버전 — 같은 버전은 겹쳐 보내지 않는다
    let statusDenied = false;  // 상태 구독이 권한 거부로 끝났다 — 다시 읽어도 실패하므로 재시도하지 않는다
    let lastStatus = null;
    let lastFs = null;
    let alive = true;
    const recompute = () => {
      const myUid = getMyStudyRoomUid();
      const now = Date.now();
      if (!alive) return;
      if (connected && haveSnapshot && layout && subRoomId === getCachedStudyRoomId() && myUid) {
        const roomId = subRoomId, status = lastStatus, currentLayout = layout;
        setRoomSeatsSnapshot(prev => prev?.roomId === roomId && prev.status === status && prev.layout === currentLayout && prev.uid === myUid
          ? prev : { roomId, uid: myUid, status, layout: currentLayout });
      } else setRoomSeatsSnapshot(null);
      // 진행 중 판정은 시간이 지나면 스스로 바뀌므로 15초 재계산에 함께 태운다
      // (pill은 '진행 중' 정적 표기 — 남은 시간 라이브 카운트는 방 화면 몫, 초당 리렌더 회피)
      if (alive) setRoomFocusActive(!!studyFocusSessionView(lastFs, now).active);
    };
    // 콜드스타트 레이스(auth/네트워크 준비 전 roomId null)나 이 세션 뒤늦은 입장에도 붙도록
    // 구독될 때까지 재시도. 캐시(cachedRoomId) 우선 — 무방 유저가 15초마다 서버 get 하지 않게.
    let subRoomId = null; // 현재 구독 중인 방
    const trySubscribe = async () => {
      if (!alive || unsub) return;
      if (getCachedStudyRoomId() === null) return; // 방 없음이 확인된 유저는 서버에 묻지 않는다
      // 구독 전에 실제 명단을 확인한다 — 유령 정리로 빠졌으면 여기서 돌아온다.
      // 안 하면 아래 구독이 거부되고 내 공부도 남에게 안 보인다 (studyRoom.reconcileMembership)
      const { roomId, known } = await reconcileStudyRoomMembership();
      if (!alive || unsub || !roomId || !known) return;
      // 앱을 켠 것이 곧 생존 신호다. 복귀 직후에도 내 상태가 바로 보이게 한 번 보낸다
      sendStudyPresence();
      subRoomId = roomId;
      const publicRoom = isStudyLoungeCode(roomId);
      unsubLayout = subscribeRoomLayout(roomId, next => {
        if (!alive || roomId !== getCachedStudyRoomId()) return;
        layout = next; recompute();
      });
      // 재연결 뒤 방 상태를 한 번 읽는다. ★실패해도 15초 점검이 다시 부른다(아래 setInterval) —
      //   재연결 뒤 데이터가 그대로면 onValue가 다시 안 불려, 한 번 실패로 미니 좌석이 「자리 확인 중」에 머물렀다(2026-12-02 검토)
      // ★같은 상태 버전의 읽기는 한 번만 — 응답이 늦으면 15초마다 겹쳐 쌓이고, 같은 버전끼리 늦게 온 옛 응답이
      //   새 응답을 덮었다(아스트라 검증). 새 버전(재연결·상태 변화)이면 다시 읽고, 옛 버전 응답은 아래 비교가 버린다
      readSnapshot = () => {
        const version = snapshotVersion;
        if (readingVersion === version) return;
        readingVersion = version;
        readRoomStatus(roomId).then(status => {
          if (!alive || !connected || version !== snapshotVersion || roomId !== getCachedStudyRoomId()) return;
          haveSnapshot = true; lastStatus = status;
          if (publicRoom) lounge.receive(roomId, status);
          recompute();
        }).catch(() => {}).finally(() => { if (readingVersion === version) readingVersion = -1; });
      };
      disconnect = subscribeRoomConnection(online => {
        if (!alive || roomId !== getCachedStudyRoomId()) return;
        ++snapshotVersion;
        connected = online; haveSnapshot = false;
        recompute();
        if (!online) {
          if (publicRoom) lounge.receive(roomId, null, false);
          return;
        }
        readSnapshot();
      });
      unsub = subscribeStudyRoomStatus(roomId, (status, allowed) => {
        if (!alive || roomId !== getCachedStudyRoomId()) return;
        snapshotVersion++;
        statusDenied = !allowed;
        lastStatus = status; haveSnapshot = allowed;
        if (publicRoom && (connected || !allowed)) lounge.receive(allowed ? roomId : null, status);
        recompute();
      });
      // 다같이 집중 — 방 밖에서도 인지 (라운지는 B 자체가 미노출이라 구독하지 않음)
      if (!isStudyLoungeCode(roomId)) {
        unsubFs = subscribeStudyFocusSession(roomId, (fs) => {
          lastFs = fs;
          // 새 세션 시작 알림 — 남이 시작했고 2분 이내인 것만 1회 (재구독/재시작 시 중복 방지)
          const startedAt = fs?.startedAt || 0;
          if (startedAt && startedAt !== lastFsToastRef.current
              && fs.by !== getMyStudyRoomUid() && (Date.now() - startedAt) < 2 * 60 * 1000) {
            lastFsToastRef.current = startedAt;
            showToastCustom(`${fs.byNick || '누군가'}님이 다같이 집중 ${fs.durationMin}분을 시작했어요`, 'toru');
          }
          recompute();
        });
      }
      // 받은 응원 토스트 — 공부 중(방 화면 밖)에 받아야 의미가 있다
      unsubCheer = subscribeStudyMyCheers(roomId, (node) => {
        const v = studyCheerView(node, Date.now());
        // 첫 스냅샷은 기준값만 잡고 침묵 (앱 켤 때마다 옛 응원이 다시 뜨는 것 방지).
        // '기준 잡힘'은 별도 플래그로 — latestAt만 보면 응원 0건으로 시작한 방에서
        // 정작 받은 첫 응원이 침묵 처리된다
        if (!cheerReadyRef.current) {
          cheerReadyRef.current = true;
          lastCheerAtRef.current = v.latestAt || 0;
          return;
        }
        if (v.latestAt > lastCheerAtRef.current) {
          lastCheerAtRef.current = v.latestAt;
          // 익명 — 보낸 사람을 밝히지 않는다 (누군지 남으면 아는 사이끼리만 주고받게 됨)
          showToastCustom('같은 방 누군가가 응원을 보냈어요!', 'paengi');
        }
      });
    };
    const dropSubs = () => {
      unsubLayout?.(); unsubLayout = null; layout = null;
      disconnect?.(); disconnect = null;
      connected = false; haveSnapshot = false; readSnapshot = null; statusDenied = false; readingVersion = -1;
      lounge.receive(null);
      if (unsub) { unsub(); unsub = null; }
      if (unsubFs) { unsubFs(); unsubFs = null; }
      if (unsubCheer) { unsubCheer(); unsubCheer = null; }
    };
    trySubscribe();
    const iv = setInterval(() => {
      if (iosInBackground()) return;
      // 방 이동/나가기 감지 — leave/join은 studyRoomEnabled를 안 바꿔 effect가 재실행되지 않으므로
      // 캐시와 대조해 옛 방 구독을 접고 재구독 (안 하면 옛 방 인원이 최대 60분 pill에 잔존)
      const cur = getCachedStudyRoomId();
      if (unsub && cur !== undefined && cur !== subRoomId) {
        dropSubs();
        subRoomId = null; lastStatus = null; lastFs = null;
        // 새 방에선 기준값 재설정 (옛 방 응원 시각과 섞이지 않게)
        lastCheerAtRef.current = 0; cheerReadyRef.current = false;
        lastFsToastRef.current = 0;
        recompute();
      }
      if (unsub) {
        recompute();
        if (connected && haveSnapshot && isStudyLoungeCode(subRoomId)) lounge.sample();
        else if (connected && !haveSnapshot && !statusDenied) readSnapshot?.(); // 재연결 뒤 읽기가 실패했으면 다시
      } else trySubscribe();
    }, 15 * 1000);
    return () => { alive = false; clearInterval(iv); dropSubs(); };
  }, [settings.studyRoomEnabled, loading, showToastCustom, sendStudyPresence, lounge.membership, lounge.sample, lounge.receive]);

  // 모아 둔 뽀모도로 세트를 묻는다. 기록을 못 읽은 실행에서는 저장할 수 없으니 묻지 않는다
  // (그 실행에서는 스냅샷을 건드리지 않으므로 다음 실행에 다시 모아서 묻는다)
  const askingHeldRef = useRef(false);
  // shownKeys: 확인창에 보여 준 세트 — 그것만 기록한다. 창을 열어 둔 동안 더 모인 세트는 남겨 다시 묻는다
  // (재검토 4 P2-1: 16세트라고 묻고 17세트를 기록했다)
  const resolveHeldSets = (timerId, record, shownKeys = null) => {
    askingHeldRef.current = false;
    const timer = timersRef.current.find(t => t.id === timerId);
    if (!timer?.heldSets?.length) return;
    const shown = shownKeys ? new Set(shownKeys) : null;
    const asked = w => !shown || shown.has(w.dedupeKey);
    // 이미 기록한 세트는 세지 않는다 — 기록은 열쇠로 건너뛴다 (재검토 2 P2-3)
    if (record) showToastCustom(`${freshHeldSets(timer, sessionsRef.current).filter(asked).length}세트를 기록했어요`, 'toru');
    else { lounge.endWork(timer); cancelTimerNotif(timerId); }
    setTimers(prev => prev.flatMap(t => {
      if (t.id !== timerId || !t.heldSets?.length) return [t];
      if (!record) return []; // 잊고 켜 둔 타이머다 — 계속 돌면 다시 쌓인다
      t.heldSets.filter(asked).forEach(w => recordPomoSet(t, w, 'screen_off', 0));
      // 남기는 것은 보여 주지 않은 새 세트뿐 — 이미 기록한 세트까지 남기면 묻지도 않은 채 「오래 비웠다」가 이어졌다
      const done = new Set((sessionsRef.current || []).map(s => s && s.dedupeKey));
      const rest = t.heldSets.filter(w => !asked(w) && !done.has(w.dedupeKey));
      return [{ ...t, heldSets: rest.length ? rest : undefined }];
    }));
  };
  useEffect(() => {
    if (loading || askingHeldRef.current || isUnreadable('SESSIONS')) return;
    // 아직 기록하지 않은 세트가 있는 타이머만 묻는다(이미 기록한 세트는 세지 않는다, 재검토 2 P2-3).
    // 모두 기록된 목록은 비우지 않는다 — 비우면 「오래 비웠다」가 끊겨, 휴식 중 끝낸 실행이 뒤처진 스냅샷으로
    // 되살아났을 때 뒤 세트가 확인 없이 기록됐다 (재검토 4 P1-3). 그런 타이머에서 찾기를 끝내면 그 뒤 타이머의
    // 새 세트를 못 물어 공부 기록이 사라졌다 (재검토 5 P1-3)
    const t = timers.find(x => heldSetsReady(x) && freshHeldSets(x, sessionsRef.current).length > 0);
    if (!t) return;
    const fresh = freshHeldSets(t, sessionsRef.current);
    askingHeldRef.current = true;
    const sec = fresh.reduce((sum, w) => sum + w.durationSec, 0);
    Alert.alert(
      '뽀모도로가 계속 돌고 있었어요',
      `앱을 보지 않은 동안 ${fresh.length}세트(${formatDuration(sec)})가 지나갔어요. 공부한 것으로 기록할까요?\n\n「기록 안 함」을 고르면 이 타이머도 끝나요.`,
      [
        { text: '기록 안 함', style: 'destructive', onPress: () => resolveHeldSets(t.id, false) },
        { text: '기록하기', onPress: () => resolveHeldSets(t.id, true, fresh.map(w => w.dedupeKey)) },
      ],
      { cancelable: false },
    );
  }, [timers, loading]);

  // 타이머 스냅샷 자동 저장 (앱 강제종료 대비) — 스로틀 방식 (5초마다 최대 1회)
  // 디바운스는 1초 틱마다 리셋되어 영원히 실행되지 않으므로 스로틀을 사용
  // ★틱(달리는 타이머의 elapsedSec)이 아닌 변화는 바로 저장한다 — 일시정지·재개·완료·삭제·페이즈 전환·평가 대기·
  //   모아 둔 세트. 일시정지 직후 5초 안에 앱이 죽으면 달리던 스냅샷이 남아 멈춘 동안이 공부로 더해졌다 (점검 3-1)
  const lastSnapshotSaveRef = useRef(0);
  const lastSnapshotShapeRef = useRef('[]');
  useEffect(() => {
    if (loading) return;
    // 집중 모드만 바뀐 것도 바로 남긴다 — 복원이 「집중 모드였는데 일반으로 이어짐」을 알리는 근거다 (재검토 P3-1)
    const shape = `${snapshotShape(timers)}|${focusMode || ''}`;
    const pendingChanged = shape !== lastSnapshotShapeRef.current;
    lastSnapshotShapeRef.current = shape;
    const hasActive = timers.some(t => t.status === 'running' || t.status === 'paused' || t.pendingResult);
    if (hasActive) {
      const now = Date.now();
      if (pendingChanged || now - lastSnapshotSaveRef.current >= 5000) {
        lastSnapshotSaveRef.current = now;
        // focusMode: 복원 때 「집중·울트라였는데 일반으로 이어짐」을 알리려고 같이 남긴다(모드 자체는 복원하지 않는다)
        saveQueue.requestSnapshot({ snapshot: { savedAt: now, timers, focusMode: focusModeRef.current } });
      }
    } else {
      saveQueue.requestSnapshot({ clear: true });
    }
  }, [timers, loading, focusMode]);

  // 정확한 알람 권한 안내 (Android 12+/API 31+, 최초 1회)
  // 삼성 등 일부 기기는 Android 13+에서도 정확 알람 권한이 꺼져 있을 수 있어 13+도 노출
  // 온보딩 완료 후 첫 홈화면에서만 뜨도록 게이트 (온보딩 중 방해 방지)
  useEffect(() => {
    if (loading) return;
    if (Platform.OS !== 'android') return;
    if (Platform.Version < 31) return; // Android 11 이하는 정확 알람 권한 불필요
    if (!settings.onboardingDone) return; // 온보딩 끝난 뒤에만
    if (settings.exactAlarmGuideShown) return;
    const timer = setTimeout(() => {
      setShowExactAlarmModal(true);
      updateSettings({ exactAlarmGuideShown: true });
    }, 1500);
    return () => clearTimeout(timer);
  }, [loading, settings.onboardingDone, settings.exactAlarmGuideShown]);

  // 통계
  const studyDate = getToday();
  const todaySessions = sessions.filter(s => s.date === studyDate);
  const visibleSettings = useMemo(() => ({
    ...settings,
    streak: currentStreak(settings.streak, settings.lastStudyDate, studyDate),
    ultraStreak: currentStreak(settings.ultraStreak, settings.ultraStreakDate, studyDate),
  }), [settings, studyDate]);
  const todayTotalSec = todaySessions.reduce((sum, s) => sum + (s.durationSec || 0), 0);
  const runningTimers = timers.filter(t => t.status === 'running' && isStudying(t));
  const runningTodaySec = runningTimers.length > 0 ? Math.max(...runningTimers.map(t => t.elapsedSec)) : 0;
  const mood = (() => { const t = todayTotalSec + runningTodaySec; const g = settings.dailyGoalMin * 60; if (t >= g * 0.8) return 'happy'; if (t < 600) return 'sad'; return 'normal'; })();

  // ═══ 주간 플래너 헬퍼 ═══
  const getDayKey = useCallback(() => {
    return ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date().getDay()];
  }, []);

  const getTodaySchedule = useCallback(() => {
    if (!weeklySchedule || !weeklySchedule.enabled) return null;
    const dayData = weeklySchedule[getDayKey()];
    if (!dayData) return { fixed: [], plans: [] };
    // '이번 주만'(onlyWeek) 노출 + '이번 주만 삭제/휴무'(skipWeeks)된 주는 계획·고정일정 모두 제외
    const wk = getWeekStartStr(0);
    const inWeek = (b) => (!b.onlyWeek || b.onlyWeek === wk) && !(b.skipWeeks && b.skipWeeks.includes(wk));
    return { ...dayData, fixed: (dayData.fixed || []).filter(inWeek), plans: (dayData.plans || []).filter(inWeek) };
  }, [weeklySchedule, getDayKey]);

  const getPlanCompletedSec = useCallback((planId) => {
    const today = getToday();
    return sessions
      .filter(s => s.date === today && s.planId === planId)
      .reduce((sum, s) => sum + (s.durationSec || 0), 0);
  }, [sessions]);

  // 할일→계획 연동(정방향 전용): 할일 타이머 시작 시 같은 과목의 오늘 계획 블록을 찾아 planId를 반환.
  // 매칭: (1) subjectId 일치 — 과목을 '선택'해 만든 계획, (2) 과목명 일치 — 계획을 과목명으로 직접 입력해
  //       subjectId가 비어 있는 경우 폴백(PlannerScreen.js:226 — 과목 미선택 시 label 자유입력).
  // 규칙: 매칭 블록 중 아직 목표 80% 미달인 첫 블록(order순). 없으면 null → 계획 미반영.
  // ※역방향(계획→할일)은 계획 타이머에 todoId를 넣지 않으므로 구조적으로 차단됨.
  const findTodayPlanIdForSubject = useCallback((subjectId, subjectLabel) => {
    if (!subjectId && !subjectLabel) return null;
    const dayData = getTodaySchedule();
    if (!dayData?.plans?.length) return null;
    const name = (subjectLabel || '').trim();
    const candidates = dayData.plans.filter(p => {
      if (subjectId && p.subjectId === subjectId) return true;
      if (!p.subjectId && name && (p.label || '').trim() === name) return true;
      return false;
    }).sort((a, b) => (a.order || 0) - (b.order || 0));
    for (const p of candidates) {
      if (getPlanCompletedSec(p.id) < (p.targetMin || 0) * 60 * 0.8) return p.id;
    }
    return null;
  }, [getTodaySchedule, getPlanCompletedSec]);

  const getTodayPlanRate = useCallback(() => {
    const todaySched = getTodaySchedule();
    if (!todaySched || !todaySched.plans || todaySched.plans.length === 0) return null;
    const totalTarget = todaySched.plans.reduce((sum, p) => sum + p.targetMin * 60, 0);
    if (totalTarget === 0) return null;
    const totalDone = todaySched.plans.reduce((sum, p) => sum + getPlanCompletedSec(p.id), 0);
    return Math.min(100, Math.round(totalDone / totalTarget * 100));
  }, [getTodaySchedule, getPlanCompletedSec]);

  const getAvailableMin = useCallback((dayKey) => {
    if (!weeklySchedule) return 24 * 60;
    const dayData = weeklySchedule[dayKey];
    if (!dayData || !dayData.fixed || dayData.fixed.length === 0) return 24 * 60;
    // 자정을 넘어가는 일정(ex: 23:00~07:00)은 하루를 돌아서 계산 — spanMinutes(테스트 有)
    const fixedMin = dayData.fixed.reduce((sum, f) => sum + spanMinutes(f.start, f.end), 0);
    return Math.max(0, 24 * 60 - fixedMin);
  }, [weeklySchedule]);

  // 세션 중복 기록 방지 (dedupeKey → sessionId)
  // setTimers 업데이터 내부에서 recordSessionInternal을 호출하는 경로(fireComplete/pomoFlip/seqFlip 등)는
  // React가 업데이터를 재실행하면 같은 세션이 두 번 기록될 수 있음 → 같은 키는 기존 세션 id 반환
  const sessionDedupeRef = useRef(new Map());

  // 세션 기록 — 레코드 생성(밀도/날짜/verified 규칙)은 timerCore.buildSessionRecord,
  // 여기서는 멱등 가드(dedupeKey)와 상태 반영(sessions/subjects/스트릭)만 담당
  const recordSessionInternal = useCallback((spec) => {
    const { dedupeKey = null, subjectId = null, durationSec } = spec;
    if (dedupeKey) {
      const cached = sessionDedupeRef.current.get(dedupeKey);
      if (cached) return cached;
      // 인메모리 맵은 재시작에 유실 — 스냅샷 스로틀(5초)로 뒤처진 상태에서 강제종료되면
      // 복원 캐치업이 종료 직전 이미 기록된 세트/항목을 재기록할 수 있어 영속 레코드도 확인
      const persisted = sessionsRef.current.find(s => s.dedupeKey === dedupeKey);
      if (persisted) {
        sessionDedupeRef.current.set(dedupeKey, persisted.id);
        return persisted.id;
      }
    }
    const ultraLevel = settingsRef.current?.ultraFocusLevel || 'normal';
    const newSess = buildSessionRecord(spec, {
      schoolLevel: settingsRef.current?.schoolLevel || 'high',
      ultraFocusLevel: ultraLevel,
    });
    const timer = timersRef.current.find(t => dedupeKey === ['complete', t.id, t.startedAt].join('|'));
    const key = (timer && workKey(timer)) || dedupeKey;
    const together = lounge.ledger.seconds(key, durationSec, Date.now());
    if (together > 0 || (lounge.ledger.participated(key) && isStudyLoungeCode(getCachedStudyRoomId()))) {
      newSess.loungeTogetherSec = together;
    }
    // 보지 못한 구간(화면 잠금)은 방 상태가 뒤늦게 와서 확인될 수 있다 — 그때 이 세션을 올린다(lounge.lateRef)
    lounge.recorded(key, newSess.id);
    setSessions(prev => [...prev, newSess]);
    if (subjectId) setSubjects(prev => prev.map(s => s.id === subjectId ? { ...s, totalElapsedSec: (s.totalElapsedSec || 0) + durationSec } : s));
    updateStreak(newSess);
    // 위젯 갱신은 아래 데이터 변경 감지 effect(디바운스)가 일괄 처리 — 여기선 호출 불필요
    if (dedupeKey) {
      const m = sessionDedupeRef.current;
      m.set(dedupeKey, newSess.id);
      if (m.size > 100) m.delete(m.keys().next().value); // 오래된 키부터 정리 (무한 증가 방지)
    }
    return newSess.id;
  }, []);
  const recordSession = recordSessionInternal;

  // 세션 메모 업데이트 (타이머 완료 후 나중에 추가/수정)
  const updateSessionMemo = useCallback((sessionId, memo) => {
    setSessions(prev => prev.map(s => s.id === sessionId ? { ...s, memo: memo.trim() } : s));
  }, []);

  // 자기평가 업데이트 — 기존 보너스 제거 후 새 보너스 적용
  const updateSessionSelfRating = useCallback((sessionId, selfRating, memo) => {
    setSessions(prev => prev.map(s => {
      if (s.id !== sessionId) return s;
      const oldBonus = s.selfRating === 'fire' || s.selfRating === 'perfect' ? 3 : 0;
      const newBonus = selfRating === 'fire' || selfRating === 'perfect' ? 3 : 0;
      // 보너스 미적용 기준점을 저장해 재적용을 멱등하게 — 103 클램프 상태에서
      // 보너스를 뺐다 다시 주면 점수가 3점씩 흘러내리던 비가역 문제 방지
      const base = s.baseDensity ?? ((s.focusDensity || 0) - oldBonus);
      const newDensity = Math.max(56, Math.min(103, base + newBonus));
      const { getTier } = require('../constants/presets');
      return { ...s, selfRating, baseDensity: base, focusDensity: newDensity, tier: getTier(newDensity).id, ...(memo !== undefined && memo !== null ? { memo } : {}) };
    }));
  }, []);

  // 세션 삭제 (결과 모달의 '기록 폐기'). subject 누적시간도 감산. 나머지 통계는 sessions 파생이라 자동 반영.
  // ※streak(연속일)는 '그날 공부했는지' 기준이라 금액 변화와 무관 — 건드리지 않음(방금 만든 기록 폐기 시 미세 오차는 감수).
  const deleteSessions = useCallback((ids) => {
    const idSet = new Set(Array.isArray(ids) ? ids : [ids]);
    if (sessionsRef.current.some(s => idSet.has(s.id) && s.edited)) return;
    const removed = sessionsRef.current.filter(s => idSet.has(s.id));
    if (removed.length === 0) return;
    // ref도 바로 고친다 — 같은 이벤트에서 같은 id를 또 지우면 과목 누적이 두 번 빠지고,
    // 지운 직후 같은 구간을 다시 넣으면 사라진 기록과 겹친다고 막혔다 (2026-12-16 아스트라 검토 P3)
    sessionsRef.current = sessionsRef.current.filter(s => !idSet.has(s.id));
    setSessions(prev => prev.filter(s => !idSet.has(s.id)));
    const bySubj = {};
    removed.forEach(s => { if (s.subjectId) bySubj[s.subjectId] = (bySubj[s.subjectId] || 0) + (s.durationSec || 0); });
    if (Object.keys(bySubj).length > 0) {
      setSubjects(prev => prev.map(s => bySubj[s.id]
        ? { ...s, totalElapsedSec: Math.max(0, (s.totalElapsedSec || 0) - bySubj[s.id]) } : s));
    }
  }, []);

  // 공부 시간 직접 입력 (타이머 없이 공부한 시간, 통계 탭 날짜 상세에서 넣는다 — utils/manualSession.js)
  // 검사는 여기서 다시 한다(화면이 넘긴 값을 믿지 않음). 성공하면 { ok:true, id }.
  // 합계·과목 시간·목표·잔디에는 들어가고, 밀도 평균·라운지 시간·울트라 스트릭에는 안 들어간다.
  // 직접 입력은 기존대로 오늘 날짜로 넣을 때만 연속 공부에 반영한다.
  // 세션 기록을 못 읽은 상태면 넣지 않는다 — 세션 저장은 실패하는데 과목 누적만 남고 성공으로 보였다
  // (타이머 시작과 같은 막음, 2026-12-16 아스트라 검토 P2). 돌고 있는 타이머 구간과의 겹침도 본다(P1-2)
  const addManualSession = useCallback(({ date, start, end, subjectId = null }) => {
    if (isUnreadable('SESSIONS')) return { ok: false, reason: '기록을 읽지 못해 지금은 넣을 수 없어요. 앱을 다시 켜 주세요' };
    const now = Date.now();
    const v = validateManualEntry({ date, start, end, sessions: sessionsRef.current, liveSpans: liveStudySpans(timersRef.current, now), now });
    if (!v.ok) return v;
    const subj = subjectId ? subjectsRef.current?.find(x => x.id === subjectId) : null;
    const rec = buildManualSession({
      ...v, subjectId: subj ? subj.id : null, label: subj ? subj.name : MANUAL_LABEL,
      schoolLevel: settingsRef.current?.schoolLevel || 'high',
    });
    sessionsRef.current = [...sessionsRef.current, rec]; // 같은 이벤트에서 연달아 넣어도 겹침 검사가 보게
    setSessions(prev => [...prev, rec]);
    if (rec.subjectId) setSubjects(prev => prev.map(x => x.id === rec.subjectId ? { ...x, totalElapsedSec: (x.totalElapsedSec || 0) + rec.durationSec } : x));
    if (rec.date === getToday()) updateStreak(rec);
    return { ok: true, id: rec.id };
  }, []);

  // 직접 입력 기록만 지울 수 있다 (타이머 기록은 결과 창의 기존 경로 그대로)
  const deleteManualSession = useCallback((sessionId) => {
    const target = sessionsRef.current.find(x => x.id === sessionId);
    if (!isManualSession(target)) return false;
    deleteSessions([sessionId]);
    return true;
  }, [deleteSessions]);

  // 세션 공부시간 수정 (결과 모달의 '시간 수정'). 잊은 타이머 등 잘못 기록된 세션을 실제 시간으로 정정.
  // subject 누적시간을 차액만큼 조정. 나머지 통계는 sessions 파생이라 자동 반영.
  // ※밀도(focusDensity)/tier는 유지 — 시간만 정정하는 것이지 집중 행동을 바꾸는 게 아니므로.
  // edited를 영속 가드로 사용해 재실행 후에도 재수정/삭제를 막는다.
  // 늘리는 구간이 직접 입력 기록과 겹치면 막는다(같은 시간을 두 번 센다). 결과 창이 확인 전에 이유를 보여 준다
  const sessionDurationBlock = useCallback((sessionId, newSec) => {
    const target = sessionsRef.current.find(s => s.id === sessionId);
    return durationEditMessage(target, newSec, sessionsRef.current);
  }, []);
  const updateSessionDuration = useCallback((sessionId, newSec) => {
    const target = sessionsRef.current.find(s => s.id === sessionId);
    if (!target || target.edited || !Number.isFinite(newSec) || newSec < 60 || newSec > 18000) return false;
    if (durationEditClash(target, newSec, sessionsRef.current)) return false;
    const oldSec = target.durationSec || 0;
    const delta = newSec - oldSec;
    // ★결과 창과 백업이 같은 값을 읽도록 공부 시간과 함께한 시간을 한 번에 고친다. 끝 시각도 맞춘다
    const edit = s => {
      if (s.id !== sessionId) return s;
      // 실제 끝(spanEndAt)은 고친 만큼 옮긴다 — 1분 줄이면 1분 앞당기고 늘리면 그만큼 뒤로. 버리면 멈춘 뒤 다시
      // 공부한 구간에 직접 입력이 들어가 같은 시간을 두 번 셌다 (점검 묶음 2 재검토 4 P1-1 · 재검토 5 P1-1).
      // 앞당긴 끝이 시작 + 고친 시간보다 이르면 sessionSpanEnd가 그쪽을 쓴다
      const { spanEndAt: _span, tailSec: _tail, ...rest } = s; // tailSec: 12/19 미리보기의 옛 칸
      const keepSpan = Number.isFinite(s.spanEndAt) ? { spanEndAt: s.spanEndAt + (newSec - (s.durationSec || 0)) * 1000 } : {};
      return { ...rest, ...keepSpan, durationSec: newSec, edited: true,
        ...(Number.isFinite(s.startedAt) ? { endedAt: s.startedAt + newSec * 1000 } : {}),
        ...(s.loungeTogetherSec > newSec ? { loungeTogetherSec: newSec } : {}) };
    };
    sessionsRef.current = sessionsRef.current.map(edit); // 같은 이벤트에서 차액을 두 번 반영하지 않는다.
    setSessions(prev => prev.map(edit));
    if (target.subjectId) {
      setSubjects(prev => prev.map(s => s.id === target.subjectId
        ? { ...s, totalElapsedSec: Math.max(0, (s.totalElapsedSec || 0) + delta) } : s));
    }
    return true;
  }, []);

  // 복원 중 한 렌더 전에 여러 세트가 들어온다. 저장용 sessionsRef를 앞당기지 않고 함께 센다.
  const streakBatchRef = useRef([]);
  streakBatchRef.current = [];
  const updateStreak = useCallback((added) => {
    const today = getToday();
    if (!(added.durationSec > 0) || added.date > today) return;
    const history = sessionsRef.current;
    const pending = streakBatchRef.current;
    if (pending.some(s => s.date === added.date && s.focusMode === added.focusMode
      && s.ultraFocusLevel === added.ultraFocusLevel)) return;
    streakBatchRef.current = [...pending, added];
    setSettings(prev => streakAfterSession(prev, history.concat(pending), added, today));
  }, []);

  const addSubject = useCallback((s) => { const n = { id: generateId('subj_'), totalElapsedSec: 0, isFavorite: false, createdAt: new Date().toISOString(), ...s }; setSubjects(prev => [...prev, n]); return n; }, []);
  const removeSubject = useCallback((id) => setSubjects(prev => prev.filter(s => s.id !== id)), []);
  const updateSubject = useCallback((id, u) => setSubjects(prev => prev.map(s => s.id === id ? { ...s, ...u } : s)), []);
  // 과목 이름/색상 편집 — 비정규화 복사본(할일 subjectLabel/Color, 과목형 플래너 블록, 실행 중 타이머)까지 전파
  const editSubject = useCallback((id, changes) => {
    const before = subjects.find(s => s.id === id);
    if (!before) return;
    setSubjects(prev => prev.map(s => s.id === id ? { ...s, ...changes } : s));
    const name = changes.name ?? before.name;
    const color = changes.color ?? before.color;
    if (name === before.name && color === before.color) return;
    setTodos(prev => prev.map(t => t.subjectId === id ? { ...t, subjectLabel: name, subjectColor: color } : t));
    // 오답노트의 과목 비정규화 라벨/색도 동기화 (todos와 동일 패턴 — 과목 삭제 시엔 노트를 두어 '삭제된 과목' 그룹으로 표시)
    setReviewNotes(prev => prev.map(n => n.subjectId === id ? { ...n, subjectLabel: name, subjectColor: color } : n));
    // 과목형 플래너 블록은 생성 시 과목 이름/색을 복사해 저장 (ScheduleEditorScreen) — 함께 갱신
    setWeeklySchedule(prev => {
      if (!prev) return prev;
      let touched = false;
      const next = { ...prev };
      ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].forEach(k => {
        const day = prev[k];
        if (!Array.isArray(day?.plans) || !day.plans.some(p => p.subjectId === id)) return;
        touched = true;
        next[k] = { ...day, plans: day.plans.map(p => p.subjectId === id ? { ...p, label: name, color } : p) };
      });
      return touched ? next : prev;
    });
    // 과목에서 시작한 실행 중 타이머(라벨=과목명)도 새 이름/색으로
    setTimers(prev => prev.map(t => t.subjectId === id ? { ...t, color, label: t.label === before.name ? name : t.label } : t));
  }, [subjects]);
  // 드래그 정렬 커밋: 표시 순서(orderedIds)대로 subjects 배열 재배치 — 배열 순서가 곧 수동 순서
  const reorderSubjects = useCallback((orderedIds) => setSubjects(prev => applyReorder(prev, orderedIds)), []);
  const addDDay = useCallback((dd) => { const n = { id: generateId('dd_'), isPrimary: ddays.length === 0, ...dd }; setDDays(prev => [...prev, n]); return n; }, [ddays]);
  const removeDDay = useCallback((id) => {
    setDDays(prev => {
      const f = prev.filter(d => d.id !== id);
      // 대표 승계는 새 객체로 (f[0] 직접 변이는 이전 상태와 공유된 객체를 바꿔 memo 비교를 깨뜨림)
      if (f.length > 0 && !f.some(d => d.isPrimary)) return f.map((d, i) => i === 0 ? { ...d, isPrimary: true } : d);
      return f;
    });
    // 시험 준비 할일 동반 삭제 — 남기면 기한 지난 고아가 오늘 목록에 매일 유령으로 표시됨 (isTodayVisible)
    setTodos(prev => prev.filter(t => !(t.scope === 'exam' && t.ddayId === id)));
  }, []);
  const updateDDay = useCallback((id, changes) => { setDDays(prev => prev.map(d => d.id === id ? { ...d, ...changes } : d)); }, []);
  const setPrimaryDDay = useCallback((id) => setDDays(prev => {
    const target = prev.find(d => d.id === id);
    if (!target) return prev;
    if (target.isPrimary) return prev.map(d => d.id === id ? { ...d, isPrimary: false } : d);
    const cnt = prev.filter(d => d.isPrimary).length;
    if (cnt >= 3) return prev;
    return prev.map(d => d.id === id ? { ...d, isPrimary: true } : d);
  }), []);
  // addTodo: 문자열(하위 호환) 또는 객체로 호출 가능
  const addTodo = useCallback((textOrObj) => {
    const isStr = typeof textOrObj === 'string';
    const text = isStr ? textOrObj : textOrObj?.text;
    if (!text?.trim()) return;
    const o = isStr ? {} : (textOrObj || {});
    const isTemplate = o.isTemplate ?? false;
    const repeatDays = o.repeatDays ?? null;
    const replaceId = o.replaceId ?? null; // 수정 저장: 이 id 자리에 교체 삽입 (맨 뒤로 밀리면 드래그 순서가 깨짐)
    if (replaceId) {
      const { replaceId: ignored, ...fields } = o;
      const todoToday = currentTodoDay(settingsRef.current); // 할 일의 하루 — 새벽엔 아직 전날 반복 항목을 고친다
      setTodos(prev => editTodoInPlace(prev, replaceId, fields, todoToday));
      return;
    }
    const tmplId = generateId('todo_');
    setTodos(prev => {
      const base = prev;
      const newId = tmplId;
      // 중복 방지: 같은 목록(scope+ddayId) 안에 같은 텍스트+과목의 미완료 할일이 이미 있으면 건너뜀 (템플릿 제외)
      // scope/ddayId를 비교하지 않으면 오늘 할일이나 다른 시험에 같은 텍스트가 있을 때 추가가 조용히 무시됨
      if (!isTemplate) {
        const trimmed = text.trim();
        const dup = base.some(t => !t.isTemplate && !t.done && t.text === trimmed
          && t.subjectId === (o.subjectId ?? null)
          && (t.scope ?? 'today') === (o.scope ?? 'today')
          && (t.ddayId ?? null) === (o.ddayId ?? null));
        if (dup) return prev;
      }
      const newTmpl = {
        id:           newId,
        text:         text.trim(),
        done:         false,
        completedAt:  null,
        repeat:       false,
        subjectId:    o.subjectId    ?? null,
        subjectLabel: o.subjectLabel ?? null,
        subjectColor: o.subjectColor ?? null,
        subjectIcon:  o.subjectIcon  ?? null,
        priority:     o.priority     ?? 'normal',
        scope:        o.scope        ?? 'today',
        ddayId:       o.ddayId       ?? null,
        memo:         o.memo         ?? '',
        subtasks:     normalizeSubtasks(o.subtasks, true),
        isTemplate,
        repeatDays,
        templateId:   o.templateId   ?? null,
        createdDate:  o.createdDate  ?? null,
        dueDate:      o.dueDate      ?? null,
      };
      const items = [newTmpl];
      // 반복 템플릿이면 오늘 요일에 해당할 경우 인스턴스도 즉시 생성
      if (isTemplate && repeatDays && repeatDays.length > 0) {
        // 「오늘」은 할 일의 하루 — 새벽 4시 전이면 아직 전날이라 요일도 전날 것 (리셋 파이프라인과 같은 기준)
        const todayStr = currentTodoDay(settingsRef.current);
        const todayDay = new Date(todayStr + 'T00:00:00').getDay();
        if (repeatDays.includes(todayDay)) {
          items.push({
            id: generateId('todo_'), text: text.trim(), done: false, completedAt: null,
            repeat: false, subjectId: o.subjectId ?? null, subjectLabel: o.subjectLabel ?? null,
            subjectColor: o.subjectColor ?? null, subjectIcon: o.subjectIcon ?? null,
            priority: o.priority ?? 'normal', scope: 'today', ddayId: null,
            memo: o.memo ?? '', isTemplate: false, repeatDays: null,
            subtasks: normalizeSubtasks(newTmpl.subtasks, true),
            templateId: newId, createdDate: todayStr,
          });
        }
      }
      return [...base, ...items];
    });
  }, []);
  const toggleTodo = useCallback((id) => {
    const t = todos.find(x => x.id === id);
    if (!t) return;
    const done = !t.done;
    const completedAt = done ? Date.now() : null;
    setTodos(prev => prev.map(x => x.id === id ? { ...x, done, completedAt } : x));
    // 완료 이력 로그 — 리셋으로 항목이 삭제돼도 통계에서 조회 가능. 체크 해제 시 가장 최근 완료만 회수.
    // 날짜는 할 일의 하루 — 새벽 4시 전에 체크한 일은 전날 한 일 (규칙: todoUtils.recordTodoLog, 위젯과 공용)
    const day = currentTodoDay(settingsRef.current, completedAt ?? Date.now());
    setTodoLog(prev => recordTodoLog(prev, t, done, day));
  }, [todos]);
  const toggleSubtask = useCallback((todoId, subtaskId) => {
    setTodos(prev => toggleTodoSubtask(prev, todoId, subtaskId));
  }, []);
  const removeTodo = useCallback((id) => setTodos(prev => prev.filter(t => t.id !== id)), []);
  // 커스텀 목록 삭제 시 소속 할일 일괄 제거
  const removeTodosByScope = useCallback((scope) => setTodos(prev => prev.filter(t => t.scope !== scope)), []);
  const toggleTodoRepeat = useCallback((id) => setTodos(prev => prev.map(t => t.id === id ? { ...t, repeat: !t.repeat } : t)), []);
  const updateTodo = useCallback((id, fields) => setTodos(prev => prev.map(t => t.id === id ? { ...t, ...fields } : t)), []);
  // 드래그 정렬 커밋: 그룹 항목들을 배열 내 기존 자리에 새 순서로 재배치 (그룹 밖 위치 불변)
  const reorderTodos = useCallback((orderedIds) => setTodos(prev => applyReorder(prev, orderedIds)), []);
  // (반복 인스턴스 생성은 applyDailyTodoReset 파이프라인으로 통합 — 로드/자정 넘김 두 경로 공용)

  // 할일 헬퍼 함수 — '오늘'은 오늘 목록 소속 + 기한 도래 항목 (isTodayVisible, My Day 모델).
  // 「오늘」은 할 일의 하루(currentTodoDay) — 공부 기록의 오늘(getToday, 자정)과 새벽에 다를 수 있다
  const getTodayTodos = useCallback(() => {
    const s = settingsRef.current;
    const day = currentTodoDay(s);
    const hour = todoDayStartHourOf(s);
    return todos.filter(t => isTodayVisible(t, day, hour));
  }, [todos]);
  const getTodosBySubject = useCallback((subjectId) =>
    todos.filter(t => !t.isTemplate && t.subjectId === subjectId),
  [todos]);
  const getTodoCompletionRate = useCallback(() => {
    const s = settingsRef.current;
    const day = currentTodoDay(s);
    const hour = todoDayStartHourOf(s);
    const todayT = todos.filter(t => isTodayVisible(t, day, hour));
    if (todayT.length === 0) return 0;
    return Math.round((todayT.filter(t => t.done).length / todayT.length) * 100);
  }, [todos]);
  const getExamTodos = useCallback((ddayId) =>
    todos.filter(t => !t.isTemplate && t.scope === 'exam' && t.ddayId === ddayId),
  [todos]);
  const updateSettings = useCallback((u) => setSettings(prev => ({ ...prev, ...u })), []);

  // 설정 화면 알림 토글 전용 — 켤 때만 권한을 먼저 묻고(아직 안 물은 사람만), 답이 나온 뒤 저장한다.
  // 저장을 답 뒤로 미루는 이유는 타이머와 같다: 허용 전에 예약하면 그 알림이 안 올 수 있다.
  // 묻는 중에 들어온 변경은 버리지 않는다 — 켜기는 모아 뒀다가 답 뒤에, 끄기도 그 뒤에 해서 순서를 지킨다
  // (전에는 리포트 토글 둘을 빠르게 켜면 둘째가 사라졌다, 2026-12-16 아스트라 검토 P2)
  // 첫 변경까지 모두 하나의 큐로 — 갇힌 요청을 바꿔도 사라지지 않는다(2026-12-16 재검토 P2)
  const updateNotifSettings = useCallback((patch) => {
    notifAskerRef.current.setting(() => updateSettings(patch), turnsOnNotifSetting(patch), '리마인더와 리포트를 알림으로 보내 줄게');
  }, [updateSettings]);

  // 알림 설정 변경 감지
  // 전체 알림을 끄면 예약을 모두 지운다. 껐다가 다시 켜면 진행 중 타이머의 끝·페이즈 알림을 남은 시간으로 다시 건다 —
  // 전에는 리마인더·리포트만 다시 걸려, 끄고 켠 사이의 카운트다운은 끝 알림 없이 끝났다(2026-12-16 아스트라 재검토 P2).
  // 다시 걸기는 앞의 지우기(비동기)가 끝난 뒤에 한다 — 늦게 끝난 지우기가 새 예약을 지우지 않게
  const notifCancelRef = useRef(Promise.resolve());
  const prevNotifEnabledRef = useRef(null);
  // 켜고 끌 때마다 오른다 — 앞 세대의 재예약은 대기 뒤에 이것을 보고 멈춘다(2026-12-16 아스트라 재검토 2 P2)
  const notifGenRef = useRef(0);
  useEffect(() => {
    if (loading) return;
    const prev = prevNotifEnabledRef.current;
    prevNotifEnabledRef.current = settings.notifEnabled;
    const gen = ++notifGenRef.current;
    if (!settings.notifEnabled) {
      phaseNotifRunId.current.clear(); // 진행 중인 페이즈 예약은 끝에서 「밀려났다」로 보고 제 것을 지운다
      notifCancelRef.current = notifCancelRef.current
        .then(() => Notifications.cancelAllScheduledNotificationsAsync()).catch(() => {});
      notifIdMap.current.clear();
      return;
    }
    if (prev !== false) return; // 처음 켜질 때(앱 시작)는 복원 경로가 이미 건다
    notifCancelRef.current.then(() => {
      if (notifGenRef.current !== gen || !settingsRef.current?.notifEnabled) return;
      timersRef.current.forEach((t) => {
        if (t.status !== 'running') return;
        // 거는 동안 다시 껐거나(세대가 바뀜) 그 타이머를 멈췄으면 걸지 않는다
        const stillWanted = () => notifGenRef.current === gen && !!settingsRef.current?.notifEnabled
          && timersRef.current.some(x => x.id === t.id && x.status === 'running');
        if (t.type === 'countdown') scheduleTimerNotif(t.id, t.label, getRealRemainingSec(t), undefined, undefined, stillWanted);
        else if (t.type === 'pomodoro' || t.type === 'sequence') scheduleAllPhaseNotifs(t, stillWanted);
        else if (t.type === 'free') scheduleCapNotif(t, stillWanted);
      });
    });
  }, [settings.notifEnabled, loading]);

  // 플래너 리마인더: 앱 시작 + weeklySchedule 변경 시 재예약 (1.5초 디바운스 — 편집 중 Android 알림 API 과호출 방지)
  const plannerReminderDebounceRef = useRef(null);
  useEffect(() => {
    if (loading) return;
    clearTimeout(plannerReminderDebounceRef.current);
    plannerReminderDebounceRef.current = setTimeout(() => {
      schedulePlannerReminders();
    }, 1500);
    return () => clearTimeout(plannerReminderDebounceRef.current);
  }, [weeklySchedule, settings.plannerNotifEnabled, settings.notifEnabled, loading]);

  // 공부 리마인더: 앱 시작 + 세션/설정 변경 시 재예약
  const studyReminderDebounceRef = useRef(null);
  useEffect(() => {
    if (loading) return;
    clearTimeout(studyReminderDebounceRef.current);
    studyReminderDebounceRef.current = setTimeout(() => {
      scheduleStudyReminders();
    }, 2000);
    return () => clearTimeout(studyReminderDebounceRef.current);
  }, [sessions.length, settings.dailyReminderEnabled, settings.dailyReminderHour, settings.dailyReminderMin, settings.streakReminderEnabled, settings.streak, settings.lastStudyDate, settings.notifEnabled, loading]);

  // 지연 중에도 새 요청을 막지 않는다. 제한을 넘긴 쓰기가 나중에 끝나면 최신 합계로 다시 맞춘다.
  const reportRequest = useRef(null);
  const scheduleReports = () => {
    const list = sessionsRef.current;
    reportRequest.current = { sessions: list, key: reportDayKey(list) };
    const enqueue = (id, schedule) => {
      const request = reportRequest.current;
      queueNotifOp(id, async () => {
        // 즉시 갱신도 껐다 켜기 전의 전체 취소가 끝난 뒤 최신 합계로 건다.
        await notifCancelRef.current;
        if (reportRequest.current === request) await schedule();
      }, () => {
        if (reportRequest.current !== request) enqueue(id, schedule);
      });
    };
    enqueue('report-weekly', scheduleWeeklyReport);
    enqueue('report-monthly', scheduleMonthlyReport);
  };
  const reportKey = useMemo(() => reportDayKey(sessions), [sessions]);
  useEffect(() => {
    if (loading) return;
    scheduleReports();
  }, [reportKey, settings.weeklyReportEnabled, settings.monthlyReportEnabled, settings.notifEnabled, loading]);

  // 즐겨찾기 추가/제거
  const addFav = useCallback((fav) => {
    if (favs.length >= 6) { showToastCustom('즐겨찾기 최대 6개!', 'paengi'); return; }
    if (favs.some(f => f.label === fav.label && f.type === fav.type)) { showToastCustom('이미 있어요!', 'paengi'); return; }
    setFavs(p => [...p, { ...fav, id: `fav_${Date.now()}` }]);
    showToastCustom(`${fav.label} 추가!`, 'toru');
  }, [favs]);
  const removeFav = useCallback((id) => {
    setFavs(p => p.filter(f => f.id !== id));
    showToastCustom('즐겨찾기에서 제거됐어요', 'paengi');
  }, []);

  // 공부량 즐겨찾기 추가/제거
  const addCountupFav = useCallback((fav) => {
    if (countupFavs.length >= 6) { showToastCustom('공부량 즐겨찾기 최대 6개!', 'paengi'); return; }
    if (countupFavs.some(f => f.label === fav.label)) { showToastCustom('이미 있어요!', 'paengi'); return; }
    setCountupFavs(p => [...p, { ...fav, id: `cf_${Date.now()}` }]);
    showToastCustom(`${fav.label} 추가!`, 'toru');
  }, [countupFavs]);
  const removeCountupFav = useCallback((id) => {
    setCountupFavs(p => p.filter(f => f.id !== id));
    showToastCustom('즐겨찾기에서 제거됐어요', 'paengi');
  }, []);

  // ═══ 오답노트 (영구 학습 노트) ═══
  const addReviewNote = useCallback((partial) => {
    const now = Date.now();
    const n = {
      id: generateId('rn_'), subjectId: null, subjectLabel: null, subjectColor: null, subjectIcon: null,
      chapter: '', title: '', body: '', color: null, sourceTodoId: null,
      reviewCount: 0, lastReviewedAt: null, mastered: false,  // 복습 루프
      attachments: [],                                        // 사진 첨부 [{ file }] — 파일명(상대경로)만 저장
      ...partial, createdAt: now, updatedAt: now,
    };
    setReviewNotes(prev => [n, ...prev]);
    return n;
  }, []);
  const updateReviewNote = useCallback((id, patch) => {
    setReviewNotes(prev => prev.map(n => {
      if (n.id !== id) return n;
      // 첨부가 바뀌면(사진 삭제) 더 이상 참조 안 되는 파일은 디스크에서 정리
      if (Array.isArray(patch.attachments)) {
        const keep = new Set(patch.attachments.map(a => a.file));
        const removed = (n.attachments || []).map(a => a.file).filter(f => f && !keep.has(f));
        if (removed.length) deleteAttachmentFiles(removed);
      }
      return { ...n, ...patch, updatedAt: Date.now() };
    }));
  }, []);
  const deleteReviewNotes = useCallback((ids) => {
    const set = new Set(Array.isArray(ids) ? ids : [ids]);
    setReviewNotes(prev => {
      // 삭제되는 노트의 사진 파일도 함께 정리 (고아 파일 방지)
      const files = prev.filter(n => set.has(n.id))
        .flatMap(n => (n.attachments || []).map(a => a.file).filter(Boolean));
      if (files.length) deleteAttachmentFiles(files);
      return prev.filter(n => !set.has(n.id));
    });
  }, []);
  // 복습 완료 1회 — updatedAt은 건드리지 않음(복습은 내용 수정이 아니므로 '최신순'을 흔들지 않게)
  const markReviewed = useCallback((id) => {
    setReviewNotes(prev => prev.map(n => n.id === id
      ? { ...n, reviewCount: (n.reviewCount || 0) + 1, lastReviewedAt: Date.now() } : n));
  }, []);
  // 복습 취소 1회 — 실수로 올라간 카운트 보정. 0이 되면 마지막 복습일도 지움.
  const unmarkReviewed = useCallback((id) => {
    setReviewNotes(prev => prev.map(n => {
      if (n.id !== id) return n;
      const c = Math.max(0, (n.reviewCount || 0) - 1);
      return { ...n, reviewCount: c, lastReviewedAt: c === 0 ? null : n.lastReviewedAt };
    }));
  }, []);
  const toggleMastered = useCallback((id) => {
    setReviewNotes(prev => prev.map(n => n.id === id ? { ...n, mastered: !n.mastered } : n));
  }, []);
  // 할일 → 오답노트 이관 (콘텐츠 스냅샷 복사). overrides로 과목/챕터 확정. 원본 할일 처리는 호출부(toggleTodo/removeTodo)에서.
  const archiveTodoToNote = useCallback((todoId, overrides = {}) => {
    const todo = todos.find(t => t.id === todoId);
    if (!todo) return null;
    // 같은 할일을 두 번 저장하면 동일 노트가 중복 생성됨 → sourceTodoId로 가드.
    // 반복 인스턴스는 날마다 id가 달라 각각 저장 가능(의도).
    if (reviewNotes.some(n => n.sourceTodoId === todoId)) return { duplicate: true };
    return addReviewNote({ ...makeNoteFromTodo(todo), ...overrides });
  }, [todos, reviewNotes, addReviewNote]);

  // 실행 중 타이머와 복원 기록을 섞지 않는다. 복원 중에는 자동 저장도 잠시 보류한다.
  const canRestoreBackup = useCallback(() => !timersRef.current.some(t =>
    t.status === 'running' || t.status === 'paused'), []);
  const beginBackupRestore = useCallback(() => {
    if (!canRestoreBackup()) return false;
    clearTimeout(saveRef.current);
    // ★렌더를 기다리지 않고 바로 막는다 — 그 사이 백그라운드가 옛 기록을 다시 쓰면 복원한 기록을 덮는다 (재검토 2 P2-B)
    restoringRef.current = true;
    setRestoring(true);
    return true;
  }, [canRestoreBackup]);
  // 성공·실패 어느 쪽이든 반드시 풀린다 (호출부 SettingsScreen의 finally)
  const finishBackupRestore = useCallback(() => {
    restoringRef.current = false;
    setRestoring(false);
  }, []);

  // 백업 복원 후 전체 상태 다시 로드
  const reloadAllData = useCallback(async () => {
    resetReadState(); // 화면 상태를 통째로 바꾼다 — 읽기 보호도 처음부터
    const [s, subj, sess, dd, td, cuf, fv] = await Promise.all([
      loadSettings(), loadSubjects(), loadSessions(), loadDDays(), loadTodos(), loadCountupFavs(), loadFavs(),
    ]);
    lounge.reset();
    if (s) {
      soundPlayer.pause();
      const restored = { ...DEFAULT_SETTINGS, ...migrateSoundSettings(s) };
      setSettings(Array.isArray(sess) && !isUnreadable('SESSIONS') ? streakAfterSession(restored, sess, null) : restored);
    }
    if (subj) setSubjects(subj);
    if (sess) {
      sessionDedupeRef.current.clear();
      sessionsRef.current = sess;
      setSessions(sess);
    }
    setTimers([]); // 복원 전 완료 카드/기록 없는 연속모드 결과도 교체한다.
    if (dd) setDDays(dd);
    if (td) setTodos(td);
    const tl = await loadTodoLog();
    if (Array.isArray(tl)) setTodoLog(tl);
    const tm = await loadTodoMissed();
    if (Array.isArray(tm)) setTodoMissed(tm);
    if (Array.isArray(cuf)) setCountupFavs(cuf);
    if (Array.isArray(fv)) setFavs(fv);
    const ws = await loadWeeklySchedule();
    if (ws) setWeeklySchedule(ws);
    const rn = await loadReviewNotes();
    if (Array.isArray(rn)) setReviewNotes(rn);
    warnUnreadable();
  }, [soundPlayer]);

  return (
    <AppContext.Provider value={{
      loading, settings: visibleSettings, updateSettings,
      subjects, addSubject, removeSubject, updateSubject, editSubject, reorderSubjects,
      sessions, todaySessions, todayTotalSec, runningTodaySec, recordSession, updateSessionMemo, updateSessionSelfRating, deleteSessions, updateSessionDuration, sessionDurationBlock, addManualSession, deleteManualSession,
      ddays, addDDay, removeDDay, updateDDay, setPrimaryDDay,
      todos, addTodo, toggleTodo, toggleSubtask, removeTodo, removeTodosByScope, toggleTodoRepeat, updateTodo, reorderTodos, todoLog, todoMissed,
      getTodayTodos, getTodosBySubject, getTodoCompletionRate, getExamTodos, mood,
      reviewNotes, addReviewNote, updateReviewNote, deleteReviewNotes, archiveTodoToNote, markReviewed, unmarkReviewed, toggleMastered,
      timers, addTimer, pauseTimer, resumeTimer, stopTimer, restartTimer, resetTimer, removeTimer, addLap, setTimers,
      startSequence, cancelSequence,
      completedResultData, setCompletedResultData,
      pendingModeAction, requestModeSelect, resolveModeSelect, cancelModeSelect,
      updateNotifSettings,
      showExactAlarmModal, dismissExactAlarmModal: () => setShowExactAlarmModal(false),
      pendingReportTab, clearPendingReportTab: () => setPendingReportTab(null),
      pendingStudyRoomCode, setPendingStudyRoomCode,
      roomFocusActive, blockedRoomMembers,
      roomSeatsSnapshot: roomSeatsSnapshot?.roomId === lounge.membership ? roomSeatsSnapshot : null,
      myStudyRoom: lounge.membership, loungeSeats: lounge.seats,
      openStudyRoomAt, requestOpenStudyRoom: () => setOpenStudyRoomAt(Date.now()),
      clearOpenStudyRoom: () => setOpenStudyRoomAt(0),
      toast, showToast, showToastCustom,
      focusSoundPlaying, playFocusMix, pauseFocusMix: soundPlayer.pause,
      suspendSounds: soundPlayer.suspend, resumeSounds: soundPlayer.resume,   // 오답노트 녹음 중 집중 사운드 일시정지
      focusMode, activateScreenOnMode, activateScreenOffMode, deactivateFocusMode,
      applyFocusBrightness, restoreBrightness, notifyScreenLocked,
      screenLocked, setScreenLocked, noteUserTouch,
      favs, setFavs, addFav, removeFav,
      countupFavs, setCountupFavs, addCountupFav, removeCountupFav,
      ultraFocus, setUltraFocus, dismissChallenge, giveUpFocus, getChallengeText, allowPause,
      weeklySchedule, setWeeklySchedule,
      getTodaySchedule, getPlanCompletedSec, getTodayPlanRate, findTodayPlanIdForSubject,
      startFromPlan, getAvailableMin, getDayKey, schedulePlannerReminders,
      reloadAllData, canRestoreBackup, beginBackupRestore, finishBackupRestore,
    }}>
      {children}
    </AppContext.Provider>
  );
}

export const useApp = () => { const ctx = useContext(AppContext); if (!ctx) throw new Error('useApp must be within AppProvider'); return ctx; };
