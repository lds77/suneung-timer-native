// App.js
// 열공 멀티타이머 — 메인 진입점

import LoungeSeats from './src/components/LoungeSeats';
import { isLoungeCode } from './src/utils/studyRoomCore';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  StatusBar, ActivityIndicator, Modal,
  TextInput, ScrollView, Platform,
  Animated, PanResponder, useWindowDimensions, Linking, Alert, AppState,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { enableFreeze } from 'react-native-screens';
import * as Font from 'expo-font';
import { Ionicons } from '@expo/vector-icons';
import { AppProvider, useApp } from './src/hooks/useAppState';
import { LIGHT, DARK, getTheme } from './src/constants/colors';
import { CHARACTERS, CHARACTER_LIST } from './src/constants/characters';
import { SCHOOL_DEFAULT_SUBJECTS } from './src/constants/presets';
import { buildDefaultSchedule, hasScheduleTemplate } from './src/utils/scheduleTemplate';
import { normalizeRoomCode, isValidRoomCode } from './src/utils/studyRoomCore';
import { openAppNotifSettings } from './src/utils/permissions';
import * as Notifications from 'expo-notifications';
import { notifPermView } from './src/utils/notifAsk';
import { askedHereAsync } from './src/utils/notifAskMarker';
import { getToday } from './src/utils/format';
import { dayOfWeekIndex, weekOrder } from './src/utils/week';
import { initialWidgetIntentId } from './src/utils/screenPin';
import { nextSuneung } from './src/utils/suneungDate';
import { startedOnTablet } from './src/utils/tabletScreen';
import { useTabletRotation } from './src/hooks/useTabletRotation';
import useBack from './src/hooks/useBack';
import { FONT_MAP, FONT_FAMILY_MAP } from './src/constants/fonts';
import CharacterAvatar from './src/components/CharacterAvatar';
import Toast from './src/components/Toast';
import { getSchoolDefaultFavs } from './src/screens/focus/helpers';

import FocusScreen from './src/screens/FocusScreen';
import ResultModal from './src/screens/focus/ResultModal';
import SubjectsScreen from './src/screens/SubjectsScreen';
import StatsScreen from './src/screens/StatsScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import PlannerScreen from './src/screens/PlannerScreen';
import { I } from './src/i18n/runtime';
import { showRenamedNotice, withPhoneName } from './src/i18n/links';
import { settleChoice } from './src/i18n/boot';
import { isStudyRoomAvailable } from './src/utils/studyRoom';
import LanguageSetting from './src/components/LanguageSetting';
import { examPresets } from './src/i18n/regional';
import { schoolAllowed } from './src/utils/schoolLevels';

// 비활성 탭 화면 동결 — 타이머 실행 중 매초 Context가 갱신될 때 보이지 않는 탭
// (StatsScreen 등 무거운 화면)까지 리렌더되는 것을 차단 (배터리/버벅임 개선)
enableFreeze(true);

const Tab = createBottomTabNavigator();

// 폰트 설정 데이터를 별도 파일로 분리했습니다.
// 필요 시 FONT_MAP, FONT_FAMILY_MAP를 가져다 쓰면 됩니다.

// 태블릿 전용 텍스트 스케일 — 폰 대비 15% 크게
const _isTablet = startedOnTablet();
const _TABLET_FONT_SCALE = 1.15;

// RN 0.81에서 Text는 순수 함수 컴포넌트 — Text.render 패치 불가.
// React.createElement를 가로채 Text/TextInput 생성 시 fontFamily를 주입한다.
const _origCreateElement = React.createElement.bind(React);
let _globalFont = null; // null = 시스템 폰트 | { base, bold, customFamilies, fontId }
React.createElement = function (type, props, ...children) {
  // 커스텀 폰트(_globalFont) 주입 또는 태블릿 폰트 보정(_isTablet) 둘 중 하나라도 필요하면 가로챈다.
  if ((_globalFont || _isTablet) && (type === Text || type === TextInput) && props) {
    const { testID } = props;
    if (testID !== 'timer-text' && testID !== 'chevron' && testID !== 'font-preview') {
      const flat = StyleSheet.flatten(props.style) || {};
      const scaledSize = _isTablet && flat.fontSize ? Math.round(flat.fontSize * _TABLET_FONT_SCALE) : undefined;
      if (_globalFont) {
        // 커스텀 폰트: family 주입 + (태블릿이면) fontSize 보정
        if (!flat.fontFamily || _globalFont.customFamilies.has(flat.fontFamily)) {
          const isBold = flat.fontWeight && (flat.fontWeight === 'bold' || parseInt(flat.fontWeight, 10) >= 700);
          const family = isBold ? _globalFont.bold : _globalFont.base;
          const lineHeightFix = _globalFont.fontId === 'nanumSquare' && flat.fontSize && !flat.lineHeight
            ? { lineHeight: Math.ceil((scaledSize || flat.fontSize) * 1.35) } : {};
          return _origCreateElement(type, {
            ...props,
            style: { ...flat, fontFamily: family, fontWeight: 'normal', ...(scaledSize && { fontSize: scaledSize }), ...lineHeightFix },
          }, ...children);
        }
      } else if (scaledSize) {
        // 기본 폰트 + 태블릿: family는 건드리지 않고 fontSize만 1.15배 보정 (6fcb6f5 원래 동작 복원)
        return _origCreateElement(type, {
          ...props,
          style: { ...flat, fontSize: scaledSize },
        }, ...children);
      }
    }
  }
  return _origCreateElement(type, props, ...children);
};


