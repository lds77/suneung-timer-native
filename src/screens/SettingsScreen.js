// src/screens/SettingsScreen.js
// 탭 4: 설정

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  TextInput, Switch, Modal, Alert, StyleSheet, Platform, Linking, Share, useWindowDimensions,
  Keyboard, Dimensions, AppState,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import KeyboardRoom from '../components/KeyboardRoom';
import { useApp } from '../hooks/useAppState';
import { shieldSupported, requestShieldAuth, presentShieldPicker, getShieldBlockedCount, presentAllowPicker, getShieldAllowedCount, allowAllSupported } from '../utils/focusShield';
import { LIGHT, DARK, getTheme, HEADER_BG_PRESETS } from '../constants/colors';
import { DAILY_GOAL_OPTIONS } from '../constants/presets';

import RunningTimersBar from '../components/RunningTimersBar';
import GradientView from '../components/GradientView';
import Constants from 'expo-constants';
// IntentLauncher — 가이드에서 필요 시 복원 가능
// import * as IntentLauncher from 'expo-intent-launcher';
// SDK 54: expo-file-system v19 루트는 새 API(File/Paths)가 기본 — 구 API(writeAsStringAsync 등)는 legacy 경로 필수
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { exportBackupData, importBackupData, isUnreadable } from '../utils/storage';
import { cleanBackupSessions } from '../utils/backupCheck';
import { notifPermView } from '../utils/notifAsk';
import { backupDay, getToday } from '../utils/format';
import { TODO_DAY_START_HOURS, DEFAULT_TODO_DAY_START_HOUR, todoDayStartHourOf, todoDayStartLabel } from '../utils/todoUtils';
import { backupRowSub } from '../utils/backupNudge';
import { isStudyRoomAvailable } from '../utils/studyRoom';
import { openStoreReview } from '../utils/reviewAsk';
import { buildDefaultSchedule, hasScheduleTemplate, hasScheduleContent, describeScheduleLoss } from '../utils/scheduleTemplate';
import { shownSchedule } from './planner/helpers';
import { usageStats, cleanupOrphans, formatBytes } from '../utils/attachments';
import { backupFileName, buildArchive, openArchive, restoreFiles, finishRestore, filesToRestore, isZipFile } from '../utils/backupArchive';
import { openExactAlarmSettings, openAppNotifSettings, openChannelSettings } from '../utils/permissions';
import { exactAlarmSwitchable, notifGuideFor } from '../utils/notifAsk';
import { OLD_CHANNEL_ID, ongoingChannelId } from '../utils/ongoingNotif';
import * as Notifications from 'expo-notifications';
// 폰트 미리보기용 맵
import { FONT_FAMILY_MAP } from '../constants/fonts';
import { Ionicons } from '@expo/vector-icons';
import TimeField from '../components/TimeField';
import LanguageSetting from '../components/LanguageSetting';
import { I } from '../i18n/runtime';
import { sheetMax } from '../utils/sheetMax';
import { privacyUrl, withPhoneName } from '../i18n/links';
import { schoolAllowed } from '../utils/schoolLevels';
import { PIN_WIDGETS, askToPin, canPinWidget } from '../utils/widgetPin';
import { switchTrack } from '../utils/switchTrack';


// 모듈 레벨 스타일 참조 — SettingsScreen 렌더 시 갱신
let _styles = null;

// 타이머 시작 시 뜨는 3지 선택 팝업(App.js MODE_CHOICES)과 같은 값. 여기 설정은 그 팝업의
// 기본 선택값이고, 실제 모드는 시작할 때마다 고른다 — 문구를 고칠 땐 양쪽을 함께 볼 것.
// ※사용자에게 보이는 이름은 '일반모드 / 집중모드 / 울트라모드'로 통일돼 있다(2026-07-30).
//   내부 id(normal/focus/exam)와 코드 주석의 '강도'는 그대로다 — 저장값이라 못 바꾼다.
const FOCUS_LEVELS = [
  { id: 'normal', label: '일반모드', desc: '이탈 감지 없이 자유롭게 · 집중 점수 +5', color: '#4CAF50' },
  { id: 'focus',  label: '집중모드',    desc: '폰 내려놓기 · 1분 이탈 시 챌린지 문구 입력 · 집중 점수 +10', color: '#FFB74D' },
  // ※숫자를 쓰지 않는다 — App.js MODE_CHOICES와 같은 이유(실제 하한이 플랫폼별로 다름)
  { id: 'exam',   label: '울트라모드',   desc: '일시정지/사전·검색 잠깐 불가 · 잠깐만 다른 앱을 써도 타이머 정지 + 챌린지 · 집중 점수 +15'
      + (Platform.OS === 'android' ? ' · 화면 고정(홈 버튼 차단)' : ''), color: '#FF6B6B' },
];

// iOS 앱 차단(Screen Time) 설정 블록 — 울트라모드 세션 중 선택한 앱을 실제 차단.
// 미지원(안드/Expo Go/iOS 15 이하/entitlement 미포함 빌드)이면 아무것도 렌더하지 않음.
function AppBlockSettings({ T, app }) {
  const [blockedCount, setBlockedCount] = useState(() => getShieldBlockedCount());
  const [allowedCount, setAllowedCount] = useState(() => getShieldAllowedCount());
  if (Platform.OS !== 'ios' || !shieldSupported()) return null;

  const pickApps = async () => {
    const cnt = await presentShieldPicker();
    if (cnt >= 0) setBlockedCount(cnt);
  };
  const pickAllowedApps = async () => {
    const cnt = await presentAllowPicker();
    if (cnt >= 0) setAllowedCount(cnt);
  };
  const onToggle = async (v) => {
    if (!v) { app.updateSettings({ appBlockEnabled: false }); return; }
    const status = await requestShieldAuth();
    if (status !== 'approved') {
      Alert.alert('권한 필요', withPhoneName('앱 차단을 쓰려면 스크린 타임 접근을 허용해야 해요.\n설정 > 스크린 타임에서 열공메이트를 허용해주세요.'));
      return;
    }
    app.updateSettings({ appBlockEnabled: true });
    await pickApps();
  };
  // 울트라모드 전체 차단: 켜기 전에 필수 앱(전화·메시지 등) 허용을 반드시 안내
  const onToggleExamAll = (v) => {
    if (!v) { app.updateSettings({ appBlockExamAll: false }); return; }
    Alert.alert(
      '울트라모드 전체 차단',
      '울트라모드로 시작하면 허용 목록에 없는 앱이 모두 잠겨요.\n\n전화, 메시지처럼 꼭 필요한 앱을 먼저 허용 목록에 추가해주세요.',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '허용할 앱 선택',
          onPress: async () => {
            app.updateSettings({ appBlockExamAll: true });
            await pickAllowedApps();
          },
        },
      ],
    );
  };

  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: T.surface2, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: T.border }}>
        <Ionicons name="shield-checkmark-outline" size={18} color={T.accent} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 13, fontWeight: '800', color: T.text }}>앱 차단</Text>
          <Text style={{ fontSize: 11, color: T.sub, marginTop: 1 }}>집중모드로 공부하는 동안은 선택한 앱이 잠겨요</Text>
        </View>
        <Switch value={!!app.settings.appBlockEnabled} onValueChange={onToggle} trackColor={switchTrack(T)} thumbColor="white" />
      </View>
      {!!app.settings.appBlockEnabled && (
        <TouchableOpacity onPress={pickApps}
          style={{ marginTop: 6, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: T.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 13, color: T.text, fontWeight: '600' }}>차단할 앱 선택</Text>
          <Text style={{ fontSize: 12, color: T.sub }}>{blockedCount}개 선택됨</Text>
        </TouchableOpacity>
      )}
      {!!app.settings.appBlockEnabled && allowAllSupported() && (
        <>
          <View style={{ marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: T.border }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: T.text }}>울트라모드 전체 차단</Text>
              <Text style={{ fontSize: 11, color: T.sub, marginTop: 1 }}>울트라모드에서는 허용한 앱 빼고 모두 잠겨요</Text>
            </View>
            <Switch value={!!app.settings.appBlockExamAll} onValueChange={onToggleExamAll} trackColor={switchTrack(T)} thumbColor="white" />
          </View>
          {!!app.settings.appBlockExamAll && (
            <TouchableOpacity onPress={pickAllowedApps}
              style={{ marginTop: 6, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: T.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 13, color: T.text, fontWeight: '600' }}>허용할 앱 선택</Text>
              <Text style={{ fontSize: 12, color: T.sub }}>{allowedCount}개 허용됨</Text>
            </TouchableOpacity>
          )}
        </>
      )}
    </View>
  );
}

const THEME_COLORS = [
  { id: 'pink',   color: '#FF6B9D', label: '핑크' },
  { id: 'purple', color: '#6C5CE7', label: '퍼플' },
  { id: 'blue',   color: '#4A90D9', label: '블루' },
  { id: 'mint',   color: '#00B894', label: '민트' },
  { id: 'navy',   color: '#2C5F9E', label: '네이비' },
  { id: 'coral',  color: '#E07050', label: '코랄' },
  { id: 'slate',  color: '#64748B', label: '슬레이트' },
];

const SCHOOL_LEVELS = [
  { id: 'elementary_lower', label: '초등 저학년', sub: '1~3학년' },
  { id: 'elementary_upper', label: '초등 고학년', sub: '4~6학년' },
  { id: 'middle',           label: '중학생',      sub: '중1~3' },
  { id: 'high',             label: '고등학생',    sub: '고1~3' },
  { id: 'nsuneung',         label: 'N수생',       sub: '수능 재도전' },
  { id: 'university',       label: '대학생',      sub: '대학 재학' },
  { id: 'exam_prep',        label: '공시생/자격증', sub: '공무원·자격증' },
];

// 가이드 섹션 컴포넌트
function GuideSection({ id, title, color, T, children, openId, onOpen, scrollRef }) {
  const open = openId === id;
  const isOpeningRef = React.useRef(false);

  const handlePress = () => {
    const next = open ? null : id;
    if (next !== null) isOpeningRef.current = true;
    onOpen(next);
  };

  // 텍스트를 파싱해서 소제목/본문 구분 렌더링
  const renderContent = (text) => {
    if (typeof text !== 'string') return <Text style={{ fontSize: 13, color: T.text, lineHeight: 21 }}>{text}</Text>;
    const blocks = text.split('\n\n');
    return blocks.map((block, bi) => {
      const lines = block.split('\n');
      return (
        <View key={bi} style={bi > 0 ? { marginTop: 12 } : {}}>
          {lines.map((line, li) => {
            const isSub = !line.startsWith('•') && !line.startsWith('→') && !line.startsWith('-') && li === 0 && lines.length > 1 && !line.match(/^[①②③④⑤⑥]/);
            const isStep = line.match(/^[①②③④⑤⑥]/);
            const isBullet = line.startsWith('•') || line.startsWith('→') || line.startsWith('-');
            if (isStep) return <Text key={li} style={{ fontSize: 13, fontWeight: '700', color: T.accent, lineHeight: 21, marginTop: li > 0 ? 6 : 0 }}>{line}</Text>;
            if (isSub) return <Text key={li} style={{ fontSize: 13.5, fontWeight: '800', color: T.text, lineHeight: 21, marginBottom: 2 }}>{line}</Text>;
            if (isBullet) return <Text key={li} style={{ fontSize: 13, color: T.sub, lineHeight: 21, paddingLeft: 4 }}>{line}</Text>;
            return <Text key={li} style={{ fontSize: 13, color: T.text, lineHeight: 21 }}>{line}</Text>;
          })}
        </View>
      );
    });
  };

  return (
    <View
      onLayout={(e) => {
        if (isOpeningRef.current) {
          isOpeningRef.current = false;
          scrollRef?.current?.scrollTo({ y: e.nativeEvent.layout.y, animated: true });
        }
      }}
      style={{ marginBottom: 10 }}
    >
      <TouchableOpacity onPress={handlePress}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 14, backgroundColor: open ? color + '15' : T.surface2, borderRadius: open ? 0 : 10, borderTopLeftRadius: 10, borderTopRightRadius: 10, borderLeftWidth: 3, borderLeftColor: color }}>
        <Text style={{ fontSize: 14, fontWeight: '800', color: open ? color : T.text, flex: 1, marginRight: 8 }}>{title}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={open ? color : T.sub} />
      </TouchableOpacity>
      {open && (
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14, backgroundColor: T.card, borderBottomLeftRadius: 10, borderBottomRightRadius: 10, borderLeftWidth: 3, borderLeftColor: color, borderWidth: 1, borderTopWidth: 0, borderColor: T.border }}>
          {renderContent(children)}
        </View>
      )}
    </View>
  );
}

function Section({ title, icon, children, T }) {
  return (
    <View style={[_styles.section, { borderColor: T.border }]}>
      {icon ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Ionicons name={icon} size={13} color={T.sub} />
          <Text style={[_styles.sectionTitle, { color: T.sub }]}>{title}</Text>
        </View>
      ) : (
        <Text style={[_styles.sectionTitle, { color: T.sub }]}>{title}</Text>
      )}
      {children}
    </View>
  );
}

// 잠금화면 타이머 알림이 왜 안 보이는지 짚어 주는 배너 (안드 전용).
// 앱 토글이 켜져 있어도 OS가 막으면 알림이 조용히 안 뜬다 — 원인별로 바로가기를 준다.
// diag가 null이면(조회 전/실패) 단정하지 않고 일반 안내만 보여준다.
function OngoingNotifDiag({ T, diag, refresh }) {
  const blocked = diag && (!diag.granted || diag.channelOff);
  const msg = !diag ? null
    : !diag.granted ? '휴대폰 알림 권한이 꺼져 있어 표시되지 않아요'
    : diag.channelOff ? "'집중 진행 상황' 알림이 꺼져 있어 표시되지 않아요"
    : null;
  // 누를 때 다시 읽는다 — 이 줄이 떠 있는 동안 알림 자리가 새 이름으로 바뀌면(1.0.46에서 올라온 사람이 위의 스위치를 켤 때) 지워진 자리를 열었다 (2026-12-28)
  const onPress = async () => {
    const now = await refresh();
    if (!now || !now.granted) openAppNotifSettings();
    else if (now.channelOff) openChannelSettings(now.channelId);
  };
  if (!blocked) {
    // 정상인데도 안 보인다면 대부분 기기의 잠금화면 알림 설정 — 앱은 이 값을 조회할 수 없다
    return (
      <View style={{ paddingHorizontal: 16, paddingBottom: 10, marginTop: -4 }}>
        <Text style={{ fontSize: 11, color: T.sub, lineHeight: 16 }}>
          잠금화면에 안 보이면 휴대폰 설정 &gt; 알림 &gt; 잠금화면을 확인해 주세요. 갤럭시는 스타일을 카드로 하고 '소리 알림만 표시'를 끄면 보여요
        </Text>
      </View>
    );
  }
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} style={{ paddingHorizontal: 16, paddingBottom: 10, marginTop: -4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: T.red + '12', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: T.red + '33' }}>
        <Ionicons name="alert-circle-outline" size={18} color={T.red} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 12, fontWeight: '800', color: T.red }}>{msg}</Text>
          <Text style={{ fontSize: 11, color: T.sub, marginTop: 1 }}>눌러서 휴대폰 설정에서 켜기</Text>
        </View>
        <Text style={{ fontSize: 16, color: T.sub }}>›</Text>
      </View>
    </TouchableOpacity>
  );
}