// ── 온보딩 (4단계) ──
function OnboardingScreen() {
  const app = useApp();
  // 4단계다 — 0=캐릭터, 1=학교급, 2=D-Day, 3=과목. 과목 단계의 '시작하기!'가
  // 곧바로 handleFinish()를 부른다(진행 점도 4개). 테마 색 단계는 2026-12-15에 뺐다(설정 > 테마에 그대로 있음). 예전 주석엔 '5=15초체험'이 남아 있었는데
  // 그런 단계는 없다 — 홍보 영상 대본을 그 주석대로 썼다가 잡았다(2026-08-09)
  const [step, setStep] = useState(0);
  // 마지막 장 알림 안내는 실제 권한 상태를 읽어 보여준다 (2026-12-15 — 전에는 거절해도 「알림 설정 완료!」)
  // 'undetermined'(아직 물을 수 있음) | 'granted' | 'denied' | null(읽는 중·실패)
  // 판단은 타이머 시작 때 묻는 규칙과 같다(utils/notifAsk.js notifPermView) — 안드로이드 13+ 새 설치는
  // status가 'denied'로 와서, 아직 안 물은 사람을 거절한 사람처럼 안내했다(2026-12-16 아스트라 검토 P1).
  // 알림 설정을 열고 돌아오면 다시 읽는다(전에는 허용하고 와도 「꺼져 있어요」가 남았다)
  const [notifStatus, setNotifStatus] = useState(null);
  useEffect(() => {
    if (step !== 3) return undefined;
    const read = () => Promise.all([Notifications.getPermissionsAsync(), askedHereAsync()])
      .then(([p, askedHere]) => {
        const view = notifPermView(p, { platform: Platform.OS, apiLevel: Platform.Version, askedHere });
        setNotifStatus(view === 'granted' ? 'granted' : view === 'askable' ? 'undetermined' : 'denied');
      })
      .catch(() => setNotifStatus(null));
    read();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') read(); });
    return () => sub.remove();
  }, [step]);
  const [selected, setSelected] = useState(CHARACTER_LIST[0]);
  // 테마 색 단계는 뺐다(2026-12-15, 5장→4장) — 새 사용자는 기본 로즈핑크로 시작하고 설정 > 테마에서 바꾼다
  const selectedAccent = 'pink';
  const [selectedSchool, setSelectedSchool] = useState('high');
  const [selectedElemGrade, setSelectedElemGrade] = useState('upper');
  const [selectedGoalMin, setSelectedGoalMin] = useState(I.ko ? 180 : 120);
  const T = getTheme(false, selectedAccent, 'medium'); // 온보딩은 기본 테마 색으로 보인다


  // ── 학교급 옵션
  const SCHOOL_OPTIONS = [
    { school: 'elementary', grade: 'lower', label: '초등 1~3학년', icon: 'leaf-outline', goal: 60 },
    { school: 'elementary', grade: 'upper', label: '초등 4~6학년', icon: 'flower-outline', goal: 120 },
    { school: 'middle',     grade: null,    label: '중학생',        icon: 'book-outline', goal: I.ko ? 120 : 60 },
    { school: 'high',       grade: null,    label: '고등학생',      icon: 'flame-outline', goal: I.ko ? 180 : 120 },
    { school: 'nsuneung',   grade: null,    label: 'N수생',         icon: 'library-outline', goal: I.ko ? 300 : 240 },
    { school: 'university', grade: null,    label: '대학생',        icon: 'school-outline', goal: 180 },
    { school: 'exam_prep',  grade: null,    label: '공시생/자격증', icon: 'document-text-outline', goal: I.ko ? 300 : 240 },
  ]; // 하루 목표의 처음 값 — 한국 수험생의 6~8시간을 다른 나라에 그대로 내밀면 첫 화면이 「오늘 안에는 어려워요」다 (2026-12-26)
  const handleSchoolSelect = (opt) => {
    setSelectedSchool(opt.school);
    setSelectedElemGrade(opt.grade || 'upper');
    setSelectedGoalMin(opt.goal);
  };

  // D-Day
  const [ddLabel, setDdLabel] = useState('');
  const [ddSelectedDates, setDdSelectedDates] = useState(new Set());
  const [pickerMonth, setPickerMonth] = useState(new Date());
  const today = getToday(); // ★toISOString() 금지 — UTC라 KST 새벽 0~9시에 어제로 밀린다 (CLAUDE.md 규칙 7)
  const toggleDdDate = (dateStr) => {
    setDdSelectedDates(prev => { const next = new Set(prev); if (next.has(dateStr)) next.delete(dateStr); else next.add(dateStr); return next; });
  };
  const ddSortedDates = React.useMemo(() => [...ddSelectedDates].sort(), [ddSelectedDates]);
  const ddStartDate = ddSortedDates.length > 0 ? ddSortedDates[0] : null;
  const ddEndDate = ddSortedDates.length > 0 ? ddSortedDates[ddSortedDates.length - 1] : null;
  const ddComputedDays = ddStartDate && ddEndDate ? Math.round((new Date(ddEndDate + 'T00:00:00') - new Date(ddStartDate + 'T00:00:00')) / 86400000) + 1 : 0;
  const fmtMD = (dateStr) => { if (!dateStr) return ''; const [, m, d] = dateStr.split('-'); return I.ko ? `${parseInt(m)}/${parseInt(d)}` : I.md(parseInt(m), parseInt(d)); };
  const ddDateLabel = ddSelectedDates.size === 0 ? '' : ddSelectedDates.size === 1 ? fmtMD(ddStartDate) : `${fmtMD(ddStartDate)} ~ ${fmtMD(ddEndDate)} (${ddComputedDays}일)`;
  // 수능은 오늘 기준 다음 수능 (utils/suneungDate — 해마다 손으로 바꾸던 것, 2026-12-15)
  const suneung = nextSuneung(today);
  const DDAY_PRESETS = (() => {
    if (!I.ko) return examPresets(selectedSchool); // 나라마다 다른 시험 이름
    if (selectedSchool === 'high') return [
      { label: suneung.label, date: suneung.date },
      { label: '중간고사', date: null },
      { label: '기말고사', date: null },
      { label: '모의고사', date: null },
    ];
    if (selectedSchool === 'nsuneung') return [
      { label: suneung.label, date: suneung.date },
      { label: '모의고사', date: null },
      { label: '원서접수', date: null },
    ];
    if (selectedSchool === 'middle') return [
      { label: '중간고사', date: null },
      { label: '기말고사', date: null },
      { label: '전국연합', date: null },
    ];
    if (selectedSchool === 'university') return [
      { label: '중간고사', date: null },
      { label: '기말고사', date: null },
      { label: '졸업', date: null },
    ];
    if (selectedSchool === 'exam_prep') return [
      { label: '필기시험', date: null },
      { label: '실기시험', date: null },
      { label: '면접', date: null },
    ];
    return [
      { label: '중간고사', date: null },
      { label: '기말고사', date: null },
      { label: '경시대회', date: null },
    ];
  })();
  const pickerStr = I.ko ? `${pickerMonth.getFullYear()}.${String(pickerMonth.getMonth() + 1).padStart(2, '0')}` : `${pickerMonth.getFullYear()}년 ${pickerMonth.getMonth() + 1}월`;
  const pickerCells = React.useMemo(() => {
    const y = pickerMonth.getFullYear(), m = pickerMonth.getMonth();
    const first = new Date(y, m, 1), last = new Date(y, m + 1, 0);
    const cells = Array(dayOfWeekIndex(first)).fill(null);
    for (let d = 1; d <= last.getDate(); d++) cells.push({ day: d, date: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}` });
    return cells;
  }, [pickerMonth]);
  const addDDay = () => {
    if (!ddLabel.trim() || ddSelectedDates.size === 0) return;
    app.addDDay({ label: ddLabel.trim(), date: ddStartDate, days: ddComputedDays });
    setDdLabel(''); setDdSelectedDates(new Set());
  };

  // 과목 — 학교급 선택 시 자동 세팅되므로 온보딩에선 미리보기만 (실제 추가는 handleFinish)
  const previewLevel = selectedSchool === 'elementary' ? `elementary_${selectedElemGrade}` : selectedSchool;
  const previewSubjects = SCHOOL_DEFAULT_SUBJECTS[previewLevel] || [];
  const isCustomSubjects = selectedSchool === 'university' || selectedSchool === 'exam_prep';

  // getSchoolDefaultFavs는 src/screens/focus/helpers.js와 공유 (초등 고학년 20/30/45 기준으로 통일)

  const handleFinish = () => {
    const schoolLevel = selectedSchool === 'elementary'
      ? `elementary_${selectedElemGrade}` : selectedSchool;
    app.updateSettings({
      mainCharacter: selected,
      accentColor: selectedAccent,
      schoolLevel,
      elemGrade: selectedElemGrade,
      dailyGoalMin: selectedGoalMin,
      onboardingDone: true,
      widgetGuideSeen: true, // 신규 사용자는 1회성 팝업 제외 (설정탭 안내로 대체)
      iosWidgetGuideSeen: true, // iOS 신규 사용자도 1회성 팝업 제외 (설정탭 안내로 대체)
    });
    app.setFavs?.(getSchoolDefaultFavs(schoolLevel));

    // 학교급 기본 과목 자동 세팅 (온보딩에서 과목 추가 단계 제거 — 사용자는 과목탭에서 수정·삭제).
    // 여기서 만든 과목이 아래 계획 블록과 이름으로 연결된다 → 할일↔계획 연동이 바로 작동.
    const subjects = [...(app.subjects || [])];
    (SCHOOL_DEFAULT_SUBJECTS[schoolLevel] || []).forEach(s => {
      if (!subjects.some(x => x.name === s.name)) {
        const n = app.addSubject({ name: s.name, color: s.color });
        subjects.push(n);
      }
    });

    // 학교급 기본 시간표 자동 적용 — 생성은 utils/scheduleTemplate.js가 담당한다
    // (설정탭 학교급 변경 제안 · 플래너 '기본으로 초기화'와 같은 함수. 예전엔 여기에 따로 구현돼 있어
    //  온보딩만 과목을 연결하고 나머지 두 경로는 연결하지 않았다 — 2026-08-05 통합)
    if (hasScheduleTemplate(schoolLevel)) {
      app.setWeeklySchedule?.(buildDefaultSchedule(schoolLevel, subjects));
    }
  };

  return (
    <SafeAreaView style={[styles.onboarding, { backgroundColor: T.bg }]}>
      <StatusBar barStyle="dark-content" />
      {/* 진행 표시 (4단계) */}
      <View style={styles.obProgress}>
        {[0,1,2,3].map(i => (
          <View key={i} style={[styles.obDot, { backgroundColor: i <= step ? T.accent : T.border }]} />
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.obScroll} showsVerticalScrollIndicator={false}>

      {/* ═══ Step 0: 캐릭터 ═══ */}
      {step === 0 && (
        <View style={styles.obStep}>
          <Ionicons name="people-outline" size={36} color={T.accent} />
          <Text style={[styles.obTitle, { color: T.text }]}>함께할 친구를 골라줘!</Text>
          <Text style={[styles.obSub, { color: T.sub }]}>공부할 때 응원해주는 캐릭터야</Text>
          <View style={styles.charGrid}>
            {CHARACTER_LIST.map(cId => {
              const c = CHARACTERS[cId];
              const active = selected === cId;
              return (
                <TouchableOpacity key={cId}
                  style={[styles.charCard, { backgroundColor: active ? c.bgColor : T.card, borderColor: active ? T.accent : T.border, borderWidth: active ? 2.5 : 1 }]}
                  onPress={() => setSelected(cId)}>
                  <CharacterAvatar characterId={cId} size={56} mood={active ? 'happy' : 'normal'} />
                  <Text style={[styles.charName, { color: active ? T.accent : T.text }]}>{c.name}</Text>
                  <Text style={[styles.charDesc, { color: T.sub }]} numberOfLines={3}>{c.desc}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TouchableOpacity style={[styles.obBtn, { backgroundColor: T.accent }]} onPress={() => setStep(1)}>
            <Text style={styles.obBtnT}>다음 →</Text>
          </TouchableOpacity>
          {/* 폰의 언어로 열린 앱을 다른 언어로 — 한국어 화면에서는 안 보인다 */}
          {!I.ko && <View style={{ alignSelf: 'stretch', marginTop: 6 }}><LanguageSetting T={T} /></View>}
        </View>
      )}

      {/* ═══ Step 1: 학교급 ═══ */}
      {step === 1 && (
        <View style={styles.obStep}>
          <Ionicons name="school-outline" size={36} color={T.accent} />
          <Text style={[styles.obTitle, { color: T.text }]}>나는 어떤 학생이야?</Text>
          <Text style={[styles.obSub, { color: T.sub }]}>학습 단계에 맞게 추천이 달라져요</Text>
          <View style={styles.schoolGrid}>
            {SCHOOL_OPTIONS.filter(opt => schoolAllowed(opt.school)).map(opt => {
              const active = selectedSchool === opt.school && (opt.grade !== null ? selectedElemGrade === opt.grade : true);
              return (
                <TouchableOpacity key={opt.label}
                  style={[styles.schoolCard, { backgroundColor: active ? T.accent + '15' : T.card, borderColor: active ? T.accent : T.border, borderWidth: active ? 2.5 : 1 }, !I.ko && { paddingHorizontal: 6 }]}
                  onPress={() => handleSchoolSelect(opt)}>
                  <Ionicons name={opt.icon} size={22} color={active ? T.accent : T.sub} />
                  <Text {...I.fit} style={[styles.schoolLabel, { color: active ? T.accent : T.text }]}>{opt.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={styles.obBtnRow}>
            <TouchableOpacity style={[styles.obBtnSec, { borderColor: T.border }]} onPress={() => setStep(0)}>
              <Text style={{ color: T.sub, fontWeight: '700', fontSize: 14 }}>← 이전</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.obBtn, { backgroundColor: T.accent, flex: 1 }]} onPress={() => setStep(2)}>
              <Text style={styles.obBtnT}>다음 →</Text>
            </TouchableOpacity>
          </View>
          {/* (2026-11-24) 학교급에서 바로 끝내기 — D-Day·과목 미리보기 두 화면을 건너뛴다. 과목·시간표는 handleFinish가
              학교급대로 그대로 만든다. 첫 타이머 전 단계를 줄이려는 것(유지율 점검, 7일 유지 약 18%) */}
          <TouchableOpacity onPress={handleFinish} style={{ marginTop: 14, paddingVertical: 8, paddingHorizontal: 12 }}>
            <Text style={{ color: T.accent, fontWeight: '800', fontSize: 14, textAlign: 'center' }}>이 설정으로 바로 시작하기</Text>
          </TouchableOpacity>
          <Text style={{ color: T.sub, fontSize: 12, textAlign: 'center' }}>시험 D-Day와 과목은 나중에 바꿀 수 있어</Text>
        </View>
      )}

      {/* ═══ Step 2: D-Day ═══ */}
      {step === 2 && (
        <View style={styles.obStep}>
          <Ionicons name="calendar-outline" size={36} color={T.accent} />
          <Text style={[styles.obTitle, { color: T.text }]}>시험 D-Day를 설정해!</Text>
          <Text style={[styles.obSub, { color: T.sub }]}>나중에 플래너 &gt; 월간에서 추가·수정할 수 있어</Text>
          <View style={styles.obPresetRow}>
            {DDAY_PRESETS.map(p => (
              <TouchableOpacity key={p.label} style={[styles.obPreset, { borderColor: ddLabel === p.label ? T.accent : T.border, backgroundColor: ddLabel === p.label ? T.accent + '15' : T.card }]}
                onPress={() => { setDdLabel(p.label); if (p.date) { setDdSelectedDates(new Set([p.date])); const d = new Date(p.date + 'T00:00:00'); setPickerMonth(new Date(d.getFullYear(), d.getMonth(), 1)); } }}>
                <Text style={[styles.obPresetT, { color: ddLabel === p.label ? T.accent : T.sub }]}>{p.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput value={ddLabel} onChangeText={setDdLabel} placeholder="이름 (예: 중간고사)" placeholderTextColor={T.sub}
            style={[styles.obInput, { borderColor: T.border, backgroundColor: T.card, color: T.text }]} />
          <View style={[styles.obCalendar, { backgroundColor: T.card, borderColor: T.border }]}>
            <View style={styles.obCalNav}>
              <TouchableOpacity onPress={() => setPickerMonth(p => { const d = new Date(p); d.setMonth(d.getMonth()-1); return d; })}>
                <Text style={{ color: T.accent, fontSize: 16, paddingHorizontal: 10 }}>◀</Text>
              </TouchableOpacity>
              <Text style={{ color: T.text, fontSize: 14, fontWeight: '800' }}>{pickerStr}</Text>
              <TouchableOpacity onPress={() => setPickerMonth(p => { const d = new Date(p); d.setMonth(d.getMonth()+1); return d; })}>
                <Text style={{ color: T.accent, fontSize: 16, paddingHorizontal: 10 }}>▶</Text>
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: 'row', marginBottom: 4 }}>
              {weekOrder('일월화수목금토'.split('')).map(d => <Text key={d} style={{ flex: 1, textAlign: 'center', fontSize: 10, color: T.sub, fontWeight: '600' }}>{d}</Text>)}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {pickerCells.map((cell, i) => {
                if (!cell) return <View key={`e${i}`} style={{ width: '14.28%', height: 34 }} />;
                const sel = ddSelectedDates.has(cell.date);
                const inRange = ddStartDate && ddEndDate && cell.date >= ddStartDate && cell.date <= ddEndDate;
                const past = cell.date < today;
                return (
                  <TouchableOpacity key={cell.date} style={{ width: '14.28%', height: 34, alignItems: 'center', justifyContent: 'center' }}
                    onPress={() => !past && toggleDdDate(cell.date)} disabled={past}>
                    <View style={[
                      { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
                      sel && { backgroundColor: T.accent },
                      !sel && inRange && { backgroundColor: T.accent + '25' },
                      past && { opacity: 0.3 },
                    ]}>
                      <Text style={{ fontSize: 12, fontWeight: sel ? '800' : '500', color: sel ? 'white' : T.text }}>{cell.day}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          {/* 선택된 날짜 요약 */}
          {ddSelectedDates.size > 0 && ddLabel.trim() ? (
            <View style={{ backgroundColor: T.accent + '10', borderRadius: 10, padding: 10, marginBottom: 8, borderWidth: 1, borderColor: T.accent + '30' }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: T.text, textAlign: 'center' }}>
                {ddLabel} · {ddDateLabel}
              </Text>
            </View>
          ) : ddSelectedDates.size > 0 ? (
            <View style={{ flexDirection: 'row', justifyContent: 'center', marginBottom: 8 }}>
              <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: T.accent + '15' }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: T.accent }}>{ddDateLabel}</Text>
              </View>
            </View>
          ) : null}
          {app.ddays.length > 0 && (
            <View style={styles.obDDayList}>
              {app.ddays.map(dd => (
                <View key={dd.id} style={[styles.obDDayItem, { backgroundColor: T.card, borderColor: T.border }]}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: T.text }}>{dd.label}</Text>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: T.accent }}>{I.ymd(dd.date)}{dd.days > 1 ? ` (${dd.days}일간)` : ''}</Text>
                </View>
              ))}
            </View>
          )}
          <View style={styles.obBtnRow}>
            <TouchableOpacity style={[styles.obBtnSec, { borderColor: T.border }]} onPress={() => setStep(1)}>
              <Text style={{ color: T.sub, fontWeight: '700', fontSize: 14 }}>← 이전</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.obBtn, { backgroundColor: T.accent, flex: 1 }]} onPress={() => {
              if (ddSelectedDates.size > 0 && ddLabel.trim()) addDDay();
              setStep(3);
            }}>
              <Text style={styles.obBtnT}>{app.ddays.length > 0 || (ddSelectedDates.size > 0 && ddLabel.trim()) ? '다음 →' : '건너뛰기 →'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* ═══ Step 3: 과목 ═══ */}
      {step === 3 && (
        <View style={styles.obStep}>
          <Ionicons name="library-outline" size={36} color={T.accent} />
          <Text style={[styles.obTitle, { color: T.text }]}>이 과목으로 시작할게!</Text>
          <Text style={[styles.obSub, { color: T.sub }]}>학교급에 맞는 과목을 준비했어. 과목탭에서 언제든 수정할 수 있어!</Text>
          <View style={styles.obSubjList}>
            {previewSubjects.map(s => (
              <View key={s.name} style={[styles.obSubjChip, { backgroundColor: s.color + '15', borderColor: s.color + '40' }]}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: s.color }}>{s.name}</Text>
              </View>
            ))}
          </View>
          {isCustomSubjects && (
            <View style={{ marginHorizontal: 4, marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: '#FDCB6E20', borderWidth: 1, borderColor: '#FDCB6E55' }}>
              <Text style={{ fontSize: 12, color: T.text, lineHeight: 18 }}>
                {selectedSchool === 'university'
                  ? '대학생은 전공 과목이 사람마다 달라요. 과목탭에서 실제 수강 과목명으로 바꿔주세요.'
                  : '공무원·자격증은 직렬마다 과목이 달라요. 과목탭에서 본인 시험 과목으로 바꿔주세요.'}
              </Text>
            </View>
          )}
          <Text style={{ fontSize: 12, color: T.sub, textAlign: 'center', marginTop: 12, marginBottom: 4, lineHeight: 18 }}>
            해야 할 일과 오늘의 계획이 이 과목으로 연결돼요.
          </Text>
          {/* 알림 안내 */}
          <View style={{ marginHorizontal: 4, marginBottom: 14, padding: 14, borderRadius: 14, backgroundColor: T.accent + '12', borderWidth: 1, borderColor: T.accent + '30' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 }}>
              <Ionicons name="notifications-outline" size={14} color={T.accent} />
              <Text style={{ fontSize: 13, fontWeight: '800', color: T.accent }}>
                {notifStatus === 'granted' ? '알림이 켜져 있어요' : notifStatus === 'denied' ? '알림이 꺼져 있어요' : '알림 안내'}
              </Text>
            </View>
            <Text style={{ fontSize: 12, color: T.sub, lineHeight: 18 }}>
              {notifStatus === 'granted'
                ? '타이머가 끝나거나 딴짓할 때 알려줄게요.'
                : notifStatus === 'denied'
                  ? withPhoneName(Platform.OS === 'android'
                    ? '타이머가 끝나도 알림이 오지 않아요. 아래 버튼이나 휴대폰 설정 > 애플리케이션 > 열공메이트 > 알림에서 켤 수 있어요.'
                    : '타이머가 끝나도 알림이 오지 않아요. 아래 버튼이나 아이폰 설정 > 열공메이트 > 알림에서 켤 수 있어요.')
                  : '타이머를 처음 시작할 때 알림을 켤지 물어볼게요. 타이머가 끝나거나 딴짓할 때 알려줘요.'}
            </Text>
            {notifStatus === 'denied' && (
              <TouchableOpacity
                onPress={() => (Platform.OS === 'android' ? openAppNotifSettings() : Linking.openSettings())}
                style={{ alignSelf: 'flex-start', marginTop: 8, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: T.accent }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: T.accent }}>알림 설정 열기</Text>
              </TouchableOpacity>
            )}
          </View>
          <View style={styles.obBtnRow}>
            <TouchableOpacity style={[styles.obBtnSec, { borderColor: T.border }]} onPress={() => setStep(2)}>
              <Text style={{ color: T.sub, fontWeight: '700', fontSize: 14 }}>← 이전</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.obBtn, { backgroundColor: T.accent, flex: 1 }]} onPress={handleFinish}>
              <Text style={styles.obBtnT}>시작하기!</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      </ScrollView>
    </SafeAreaView>
  );
}

// ── 잠금 오버레이 — Root 레벨에 배치하여 MainApp 리마운트(폰트 변경 등)에 영향받지 않음 ──
// 업데이트 후 1회성 안내 — 홈 화면 위젯 (Android 전용, 기존 사용자에게만)
function WidgetIntroOverlay() {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const T = getTheme(app.settings.darkMode, app.settings.accentColor, app.settings.fontScale);

  const isIos = Platform.OS === 'ios';
  if (Platform.OS !== 'android' && !isIos) return null;
  const seen = isIos ? app.settings.iosWidgetGuideSeen : app.settings.widgetGuideSeen;
  if (!app.settings.onboardingDone || seen) return null;

  const dismiss = () => app.updateSettings(isIos ? { iosWidgetGuideSeen: true } : { widgetGuideSeen: true });
  const WIDGETS = [
    { icon: 'today-outline', title: '오늘 공부', desc: '오늘·이번 주 공부량과 목표 달성률' },
    { icon: 'calendar-number-outline', title: I.ko ? 'D-Day' : '시험 카운트다운 위젯', desc: '시험까지 남은 일수를 한눈에' },
    { icon: 'play-circle-outline', title: '과목 바로 시작', desc: '탭 한 번으로 그 과목 타이머 시작' },
    { icon: 'checkbox-outline', title: '오늘 계획', desc: '플래너의 오늘 계획을 눌러서 바로 시작' },
    { icon: 'checkmark-done-outline', title: '오늘 할 일', desc: isIos ? '오늘 할 일 진행률과 다음 할 일을 한눈에' : '남은 할 일을 위젯에서 바로 체크' },
  ];
  const STEPS = isIos ? [
    '홈 화면 빈 곳을 길게 누르세요',
    '왼쪽 위 "+" 버튼을 누르세요',
    withPhoneName('"열공메이트"를 검색해 원하는 위젯을 추가하세요'),
  ] : [
    '홈 화면 빈 곳을 길게 누르세요',
    withPhoneName('"위젯"을 누르고 목록에서 열공메이트를 찾으세요'),
    '원하는 위젯을 홈 화면으로 끌어다 놓으세요',
  ];

  return (
    <Modal visible transparent animationType="slide" onRequestClose={dismiss}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={dismiss} />
        <View style={{ backgroundColor: T.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 22, paddingBottom: 22 + insets.bottom }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
            <View style={{ backgroundColor: T.accent + '20', borderRadius: 9, padding: 6, marginRight: 9 }}>
              <Ionicons name="apps" size={18} color={T.accent} />
            </View>
            <Text style={{ fontSize: 12, fontWeight: '800', color: T.accent }}>새 기능</Text>
          </View>
          <Text style={{ fontSize: 20, fontWeight: '900', color: T.text, marginBottom: 6 }}>홈 화면 위젯</Text>
          <Text style={{ fontSize: 14, color: T.sub, lineHeight: 20, marginBottom: 18 }}>
            앱을 열지 않아도 홈 화면에서 바로 공부 현황을 확인하고 타이머를 시작할 수 있어요.
          </Text>

          {WIDGETS.map((w) => (
            <View key={w.title} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
              <View style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: T.surface, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                <Ionicons name={w.icon} size={20} color={T.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: T.text }}>{w.title}</Text>
                <Text style={{ fontSize: 12, color: T.sub, marginTop: 1 }}>{w.desc}</Text>
              </View>
            </View>
          ))}

          <View style={{ backgroundColor: T.surface, borderRadius: 14, padding: 14, marginTop: 6, marginBottom: 18 }}>
            <Text style={{ fontSize: 13, fontWeight: '800', color: T.text, marginBottom: 8 }}>추가하는 법</Text>
            {STEPS.map((s, i) => (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: i < STEPS.length - 1 ? 7 : 0 }}>
                <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: T.accent, alignItems: 'center', justifyContent: 'center', marginRight: 8, marginTop: 1 }}>
                  <Text style={{ fontSize: 11, fontWeight: '900', color: '#fff' }}>{i + 1}</Text>
                </View>
                <Text style={{ flex: 1, fontSize: 13, color: T.text, lineHeight: 19 }}>{s}</Text>
              </View>
            ))}
            {isIos && (
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: T.border }}>
                <Ionicons name="lock-closed-outline" size={14} color={T.accent} style={{ marginRight: 6, marginTop: 2 }} />
                <Text style={{ flex: 1, fontSize: 12, color: T.sub, lineHeight: 18 }}>
                  {withPhoneName('잠금화면에도 넣을 수 있어요. 홈 화면이 아니라 시계가 보이는 잠금화면을 길게 누르고 사용자화 → 시계 아래 위젯 영역을 탭해 열공메이트를 추가하세요.')}
                </Text>
              </View>
            )}
          </View>

          <TouchableOpacity onPress={dismiss} style={{ backgroundColor: T.accent, borderRadius: 14, paddingVertical: 15, alignItems: 'center' }}>
            <Text style={{ fontSize: 15, fontWeight: '800', color: '#fff' }}>확인했어요</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

function LockOverlay() {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const isTabletLock = winW >= 600;
  // 가로로 든 태블릿은 높이가 낮아(600~800dp) 한 줄로 세우면 밀기 단추가 글자 위에 겹친다 → 왼쪽 곰·글, 오른쪽 시간·밀기로 나눈다
  const wideLock = isTabletLock && winW > winH;
  const T = getTheme(app.settings.darkMode, app.settings.accentColor, app.settings.fontScale);
  const fs = T.fontScale;

  const SLIDE_WIDTH = isTabletLock ? Math.min((wideLock ? winW / 2 : winW) - 80, 360) : winW - 80;
  const THUMB_SIZE = 56;
  const SLIDE_THRESHOLD = SLIDE_WIDTH - THUMB_SIZE - 10;
  const slideThresholdRef = useRef(SLIDE_THRESHOLD);
  slideThresholdRef.current = SLIDE_THRESHOLD;
  const slideX = useRef(new Animated.Value(0)).current;
  const slideOpacity = useRef(new Animated.Value(1)).current;

  // 함수 refs — panResponder 내부에서 항상 최신 함수 참조
  const restoreBrightnessRef = useRef(null);
  restoreBrightnessRef.current = app.restoreBrightness;
  const setScreenLockedRef = useRef(null);
  setScreenLockedRef.current = app.setScreenLocked;
  const allowPauseRef = useRef(null);
  allowPauseRef.current = app.allowPause;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderMove: (_, gs) => {
        const threshold = slideThresholdRef.current;
        const x = Math.max(0, Math.min(gs.dx, threshold));
        slideX.setValue(x);
        slideOpacity.setValue(1 - (x / threshold) * 0.8);
      },
      onPanResponderRelease: (_, gs) => {
        const threshold = slideThresholdRef.current;
        if (gs.dx >= threshold) {
          Animated.timing(slideX, { toValue: threshold, duration: 100, useNativeDriver: false }).start(() => {
            try { restoreBrightnessRef.current?.(); } catch {}
            setScreenLockedRef.current?.(false);
            slideX.setValue(0);
            slideOpacity.setValue(1);
          });
        } else {
          Animated.spring(slideX, { toValue: 0, useNativeDriver: false }).start();
          Animated.timing(slideOpacity, { toValue: 1, duration: 200, useNativeDriver: false }).start();
        }
      },
    })
  ).current;

  // 미는 도중에 태블릿을 돌리면 손잡이가 새로 붙어 놓은 줄을 모른다 — 처음 자리로
  useEffect(() => { slideX.setValue(0); slideOpacity.setValue(1); }, [wideLock]);

  if (!app.screenLocked) return null;

  const rt = app.timers?.find(t => t.status === 'running');
  let timerDisplay = '--:--';
  if (rt) {
    let d;
    if (rt.type === 'countdown') d = Math.max(0, rt.totalSec - rt.elapsedSec);
    else if (rt.type === 'sequence') {
      const seqTarget = rt.seqPhase === 'break' ? rt.seqBreakSec : rt.totalSec;
      d = Math.max(0, seqTarget - rt.elapsedSec);
    } else if (rt.type === 'pomodoro') {
      const target = (rt.pomoPhase === 'work' ? rt.pomoWorkMin : rt.pomoBreakMin) * 60;
      d = Math.max(0, target - rt.elapsedSec);
    } else {
      d = rt.elapsedSec;
    }
    const m = Math.floor(d / 60); const s = d % 60;
    timerDisplay = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  const avatarSize = isTabletLock ? 160 : 110;
  const timerFontSize = Math.round((isTabletLock ? 72 : 52) * fs);
  const bodyFontSize = Math.round((isTabletLock ? 20 : 16) * fs);
  const subFontSize = Math.round((isTabletLock ? 17 : 14) * fs);
  const CONTENT_MAX_WIDTH = isTabletLock ? 520 : undefined;

  // 위: 안내 한 줄 + 곰 + 한마디
  const head = (
    <>
      {/* 첫 사용 한 줄 가이드 */}
      {!app.settings.guideLock && (
        <TouchableOpacity onPress={() => app.updateSettings({ guideLock: true })}
          style={{ backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 8, paddingVertical: 8, paddingHorizontal: 14, marginBottom: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Ionicons name="lock-closed" size={isTabletLock ? 16 : 13} color="rgba(255,255,255,0.8)" />
            <Text style={{ flexShrink: 1, fontSize: isTabletLock ? 15 : 13, color: 'rgba(255,255,255,0.8)', fontWeight: '700', textAlign: 'center' }}>화면을 덮어두고 공부하세요! 옆으로 밀면 해제돼요{'\n'}화면이 꺼져도 기록은 계속돼요</Text>
          </View>
        </TouchableOpacity>
      )}

      {/* 캐릭터 + 메시지 */}
      <View style={{ alignItems: 'center', marginBottom: 30 }}>
        <CharacterAvatar characterId={app.settings.mainCharacter} size={avatarSize} />
        <Text style={{ fontSize: bodyFontSize, fontWeight: '800', color: 'white', marginTop: 14, textAlign: 'center' }}>
          {app.ultraFocus?.exitCount === 0 ? '집중 잘하고 있어!' : `이탈 ${app.ultraFocus?.exitCount}회... 다시 집중!`}
        </Text>
      </View>
    </>
  );
  // 가운데: 남은 시간 + 인증 상태 + 같이 앉은 자리 + 잠깐 쉬기
  const body = (
    <>
      {/* 타이머 표시 */}
      <Text style={{ fontSize: timerFontSize, fontWeight: '900', color: 'white', letterSpacing: 4, marginBottom: 6 }}>
        {timerDisplay}
      </Text>
      {/* Verified 상태 — 이탈 0회면 '진행 중'(얻을 것), 이탈하면 '놓침'(잃은 것)을 명시해 손실 회피 자극 */}
      {(app.ultraFocus?.exitCount || 0) === 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 20 }}>
          <Ionicons name="shield-checkmark" size={isTabletLock ? 18 : 14} color="#4CAF50" />
          {/* 짧게 쓴다 — 「완료하면 인증 획득」은 좁은 폰에서 마지막 한 글자만 아랫줄로 떨어졌다 (2026-12-23 아이폰 캡처) */}
          <Text style={{ flexShrink: 1, textAlign: 'center', fontSize: subFontSize, fontWeight: '700', color: '#4CAF50' }}>Verified 진행 중 · 이탈 없이 끝내면 인증</Text>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 20 }}>
          <Ionicons name="alert-circle" size={isTabletLock ? 18 : 14} color="#FF6B6B" />
          <Text style={{ flexShrink: 1, textAlign: 'center', fontSize: subFontSize, fontWeight: '700', color: '#FF6B6B' }}>Verified 놓침 · 이탈 {app.ultraFocus?.exitCount}회 · 밀도 감점 중</Text>
        </View>
      )}

      {/* 잠금 화면은 상태만 표시하고, 방 이동은 잠금 해제 후 집중 탭에서 한다. */}
      {isStudyRoomAvailable() && app.settings.studyRoomEnabled && app.myStudyRoom && (
        <LoungeSeats snapshot={app.roomSeatsSnapshot} hidden={app.blockedRoomMembers.uids} T={T}
          publicRoom={isLoungeCode(app.myStudyRoom)} arrival={app.loungeSeats.arrival}
          groupFocus={!isLoungeCode(app.myStudyRoom) && app.roomFocusActive}
          color="#F9C46C" muted="#D6D8DA" fontScale={fs} />
      )}

      {/* 사전·검색 잠깐 (내부 이름 allowPause, 옛 문구 '잠깐 쉬기') */}
      {!app.ultraFocus?.pauseAllowed && app.settings.ultraFocusLevel !== 'exam' && (
        <TouchableOpacity onPress={() => { allowPauseRef.current?.(); setScreenLockedRef.current?.(false); }}
          style={{ paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20, borderWidth: 1, borderColor: '#FFB74D60', marginBottom: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="pause" size={isTabletLock ? 18 : 14} color="#FFB74D" />
            <Text style={{ fontSize: subFontSize, fontWeight: '700', color: '#FFB74D' }}>사전·검색 잠깐 (60초)</Text>
          </View>
        </TouchableOpacity>
      )}
    </>
  );
  const slide = (
    <>
      <Animated.View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 14, opacity: slideOpacity }}>
        <Ionicons name="lock-open-outline" size={isTabletLock ? 16 : 13} color="rgba(255,255,255,0.5)" />
        <Text style={{ fontSize: subFontSize, fontWeight: '700', color: 'rgba(255,255,255,0.5)', letterSpacing: 1 }}>옆으로 밀어서 잠금 해제</Text>
      </Animated.View>
      <View style={{ height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', justifyContent: 'center', width: SLIDE_WIDTH }}>
        <Animated.View style={{ width: 56, height: 54, borderRadius: 27, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', transform: [{ translateX: slideX }] }} {...panResponder.panHandlers}>
          <Text style={{ fontSize: 22, color: '#000000', fontWeight: '900' }}>→</Text>
        </Animated.View>
      </View>
    </>
  );

  return (
    <View
      // 마지막 터치 시각 기록 — iOS에서 '화면 꺼짐'과 '앱 나감'을 가르는 단서.
      // capture 단계에서 훔쳐보기만 하고 false를 돌려줘 슬라이드 해제 PanResponder를 방해하지 않는다
      onStartShouldSetResponderCapture={() => { try { app.noteUserTouch?.(); } catch {} return false; }}
      style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.95)', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 30, paddingTop: insets.top, paddingBottom: I.ko || wideLock ? insets.bottom : insets.bottom + 60 }]}>
      {wideLock ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 32, width: '100%', maxWidth: 940 }}>
          <View style={{ flex: 1, alignItems: 'center' }}>{head}</View>
          <View style={{ flex: 1, alignItems: 'center' }}>
            {body}
            <View style={{ alignItems: 'center', marginTop: 12 }}>{slide}</View>
          </View>
        </View>
      ) : (
        <>
          {/* 컨텐츠 래퍼 — 태블릿에서 maxWidth로 중앙 정렬 */}
          <View style={{ width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignItems: 'center' }}>{head}{body}</View>
          {/* 슬라이드 해제 */}
          <View style={{ alignItems: 'center', position: 'absolute', left: 0, right: 0, bottom: Math.max(80, insets.bottom + 40) }}>{slide}</View>
        </>
      )}
    </View>
  );
}

// ── 위젯 딥링크 ──
// 위젯 탭 → 탭 이동 (+ 타이머 시작)
//  yeolgong://start?subjectId=...           : 해당 과목 자유 타이머 시작
//  yeolgong://start?planId=...              : 오늘 계획 블록에서 남은 시간 카운트다운 시작
//  yeolgong://open?tab=planner&view=monthly : 플래너탭 특정 뷰로 이동 (D-Day 위젯)
//  yeolgong://open?tab=focus&section=plans|todos : 집중탭 해당 카드로 스크롤 (오늘계획/오늘할일 위젯)
//  yeolgong://open?tab=subjects&section=exam : 과목탭의 시험 타이머 칸 (앱스토어 이벤트의 「열기」)
const navigationRef = createNavigationContainerRef();

function parseDeepLink(url) {
  if (!url || typeof url !== 'string') return null;
  const q = (name) => {
    const m = url.match(new RegExp(`[?&]${name}=([^&]+)`));
    return m ? decodeURIComponent(m[1]) : null;
  };
  if (/:\/\/start(\b|\/|\?|$)/.test(url)) {
    const subjectId = q('subjectId');
    if (subjectId) return { action: 'start', subjectId };
    const planId = q('planId');
    if (planId) return { action: 'startPlan', planId };
    return null;
  }
  if (/:\/\/open(\b|\/|\?|$)/.test(url)) {
    const tab = q('tab');
    if (!tab) return null; // 순수 yeolgong://open은 앱만 열기 (기존 iOS 위젯 호환)
    return { action: 'open', tab, view: q('view'), section: q('section') };
  }
  // 스터디룸 초대: yeolgong://join?code=ABC123 (웹 랜딩의 '앱에서 열기' 버튼 대상)
  if (/:\/\/join(\b|\/|\?|$)/.test(url)) {
    const code = normalizeRoomCode(q('code'));
    if (isValidRoomCode(code)) return { action: 'joinRoom', code };
    return null;
  }
  return null;
}

// ── 메인 ──
// 타이머 시작 시 뜨는 3지 선택 — 공부 모드(settings.ultraFocusLevel)와 집중모드를 한 번에 정한다.
// 보너스 숫자는 집중밀도 공식의 '선언 보너스'(src/utils/density.js, 이탈 0회 기준)와 같은 값이다.
// 공식을 바꾸면 여기 숫자도 함께 고칠 것 — 안 맞으면 사용자가 약속받은 점수를 못 받는다.
const MODE_CHOICES = [
  { id: 'normal', label: '일반모드', icon: 'book-outline', color: '#4CAF50', bonus: 5,
    desc: '이탈 감지 없음 · 일시정지 자유' },
  { id: 'focus', label: '집중모드', icon: 'flash', color: '#FFB74D', bonus: 10,
    desc: '폰 내려놓기 · 1분 이탈 시 챌린지 문구 입력' },
  { id: 'exam', label: '울트라모드', icon: 'flame', color: '#FF6B6B', bonus: 15,
    // ※숫자를 쓰지 않는다 — 실제 하한이 플랫폼별로 다르다(focusAway.awayMinMs: 안드 15초 / iOS 30초).
    //   예전엔 '10초'라고 적혀 있었는데 어느 플랫폼과도 맞지 않았다(2026-08-01 일소)
    desc: '일시정지 불가 · 잠깐만 다른 앱을 써도 타이머 정지'
      + (Platform.OS === 'android' ? ' · 화면 고정' : '') },
];

function MainApp() {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const T = getTheme(app.settings.darkMode, app.settings.accentColor, app.settings.fontScale);

  const appRef = useRef(app);
  appRef.current = app;

  // 팝업의 '다음부터 묻지 않기' 체크 — 팝업이 열릴 때마다 꺼진 상태로 시작한다
  const [rememberMode, setRememberMode] = useState(false);
  const rememberModeRef = useRef(false);
  rememberModeRef.current = rememberMode;
  useEffect(() => { if (app.pendingModeAction) setRememberMode(false); }, [app.pendingModeAction]);
  const choosing = !!app.pendingModeAction && !app.settings.modeAutoStart;
  useBack(choosing, () => app.cancelModeSelect()); // 뒤로 가기 = 「취소」

  // 자동 시작: 팝업을 띄우지 않고 저장된 모드로 바로 진행한다.
  // ★렌더 쪽에서도 modeAutoStart면 오버레이를 그리지 않는다★ — 여기서만 막으면 한 프레임 깜빡인다
  useEffect(() => {
    const a = appRef.current;
    if (!app.pendingModeAction || !a.settings.modeAutoStart) return;
    a.resolveModeSelect(a.settings.ultraFocusLevel || 'focus');
    // 팝업이 안 뜨면 끄는 길을 찾기 어렵다 → 처음 한 번은 어디서 바꾸는지 알려준다
    if (!a.settings.guideAutoStart) {
      a.updateSettings({ guideAutoStart: true });
      const label = (MODE_CHOICES.find(c => c.id === (a.settings.ultraFocusLevel || 'focus')) || {}).label || '';
      setTimeout(() => a.showToastCustom?.(`${label}로 바로 시작했어요 · 설정 > 공부 모드에서 바꿀 수 있어요`, 'toru'), 600);
    }
  }, [app.pendingModeAction]);

  // 모드 선택 — 울트라모드는 처음 고를 때만 1회 확인 (일시정지가 막히는 걸 모르고 골랐다가 당황하는 것 방지)
  const pickMode = useCallback((id) => {
    const a = appRef.current;
    if (!a.settings.guideMode) a.updateSettings({ guideMode: true }); // 첫 1회 안내 배너 소비
    if (id === 'exam' && !a.settings.guideUltraPick) {
      Alert.alert(
        '울트라모드로 시작할까요?',
        '가장 강한 모드예요.\n· 일시정지와 사전·검색 잠깐이 막혀요\n· 잠깐만 다른 앱을 써도 타이머가 멈춰요'
          + (Platform.OS === 'android' ? '\n· 화면이 고정돼 홈 버튼이 막혀요' : ''),
        // 안내를 소비하는 건 '실제로 시작한' 경우만 — 물러섰는데 다음에 안 뜨면 안내가 아니다
        [{ text: '다시 고르기', style: 'cancel' },
         { text: '시작하기', onPress: () => {
           a.updateSettings({ guideUltraPick: true, ...(rememberModeRef.current ? { modeAutoStart: true } : {}) });
           a.resolveModeSelect('exam');
         } }],
      );
      return;
    }
    // '다음부터 묻지 않기'는 실제로 시작한 경우에만 저장한다 (물러섰는데 굳어버리면 안 됨)
    if (rememberModeRef.current) a.updateSettings({ modeAutoStart: true });
    a.resolveModeSelect(id);
  }, []);

  return (
    <View
      // 앱 어디를 만져도 마지막 터치 시각 기록 — 🔥모드에서 '화면이 꺼진 것'과 '사람이 나간 것'을
      // 가르는 단서(useAppState의 wasIdleBeforeBackground). capture에서 false를 돌려주므로
      // 터치 처리 자체에는 관여하지 않는다
      onStartShouldSetResponderCapture={() => { try { app.noteUserTouch?.(); } catch {} return false; }}
      style={{ flex: 1, backgroundColor: T.bg }}>
      <StatusBar barStyle={app.settings.darkMode ? 'light-content' : 'dark-content'} backgroundColor={T.bg} />
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <NavigationContainer ref={navigationRef}>
          <Tab.Navigator screenOptions={{
            headerShown: false,
            // 태블릿에서는 폰트/아이콘이 1.15배 확대되므로(_TABLET_FONT_SCALE) 탭바 높이도 키워 잘림 방지
            tabBarStyle: {
              backgroundColor: T.tabBar, borderTopColor: T.tabBarBorder, borderTopWidth: 1,
              paddingTop: _isTablet ? 8 : 4,
              height: (_isTablet ? 64 : 50) + insets.bottom,
              paddingBottom: insets.bottom,
            },
            tabBarActiveTintColor: T.accent, tabBarInactiveTintColor: T.sub,
            tabBarLabelStyle: { fontSize: I.ko ? 11 : 10, fontWeight: '700', marginTop: _isTablet ? 0 : -2 },
            // 태블릿: 폰트 인터셉터가 아이콘 글리프도 1.15배(25→29pt)로 키우는데,
            // 아이패드 beside-icon 레이아웃의 아이콘 래퍼는 minWidth 25뿐이라 우측이 잘림 → 래퍼를 30pt로 명시
            tabBarIconStyle: _isTablet ? { marginTop: 2, width: 30, height: 30 } : undefined,
          }}>
            <Tab.Screen name="Focus" component={FocusScreen}
              options={{ tabBarLabel: '집중', tabBarIcon: ({ color, size }) => <Ionicons name="timer-outline" size={size} color={color} /> }} />
            <Tab.Screen name="Subjects" component={SubjectsScreen}
              options={{ tabBarLabel: '과목', tabBarIcon: ({ color, size }) => <Ionicons name="book-outline" size={size} color={color} /> }} />
            <Tab.Screen name="Planner" component={PlannerScreen}
              options={{ tabBarLabel: '플래너', tabBarIcon: ({ color, size }) => <Ionicons name="calendar-outline" size={size} color={color} /> }} />
            <Tab.Screen name="Stats" component={StatsScreen}
              options={{ tabBarLabel: '통계', tabBarIcon: ({ color, size }) => <Ionicons name="stats-chart-outline" size={size} color={color} /> }} />
            <Tab.Screen name="Settings" component={SettingsScreen}
              options={{ tabBarLabel: '설정', tabBarIcon: ({ color, size }) => <Ionicons name="settings-outline" size={size} color={color} /> }} />
          </Tab.Navigator>
        </NavigationContainer>
      </SafeAreaView>

      <Toast message={app.toast.message} characterId={app.toast.char} visible={app.toast.visible} colors={T} />

      {/* 전역 집중모드 선택 오버레이 (Modal 대신 absolute View — iOS Modal 중첩 freeze 방지)
          modeAutoStart면 아예 그리지 않는다 — 위 effect가 바로 해소하므로 그리면 한 프레임 깜빡인다 */}
      {choosing && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#00000088', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24,
          paddingTop: Math.max(24, insets.top + 8), paddingBottom: Math.max(24, insets.bottom + 8), zIndex: 9999 }}>
          {/* 낮은 화면(가로로 든 작은 태블릿)에서는 창이 화면을 넘긴다 → 안에서 넘어가게. 다 들어가면 전과 똑같이 보인다 */}
          <ScrollView bounces={false} style={{ flexGrow: 0, backgroundColor: T.card, borderRadius: 20, width: '100%', maxWidth: 380 }} contentContainerStyle={{ padding: 22, alignItems: 'center' }}>
            <CharacterAvatar characterId={app.settings.mainCharacter} size={50} mood="happy" />
            <Text {...I.fit} style={{ fontSize: 18, fontWeight: '900', color: T.text, marginTop: 10, marginBottom: 3 }}>어떻게 공부할래?</Text>
            <Text style={{ fontSize: 12, color: T.sub, marginBottom: 16, textAlign: 'center' }}>고른 모드에 따라 집중 점수 보너스가 달라져요</Text>

            {/* 첫 1회 안내 — guideMode는 원래 이 설명용으로 만들어 두고 쓰지 않던 플래그 */}
            {!app.settings.guideMode && (I.ko || app.sessions.length === 0) && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: T.surface2, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, marginBottom: 12 }}>
                <Ionicons name="sparkles-outline" size={13} color={T.accent} />
                <Text style={{ flexShrink: 1, fontSize: 11.5, color: T.sub, fontWeight: '600' }}>이제 시작할 때마다 모드를 고를 수 있어요</Text>
              </View>
            )}

            {MODE_CHOICES.map(c => {
              const isLast = !!app.settings.guideMode && (app.settings.ultraFocusLevel || 'focus') === c.id; // 처음 여는 창에는 지난번이 없다
              const streak = c.id === 'exam' ? (app.settings.ultraStreak || 0) : 0;
              return (
                <TouchableOpacity key={c.id}
                  style={{ width: '100%', padding: 14, borderRadius: 14, backgroundColor: c.color + (isLast ? '20' : '10'), borderWidth: isLast ? 2 : 1.5, borderColor: c.color + (isLast ? 'AA' : '40'), marginBottom: 10 }}
                  onPress={() => pickMode(c.id)}
                  activeOpacity={0.8}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name={c.icon} size={16} color={c.color} />
                    {/* OS 글꼴 크기를 키운 기기에서 오른쪽 '+N점'이 밀려나지 않도록 라벨만 줄인다 */}
                    <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 15, fontWeight: '900', color: c.color }}>{c.label}</Text>
                    {isLast && I.ko && (
                      <View style={{ backgroundColor: c.color + '30', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6 }}>
                        <Text style={{ fontSize: 10, fontWeight: '800', color: c.color }}>지난번 선택</Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }} />
                    <Text style={{ fontSize: 13, fontWeight: '900', color: c.color }}>+{c.bonus}점</Text>
                  </View>
                  {isLast && !I.ko && <Text style={{ fontSize: 10, fontWeight: '800', color: c.color, marginTop: 4 }}>지난번 선택</Text>}
                  <Text style={{ fontSize: 11, color: T.sub, marginTop: 4 }}>{c.desc}</Text>
                  {streak > 0 && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                      <Ionicons name="flame" size={12} color={c.color} />
                      <Text style={{ fontSize: 11, fontWeight: '800', color: c.color }}>{streak}일 연속 중 · 오늘도 이어가기</Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}

            <Text style={{ fontSize: 10.5, color: T.sub, marginTop: 2, marginBottom: 10, textAlign: 'center' }}>보너스는 이탈 0회 기준이에요 · 설정 탭에서도 바꿀 수 있어요</Text>

            {/* 매번 고르는 게 기본이고, 이건 그걸 끄는 선택지다 → 기본 해제 상태로 시작한다 */}
            <TouchableOpacity
              onPress={() => setRememberMode(v => !v)}
              activeOpacity={0.7}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'stretch', justifyContent: 'center',
                paddingVertical: 9, paddingHorizontal: 12, marginBottom: 12, borderRadius: 10,
                backgroundColor: rememberMode ? T.accent + '18' : T.surface2 }}>
              <Ionicons name={rememberMode ? 'checkbox' : 'square-outline'} size={17} color={rememberMode ? T.accent : T.sub} />
              <Text style={{ flexShrink: 1, fontSize: 12, fontWeight: '700', color: rememberMode ? T.accent : T.sub }}>
                다음부터 묻지 않고 이 모드로 시작
              </Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={app.cancelModeSelect}>
              <Text style={{ fontSize: 13, color: T.sub, fontWeight: '600' }}>취소</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      )}
    </View>
  );
}

function Root() {
  useTabletRotation(); // 온보딩보다 먼저 — 태블릿을 가로로 들고 처음 켜도 바로 선 화면으로 본다
  const app = useApp();
  const [fontsLoaded, setFontsLoaded] = useState(false);
  const [loadedFont, setLoadedFont] = useState('default');

  // loadedFont가 바뀌면 MainApp의 내비게이터도 새로 생겨 이동 링크를 다시 열어야 한다.
  // 조회 중 재마운트되면 다시 읽되, 위젯 시작은 먼저 도착한 응답 한 번만 처리한다.
  const appRef = useRef(app);
  appRef.current = app;
  const initialUrlRead = useRef(false);
  const linksReady = !app.loading && app.settings.onboardingDone;
  // 폰의 말이 한국어가 아닌데 한국어로 쓰던 사람 — 홈 화면의 이름이 해외 이름으로 바뀐 것을 한 번 알린다
  useEffect(() => { if (linksReady) showRenamedNotice((...a) => Alert.alert(...a)); }, [linksReady]);
  // 리포트 알림을 눌렀다 → 통계 탭을 바로 연다(어느 리포트인지는 통계 화면이 고른다). 공부하는 중이면 그대로 둔다 — 글로 알린다(useAppState의 openReport).
  // 정리 함수로 취소하지 말 것 — 이미 떠 있던 통계 화면이 pendingReportTab을 바로 비워서, 옮기기 전에 이 effect가 정리된다
  useEffect(() => {
    if (!linksReady || !app.pendingReportTab || (app.timers || []).some(t => t.status === 'running')) return;
    const go = () => { if (navigationRef.isReady()) navigationRef.navigate('Stats'); };
    if (navigationRef.isReady()) go(); else setTimeout(go, 300);
  }, [linksReady, app.pendingReportTab]);
  // 새로 깐 폰인지는 첫 안내를 마치기 전에 본다 — 마친 뒤에는 전부터 쓰던 사람과 구별되지 않는다
  useEffect(() => { settleChoice(); }, []);
  useEffect(() => {
    if (!linksReady) return;
    const handleUrl = (url, initial = false) => {
      const link = parseDeepLink(url);
      const startsTimer = link?.action === 'start' || link?.action === 'startPlan';
      if (!link) return;
      let widgetIntentId;
      if (initial && startsTimer) {
        if (initialUrlRead.current) return;
        initialUrlRead.current = true;
        widgetIntentId = initialWidgetIntentId(url);
        if (widgetIntentId === 0) return; // 같은 Intent로 이미 시작한 타이머
      }
      const a = appRef.current;
      let go = null;
      if (link.action === 'start') {
        const subj = (a.subjects || []).find(s => s.id === link.subjectId);
        if (!subj) return;
        go = () => {
          if (navigationRef.isReady()) navigationRef.navigate('Focus');
          a.addTimer({ type: 'free', subjectId: subj.id, label: subj.name, color: subj.color, widgetIntentId });
        };
      } else if (link.action === 'startPlan') {
        // 오늘 계획 위젯 탭 → 해당 계획으로 시작 (남은 시간 카운트다운, 달성 시 토스트는 startFromPlan이 처리)
        const plan = (a.getTodaySchedule?.()?.plans || []).find(p => p.id === link.planId);
        if (!plan) return;
        go = () => {
          if (navigationRef.isReady()) navigationRef.navigate('Focus');
          a.startFromPlan?.(plan, widgetIntentId);
        };
      } else if (link.action === 'open') {
        // 위젯 탭 → 특정 탭/카드로 이동 (타이머 시작 없음)
        go = () => {
          if (!navigationRef.isReady()) return;
          if (link.tab === 'planner') {
            navigationRef.navigate('Planner', link.view ? { tab: link.view } : undefined);
          } else if (link.tab === 'focus') {
            navigationRef.navigate('Focus', link.section ? { section: link.section } : undefined);
          } else if (link.tab === 'subjects') {
            navigationRef.navigate('Subjects', link.section ? { section: link.section } : undefined);
          }
        };
      } else if (link.action === 'joinRoom') {
        // 스터디룸 초대 링크: 통계탭으로 이동 후 코드를 전역 신호로 전달 →
        // StatsScreen이 모달을 열고 StudyRoomScreen이 입장 제안 (클립보드 감지와 같은 경로)
        go = isStudyRoomAvailable() ? () => {
          if (navigationRef.isReady()) navigationRef.navigate('Stats');
          a.setPendingStudyRoomCode?.(link.code);
        } : () => {
          // 다른 언어의 화면에는 스터디룸이 없다 — 통계 탭만 열고 말없이 두면 왜 안 되는지 알 수 없다
          Alert.alert('스터디룸', '스터디룸은 한국어 화면에서만 열려요. 설정에서 언어를 한국어로 바꾼 뒤 초대 링크를 다시 눌러 주세요.');
        };
      }
      if (!go) return;
      // 네비게이터가 아직 준비 전일 수 있어 약간 지연
      setTimeout(go, navigationRef.isReady() ? 0 : 300);
    };
    if (!initialUrlRead.current) {
      Linking.getInitialURL().then(url => handleUrl(url, true)).catch(() => {});
    }
    const sub = Linking.addEventListener('url', (e) => handleUrl(e.url));
    return () => sub.remove();
  }, [linksReady, loadedFont]);

  // 폰트 로딩
  useEffect(() => {
    const loadFont = async () => {
      const fontId = app.settings.fontFamily || 'default';
      if (fontId === 'default' || !FONT_MAP[fontId]) {
        // 시스템 폰트로 리셋
        _globalFont = null;
        if (fontId !== 'default' && !FONT_MAP[fontId]) {
          app.updateSettings({ fontFamily: 'default' });
        }
        setLoadedFont('default');
        setFontsLoaded(true);
        return;
      }
      try {
        await Font.loadAsync(FONT_MAP[fontId]);
        const baseFamily = FONT_FAMILY_MAP[fontId];
        const customFamilies = new Set(
          Object.values(FONT_FAMILY_MAP).flatMap(f => [f, f + '-Bold'])
        );
        _globalFont = { base: baseFamily, bold: baseFamily + '-Bold', customFamilies, fontId };
        setLoadedFont(fontId);
      } catch (e) {
        console.log('폰트 로딩 실패:', e);
        app.updateSettings({ fontFamily: 'default' });
      }
      setFontsLoaded(true);
    };
    setFontsLoaded(false);
    loadFont();
  }, [app.settings.fontFamily]);

  // 폰트 파일이 아직 없으면 기본으로 시작
  if (app.loading) return (
    <View style={styles.loading}>
      <ActivityIndicator size="large" color="#FF6B9D" />
      <Text style={styles.loadingText}>로딩 중...</Text>
    </View>
  );
  if (!app.settings.onboardingDone) return <OnboardingScreen />;
  // 폰트 로딩 중에는 MainApp을 언마운트하지 않고 오버레이만 씌움
  // (FocusScreen이 언마운트되면 screenLocked 상태가 초기화되어 집중모드 재잠금 버그 발생)
  // key={loadedFont}: 폰트 로드 완료 시 MainApp 전체 재마운트 → 모든 Text 컴포넌트가
  // 새로 렌더링되어 몽키패치된 Text.render 적용 보장. 오버레이가 가리는 동안 처리됨.
  return (
    <>
      <MainApp key={loadedFont} />
      {/* LockOverlay는 MainApp 밖에 배치 — 폰트 변경으로 MainApp이 리마운트되어도 잠금화면 유지 */}
      <LockOverlay />
      {/* 완료 결과 모달도 루트에 배치 — FocusScreen 안에 있으면 다른 탭에서 앱을 열었을 때
          비활성 탭이 뷰 계층에서 떨어져 있어 모달이 뜨지 않는다 (탭 무관하게 결과 표시) */}
      <ResultModal />
      <WidgetIntroOverlay />
      {!fontsLoaded && (
        <View style={[StyleSheet.absoluteFill, styles.loading]}>
          <ActivityIndicator size="large" color="#FF6B9D" />
          <Text style={styles.loadingText}>로딩 중...</Text>
        </View>
      )}
    </>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider><Root /></AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F8F5FC' },
  loadingText: { marginTop: 12, fontSize: 13, color: '#8B8599', fontWeight: '600' },

  // 온보딩
  onboarding: { flex: 1 },
  obProgress: { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingTop: 16, paddingBottom: 8 },
  obDot: { width: 28, height: 4, borderRadius: 2 },
  obScroll: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 40 },
  obStep: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 10, maxWidth: 540, width: '100%', alignSelf: 'center' },
  obTitle: { fontSize: 22, fontWeight: '900', textAlign: 'center', marginBottom: 6 },
  obSub: { fontSize: 13, textAlign: 'center', marginBottom: 20 },

  // Step 0: 캐릭터
  charGrid: { flexDirection: 'row', gap: 8, marginBottom: 24, width: '100%' },
  charCard: { flex: 1, alignItems: 'center', paddingVertical: 14, borderRadius: 14 },
  charName: { fontSize: 12, fontWeight: '800', marginTop: 6 },
  charDesc: { fontSize: 10, marginTop: 2, textAlign: 'center' },

  // Step 1: 테마 색상
  accentGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 24, width: '100%' },
  accentCard: { width: '30%', alignItems: 'center', paddingVertical: 14, borderRadius: 12, gap: 6 },
  accentDot: { width: 28, height: 28, borderRadius: 14 },
  accentLabel: { fontSize: 12, fontWeight: '800' },

  // Step 2: 학교급
  schoolGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 24, width: '100%' },
  schoolCard: { width: '47%', alignItems: 'center', paddingVertical: 18, borderRadius: 14, gap: 6 },
  schoolLabel: { fontSize: 14, fontWeight: '800' },

  // Step 3: 목표 시간
  goalGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 24, width: '100%', justifyContent: 'center' },
  goalCard: { paddingHorizontal: 20, paddingVertical: 14, borderRadius: 12, minWidth: '28%', alignItems: 'center' },
  goalCardText: { fontSize: 15, fontWeight: '900' },

  // Step 4: D-Day
  obPresetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12, width: '100%' },
  obPreset: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1 },
  obPresetT: { fontSize: 11, fontWeight: '700' },
  obInput: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 10, width: '100%' },
  obCalendar: { borderRadius: 12, padding: 10, borderWidth: 1, marginBottom: 10, width: '100%' },
  obCalNav: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  obAddBtn: { paddingVertical: 10, borderRadius: 10, borderWidth: 1, alignItems: 'center', width: '100%', marginBottom: 8 },
  obDDayList: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8, width: '100%' },
  obDDayItem: { flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, alignItems: 'center' },

  // Step 2: 과목
  obSubjGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14, width: '100%' },
  obSubjBtn: { width: '30%', alignItems: 'center', paddingVertical: 14, borderRadius: 12, borderWidth: 1.5 },
  obSubjName: { fontSize: 13, fontWeight: '800' },
  obSubjInputRow: { flexDirection: 'row', gap: 8, width: '100%', marginBottom: 12 },
  obSubjAddBtn: { paddingHorizontal: 16, borderRadius: 10, justifyContent: 'center' },
  obSubjList: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12, width: '100%' },
  obSubjChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 7, borderWidth: 1 },

  // 공통 버튼
  obBtn: { paddingVertical: 14, borderRadius: 14, alignItems: 'center', width: '100%' },
  obBtnT: { color: 'white', fontSize: 16, fontWeight: '900' },
  obBtnRow: { flexDirection: 'row', gap: 8, width: '100%', marginTop: 8 },
  obBtnSec: { paddingVertical: 14, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, alignItems: 'center' },
});