function Row({ label, sub, right, onPress, T }) {
  return (
    <TouchableOpacity
      style={[_styles.row, !I.ko && { gap: 10 }]} // 일본어·중국어는 아무 글자에서나 줄이 바뀌어 설명이 오른쪽 그림에 붙는다
      onPress={onPress}
      disabled={!onPress}
      activeOpacity={onPress ? 0.6 : 1}
    >
      <View style={{ flex: 1 }}>
        <Text style={[_styles.rowLabel, { color: T.text }]}>{label}</Text>
        {sub ? <Text style={{ fontSize: 11, color: T.sub, marginTop: 2 }}>{sub}</Text> : null}
      </View>
      <View style={_styles.rowRight}>{right}</View>
    </TouchableOpacity>
  );
}

// 닉네임/한마디 입력 컴포넌트
const ProfileInput = React.memo(function ProfileInput({ nickname, motto, onSave, T }) {
  const [nick, setNick] = useState(nickname || '');
  const [mot, setMot] = useState(motto || '');
  useEffect(() => { setNick(nickname || ''); }, [nickname]);
  useEffect(() => { setMot(motto || ''); }, [motto]);
  const handleSave = () => { onSave(nick.trim(), mot.trim()); };
  return (
    <View style={{ gap: 10 }}>
      <View>
        <Text style={{ fontSize: 12, fontWeight: '600', color: T.sub, marginBottom: 5 }}>닉네임 <Text style={{ fontWeight: '400' }}>{I.of(nick.length, 12)}</Text></Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <TextInput
            style={{ flex: 1, borderWidth: 1, borderColor: T.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: T.text, backgroundColor: T.bg }}
            value={nick}
            onChangeText={v => { if (!v.includes('\n')) setNick(v); }}
            placeholder="이름 또는 닉네임"
            placeholderTextColor={T.sub}
            maxLength={12}
            returnKeyType="done"
            onSubmitEditing={() => onSave(nick.trim(), mot.trim())}
          />
          <TouchableOpacity onPress={() => onSave(nick.trim(), mot.trim())} style={{ paddingVertical: 8, paddingHorizontal: 12, backgroundColor: T.accent, borderRadius: 8 }}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>저장</Text>
          </TouchableOpacity>
        </View>
      </View>
      <View>
        <Text style={{ fontSize: 12, fontWeight: '600', color: T.sub, marginBottom: 5 }}>오늘의 한마디 <Text style={{ fontWeight: '400' }}>{I.of(mot.length, I.max(20))}</Text></Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <TextInput
            style={{ flex: 1, borderWidth: 1, borderColor: T.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: T.text, backgroundColor: T.bg }}
            value={mot}
            onChangeText={v => { if (!v.includes('\n')) setMot(v); }}
            placeholder="오늘의 다짐 (예: 3시간 집중!)"
            placeholderTextColor={T.sub}
            maxLength={I.max(20)}
            returnKeyType="done"
            onSubmitEditing={handleSave}
          />
          <TouchableOpacity onPress={handleSave} style={{ paddingVertical: 8, paddingHorizontal: 12, backgroundColor: T.accent, borderRadius: 8 }}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>저장</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}, (prev, next) =>
  prev.nickname === next.nickname &&
  prev.motto === next.motto &&
  prev.T.border === next.T.border &&
  prev.T.text === next.T.text &&
  prev.T.bg === next.T.bg &&
  prev.T.accent === next.T.accent &&
  prev.T.sub === next.T.sub
);

// 챌린지 입력을 독립된 컴포넌트로 분리하여 부모 리렌더로 인한 포커스 손실 방지
// React.memo + 색상값 비교 → T 객체 참조가 바뀌어도 실제 색상이 같으면 리렌더 안 함
const ChallengeInput = React.memo(function ChallengeInput({ initial, onSave, onFocus, T }) {
  const [text, setText] = useState(initial || '');
  const inputRef = useRef(null);
  useEffect(() => { setText(initial || ''); }, [initial]);
  const handleSave = () => {
    onSave(text);
    inputRef.current?.blur();
  };
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <TextInput
          ref={inputRef}
          style={{ flex: 1, borderWidth: 1, borderColor: T.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: T.text, backgroundColor: T.bg }}
          value={text}
          onChangeText={(v) => { if (!v.includes('\n')) setText(v); }}
          placeholder="예: 서울대 가자!"
          placeholderTextColor={T.sub}
          maxLength={I.max(40)}
          returnKeyType="done"
          onSubmitEditing={handleSave}
          blurOnSubmit={true}
          onFocus={onFocus}
        />
        <TouchableOpacity onPress={handleSave} style={{ paddingVertical: 8, paddingHorizontal: 12, backgroundColor: T.accent, borderRadius: 8 }}>
          <Text style={{ color: 'white', fontWeight: '700' }}>저장</Text>
        </TouchableOpacity>
      </View>
      <Text style={{ fontSize: 11, color: T.sub, marginTop: 4 }}>
        {text?.trim() ? `이탈 시 "${text.trim()}" 입력해야 해제돼요` : '비워두면 기본 응원 문구가 나와요'}
      </Text>
    </>
  );
}, (prev, next) =>
  prev.initial === next.initial &&
  prev.T.border === next.T.border &&
  prev.T.text === next.T.text &&
  prev.T.bg === next.T.bg &&
  prev.T.sub === next.T.sub &&
  prev.T.accent === next.T.accent
);

export default function SettingsScreen() {
  const { width: winW, height: winH } = useWindowDimensions();
  const isTablet = winW >= 600; // 동적 판별 — 회전 시 재계산 (모듈레벨 정적값 덮어쓰기)
  const tabletMaxW = isTablet ? Math.round(winW * 0.83) : winW;
  const isLandscape = isTablet && winW > winH;
  const app = useApp();
  const T = getTheme(app.settings.darkMode, app.settings.accentColor, app.settings.fontScale, app.settings.stylePreset);
  const fs = T.fontScale * (isTablet ? 1.1 : 1.0);
  const styles = useMemo(() => createStyles(fs), [fs]);
  _styles = styles;
  const scrollRef = useRef(null);
  const scrollYRef = useRef(0);
  const challengeViewRef = useRef(null);
  const kbHeightRef = useRef(0);
  // Modal 열릴 때 Row touch-up이 backdrop으로 새어들어가는 걸 방지
  const backdropLocked = useRef(false);
  const openPicker = (setter) => { backdropLocked.current = true; setter(true); };
  // 홈 화면에 위젯 놓기 (안드로이드) — 폰의 「추가할까요?」 창이 뜬다. 타이머가 도는 중이면 그 창이 이탈로 잡히므로 막는다
  const [canPin] = useState(canPinWidget);
  const putWidget = (name) => {
    if (app.timers.some((t) => t.type !== 'lap' && t.status === 'running')) { app.showToastCustom('타이머가 끝난 뒤에 놓을 수 있어요', 'toru'); return; }
    askToPin(name, () => app.showToastCustom('아래 순서대로 손으로 놓아 주세요', 'toru'));
  };
  const onPickerShow = () => { backdropLocked.current = false; };
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const show = Keyboard.addListener(showEvent, (e) => { kbHeightRef.current = e.endCoordinates.height; });
    const hide = Keyboard.addListener('keyboardDidHide', () => { kbHeightRef.current = 0; });
    return () => { show.remove(); hide.remove(); };
  }, []);
  const handleChallengeInputFocus = useCallback(() => {
    if (!challengeViewRef.current || !scrollRef.current) return;
    // adjustPan이 view 위치를 바꾸기 전에 즉시 측정
    challengeViewRef.current.measure((_x, _y, _w, h, _px, pageY) => {
      const snapPageY = pageY;
      const snapH = h;
      const snapScrollY = scrollYRef.current;
      // 키보드가 완전히 올라온 후 스크롤 적용
      setTimeout(() => {
        if (!scrollRef.current) return;
        const screenH = Dimensions.get('window').height;
        const kbH = kbHeightRef.current || 300;
        const delta = (snapPageY + snapH) - (screenH - kbH - 16);
        if (delta > 0) {
          scrollRef.current.scrollTo({ y: snapScrollY + delta, animated: true });
        }
      }, Platform.OS === 'ios' ? 50 : 350);
    });
  }, []);

  const [showGuide, setShowGuide] = useState(false);
  const [openGuideId, setOpenGuideId] = useState(null);
  const guideScrollRef = useRef(null);
  const [showGoalPicker, setShowGoalPicker] = useState(false);
  const [showSchoolPicker, setShowSchoolPicker] = useState(false);
  const [showTodoDayPicker, setShowTodoDayPicker] = useState(false); // 할 일 — 하루가 바뀌는 시각
  const [showFocusPicker, setShowFocusPicker] = useState(false);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showHeaderBgPicker, setShowHeaderBgPicker] = useState(false);
  const [showStylePicker, setShowStylePicker] = useState(false);
  const [showFontPicker, setShowFontPicker] = useState(false);
  const [showReminderPicker, setShowReminderPicker] = useState(false);
  const [reminderTime, setReminderTime] = useState('21:00');

  // ── 잠금화면 타이머 알림 진단 (안드) ──
  // 앱 토글이 켜져 있어도 OS 쪽(알림 권한 거부 / 채널 끔)에서 막히면 TimerNotif.show()가
  // 조용히 false를 반환할 뿐이라 앱 안에 아무 단서가 없었다 — "잠금화면에 안 뜬다"는
  // 문의가 그래서 나온다(2026-08-22 Play 리뷰). 실제 상태를 읽어 원인과 바로가기를 준다.
  // ※기기 설정의 "잠금화면에 알림 내용 숨김"은 앱이 조회할 수 없다 → 안내 문구로만 다룬다.
  const [notifDiag, setNotifDiag] = useState(null); // { granted, channelOff, channelId } | null(조회 전/실패)
  const refreshNotifDiag = useCallback(async () => {
    if (Platform.OS !== 'android') return null;
    try {
      const perm = await Notifications.getPermissionsAsync();
      // 채널은 타이머를 한 번 돌려야 만들어진다 → 없으면(null) 판단 보류(꺼짐으로 단정 금지).
      // 새 이름의 채널이 아직 없으면 1.0.46까지 쓰던 이름을 본다 — 그것을 꺼 둔 사람은 새 채널도 꺼진 채 만들어진다
      let channelId = ongoingChannelId();
      let ch = await Notifications.getNotificationChannelAsync(channelId);
      if (!ch) { channelId = OLD_CHANNEL_ID; ch = await Notifications.getNotificationChannelAsync(channelId); }
      const channelOff = !!ch && ch.importance === Notifications.AndroidImportance.NONE;
      // 권한은 있는데 앱 알림을 꺼 둔 경우(granted:true·status:'denied')도 꺼짐으로 본다 — 온보딩·시작과 같은 판단(notifPermView)
      const diag = { granted: notifPermView(perm, { platform: Platform.OS, apiLevel: Platform.Version }) === 'granted', channelOff, channelId };
      setNotifDiag(diag);
      return diag;
    } catch { setNotifDiag(null); return null; }
  }, []);
  const refreshOnFocus = useCallback(() => { refreshNotifDiag(); }, [refreshNotifDiag]);
  // 탭을 열 때마다 읽는다. 켜 있는 동안 한 번만 읽으면, 이 탭을 보고 나가 타이머를 켠 사이 알림 자리가 새 이름으로 바뀌어
  // (1.0.46에서 올라온 사람) 바로가기가 지워진 자리를 열었다 (2026-12-28)
  useFocusEffect(refreshOnFocus);
  useEffect(() => {
    // OS 설정 화면에 다녀오면 배경→활성 전환이 일어난다 → 그때 다시 조회해 배너를 갱신
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') refreshNotifDiag(); });
    return () => sub.remove();
  }, [refreshNotifDiag]);

  // ── 학교급 변경 ──
  // 학교급을 바꿔도 **이미 만들어 둔 주간 시간표는 그대로 남는다**(공들여 짠 걸 앱이 지우지 않는 것).
  // 그래서 고등→초등처럼 일과가 통째로 달라지면 예전 시간표가 남아 있는 걸 모른 채 쓰게 된다
  // (테스터가 플래너 > 반복설정 > 기본으로 초기화를 매번 찾아 들어가야 했다 — 2026-08-05).
  // 바꾼 그 자리에서 한 번 물어본다. ★학교급 변경 자체는 이 팝업과 무관하게 이미 저장된다★ —
  // 팝업이 정하는 것은 **시간표를 갈아끼울지 뿐**이라, 문구와 버튼 이름이 그렇게 읽혀야 한다.
  const pickSchoolLevel = useCallback((level) => {
    const prev = app.settings.schoolLevel || 'high';
    app.updateSettings({ schoolLevel: level.id });
    setShowSchoolPicker(false);
    if (level.id === prev) return;                          // 같은 걸 다시 고름
    if (app.weeklySchedule?.enabled !== true) return;        // 플래너를 안 쓰면 물어볼 게 없다
    if (!hasScheduleTemplate(level.id)) return;              // 기본 시간표가 없는 학교급
    const made = shownSchedule(app.weeklySchedule, app.settings.nameLang); // 화면에 안 보이는 지난 것은 세지 않는다
    const hadContent = hasScheduleContent(made);
    const loss = describeScheduleLoss(made);
    // ★경고는 문구와 버튼 이름으로만 전달된다★ — RN의 style:'destructive'(빨간 글씨)는
    // **iOS 전용**이라 안드에서는 아무 표시도 안 난다(Alert.js의 destructiveButtonKey는 iOS 분기뿐).
    // 그래서 ①사라지는 것을 개수로 적고 ②확인 버튼 이름에 '지우고'를 넣는다.
    // '새로 불러오기'처럼 뭔가 추가되는 듯한 말은 쓰지 말 것.
    // ★피커 Modal이 닫히는 동안 Alert를 띄우면 안드에서 같이 사라진다★ — 애니메이션 뒤로 미룬다
    setTimeout(() => {
      Alert.alert(
        '주간 시간표도 바꿀까요?',
        // ★첫 문장은 '바뀌었어요'(완료형)★ — 학교급 변경은 이 팝업 전에 이미 저장됐다.
        //  '바꿨어요…취소'로 읽히면 **학교급까지 되돌려진다고 오해**한다(사용자 지적 2026-08-05).
        //  실제로 집중밀도 기준·학습법 추천은 이미 새 학교급으로 동작한다 — 그것도 함께 알린다.
        `학교급은 「${level.label}」으로 바뀌었어요. 집중밀도 기준과 학습법 추천도 함께 바뀝니다.\n\n`
        + `주간 시간표만 예전 학교급 그대로예요. 「${level.label}」 기본 시간표(학교·식사·취침)로 새로 채울까요?`
        + (hadContent
          ? `\n\n지금까지 만든 ${loss}가 모두 지워져요. 되돌릴 수 없어요.\n(공부 기록·통계·과목은 그대로예요)`
          : ''),
        [
          {
            // '취소'라고 하면 무엇이 취소되는지 모호하다 — 버튼 이름에 남는 것을 적는다
            text: '시간표는 그대로',
            style: 'cancel',
            onPress: () => app.showToastCustom(`학교급만 바꿨어요 · 시간표는 그대로`, 'toru'),
          },
          {
            text: hadContent ? '지우고 채우기' : '채우기',
            style: hadContent ? 'destructive' : 'default',
            onPress: () => {
              app.setWeeklySchedule(buildDefaultSchedule(level.id, app.subjects));
              app.showToastCustom(`${level.label} 기본 시간표로 채웠어요`, 'toru');
            },
          },
        ]
      );
    }, 350);
  }, [app.settings.schoolLevel, app.settings.nameLang, app.weeklySchedule]);
  const [photoUsage, setPhotoUsage] = useState(null); // 오답노트 사진 사용량 { count, bytes }
  // 기기 저장공간을 눈에 띄게 쓰기 시작하는 지점에서만 색으로 알린다.
  // ※안드 자동 백업 25MB 상한과는 무관해졌다 — plugins/withAttachmentsNotBackedUp이
  //   첨부 폴더를 백업에서 빼므로(1.0.40~) 사진이 아무리 많아도 백업은 안 깨진다.
  //   그 대신 사진은 백업/복원으로 따라가지 않는다는 걸 문구로 알린다
  const photoHeavy = !!photoUsage && photoUsage.bytes >= 300 * 1024 * 1024;

  // 백업 내보내기 — 사진을 담으면 zip(JSON + attachments/), 아니면 예전처럼 JSON 한 장.
  // 복원 쪽은 매직바이트로 판별하므로 옛 .json 백업도 그대로 복원된다
  const runBackup = useCallback(async (withPhotos) => {
    try {
      const data = await exportBackupData();
      const partial = !!data._meta.unread; // 못 읽은 항목이 빠진 백업 — 온전한 백업을 같은 이름으로 덮지 않는다
      let name = backupFileName(getToday(), withPhotos); // 로컬 날짜 (UTC는 KST 새벽에 하루 밀림)
      if (partial) name = name.replace(/(\.\w+)$/, '_partial$1');
      if (withPhotos) {
        const { uri } = await buildArchive(data, app.reviewNotes || [], name);
        await Sharing.shareAsync(uri, { mimeType: 'application/zip', UTI: 'public.zip-archive' });
      } else {
        const path = `${FileSystem.cacheDirectory}${name}`;
        await FileSystem.writeAsStringAsync(path, JSON.stringify(data, null, 2), { encoding: FileSystem.EncodingType.UTF8 });
        await Sharing.shareAsync(path, { mimeType: 'application/json', UTI: 'public.json' });
      }
      if (partial) {
        Alert.alert('일부가 빠진 백업', '읽지 못한 항목이 있어 이 파일에는 빠져 있어요. 이전 백업 파일은 지우지 마세요.');
      } else {
        app.updateSettings({ lastBackupAt: Date.now() }); // 공유 시트가 닫힌 시점 = 백업으로 간주
      }
    } catch {
      Alert.alert('백업 실패', '데이터를 내보내는 중 오류가 발생했습니다.');
    }
  }, [app.reviewNotes]);
  const refreshPhotoUsage = useCallback(async () => {
    try { setPhotoUsage(await usageStats(app.reviewNotes || [])); } catch {}
  }, [app.reviewNotes]);
  useEffect(() => { refreshPhotoUsage(); }, [refreshPhotoUsage]);

  // 모달 닫힐 때 키보드 자동 dismiss (배경 TextInput 포커스 방지)
  const prevModalOpen = useRef(false);
  useEffect(() => {
    const anyOpen = showGuide || showGoalPicker || showSchoolPicker || showTodoDayPicker || showFocusPicker || showColorPicker || showHeaderBgPicker || showStylePicker || showFontPicker;
    if (!anyOpen && prevModalOpen.current) Keyboard.dismiss();
    prevModalOpen.current = anyOpen;
  }, [showGuide, showGoalPicker, showSchoolPicker, showTodoDayPicker, showFocusPicker, showColorPicker, showHeaderBgPicker, showStylePicker, showFontPicker]);


  return (
    // 화면 자체도 KeyboardRoom으로 감싼다. KeyboardAvoidingView는 키보드가 닫힌 뒤에도 마지막 값을 쥐고 있다가 태블릿을 돌리는 순간 그 값으로 다시 재서,
    // 가로에서 키보드를 한 번 쓰고 세로로 돌리면 아래 절반이 빈 채 남았다. behavior는 'height'로 되돌리지 말 것 — 처음 잰 높이를 기억해 돌린 뒤에는 칸이 가려진다
    <KeyboardRoom style={[styles.container, { backgroundColor: T.bg }]}>
      <RunningTimersBar />
      <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scroll, isTablet && { maxWidth: tabletMaxW, alignSelf: 'center', width: '100%' }]}
        keyboardShouldPersistTaps="always" keyboardDismissMode="none"
        onScroll={(e) => { scrollYRef.current = e.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={16}>
        {/* 닉네임 / 한마디 / 헤더 배경 */}
        <Section T={T} title="내 정보">
          <ProfileInput
            nickname={app.settings.nickname}
            motto={app.settings.motto}
            onSave={(nick, mot) => {
              app.updateSettings({ nickname: nick, motto: mot });
              app.showToastCustom('저장됐어요!', app.settings.mainCharacter || 'toru');
            }}
            T={T}
          />
          <View style={{ height: 1, backgroundColor: T.border, marginTop: 8, marginBottom: 4 }} />
          {(() => {
            const cur = HEADER_BG_PRESETS[app.settings.headerBgPreset ?? 0] || HEADER_BG_PRESETS[0];
            return (
              <Row T={T} label="집중탭 헤더 배경"
                right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {cur.type === 'gradient' ? (
                    <GradientView colors={cur.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                      style={{ width: 20, height: 20, borderRadius: 10 }} />
                  ) : cur.type === 'solid' ? (
                    <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: cur.color }} />
                  ) : (
                    <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: T.surface2, borderWidth: 1, borderColor: T.border }} />
                  )}
                  <Text style={{ fontSize: 14, fontWeight: '700', color: T.accent }}>{cur.label}</Text>
                  <Ionicons name="chevron-forward" size={16} color={T.sub} />
                </View>}
                onPress={() => openPicker(setShowHeaderBgPicker)}
              />
            );
          })()}
        </Section>

        {/* 목표 (목표시간 + 학교급) */}
        <Section T={T} title="목표">
          <Row T={T} label="일일 목표 시간"
            right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: T.accent }}>{app.settings.dailyGoalMin / 60}시간</Text>
              <Text testID="chevron" style={{ fontSize: 16, color: T.sub }}>›</Text>
            </View>}
            onPress={() => openPicker(setShowGoalPicker)}
          />
          <Row T={T} label="학교급"
            right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: T.accent }}>
                {SCHOOL_LEVELS.find(s => s.id === (app.settings.schoolLevel || 'high'))?.label ?? '고등학생'}
              </Text>
              <Text testID="chevron" style={{ fontSize: 16, color: T.sub }}>›</Text>
            </View>}
            onPress={() => openPicker(setShowSchoolPicker)}
          />
        </Section>

        {/* 할 일 — 하루가 바뀌는 시각 (2026-12-02 Play 리뷰: 새벽까지 공부하면 전날 할 일을 체크하지 못했다) */}
        <Section T={T} title="할 일" icon="checkbox-outline">
          {(() => {
            const h = todoDayStartHourOf(app.settings);
            return (
              <Row T={T} label="하루가 바뀌는 시각"
                sub={h === 0 ? '자정에 다음 날 할 일로 넘어가요' : `${todoDayStartLabel(h)} 전에 체크한 할 일은 전날 한 일로 남아요`}
                right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: T.accent }}>{todoDayStartLabel(h)}</Text>
                  <Text testID="chevron" style={{ fontSize: 16, color: T.sub }}>›</Text>
                </View>}
                onPress={() => openPicker(setShowTodoDayPicker)}
              />
            );
          })()}
        </Section>

        {/* 🔥 공부 모드 */}
        <Section T={T} title="공부 모드" icon="flame-outline">
          {(() => {
            const lv = FOCUS_LEVELS.find(l => l.id === (app.settings.ultraFocusLevel || 'normal')) || FOCUS_LEVELS[0];
            const isExam = lv.id === 'exam';
            const isNormal = lv.id === 'normal';
            return (
              <TouchableOpacity
                onPress={() => {
                  const hasActive = app.timers?.some(t => t.status === 'running' || t.status === 'paused');
                  if (hasActive) { Alert.alert('변경 불가', '타이머가 실행 중일 때는 공부 모드를 바꿀 수 없어요.\n모든 타이머를 먼저 종료해주세요.'); return; }
                  openPicker(setShowFocusPicker);
                }}
                style={{ marginHorizontal: 16, marginVertical: 8, padding: 14, borderRadius: 14, backgroundColor: lv.color + '12', borderWidth: 1.5, borderColor: lv.color + '40' }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                    <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: lv.color + '25', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={isExam ? 'flame' : isNormal ? 'leaf' : 'shield-half'} size={18} color={lv.color} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, fontWeight: '800', color: lv.color }}>{lv.label}</Text>
                      <Text style={{ fontSize: 11.5, color: T.sub, marginTop: 2, lineHeight: 16 }}>{lv.desc}</Text>
                      {/* 이 카드가 '지금 모드'가 아니라 '시작할 때 뜰 모드'라는 걸 밝힌다.
                          자동 시작이면 문구가 달라야 한다 — 아래 토글과 앞뒤가 맞아야 하므로 */}
                      <Text style={{ fontSize: 11, color: T.sub, marginTop: 4, opacity: 0.8 }}>
                        {app.settings.modeAutoStart ? '묻지 않고 이 모드로 바로 시작해요' : '타이머를 시작할 때 기본으로 선택돼요'}
                      </Text>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={lv.color} />
                </View>
                {isNormal && (
                  <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: lv.color + '20' }}>
                    <Text style={{ fontSize: 12, color: '#FF6B6B', fontWeight: '600', textAlign: 'center' }}>울트라모드에 도전해보세요! 공부의 밀도가 올라갑니다.</Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })()}
          {/* ★자동 시작을 끄는 유일한 길★ — 켜면 시작 팝업이 아예 안 뜨므로 여기 말고는 되돌릴 곳이 없다.
              (팝업의 '다음부터 묻지 않고 이 모드로 시작'이 이 값을 켠다) */}
          <Row
            T={T}
            label="시작할 때마다 모드 고르기"
            sub={app.settings.modeAutoStart
              ? '지금은 묻지 않고 위 모드로 바로 시작해요'
              : '타이머를 시작할 때 3가지 중에서 골라요'}
            right={(
              <Switch
                value={!app.settings.modeAutoStart}
                onValueChange={(v) => app.updateSettings({ modeAutoStart: !v })}
                trackColor={switchTrack(T)}
                thumbColor="white"
              />
            )}
          />
          <Row
            T={T}
            label="집중 모드에서 화면 어둡게"
            sub="끄면 집중 모드 잠금 화면에서도 휴대폰 밝기를 그대로 써요"
            right={(
              <Switch
                value={app.settings.focusDimBrightness !== false}
                onValueChange={(v) => app.updateSettings({ focusDimBrightness: v })}
                trackColor={switchTrack(T)}
                thumbColor="white"
              />
            )}
          />
          {/* 집중탭 라운지 카드의 X로 숨긴 것을 되돌리는 곳 (loungeEntryHidden) */}
          {isStudyRoomAvailable() && (
            <Row
              T={T}
              label="집중 탭에 열공라운지 카드 보이기"
              sub="끄면 집중 탭의 열공라운지 카드가 사라져요. 라운지에 앉아 있었다면 자리는 그대로고, 통계 탭 스터디룸 배너로 들어갈 수 있어요"
              right={(
                <Switch
                  value={!app.settings.loungeEntryHidden}
                  onValueChange={(v) => app.updateSettings({ loungeEntryHidden: !v })}
                  trackColor={switchTrack(T)}
                  thumbColor="white"
                />
              )}
            />
          )}
          {(app.ultraStreak > 0 || app.settings.ultraStreakBest > 0) && (
            <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FF6B6B10', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#FF6B6B30' }}>
                <Ionicons name="flame" size={18} color="#FF6B6B" />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: '#FF6B6B' }}>울트라모드 {app.ultraStreak}일 연속</Text>
                  <Text style={{ fontSize: 11, color: T.sub, marginTop: 1 }}>최장 기록 {app.settings.ultraStreakBest || 0}일</Text>
                </View>
              </View>
            </View>
          )}
          <AppBlockSettings T={T} app={app} />
          <View ref={challengeViewRef} style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 10, marginBottom: 6 }}>
              <Ionicons name="pencil-outline" size={13} color={T.text} />
              <Text style={{ fontSize: 13, fontWeight: '700', color: T.text }}>나만의 챌린지 문구</Text>
            </View>
            <ChallengeInput
              initial={app.settings.challengeText}
              onSave={(v) => { app.updateSettings({ challengeText: v }); app.showToastCustom('챌린지 문구가 저장됐어요!', 'toru'); }}
              onFocus={handleChallengeInputFocus}
              T={T}
            />
          </View>
        </Section>

        {/* 알림 */}
        <Section T={T} title="알림">
          <Row
            T={T}
            label="알림"
            sub="타이머 완료, 리마인더, 연속 끊김 알림"
            right={
              <Switch
                value={app.settings.notifEnabled}
                onValueChange={(v) => app.updateNotifSettings({ notifEnabled: v })}
                trackColor={switchTrack(T)}
                thumbColor="white"
              />
            }
          />
          {app.settings.notifEnabled && (
            <>
              <View style={{ paddingHorizontal: 16, paddingBottom: 4 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: T.sub, marginBottom: 4 }}>세부 설정</Text>
              </View>
              {Platform.OS === 'android' && (
                <>
                  <Row
                    T={T}
                    label="잠금화면 타이머 표시"
                    sub="타이머 실행 중 알림창·잠금화면에 흐르는 시간을 보여줘요"
                    right={
                      <Switch
                        value={app.settings.timerOngoingNotif !== false}
                        onValueChange={(v) => app.updateNotifSettings({ timerOngoingNotif: v })}
                        trackColor={switchTrack(T)}
                        thumbColor="white"
                      />
                    }
                  />
                  {app.settings.timerOngoingNotif !== false && (
                    <OngoingNotifDiag T={T} diag={notifDiag} refresh={refreshNotifDiag} />
                  )}
                </>
              )}
              <Row
                T={T}
                label="공부 리마인더"
                sub="설정 시간에 공부 안 했으면 알려줘요"
                right={
                  <Switch
                    value={app.settings.dailyReminderEnabled}
                    onValueChange={(v) => app.updateNotifSettings({ dailyReminderEnabled: v })}
                    trackColor={switchTrack(T)}
                    thumbColor="white"
                  />
                }
              />
              {app.settings.dailyReminderEnabled && (
                <Row T={T} label="알림 시각"
                  right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: T.accent }}>
                      {!I.ko ? I.clock(app.settings.dailyReminderHour, app.settings.dailyReminderMin || 0) : app.settings.dailyReminderHour > 12
                        ? `오후 ${app.settings.dailyReminderHour - 12}시`
                        : app.settings.dailyReminderHour === 12 ? '오후 12시' : `오전 ${app.settings.dailyReminderHour}시`}
                      {I.ko && app.settings.dailyReminderMin > 0 ? ` ${app.settings.dailyReminderMin}분` : ''}
                    </Text>
                    <Text testID="chevron" style={{ fontSize: 16, color: T.sub }}>›</Text>
                  </View>}
                  onPress={() => openPicker(setShowReminderPicker)}
                />
              )}
              <Row
                T={T}
                label="연속 끊김 위기 알림"
                sub="5일 이상 연속 중인데 오늘 안 했으면 밤 9:30에 알림"
                right={
                  <Switch
                    value={app.settings.streakReminderEnabled}
                    onValueChange={(v) => app.updateNotifSettings({ streakReminderEnabled: v })}
                    trackColor={switchTrack(T)}
                    thumbColor="white"
                  />
                }
              />
              <Row
                T={T}
                label="플래너 알림"
                sub="고정 일정(학교 등) 끝나고 공부 시작 시간을 알려줘요"
                right={
                  <Switch
                    value={app.settings.plannerNotifEnabled}
                    onValueChange={(v) => app.updateNotifSettings({ plannerNotifEnabled: v })}
                    trackColor={switchTrack(T)}
                    thumbColor="white"
                  />
                }
              />
              <Row
                T={T}
                label="주간 공부 리포트"
                sub={I.week0 ? '매주 일요일 밤 이번 주 공부 리포트를 보내줘요' : '매주 토요일 밤 이번 주 공부 리포트를 보내줘요'}
                right={
                  <Switch
                    value={app.settings.weeklyReportEnabled}
                    onValueChange={(v) => app.updateNotifSettings({ weeklyReportEnabled: v })}
                    trackColor={switchTrack(T)}
                    thumbColor="white"
                  />
                }
              />
              <Row
                T={T}
                label="월간 공부 리포트"
                sub="매월 마지막 날 밤 이번 달 공부 리포트를 보내줘요"
                right={
                  <Switch
                    value={app.settings.monthlyReportEnabled}
                    onValueChange={(v) => app.updateNotifSettings({ monthlyReportEnabled: v })}
                    trackColor={switchTrack(T)}
                    thumbColor="white"
                  />
                }
              />
            </>
          )}
          {exactAlarmSwitchable({ platform: Platform.OS, apiLevel: Platform.Version }) && (
            <>
              <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: T.sub }}>권한 (알림이 늦게 오거나 몰려서 올 때)</Text>
              </View>
              <Row
                T={T}
                label="정확한 알람 권한"
                sub="꺼져 있으면 절전 중 알림이 미뤄졌다 몰려서 와요"
                right={<Text style={{ fontSize: 16, color: T.sub }}>›</Text>}
                onPress={openExactAlarmSettings}
              />
            </>
          )}
        </Section>


        {/* 테마 */}
        <Section T={T} title="테마">
          <Row
            T={T}
            label="다크 모드"
            right={
              <Switch
                value={app.settings.darkMode}
                onValueChange={(v) => app.updateSettings({ darkMode: v })}
                trackColor={switchTrack(T)}
                thumbColor="white"
              />
            }
          />

          {(() => {
            const tc = THEME_COLORS.find(t => t.id === (app.settings.accentColor || 'pink')) || THEME_COLORS[0];
            return (
              <Row T={T} label="테마 컬러"
                right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: tc.color }} />
                  <Text style={{ fontSize: 14, fontWeight: '700', color: T.accent }}>{tc.label}</Text>
                  <Text testID="chevron" style={{ fontSize: 16, color: T.sub }}>›</Text>
                </View>}
                onPress={() => openPicker(setShowColorPicker)}
              />
            );
          })()}
          {(() => {
            const sp = app.settings.stylePreset || 'minimal';
            const spLabel = sp === 'minimal' ? '✦ 미니멀' : '귀여운';
            return (
              <Row T={T} label="타이머 스타일"
                right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: T.accent, lineHeight: 20 }}>{spLabel}</Text>
                  <Text testID="chevron" style={{ fontSize: 16, color: T.sub }}>›</Text>
                </View>}
                onPress={() => openPicker(setShowStylePicker)}
              />
            );
          })()}

          <LanguageSetting T={T} Row={Row} running={app.timers?.some(t => t.status === 'running' || t.status === 'paused')} />

          {/* 한글 글꼴이라 다른 언어에서는 숨긴다(이미 바꿔 둔 사람은 되돌릴 수 있게 남긴다) */}
          {(I.ko || (app.settings.fontFamily || 'default') !== 'default') && (() => {
            const FONTS = [
              { id: 'default', label: '기본' }, { id: 'pretendard', label: 'Pretendard' },
              { id: 'gowunDodum', label: '고운돋움' }, { id: 'nanumSquare', label: '나눔스퀘어' },
              { id: 'cookieRun', label: '쿠키런' }, { id: 'maplestory', label: '메이플스토리' },
            ];
            const curFont = FONTS.find(f => f.id === (app.settings.fontFamily || 'default')) || FONTS[0];
            const fam = curFont.id === 'default' ? undefined : FONT_FAMILY_MAP[curFont.id];
            return (
              <Row T={T} label="글꼴"
                right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text testID="font-preview" style={{ fontSize: 14, fontWeight: '700', color: T.accent, fontFamily: fam }}>{curFont.label}</Text>
                  <Text testID="chevron" style={{ fontSize: 16, color: T.sub }}>›</Text>
                </View>}
                onPress={() => openPicker(setShowFontPicker)}
              />
            );
          })()}
        </Section>

        {/* 홈 화면 위젯 안내 (iOS/Android) */}
        {(Platform.OS === 'android' || Platform.OS === 'ios') && (
          <Section T={T} title="홈 화면 위젯" icon="apps-outline">
            <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
              <Text style={{ fontSize: 13, color: T.sub, lineHeight: 19, marginBottom: 14 }}>
                앱을 열지 않아도 홈 화면에서 바로 공부 현황을 확인하고 타이머를 시작할 수 있어요.
              </Text>
              {[
                { icon: 'today-outline', title: '오늘 공부', desc: '오늘·이번 주 공부량과 목표 달성률', pin: PIN_WIDGETS.study },
                { icon: 'calendar-number-outline', title: I.ko ? 'D-Day' : '시험 카운트다운 위젯', desc: '시험까지 남은 일수를 한눈에', pin: PIN_WIDGETS.dday },
                { icon: 'play-circle-outline', title: '과목 바로 시작', desc: '탭 한 번으로 그 과목 타이머 시작', pin: PIN_WIDGETS.subject },
                { icon: 'checkbox-outline', title: '오늘 계획', desc: '플래너의 오늘 계획을 눌러서 바로 시작', pin: PIN_WIDGETS.plan },
                { icon: 'checkmark-done-outline', title: '오늘 할 일', desc: Platform.OS === 'android' ? '남은 할 일을 위젯에서 바로 체크' : '오늘 할 일 진행률과 다음 할 일을 한눈에', pin: PIN_WIDGETS.todo },
              ].map((w) => (
                <View key={w.title} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                  <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: T.surface, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                    <Ionicons name={w.icon} size={19} color={T.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '800', color: T.text }}>{w.title}</Text>
                    <Text style={{ fontSize: 12, color: T.sub, marginTop: 1 }}>{w.desc}</Text>
                  </View>
                  {/* 놓기 — 폰의 「홈 화면에 추가할까요?」 창이 뜬다. 안드로이드이고 홈 앱이 지원할 때만 (utils/widgetPin) */}
                  {canPin && (
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${w.title} 위젯을 홈 화면에 놓기`} onPress={() => putWidget(w.pin)}
                      style={{ marginLeft: 8, minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: T.accent }}>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: T.accent }}>놓기</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))}
              <View style={{ backgroundColor: T.surface, borderRadius: 14, padding: 14, marginTop: 4 }}>
                <Text style={{ fontSize: 13, fontWeight: '800', color: T.text, marginBottom: 8 }}>{canPin ? '손으로 놓는 법' : '추가하는 법'}</Text>
                {(Platform.OS === 'ios' ? [
                  '홈 화면 빈 곳을 길게 누르세요',
                  '왼쪽 위 "+" 버튼을 누르세요',
                  withPhoneName('"열공메이트"를 검색해 원하는 위젯을 추가하세요'),
                ] : [
                  '홈 화면 빈 곳을 길게 누르세요',
                  withPhoneName('"위젯"을 누르고 목록에서 열공메이트를 찾으세요'),
                  '원하는 위젯을 홈 화면으로 끌어다 놓으세요',
                ]).map((s, i, arr) => (
                  <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: i < arr.length - 1 ? 7 : 0 }}>
                    <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: T.accent, alignItems: 'center', justifyContent: 'center', marginRight: 8, marginTop: 1 }}>
                      <Text style={{ fontSize: 11, fontWeight: '900', color: '#fff' }}>{i + 1}</Text>
                    </View>
                    <Text style={{ flex: 1, fontSize: 13, color: T.text, lineHeight: 19 }}>{s}</Text>
                  </View>
                ))}
                {Platform.OS === 'ios' && (
                  <Text style={{ fontSize: 12, color: T.sub, lineHeight: 18, marginTop: 10 }}>
                    {withPhoneName('잠금화면에도 넣을 수 있어요. 홈 화면이 아니라 시계가 보이는 잠금화면을 길게 누르고 사용자화 → 시계 아래 위젯 영역을 탭해 열공메이트를 추가하세요.')}
                  </Text>
                )}
              </View>
            </View>
          </Section>
        )}

{/* 사용 가이드 */}
        <Section T={T} title="도움말">
          <TouchableOpacity onPress={() => setShowGuide(true)}>
            <Row T={T} label="사용 가이드" right={<Text testID="chevron" style={{ color: T.sub }}>→</Text>} />
          </TouchableOpacity>
          {/* 웹사이트는 아직 한국어뿐이다 */}
          {I.ko && <TouchableOpacity onPress={() => Linking.openURL('https://lds77.github.io/suneung-timer-native/')}>
            <Row T={T} label="열공메이트 웹사이트" sub="기능 소개와 활용 팁 보기" right={<Text testID="chevron" style={{ color: T.sub }}>→</Text>} />
          </TouchableOpacity>}
          <TouchableOpacity onPress={() => {
            Share.share({
              message: '공부 타이머 앱 "열공메이트"를 추천해요!\n집중밀도 점수로 공부의 질까지 기록하고, 플래너·통계·홈 위젯까지 전부 무료예요.\n\niPhone: https://apps.apple.com/app/id6759892516\nAndroid: https://play.google.com/store/apps/details?id=com.yeolgong.timer',
            }).catch(() => {});
          }}>
            <Row T={T} label="친구에게 추천하기" sub="같이 공부할 친구에게 앱 알려주기" right={<Ionicons name="share-outline" size={18} color={T.accent} />} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => { app.updateSettings({ reviewAskDone: true }); openStoreReview(); }}>
            <Row T={T} label="리뷰 남기기" right={<Ionicons name="star-outline" size={18} color={T.accent} />} />
          </TouchableOpacity>
        </Section>

        {/* 데이터 관리 */}
        <Section T={T} title="데이터 관리" icon="folder-outline">
          <TouchableOpacity onPress={() => {
            // 사진이 있으면 담을지 묻는다 — 사진을 담으면 백업 파일이 그만큼 커져서
            // (100MB 사진이면 백업도 100MB) 공유·전송이 부담스러울 수 있다
            if (photoUsage && photoUsage.count > 0) {
              // 안드 Alert는 버튼 3개일 때 라벨이 길면 잘린다 — 설명은 본문에, 버튼은 짧게
              Alert.alert('데이터 백업', `오답노트 첨부 ${photoUsage.count}개(${formatBytes(photoUsage.bytes)})를 함께 담을까요?\n\n담으면 새 폰에서 사진·녹음까지 복원돼요. 대신 백업 파일이 그만큼 커져요.`, [
                { text: '취소', style: 'cancel' },
                { text: '기록만', onPress: () => runBackup(false) },
                { text: '사진·녹음', onPress: () => runBackup(true) },
              ]);
            } else {
              runBackup(false);
            }
          }}>
            <Row T={T} label="데이터 백업" sub={backupRowSub(app.settings)} right={<Ionicons name="download-outline" size={18} color={T.accent} />} />
          </TouchableOpacity>
          <TouchableOpacity onPress={async () => {
            try {
              const result = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'application/zip', 'text/plain', '*/*'], copyToCacheDirectory: true });
              if (result.canceled) return;
              const file = result.assets?.[0];
              if (!file) return;

              // 사진 포함(zip) / 기록만(JSON) 판별은 **매직바이트**로 — 카톡·드라이브를 거치며
              // 파일 이름이 바뀌어도 맞는다. 옛 .json 백업도 그대로 복원된다(하위호환)
              const zipped = await isZipFile(file.uri);
              let data, archiveFiles = [], stage = null, root = null;
              if (zipped) {
                ({ data, archiveFiles, root, stage } = await openArchive(file.uri));
              } else {
                const resp = await fetch(file.uri);
                if (!resp.ok) throw new Error('fetch_failed');
                data = JSON.parse(await resp.text());
              }

              if (!data?._meta || data._meta.app !== 'yeolgong') {
                if (stage) await finishRestore(stage);
                Alert.alert('복원 실패', '열공메이트 백업 파일이 아닙니다.');
                return;
              }
              // ★덮어쓰기 전에 공부 기록을 미리 골라 본다 (재검토 P1-2) — 성한 기록이 하나도 없으면 멈추고,
              //   빼고 들어갈 것이 있으면 확인 창에서 먼저 말한다
              const sessCheck = Array.isArray(data.SESSIONS) ? cleanBackupSessions(data.SESSIONS) : null;
              if (sessCheck && data.SESSIONS.length > 0 && sessCheck.sessions.length === 0) {
                if (stage) await finishRestore(stage);
                Alert.alert('복원 실패', '백업 속 공부 기록을 하나도 읽을 수 없어요. 지금 기록은 그대로 두었어요.');
                return;
              }
              const leftOut = sessCheck ? sessCheck.dropped + sessCheck.duplicates : 0;
              const leftOutNote = leftOut > 0
                ? `\n공부 기록 ${data.SESSIONS.length}건 중 ${leftOut}건(읽을 수 없거나 겹친 기록)은 빼고 복원해요.`
                : '';
              const photoN = zipped
                ? filesToRestore(archiveFiles, data.REVIEW_NOTES || []).length
                : 0;
              Alert.alert(
                '데이터 복원',
                `${I.ymd(backupDay(data._meta.exportedAt))} 백업을 복원하면 현재 데이터가 덮어씌워집니다.${photoN > 0 ? `\n오답노트의 사진·녹음 ${photoN}개도 함께 복원돼요.` : ''}${leftOutNote} 계속할까요?`,
                [
                  { text: '취소', style: 'cancel', onPress: () => { if (stage) finishRestore(stage); } },
                  { text: '복원', style: 'destructive', onPress: () => {
                    // allowUnrecoverable: 지금 기록을 읽지 못해 복원 전 상태로 되돌릴 수 없는데도 바꾸기로 한 두 번째 시도 (재검토 2 P1-C)
                    const runRestore = async (allowUnrecoverable) => {
                    if (!app.beginBackupRestore()) {
                      if (stage) await finishRestore(stage);
                      Alert.alert('타이머 실행 중', '타이머를 종료한 뒤 백업을 복원해 주세요.');
                      return;
                    }
                    let keepStage = false; // 한 번 더 묻는 동안은 풀어 둔 사진 파일을 지우지 않는다
                    try {
                      const report = await importBackupData(data, { allowUnrecoverable });
                      // 사진은 기록보다 뒤에 — 노트가 참조하는 파일만 되돌린다
                      // 실제로 옮긴 수를 센다 — 복사가 실패한 사진까지 「복원했다」고 말하지 않는다 (재검토 3 P2-3)
                      const photosDone = root
                        ? await restoreFiles(root, filesToRestore(archiveFiles, data.REVIEW_NOTES || []))
                        : 0;
                      await app.reloadAllData();
                      await refreshPhotoUsage();
                      // 빼고 복원한 기록이 있으면 숫자로 알린다 (점검 1-8) — 말없이 줄어들면 기록이 사라진 줄 안다
                      const skipped = [
                        report?.dropped ? `읽을 수 없는 기록 ${report.dropped}건` : null,
                        report?.duplicates ? `겹친 기록 ${report.duplicates}건` : null,
                      ].filter(Boolean).join(', ');
                      const photoNote = photoN > 0 && photosDone < photoN
                        ? `\n\n사진·녹음 ${photoN - photosDone}개는 옮기지 못했어요. 저장 공간을 확인한 뒤 같은 백업을 다시 복원해 주세요.`
                        : '';
                      const repairNote = report?.repaired
                        ? `\n\n기록 ${report.repaired}곳의 깨진 평가·메모 정보는 지우고 복원했어요(공부 시간은 그대로예요).`
                        : '';
                      Alert.alert('복원 완료', (photosDone > 0
                        ? `데이터와 사진·녹음 ${photosDone}개를 복원했어요.`
                        : '데이터가 성공적으로 복원되었습니다.')
                        + (skipped ? `\n\n${skipped}은 빼고 복원했어요.` : '') + photoNote + repairNote);
                    } catch (e) {
                      if (e?.message === 'restore_cannot_backup_current') {
                        // 지금 기록을 읽을 수 없다 — 복원하다 실패하면 되돌릴 수 없다는 것을 알고 고르게 한다
                        keepStage = true;
                        const dropStage = () => { if (stage) finishRestore(stage); };
                        Alert.alert(
                          '지금 기록을 읽을 수 없어요',
                          '이대로 복원하다 실패하면 지금 상태로 되돌릴 수 없어요. 그래도 이 백업으로 바꿀까요?',
                          [
                            { text: '취소', style: 'cancel', onPress: dropStage },
                            { text: '백업으로 바꾸기', style: 'destructive', onPress: () => { runRestore(true); } },
                          ],
                          { cancelable: true, onDismiss: dropStage },
                        );
                      } else if (e?.message === 'restore_partial') {
                        // 되돌리지 못했으면 「무엇이」 백업 값으로 남았는지 말한다 — 「실패」라고만 하면 아무것도 안 바뀐 줄 안다
                        const sessionsLeft = (e.notUndone || []).includes('SESSIONS');
                        Alert.alert('일부만 복원됨', sessionsLeft
                          ? '공부 기록은 백업으로 바뀌었지만 다른 데이터 일부를 원래대로 되돌리지 못했어요. 같은 백업을 한 번 더 복원해 주세요.'
                          : '공부 기록은 원래대로 되돌렸지만 설정 등 일부는 백업 값으로 남았어요. 같은 백업을 한 번 더 복원해 주세요.');
                      } else if (e?.message === 'restore_no_valid_sessions') {
                        Alert.alert('복원 실패', '백업 속 공부 기록을 하나도 읽을 수 없어요. 지금 기록은 그대로 두었어요.');
                      } else {
                        Alert.alert('복원 실패', '데이터를 복원하는 중 오류가 발생했습니다.');
                      }
                    } finally {
                      app.finishBackupRestore();
                      if (stage && !keepStage) await finishRestore(stage);
                    }
                    };
                    runRestore(false);
                  }},
                ]
              );
            } catch {
              Alert.alert('복원 실패', '파일을 읽는 중 오류가 발생했습니다.');
            }
          }}>
            <Row T={T} label="데이터 복원" sub="백업 파일에서 불러오기" right={<Ionicons name="folder-open-outline" size={18} color={T.accent} />} />
          </TouchableOpacity>
          <TouchableOpacity onPress={async () => {
            // 노트를 못 읽었으면 모든 사진이 「안 쓰는 파일」로 보인다 — 지우지 않는다
            if (isUnreadable('REVIEW_NOTES')) {
              Alert.alert('저장공간 정리', '오답노트를 불러오지 못해 정리하지 않았어요. 앱을 완전히 닫았다가 다시 열어 주세요.');
              return;
            }
            try {
              const { removed, bytes } = await cleanupOrphans(app.reviewNotes || []);
              await refreshPhotoUsage();
              // ※지우는 대상은 '삭제된 오답이 남긴 고아 파일'뿐이다 — 노트에 붙어 있는 사진은
              // 절대 건드리지 않는다. 문구가 그렇게 안 읽히면 사용자가 누르기를 겁낸다
              Alert.alert('저장공간 정리', removed > 0
                ? `안 쓰는 파일 ${removed}개(${formatBytes(bytes)})를 지웠어요.\n오답노트에 붙어 있는 사진과 녹음은 그대로예요.`
                : '지울 파일이 없어요.\n오답노트에 붙어 있는 사진과 녹음은 그대로예요.');
            } catch {
              Alert.alert('저장공간 정리', '정리하는 중 오류가 발생했어요.');
            }
          }}>
            <Row T={T} label="오답노트 저장공간"
              sub={photoUsage && photoUsage.count > 0
                ? `사진·녹음 ${photoUsage.count}개 · ${formatBytes(photoUsage.bytes)} 사용 중${photoHeavy ? ' · 저장공간을 많이 쓰고 있어요' : ''}\n이 기기에 저장돼요 · 백업할 때 '사진·녹음'을 고르면 함께 담겨요`
                : '사진·녹음은 이 기기에 저장돼요 · 앱이 서버로 보내지 않아요'}
              right={<Ionicons name="images-outline" size={18} color={photoHeavy ? T.red : T.accent} />} />
          </TouchableOpacity>
        </Section>

        {/* 정보 */}
        <Section T={T} title="정보">
          <Row T={T} label="버전" right={<Text style={[styles.rowValue, { color: T.sub }]}>{Constants.expoConfig?.version ?? '1.0.0'}</Text>} />
          <TouchableOpacity onPress={() => Linking.openURL(privacyUrl())}>
            <Row T={T} label="개인정보 처리방침" right={<Text testID="chevron" style={{ color: T.sub }}>→</Text>} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => Linking.openURL(`mailto:dongsikl51@gmail.com?subject=${'열공메이트 피드백'}`)}>
            <Row T={T} label="피드백 보내기" right={<Text testID="chevron" style={{ color: T.sub }}>→</Text>} />
          </TouchableOpacity>
        </Section>

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* 📖 사용 가이드 모달 */}
      <Modal visible={showGuide} transparent onRequestClose={() => setShowGuide(false)} animationType="fade">
        <View style={{ flex: 1 }}>
          <TouchableOpacity style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.5)' }]} activeOpacity={1} onPress={() => setShowGuide(false)} />
          <View style={{ position: 'absolute', bottom: 0, left: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, right: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, ...sheetMax(isLandscape ? 0.95 : 0.92), backgroundColor: T.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="book-outline" size={16} color={T.accent} />
              <Text style={[styles.modalTitle, { color: T.text }]}>사용 가이드</Text>
            </View>
            <ScrollView ref={guideScrollRef} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 20 }}>

              {/* 기본 사용법 */}
              <GuideSection id="basic" title="기본 사용법" color={T.accent} T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                {'열공메이트에 오신 걸 환영해요!\n\n① 집중탭 맨 아래 "커스텀 타이머"로 시작해요 (과목탭에서 과목별로 바로 시작해도 돼요)\n② 어떻게 공부할지 3가지 중에서 골라요\n③ 타이머가 끝나면 집중밀도 점수와 등급을 확인해요\n④ 통계탭에서 오늘·이번 주·이번 달 기록을 분석해요\n\n공부 모드 3가지 (시작할 때마다 고를 수 있어요):\n• 일반모드 — 이탈 감지 없이 자유롭게 (점수 +5)\n• 집중모드 — 폰 내려놓고 집중 (점수 +10)\n• 울트라모드 — 일시정지도 막는 가장 강한 모드 (점수 +15)\n\n설정 > 공부 모드에서 기본으로 뜰 모드를 정할 수 있어요.\n처음엔 즐겨찾기에 자주 쓰는 타이머를 저장해두면 빠르게 시작할 수 있어요!'}
              </GuideSection>

              {/* 타이머 종류 */}
              <GuideSection id="timers" title="타이머 5가지" color="#00B4D8" T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                {'카운트다운\n목표 시간을 정해놓고 카운트다운해요. 끝나면 완료 알림!\n\n자유(카운트업)\n계속 올라가는 스톱워치예요. 원할 때 직접 종료해요.\n끄는 걸 잊어도 걱정 마세요 — 5시간이 되면 자동으로 저장하고 종료돼요.\n\n뽀모도로\n집중(25분) → 휴식(5분)을 자동으로 반복해요.\n집중탭의 "커스텀 타이머" > 뽀모도로에서 집중·휴식 시간을 바꿔 시작할 수 있어요.\n\n연속모드\n여러 과목을 순서대로 이어서 실행해요.\n예) 수학 40분 → 영어 30분 → 국어 20분\n각 과목이 끝날 때마다 알림이 울리고 자동으로 다음으로 넘어가요.\n\n타임어택 스톱워치\n랩(구간) 기록을 남길 수 있는 스톱워치예요. 집중탭 맨 아래에 있어요.\n문제 풀이 속도를 잴 때 유용해요! 공부 시간 통계에는 들어가지 않아요.'}
              </GuideSection>

              {/* 즐겨찾기 팁 */}
              <GuideSection id="fav" title="즐겨찾기 사용법" color="#FFD700" T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                {'자주 쓰는 타이머를 즐겨찾기에 저장하면 한 번의 탭으로 바로 시작할 수 있어요!\n\n위치: 과목탭 > 내 과목 상단 (시작하면 집중탭으로 이동해요)\n\n저장 방법:\n• 실행 중인 타이머 카드의 별표를 누르면 저장돼요\n• 즐겨찾기 카드의 "편집"에서 추천 타이머를 추가하거나 지울 수 있어요\n• 카운트다운·카운트업 각각 6개까지 담을 수 있어요\n\n관리:\n• 즐겨찾기 셀을 길게 누르면 삭제 메뉴가 나와요'}
              </GuideSection>

              {/* 집중 모드 */}
              <GuideSection id="focus" title="집중모드 vs 일반모드" color="#FF6B6B" T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                {'타이머를 시작할 때 3가지 중에서 골라요.\n\n집중모드 — 폰 내려놓고 공부\n→ 화면이 어두워지고 잠금 화면이 나타나요\n→ 앱을 나가거나 다른 앱을 열면 "이탈"로 기록돼요\n→ 앱을 나가면 잠시 뒤부터 단계별로 복귀 알림이 와요\n→ 이탈 0회를 달성하면 Verified 인증 + 보너스 점수!\n→ 스스로에게 도전하고 싶을 때 추천!\n\n일반모드 — 부담 없이\n→ 이탈 체크 없이 조용히 공부할 수 있어요\n→ 일시정지도 자유로워요\n→ 음악 들으며, 또는 가볍게 공부하고 싶을 때 추천!\n\n울트라모드 — 가장 강한 모드\n→ 집중모드에 더해 일시정지와 사전·검색 잠깐이 막혀요\n→ 이탈로 기록되면 타이머가 멈추고, 챌린지 문구를 입력해야 이어져요\n→ 울트라 연속 기록(스트릭)이 따로 쌓여요\n\n화면은 어느 모드에서든 안 만지면 기기 설정대로 꺼져요.\n화면이 꺼져도 타이머는 계속 돌아가고, 이탈로 치지 않아요.'}
              </GuideSection>

              {/* 잠금화면 */}
              <GuideSection id="lock" title="잠금화면 & 공부 모드" color="#E17055" T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                {'집중모드·울트라모드에서는 잠금화면이 활성화돼요.\n\n잠금화면 사용법:\n• 화면이 어두워지면 잠금 화면 상태예요\n• 하단 손잡이를 옆으로 밀면 앱으로 돌아올 수 있어요\n• 잠금을 풀어도 이탈이 아니에요 — 앱을 나가야 이탈로 기록돼요\n• 한동안 안 만지면 기기 설정대로 화면이 꺼져요 (기록은 계속돼요)\n• 잠금화면에 Verified 진행 상태가 표시돼요 — 이탈 없이 완료하면 인증!\n\n이탈하면 이렇게 돼요:\n• 앱을 나가고 잠시 뒤 알림이 오고, 이어서 30초/1분/3분/5분 단계별로 복귀 알림이 와요 (돌아오면 멈춰요)\n• 알림을 보고 바로 돌아오면 이탈로 세지 않아요 — 알림은 벌점이 아니라 돌아올 기회예요\n'
                + (Platform.OS === 'android'
                  ? '• 이탈 중에는 지울 수 없는 상태 알림이 떠 있고, 복귀하면 사라져요\n'
                  // iOS는 잠금과 앱 전환이 같은 이벤트라 이탈이 확정되기 전이므로 Live Activity에
                  // '이탈 중'을 세우지 않는다(세우면 잠금화면에 오표시되고 되돌릴 방법이 없다).
                  // 예전 문구가 표시된다고 말하고 있었다 — 2026-08-01 정정
                  : '• 화면을 끄거나 기기를 잠근 것은 이탈이 아니에요 — 다른 앱을 써야 이탈이에요\n')
                + '\n공부 모드 3가지 (타이머를 시작할 때마다 선택):\n\n일반모드: 이탈 감지 없이 자유롭게 공부할 수 있어요.\n\n집중모드: 폰을 내려놓고 집중해요.\n1분 이상 이탈 시 챌린지 문구를 입력해야 잠금이 해제돼요.\n\n울트라모드: 가장 강한 모드예요.\n일시정지와 사전·검색 잠깐이 불가능해요!\n이탈로 기록되면 타이머가 멈춰요.\n돌아와서 챌린지 문구를 입력해야 이어서 할 수 있어요.\n'
                + (Platform.OS === 'android'
                  ? '화면이 고정돼 홈·최근앱 버튼도 잠겨요.\n(해제: 뒤로+최근앱 버튼을 동시에 길게 누르기)\n고정을 풀어도 앱에 돌아오면 다시 고정돼요.\n'
                  : '앱 차단을 켜두면 집중모드·울트라모드로 공부하는 동안 선택한 앱이 잠겨요.\n울트라모드 전체 차단까지 켜면 허용한 앱 빼고 모든 앱이 잠겨요.\n(설정 > 공부 모드 > 앱 차단)\n')
                + '울트라 연속 기록이 별도로 쌓여요!\n\n챌린지 문구는 설정 > 공부 모드에서 직접 바꿀 수 있어요\n설정의 "기본 공부 모드"는 시작 팝업에서 미리 골라둘 값이에요\n타이머 실행 중에는 공부 모드를 변경할 수 없어요'}
              </GuideSection>

              {/* 앱 차단 (iOS 전용) */}
              {Platform.OS === 'ios' && (
                <GuideSection id="appblock" title="앱 차단" color="#FF6B6B" T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                  {'집중모드로 공부하는 동안 유튜브, 인스타그램 등 방해되는 앱을 실제로 차단하는 기능이에요. (iOS 16 이상)\n\n켜는 방법:\n① 설정 > 공부 모드 > 앱 차단을 켜요\n② 스크린 타임 접근을 허용해요\n③ 차단할 앱이나 카테고리를 선택해요\n\n동작 방식:\n• 집중모드·울트라모드로 타이머가 도는 동안 선택한 앱이 잠겨요\n• 차단된 앱을 열면 시스템 차단 화면이 표시돼요\n• 타이머가 끝나면 자동으로 풀려요\n• 사전·검색 잠깐, 뽀모도로 휴식 중에도 차단은 유지돼요\n\n울트라모드 전체 차단:\n더 강하게 막고 싶다면 "울트라모드 전체 차단"을 켜보세요.\n공부 모드가 울트라모드일 때는 허용 목록에 넣은 앱만 남기고 모든 앱이 잠겨요. 폰이 공부폰이 되는 거죠!\n• 전화, 메시지처럼 꼭 필요한 앱은 미리 허용 목록에 추가하세요\n• 허용 목록에는 개별 앱만 적용돼요 (카테고리 선택은 반영되지 않아요)\n• 집중모드에서는 선택한 앱만 차단돼요\n\n차단 목록은 설정 > 공부 모드 > 차단할 앱 선택에서 언제든 바꿀 수 있어요.\n일반모드에서는 차단이 적용되지 않아요.'}
                </GuideSection>
              )}

              {/* 오늘의 계획 */}
              <GuideSection id="plan" title="오늘의 계획 & 주간 플래너" color="#00CEC9" T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                {'집중탭 상단 "오늘의 계획" 카드에서 그날의 공부 계획을 관리해요.\n\n주간 시간표 만들기:\n① 플래너 탭 맨 아래 오른쪽 "반복설정"에서 요일별 계획을 만들어요\n② 각 계획에 과목과 목표 시간을 정해요. 시작 시각도 넣을 수 있어요\n③ 매일 해당 요일의 계획이 자동으로 불러와져요\n\n계획 타이머 사용법:\n• 재생 버튼을 누르면 해당 과목의 타이머가 바로 시작돼요\n• 목표 시간의 80% 이상 달성하면 완료 표시\n• 진행 상황은 통계 > 주간 탭에서 달성률로 확인할 수 있어요\n\n계획이 없는 날은 플래너 탭의 오늘 화면에서 바로 추가할 수 있어요'}
              </GuideSection>

              {/* 집중밀도 */}
              <GuideSection id="density" title="집중밀도란?" color="#6C5CE7" T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                {'같은 1시간을 공부해도 집중한 정도는 다를 수 있어요.\n집중밀도는 일시정지·이탈·완주율·자가평가 같은 타이머 사용 습관으로 계산하는 56~103점 참고 점수예요.\n어떤 세션이든 최소 C등급이 보장돼요\n\n5분 미만은 통계에 저장되지 않아요\n(계획이나 할 일로 시작한 타이머는 30초부터 저장돼요)\n\n점수를 높이는 핵심:\n• 타이머를 완주할수록 완료 점수 UP\n• 일시정지를 줄일수록 습관 점수 UP\n• 고른 모드만큼 선언 보너스 (이탈 0회 기준)\n  일반모드 +5 · 집중모드 +10 · 울트라모드 +15\n• 세션 후 자가평가 최고 선택 시 +3점\n\n등급:\nSS (100+) > S+ (93+) > S (86+) > A (76+) > B (66+) > C (56+)\n\n메모와 자가평가를 남기면 나중에 돌아봤을 때 도움이 많이 돼요!'}
              </GuideSection>

              {/* 통계 */}
              <GuideSection id="stats" title="통계 탭 활용법" color="#A29BFE" T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                {'공부 기록을 다양한 방식으로 분석할 수 있어요.\n\n일간\n오늘 공부한 시간, 목표 달성률, 간트 차트(시간대별 공부 블록)를 볼 수 있어요. 세션을 탭하면 메모를 수정할 수 있어요.\n\n주간\n이번 주 공부량 그래프와 시간대별 집중 패턴을 확인해요.\n← → 버튼으로 지난 주 기록도 볼 수 있고, 주간 플래너 달성률도 표시돼요.\n주간 리포트에서 울트라모드 세션 수도 확인할 수 있어요.\n\n월간\n달력 형식으로 매일 공부 시간을 한눈에 확인해요.\n날짜를 탭하면 그날의 세션 상세 내역이 나와요. 그날 완료한 할 일과 못 한 일도 함께 보여요.\n\n잔디\n최근 4개월의 공부 기록을 한눈에 볼 수 있어요.\n칸을 탭하면 그날의 상세 내역, 아래엔 공부 일기(메모 모음)도 확인할 수 있어요.\n\n과목\n과목별 공부 시간을 이번 주·이번 달·전체로 비교해볼 수 있어요.\n\n세션 뱃지:\n• Verified — 집중모드·울트라모드로 이탈 없이 공부\n• Ultra — 울트라모드로 공부'}
              </GuideSection>

              {/* 잔디 */}
              <GuideSection id="heatmap" title="공부 잔디" color="#4CAF50" T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                {'통계 > 잔디 탭에서 최근 4개월 기록을 한눈에 볼 수 있어요.\n공부한 날은 칸이 색칠돼요!\n\n색상 의미:\n• 오래 공부한 날일수록 색이 진해져요\n• 하루 1시간·2시간·4시간을 넘길 때마다 한 단계씩 진해져요\n\n상단 요약 카드:\n• 올해 총 공부 시간\n• 현재 연속 공부 일수\n• 최근 4개월 안의 최장 연속 기록\n\n공부 일기\n메모를 남긴 세션이 날짜별로 모여서 표시돼요.\n탭하면 메모를 수정할 수 있어요.\n\n매일 칸을 채워서 풀잔디에 도전해보세요!'}
              </GuideSection>

              {/* 스터디룸 */}
              {(I.ko || isStudyRoomAvailable()) && <GuideSection id="studyroom" title="스터디룸 — 같이 공부" color="#0984E3" T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                {'통계탭 상단의 스터디룸 배너로 들어가요.\n친구와 같은 방에 모여 서로의 공부 현황을 실시간으로 보는 기능이에요.\n\n시작하기:\n• 공개 라운지 — 전국의 열공메이트 유저들과 바로 같이 공부해요\n• 새 방 만들기 — 방 이름과 분위기(스터디카페/독서실/교실)를 골라요\n• 코드로 참여 — 친구가 공유한 6자리 코드를 입력해요 (한 방 최대 30명)\n\n방 안에서:\n• 타이머를 시작하면 내 자리에 공부 중 표시와 과목·경과 시간이 실시간으로 보여요\n• 공부 모드에 따라 자리 색이 달라요 — 일반(초록)/집중(주황)/울트라(빨강)\n• 화면을 끄고 공부해도 공부 중으로 보여요 (자리에 책 표시가 붙어요)\n• 빈 책상을 누르면 그 자리로 옮길 수 있어요\n• 열심히 하는 사람에게 응원을 보낼 수 있어요 (누가 보냈는지는 표시되지 않아요)\n• 다같이 집중 — 누구나 시작할 수 있고, 참여한 사람은 같은 카운트다운으로 함께 달려요 (라운지 제외)\n• 상단 공유 버튼으로 친구에게 방 코드를 보내요\n• 방 나가기를 해도 코드가 있으면 다시 들어올 수 있어요\n\n불편한 사용자가 있다면:\n• 상대 자리를 누르면 숨기거나 운영자에게 알릴 수 있어요\n• 숨긴 사용자는 내 화면에서 익명으로 바뀌어요\n\n알아두세요:\n• 닉네임·캐릭터, 지금 공부 상태(과목·타이머 이름, 공부 모드, 시작·끝 시각), 오늘 공부시간이 공유돼요\n• 지난 공부 기록·통계·플래너·할 일·메모는 공유되지 않아요\n• 별도 가입 없이 익명으로 이용해요. 방 화면 오른쪽 위 설정에서 스터디룸 데이터를 삭제할 수 있어요'}
              </GuideSection>}

              {/* 과목 & 할 일 */}
              <GuideSection id="subject" title="과목 관리" color="#FDCB6E" T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                {'과목 탭:\n• + 버튼으로 과목을 추가하고 색상을 지정할 수 있어요\n• 과목별 총 공부 시간이 자동으로 쌓여요\n• 즐겨찾기 버튼으로 즐겨찾기 과목을 상단에 고정해요\n\nD-Day·일정은 플래너 탭 > 월간에서 관리해요\n• 시험, 모의고사, 과제 제출일 등을 캘린더에 등록해요\n• 별(★)로 고정한 일정은 집중탭 상단에 항상 표시돼요\n• D-14 이내로 다가오는 일정은 집중탭에 자동으로 표시돼요'}
              </GuideSection>

              {/* 플래너 탭 */}
              <GuideSection id="planner" title="플래너 탭" color="#00CEC9" T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                {'플래너 탭에서 오늘·주간·월간 일정을 한눈에 파악해요.\n\n오늘 뷰\n• 오늘 시간표 블록과 계획을 시각적으로 확인해요\n• 공부 계획 옆 재생 버튼으로 바로 타이머를 시작해요\n• 배치 버튼으로 빈 시간에 미배치 계획을 넣을 수 있어요\n• 빈 시간에 배치한 계획은 탭해서 "시간 변경"으로 다른 빈 시간으로 옮길 수 있어요\n\n주간 뷰\n• 요일별 시간표를 그리드로 확인해요\n• 공부 계획 블록을 탭하면 "지금 시작"·"수정"·"다른 날로 미루기"를 할 수 있어요 (지금 시작은 오늘 계획만)\n• 계획 블록 아래 미니바로 계획 대비 실제 공부량을 비교해요\n\n이번 주만 vs 매주 반복\n• 계획을 추가할 때 "이번 주만"과 "매주 반복" 중 고를 수 있어요\n• 이번 주만 — 이번 주에만 표시되는 일회성 계획이에요\n• 매주 반복 — 매주 같은 요일에 반복되는 시간표 계획이에요\n\n이번 주만 바꾸기 (회차별 조정)\n• 반복 계획이나 고정 일정을 탭하면 "이번 주만"과 "매주 전체" 중 골라서 수정·삭제할 수 있어요\n• 이번 주 학원 휴강·학교 휴교 → "이번 주만 휴무"로 그 주만 빼고 다음 주는 그대로예요\n• "계획 다른 날로 미루기"로 계획을 다른 날짜·요일로 옮길 수 있어요 (이번 회차만 이동하고 반복은 유지돼요)\n• 옮긴 날 같은 시간에 다른 과목이 있으면 가장 가까운 빈 시간으로 자동 배치돼요 (빈 시간이 없으면 미배치로 이동, 오늘로 옮길 땐 지난 시간은 피해서 배치)\n\n월간 뷰 (D-Day·일정 관리)\n• 날짜를 탭하면 그날의 공부 기록과 일정을 확인해요\n• 날짜를 길게 누르면 새 일정을 바로 추가해요\n• 과거 날짜에는 공부량에 따라 색상 도트가 표시돼요\n• 시험·일정에 별(★)을 고정하면 집중탭에 상시 표시돼요\n\n반복설정 버튼 (플래너 탭 맨 아래 오른쪽)\n• 매주 반복되는 주간 시간표를 편집하는 화면이 열려요\n• 요일별 고정 일정(학교·식사 등)과 공부 계획을 설정해요\n• 한 요일을 짠 뒤 "다른 요일에 복사"로 나머지를 빠르게 채워요\n• "기본으로 초기화"로 지금 학교급에 맞는 시간표를 불러올 수 있어요\n  (학교급을 바꿔도 시간표는 그대로 남아요 — 새로 채우려면 여기서 초기화해요)'}
              </GuideSection>

              {/* 스마트 할 일 */}
              <GuideSection id="todo" title="스마트 할 일" color="#00B894" T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                {'집중탭 하단의 할 일 카드에서 사용해요.\n\n목록으로 정리\n• 오늘 — 오늘 처리할 할 일이 모여요\n• D-Day — 시험에 연결된 체크리스트예요. D-Day별로 묶여 보여요\n• + 버튼으로 "기말"처럼 나만의 목록을 만들 수 있어요\n\n추가와 편집\n• 입력창에 적고 추가를 누르면 끝! 옆의 옵션 버튼으로 과목·목록·날짜·반복·우선순위·메모까지 한 번에 설정할 수 있어요\n• 날짜를 미래로 정하면 "예정"에 있다가 그날 오늘 할 일로 자동으로 올라와요\n• 오른쪽 핸들(=)을 끌어서 순서를 바꿀 수 있어요\n\n집중 시작 — 타이머 연동\n• 할 일을 탭해 펼치고 "집중 시작"을 누르면 그 할 일로 타이머가 바로 시작돼요\n• 공부를 마치면 결과 화면에서 완료 체크까지 한 번에! 공부한 시간도 할 일에 누적 표시돼요\n• 오늘 못 한 할 일은 "내일로"로 미룰 수 있어요\n\n반복 할 일\n• 매일, 주중, 주말, 직접선택으로 반복 주기를 설정할 수 있어요\n• 해당 요일에 자동으로 오늘 할 일에 추가돼요\n'
                + (() => {
                  // 할 일의 하루가 바뀌는 시각 (설정 > 할 일) — 지금 설정값으로 말한다
                  const h = todoDayStartHourOf(app.settings);
                  return `\n새벽까지 공부할 때\n• 할 일은 ${todoDayStartLabel(h)}에 다음 날로 넘어가요${h > 0 ? '. 그 전에 체크한 할 일은 전날 한 일로 남아요' : ''}\n• 이 시각은 설정 > 할 일에서 바꿀 수 있어요\n• 끝내 체크하지 못한 일은 통계 탭에서 날짜를 누르면 "못 한 일"로 볼 수 있어요\n`;
                })()
                + (Platform.OS === 'android' ? '\n홈 화면의 오늘 할 일 위젯에서는 앱을 열지 않고도 바로 체크할 수 있어요\n' : '')
                + '\n시험이 14일 이내로 다가오면, 그 시험에 연결한 할 일이 몇 개 남았는지 할 일 카드에 알려 줘요'}
              </GuideSection>

              {/* 오답노트 */}
              <GuideSection id="review" title="오답노트" color="#E17055" T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                {'과목 탭 > 오답노트에서 틀린 문제를 모아둘 수 있어요.\n끝낸 할 일은 다음 날 목록에서 정리되지만, 오답노트는 계속 남아요.\n\n적는 방법:\n• + 버튼으로 새 오답을 추가해요\n• 과목과 챕터(예: 3단원, 문법)를 적어두면 나중에 묶어서 볼 수 있어요\n• 사진 첨부 — 문제를 찍거나 앨범에서 골라 최대 5장까지 붙일 수 있어요\n• 음성 — 왜 틀렸는지 직접 녹음하거나(하나당 3분) 가지고 있는 오디오 파일을 붙일 수 있어요 (최대 2개)\n• 완료한 할 일을 펼치면 "오답노트 저장" 버튼이 있어요. 메모가 그대로 옮겨와요\n\n복습하기:\n• 다시 풀어봤으면 "복습 완료"를 눌러요. 복습 횟수가 쌓여요\n• 이제 확실하면 "마스터"로 표시해요\n• "복습 필요만" 필터를 켜면 아직 마스터하지 않은 것만 보여요\n\n알아두세요:\n• 사진·녹음은 이 기기에 저장돼요. 앱이 서버로 보내지 않아요\n• 새 폰으로 옮기려면 설정 > 데이터 백업에서 "사진·녹음"을 골라요\n• 과목을 지워도 오답은 그 과목 이름에 "(삭제된 과목)"이 붙은 채 남아요 — 기록이 사라지지 않게요\n• 사용 중인 용량은 설정 > 오답노트 저장공간에서 확인할 수 있어요'}
              </GuideSection>

              {/* 알림 팁 */}
              <GuideSection id="notif" title="알림이 안 울려요?" color="#74B9FF" T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                {notifGuideFor(Platform.OS, withPhoneName('타이머 완료 알림이 오지 않는다면 아래를 확인해주세요!\n\n① 알림 권한 확인\n설정 앱 > 앱 > 열공메이트 > 알림을 허용해주세요.\n\n② 정확한 알람 권한 (Android 12)\n설정 > 앱 > 특별한 앱 권한 > 알람 및 알림에서 이 앱을 허용해주세요.\n\n③ 배터리 최적화 해제 (일부 기기)\n대부분의 기기에서는 위 설정만으로 충분해요.\n만약 그래도 알림이 안 온다면:\n• Android: 설정 > 앱 > 열공메이트 > 배터리 > "제한 없음" 선택\n• 일부 제조사(Xiaomi, Huawei 등): "자동 실행" 또는 "백그라운드 활동" 허용 필요\n• iPhone: 설정 > 알림 > 열공메이트 > 알림 허용 확인'))}
              </GuideSection>

              {/* 학습법 */}
              <GuideSection id="method" title="학습법 — 왜 이 방법들인가요?" color="#E07050" T={T} openId={openGuideId} onOpen={setOpenGuideId} scrollRef={guideScrollRef}>
                {'과목 탭의 학습법은 학습·심리 연구에서 소개된 방법들을 참고해 만들었어요.\n효과는 사람마다, 과목마다 달라요. 몇 가지 써보고 나에게 맞는 걸 고르는 게 가장 좋아요.\n\n미션 스프린트 (15분×3)\n큰 목표보다 짧은 목표를 여러 번 끝내는 쪽이 동기가 잘 붙는다고 해요. (게이미피케이션)\n\n소리+묵독\n소리 내어 읽은 내용이 눈으로만 읽은 것보다 더 잘 기억된다는 "프로덕션 효과"에서 왔어요. (MacLeod, 2011)\n\n인터리빙\n한 과목을 몰아서 하는 것보다 번갈아 공부하는 쪽이 오래 기억에 남는다는 연구가 있어요.\n\n52-17 법칙\n한 생산성 앱의 사용 시간 데이터에서 나온 비율이에요. 실험실 연구가 아니라 참고용 리듬으로 보세요.\n\n울트라디안 90\n사람의 각성 상태가 90분 안팎으로 오르내린다는 가설에서 나온 방법이에요.\n\n하드 스타트\n어려운 문제를 먼저 열어두면 다른 걸 하는 동안에도 머릿속에서 계속 굴러간다는 아이디어예요.'}
              </GuideSection>

              {/* 닫기 */}
              <TouchableOpacity onPress={() => setShowGuide(false)} style={[styles.modalCancel, { borderColor: T.border, marginTop: 14 }]}>
                <Text style={[styles.modalCancelText, { color: T.sub }]}>닫기</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* 공부 모드 피커 */}
      <Modal visible={showFocusPicker} transparent onRequestClose={() => setShowFocusPicker(false)} animationType="slide" onShow={onPickerShow}>
        <TouchableOpacity style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} activeOpacity={1} onPress={() => { if (!backdropLocked.current) setShowFocusPicker(false); }} />
        <View style={{ position: 'absolute', bottom: 0, left: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, right: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, ...sheetMax(isLandscape ? 0.95 : 0.92), backgroundColor: T.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 36 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, paddingBottom: 12 }}>
            <Text style={{ fontSize: 16, fontWeight: '900', color: T.text }}>기본 공부 모드</Text>
            <TouchableOpacity onPress={() => setShowFocusPicker(false)}><Text style={{ fontSize: 14, color: T.sub }}>닫기</Text></TouchableOpacity>
          </View>
          <ScrollView style={{ flexGrow: 0 }} bounces={false} persistentScrollbar>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 24, marginBottom: 12 }}>
              <Ionicons name="information-circle-outline" size={13} color={T.sub} />
              <Text style={{ fontSize: 12, color: T.sub, ...(I.ko ? null : { flexShrink: 1 }) }}>타이머를 시작할 때마다 고를 수 있어요 · 여기서 정한 건 기본 선택값</Text>
            </View>
            {FOCUS_LEVELS.map(lv => {
              const sel = (app.settings.ultraFocusLevel || 'normal') === lv.id;
              const isExam = lv.id === 'exam';
              const isNormal = lv.id === 'normal';
              const icon = isExam ? 'flame' : isNormal ? 'leaf' : 'shield-half';
              return (
                <TouchableOpacity key={lv.id} onPress={() => { app.updateSettings({ ultraFocusLevel: lv.id }); setShowFocusPicker(false); }}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 20, marginHorizontal: 12, marginBottom: 6, backgroundColor: sel ? lv.color + '15' : T.surface2, borderRadius: 12, borderWidth: sel ? 1.5 : 1, borderColor: sel ? lv.color + '50' : T.border }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, marginRight: 12 }}>
                    <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: sel ? lv.color + '25' : T.bg, alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={icon} size={17} color={sel ? lv.color : T.sub} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ fontSize: 15, fontWeight: sel ? '800' : '500', color: sel ? lv.color : T.text }}>{lv.label}</Text>
                        {isExam && !sel && <View style={{ backgroundColor: '#FF6B6B20', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}><Text style={{ fontSize: 10, fontWeight: '700', color: '#FF6B6B' }}>도전!</Text></View>}
                      </View>
                      <Text style={{ fontSize: 12, color: sel ? lv.color + 'BB' : T.sub, marginTop: 3, lineHeight: 16 }}>{lv.desc}</Text>
                    </View>
                  </View>
                  {sel && <Ionicons name="checkmark-circle" size={20} color={lv.color} />}
                </TouchableOpacity>
              );
            })}
            {(app.settings.ultraFocusLevel || 'normal') !== 'exam' && (
              <View style={{ marginHorizontal: 24, marginTop: 6, marginBottom: 4 }}>
                <Text style={{ fontSize: 11.5, color: '#FF6B6B', textAlign: 'center', fontWeight: '500', lineHeight: 17 }}>울트라모드에 도전해보세요! 공부의 밀도가 올라갑니다.</Text>
              </View>
            )}
          </ScrollView>
        </View>
      </Modal>

      {/* 테마 컬러 피커 */}
      <Modal visible={showColorPicker} transparent onRequestClose={() => setShowColorPicker(false)} animationType="slide" onShow={onPickerShow}>
        <TouchableOpacity style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} activeOpacity={1} onPress={() => { if (!backdropLocked.current) setShowColorPicker(false); }} />
        <View style={{ position: 'absolute', bottom: 0, left: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, right: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, ...sheetMax(isLandscape ? 0.95 : 0.92), backgroundColor: T.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 36 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, paddingBottom: 16 }}>
            <Text style={{ fontSize: 16, fontWeight: '900', color: T.text }}>테마 컬러</Text>
            <TouchableOpacity onPress={() => setShowColorPicker(false)}><Text style={{ fontSize: 14, color: T.sub }}>닫기</Text></TouchableOpacity>
          </View>
          <ScrollView style={{ flexGrow: 0 }} bounces={false} persistentScrollbar>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 20, paddingBottom: 8, gap: 12 }}>
              {THEME_COLORS.map(tc => {
                const sel = (app.settings.accentColor || 'pink') === tc.id;
                return (
                  <TouchableOpacity key={tc.id} onPress={() => { app.updateSettings({ accentColor: tc.id }); setShowColorPicker(false); }}
                    style={{ width: I.ko ? (winW - (isTablet ? (winW - tabletMaxW) : 0) - 40 - 72) / 7 : Math.floor((winW - (isTablet ? (winW - tabletMaxW) : 0) - 40 - 36) / 4), alignItems: 'center', gap: 6 }}>
                    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: tc.color, borderWidth: sel ? 3 : 1.5, borderColor: sel ? T.text : tc.color + '60' }} />
                    <Text {...I.fit} style={{ fontSize: 12, fontWeight: sel ? '800' : '500', color: sel ? T.text : T.sub }}>{tc.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* 헤더 배경 피커 */}
      <Modal visible={showHeaderBgPicker} transparent onRequestClose={() => setShowHeaderBgPicker(false)} animationType="slide" onShow={onPickerShow}>
        <TouchableOpacity style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} activeOpacity={1} onPress={() => { if (!backdropLocked.current) setShowHeaderBgPicker(false); }} />
        <View style={{ position: 'absolute', bottom: 0, left: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, right: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, ...sheetMax(isLandscape ? 0.95 : 0.92), backgroundColor: T.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 36 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, paddingBottom: 16 }}>
            <Text style={{ fontSize: 16, fontWeight: '900', color: T.text }}>헤더 배경</Text>
            <TouchableOpacity onPress={() => setShowHeaderBgPicker(false)}><Text style={{ fontSize: 14, color: T.sub }}>닫기</Text></TouchableOpacity>
          </View>
          <ScrollView style={{ flexGrow: 0 }} bounces={false} persistentScrollbar>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 20, paddingBottom: 8, gap: 12 }}>
              {HEADER_BG_PRESETS.map(preset => {
                const sel = (app.settings.headerBgPreset ?? 0) === preset.id;
                return (
                  <TouchableOpacity key={preset.id}
                    onPress={() => { app.updateSettings({ headerBgPreset: preset.id }); setShowHeaderBgPicker(false); }}
                    style={{ width: I.ko ? (winW - (isTablet ? (winW - tabletMaxW) : 0) - 40 - 72) / 7 : Math.floor((winW - (isTablet ? (winW - tabletMaxW) : 0) - 40 - 36) / 4), alignItems: 'center', gap: 6 }}>
                    {preset.type === 'gradient' ? (
                      <GradientView colors={preset.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                        style={{ width: 44, height: 44, borderRadius: 22, borderWidth: sel ? 3 : 1.5, borderColor: sel ? T.text : 'transparent' }} />
                    ) : preset.type === 'solid' ? (
                      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: preset.color, borderWidth: sel ? 3 : 1.5, borderColor: sel ? T.text : preset.color + '60' }} />
                    ) : (
                      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: T.surface2, borderWidth: sel ? 3 : 1.5, borderColor: sel ? T.text : T.border, alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ fontSize: 16, color: T.sub }}>✕</Text>
                      </View>
                    )}
                    <Text {...I.fit} style={{ fontSize: 12, fontWeight: sel ? '800' : '500', color: sel ? T.text : T.sub }}>{preset.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* 스타일 프리셋 피커 */}
      <Modal visible={showStylePicker} transparent onRequestClose={() => setShowStylePicker(false)} animationType="slide" onShow={onPickerShow}>
        <TouchableOpacity style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} activeOpacity={1} onPress={() => { if (!backdropLocked.current) setShowStylePicker(false); }} />
        <View style={{ position: 'absolute', bottom: 0, left: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, right: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, ...sheetMax(isLandscape ? 0.95 : 0.92), backgroundColor: T.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 36 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, paddingBottom: 16 }}>
            <Text style={{ fontSize: 16, fontWeight: '900', color: T.text }}>타이머 스타일</Text>
            <TouchableOpacity onPress={() => setShowStylePicker(false)}><Text style={{ fontSize: 14, color: T.sub }}>닫기</Text></TouchableOpacity>
          </View>
          <ScrollView style={{ flexGrow: 0 }} bounces={false} persistentScrollbar>
            <View style={{ paddingHorizontal: 20, paddingBottom: 8, gap: 10 }}>
              {[
                { id: 'cute',    label: '귀여운',  desc: '둥글고 컬러풀한 스타일' },
                { id: 'minimal', label: '✦ 미니멀',   desc: '각지고 단정한 스타일' },
              ].map(p => {
                const sel = (app.settings.stylePreset || 'minimal') === p.id;
                return (
                  <TouchableOpacity key={p.id} onPress={() => { app.updateSettings({ stylePreset: p.id }); setShowStylePicker(false); }}
                    style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 16, borderRadius: 12, borderWidth: sel ? 2 : 1, borderColor: sel ? T.accent : T.border, backgroundColor: sel ? T.accent + '12' : 'transparent' }}>
                    <View>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: sel ? T.accent : T.text }}>{p.label}</Text>
                      <Text style={{ fontSize: 12, color: T.sub, marginTop: 2 }}>{p.desc}</Text>
                    </View>
                    {sel && <Text style={{ fontSize: 18, color: T.accent }}>✓</Text>}
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* 글꼴 피커 */}
      <Modal visible={showFontPicker} transparent onRequestClose={() => setShowFontPicker(false)} animationType="slide" onShow={onPickerShow}>
        <TouchableOpacity style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} activeOpacity={1} onPress={() => { if (!backdropLocked.current) setShowFontPicker(false); }} />
        <View style={{ position: 'absolute', bottom: 0, left: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, right: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, ...sheetMax(isLandscape ? 0.95 : 0.92), backgroundColor: T.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 36 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, paddingBottom: 16 }}>
            <Text style={{ fontSize: 16, fontWeight: '900', color: T.text }}>글꼴</Text>
            <TouchableOpacity onPress={() => setShowFontPicker(false)}><Text style={{ fontSize: 14, color: T.sub }}>닫기</Text></TouchableOpacity>
          </View>
          <ScrollView style={{ flexGrow: 0 }} bounces={false} persistentScrollbar>
            <View style={{ paddingHorizontal: 20, paddingBottom: 8, gap: 8 }}>
              {[
                { id: 'default',     label: '기본',         sample: '시스템 기본 글꼴' },
                { id: 'pretendard',  label: 'Pretendard',   sample: '깔끔한 고딕체' },
                { id: 'gowunDodum',  label: '고운돋움',     sample: '부드러운 느낌' },
                { id: 'nanumSquare', label: '나눔스퀘어',   sample: '단정한 느낌' },
                { id: 'cookieRun',   label: '쿠키런',       sample: '귀여운 느낌' },
                { id: 'maplestory',  label: '메이플스토리', sample: '재밌는 느낌' },
              ].filter(f => I.ko || f.id === 'default' || f.id === app.settings.fontFamily).map(f => { // 다른 언어에서는 되돌리기만 (위 「글꼴」 줄)
                const sel = (app.settings.fontFamily || 'default') === f.id;
                const fam = f.id === 'default' ? undefined : FONT_FAMILY_MAP[f.id];
                return (
                  <TouchableOpacity key={f.id} onPress={() => { app.updateSettings({ fontFamily: f.id }); setShowFontPicker(false); }}
                    style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13, paddingHorizontal: 16, borderRadius: 12, borderWidth: sel ? 2 : 1, borderColor: sel ? T.accent : T.border, backgroundColor: sel ? T.accent + '12' : 'transparent' }}>
                    <View>
                      <Text testID="font-preview" style={{ fontSize: 15, fontWeight: '700', color: sel ? T.accent : T.text, fontFamily: fam }}>{f.label}</Text>
                      <Text testID="font-preview" style={{ fontSize: 12, color: T.sub, marginTop: 1, fontFamily: fam }}>{f.sample}</Text>
                    </View>
                    {sel && <Text style={{ fontSize: 18, color: T.accent }}>✓</Text>}
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={{ fontSize: 11, color: T.sub, textAlign: 'center', paddingBottom: 4 }}>폰트를 변경하면 앱이 잠시 다시 로딩돼요</Text>
          </ScrollView>
        </View>
      </Modal>

      {/* 일일 목표 시간 피커 */}
      <Modal visible={showGoalPicker} transparent onRequestClose={() => setShowGoalPicker(false)} animationType="slide" onShow={onPickerShow}>
        <TouchableOpacity style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} activeOpacity={1} onPress={() => { if (!backdropLocked.current) setShowGoalPicker(false); }} />
        <View style={{ position: 'absolute', bottom: 0, left: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, right: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, ...sheetMax(isLandscape ? 0.95 : 0.92), backgroundColor: T.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 36 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, paddingBottom: 12 }}>
            <Text style={{ fontSize: 16, fontWeight: '900', color: T.text }}>일일 목표 시간</Text>
            <TouchableOpacity onPress={() => setShowGoalPicker(false)}><Text style={{ fontSize: 14, color: T.sub }}>닫기</Text></TouchableOpacity>
          </View>
          <ScrollView style={{ flexGrow: 0 }} bounces={false} persistentScrollbar>
            {DAILY_GOAL_OPTIONS.map(min => {
              const sel = app.settings.dailyGoalMin === min;
              return (
                <TouchableOpacity key={min} onPress={() => { app.updateSettings({ dailyGoalMin: min }); setShowGoalPicker(false); }}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 24, backgroundColor: sel ? T.accent + '15' : 'transparent' }}>
                  <Text style={{ fontSize: 15, fontWeight: sel ? '900' : '600', color: sel ? T.accent : T.text }}>{min / 60}시간</Text>
                  {sel && <Text style={{ fontSize: 16, color: T.accent }}>✓</Text>}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </Modal>

      {/* 학교급 피커 */}
      <Modal visible={showSchoolPicker} transparent onRequestClose={() => setShowSchoolPicker(false)} animationType="slide" onShow={onPickerShow}>
        <TouchableOpacity style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} activeOpacity={1} onPress={() => { if (!backdropLocked.current) setShowSchoolPicker(false); }} />
        <View style={{ position: 'absolute', bottom: 0, left: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, right: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, ...sheetMax(isLandscape ? 0.95 : 0.92), backgroundColor: T.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 36 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, paddingBottom: 12 }}>
            <Text style={{ fontSize: 16, fontWeight: '900', color: T.text }}>학교급</Text>
            <TouchableOpacity onPress={() => setShowSchoolPicker(false)}><Text style={{ fontSize: 14, color: T.sub }}>닫기</Text></TouchableOpacity>
          </View>
          <ScrollView style={{ flexGrow: 0 }} bounces={false} persistentScrollbar>
            {SCHOOL_LEVELS.filter(s => schoolAllowed(s.id, app.settings.schoolLevel)).map(s => {
              const sel = (app.settings.schoolLevel || 'high') === s.id;
              return (
                <TouchableOpacity key={s.id} onPress={() => { pickSchoolLevel(s); }}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 24, backgroundColor: sel ? T.accent + '15' : 'transparent' }}>
                  <View>
                    <Text style={{ fontSize: 15, fontWeight: sel ? '900' : '600', color: sel ? T.accent : T.text }}>{s.label}</Text>
                    <Text style={{ fontSize: 12, color: sel ? T.accent + 'AA' : T.sub, marginTop: 1 }}>{s.sub}</Text>
                  </View>
                  {sel && <Text style={{ fontSize: 16, color: T.accent }}>✓</Text>}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </Modal>

      {/* 할 일 — 하루가 바뀌는 시각 피커 */}
      <Modal visible={showTodoDayPicker} transparent onRequestClose={() => setShowTodoDayPicker(false)} animationType="slide" onShow={onPickerShow}>
        <TouchableOpacity style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} activeOpacity={1} onPress={() => { if (!backdropLocked.current) setShowTodoDayPicker(false); }} />
        <View style={{ position: 'absolute', bottom: 0, left: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, right: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, ...sheetMax(isLandscape ? 0.95 : 0.92), backgroundColor: T.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 36 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, paddingBottom: 6 }}>
            <Text style={{ fontSize: 16, fontWeight: '900', color: T.text }}>하루가 바뀌는 시각</Text>
            <TouchableOpacity onPress={() => setShowTodoDayPicker(false)}><Text style={{ fontSize: 14, color: T.sub }}>닫기</Text></TouchableOpacity>
          </View>
          <Text style={{ fontSize: 12, color: T.sub, lineHeight: 18, paddingHorizontal: 20, paddingBottom: 10 }}>
            {'이 시각 전에 체크한 할 일은 전날 한 일로 남고, 반복 할 일도 이 시각에 다음 날 것으로 바뀌어요.\n공부 시간 기록은 지금처럼 자정에 나뉘어요.'}
          </Text>
          <ScrollView>
            {TODO_DAY_START_HOURS.map(h => {
              const sel = todoDayStartHourOf(app.settings) === h;
              return (
                <TouchableOpacity key={h} onPress={() => { app.updateSettings({ todoDayStartHour: h }); setShowTodoDayPicker(false); }}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 24, backgroundColor: sel ? T.accent + '15' : 'transparent' }}>
                  <Text style={{ fontSize: 15, fontWeight: sel ? '900' : '600', color: sel ? T.accent : T.text }}>
                    {todoDayStartLabel(h)}{h === DEFAULT_TODO_DAY_START_HOUR ? ' (기본)' : ''}
                  </Text>
                  {sel && <Text style={{ fontSize: 16, color: T.accent }}>✓</Text>}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </Modal>

      {/* 리마인더 시간 피커 */}
      <Modal visible={showReminderPicker} transparent onRequestClose={() => setShowReminderPicker(false)} animationType="slide"
        onShow={() => {
          backdropLocked.current = false;
          const h = app.settings.dailyReminderHour ?? 21;
          const m = app.settings.dailyReminderMin ?? 0;
          setReminderTime(`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`);
        }}
      >
        {/* 안드 Modal은 별도 창이라 키보드가 시트를 덮는다. KeyboardAvoidingView의 padding은
            position:'absolute' 자식을 밀어내지 못하므로 시트를 flex-end 배치로 바꿨다 (2026-08-02) */}
        <KeyboardRoom style={{ flex: 1, justifyContent: 'flex-end' }}>
        <TouchableOpacity style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} activeOpacity={1} onPress={() => { if (!backdropLocked.current) setShowReminderPicker(false); }} />
        <View style={{ marginLeft: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, marginRight: isTablet ? Math.max(0, (winW - tabletMaxW) / 2) : 0, backgroundColor: T.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <Text style={{ fontSize: 16, fontWeight: '900', color: T.text }}>리마인더 시각</Text>
            <TouchableOpacity onPress={() => setShowReminderPicker(false)}>
              <Ionicons name="close" size={22} color={T.sub} />
            </TouchableOpacity>
          </View>
          {/* 세로 컨테이너에 홀로 놓이므로 flex를 주지 않는다 (주면 높이가 0으로 접힌다) */}
          <TimeField label="" value={reminderTime} onChange={setReminderTime} T={T} style={{ marginVertical: 4 }} />
          <TouchableOpacity
            onPress={() => {
              const [h, m] = reminderTime.split(':').map(Number);
              app.updateSettings({ dailyReminderHour: h, dailyReminderMin: m });
              setShowReminderPicker(false);
            }}
            style={{ marginTop: 16, paddingVertical: 14, borderRadius: 12, alignItems: 'center', backgroundColor: T.accent }}
          >
            <Text style={{ fontSize: 15, fontWeight: '800', color: '#fff' }}>확인</Text>
          </TouchableOpacity>
        </View>
        </KeyboardRoom>
      </Modal>

    </KeyboardRoom>
  );
}

function createStyles(fs) { return StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 8 },
  headerTitle: { fontSize: Math.round(20 * fs), fontWeight: '900', marginBottom: 12 },

  section: { marginBottom: 16, paddingBottom: 12, borderBottomWidth: 1 },
  sectionTitle: { fontSize: Math.round(13 * fs), fontWeight: '700', marginBottom: 8, textTransform: 'uppercase' },

  // 캐릭터 선택
  charGrid: { flexDirection: 'row', gap: 6 },
  charCard: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 12 },
  charName: { fontSize: Math.round(12 * fs), marginTop: 4 },

  // 목표
  goalLabel: { fontSize: Math.round(12 * fs), marginBottom: 6 },
  goalRow: { flexDirection: 'row', gap: 5 },
  goalBtn: { flex: 1, paddingVertical: 7, borderRadius: 6, borderWidth: 1, alignItems: 'center' },
  goalBtnText: { fontSize: Math.round(12 * fs), fontWeight: '700' },

  // 학교급 선택 row (목표 섹션 내)
  schoolRow: { flexDirection: 'row', gap: 5, flexWrap: 'wrap' },
  schoolBtn: { flex: 1, paddingVertical: 4, borderRadius: 8, borderWidth: 1, alignItems: 'center' },

  // 폰트 선택 그리드
  fontGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fontItem: { flex: 1, height: 50, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, borderRadius: 10, borderWidth: 1.5 },

  // D-Day
  ddayRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, borderBottomWidth: 0.5 },
  ddayStar: { padding: 2 },
  ddayLabel: { fontSize: Math.round(14 * fs), fontWeight: '700' },
  ddayDate: { fontSize: Math.round(12 * fs), marginTop: 1 },
  ddayBadge: { fontSize: Math.round(13 * fs), fontWeight: '800' },
  ddayDel: { fontSize: Math.round(18 * fs), paddingHorizontal: 4 },
  ddayAddBtn: { paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', alignItems: 'center', marginTop: 6 },
  ddayAddText: { fontSize: Math.round(14 * fs), fontWeight: '700' },

  // Row
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  rowLabel: { fontSize: Math.round(14 * fs), fontWeight: '600', flex: 1 },
  rowRight: {},
  rowValue: { fontSize: Math.round(14 * fs), fontWeight: '700' },

  hint: { fontSize: Math.round(11 * fs), marginTop: -4, marginBottom: 4 },

  // 위험 버튼
  dangerBtn: { paddingVertical: 10, alignItems: 'center' },
  dangerText: { fontSize: Math.round(14 * fs), fontWeight: '600' },

  // 모달
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', paddingHorizontal: 30 },
  modal: { borderRadius: 20, padding: 20, borderWidth: 1 },
  modalTitle: { fontSize: Math.round(16 * fs), fontWeight: '900', textAlign: 'center', marginBottom: 14 },
  modalInput: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: Math.round(15 * fs), marginBottom: 10 },
  modalBtns: { flexDirection: 'row', gap: 8, marginTop: 4 },
  modalCancel: { flex: 1, paddingVertical: 11, borderRadius: 10, borderWidth: 1, alignItems: 'center' },
  modalCancelText: { fontSize: Math.round(14 * fs), fontWeight: '600' },
  modalConfirm: { flex: 1, paddingVertical: 11, borderRadius: 10, alignItems: 'center' },
  modalConfirmText: { color: 'white', fontSize: Math.round(14 * fs), fontWeight: '800' },
}); }
