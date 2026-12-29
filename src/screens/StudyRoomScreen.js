// 스터디룸(같이 공부) — 방 코드 기반 실시간 presence 화면. 설계: docs/realtime-study-design.md
// Modal 전체 화면. app.config.js extra.firebase가 없으면 진입점 자체가 렌더되지 않음 (StatsScreen 가드)

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput, Modal, Alert,
  StyleSheet, Share, ActivityIndicator, Platform, Vibration } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import KeyboardRoom from '../components/KeyboardRoom';
import { seatAppearance, roomSeatViewKey, warmOutline, alphaHex, WARM_FILL_ALPHA, WARM_BORDER_ALPHA } from '../utils/roomSeatAppearance';
import { typedNumber } from '../utils/timeInput';
import { useApp } from '../hooks/useAppState';
import { getTheme } from '../constants/colors';
import StudySeatDesk, { DeskTop } from '../components/StudySeatDesk';
import CharacterAvatar from '../components/CharacterAvatar';
import Toast from '../components/Toast';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { isPreviewBuild, isFakeUid, withPreviewFakes, withFakeHidden } from '../utils/previewFakeRoom';
import { getToday, formatShort } from '../utils/format';
import {
  validateNickname, normalizeRoomCode, extractRoomCode, todayStudySec, buildPresence,
  findGhostMembers, roomMemberViews, roomRoster,
  ROOM_THEMES, themeOf, roomFloorPlan, zonesForFloor, seatBorderWidths,
  focusSessionView, fmtClock, FOCUS_SESSION_OPTIONS, FOCUS_SESSION_MAX_MIN, isLoungeCode,
  todayStack, MAIN_LOUNGE_CODE,
} from '../utils/studyRoomCore';
import {
  fetchProfile, saveProfile, updateProfile, reconcileMembership, takeMembershipNotice, createRoom, joinRoom, joinLounge, leaveRoom,
  deleteMyData, subscribeRoom, syncPresence, sweepGhostMembers, getMyUid, setMySeat,
  startFocusSession, clearFocusSession, reportMember, sendCheer,
} from '../utils/studyRoom';


// ── 온기·책 더미 (2026-11-11 사용자 결정) ──
// 온기: 방금 전까지 공부하고 간 자리를 그 사람이 공부하던 모드 색으로 옅게 — 30분 동안 점점 옅어지다 사라진다(warmLevel).
//   ★주황 한 색이던 것을 바꿨다 (2026-11-11 사용자: 집중·울트라와 비슷해 헷갈린다). 자리가 '식어 가는' 모양이다.
//   공부 중은 모드 색 테두리·모드 이름·흐르는 시간, 식어 가는 자리는 옅은 점선·바탕과 「방금 전」으로 구분
const WARM_LEGEND_MODE = 'book'; // 범례 견본은 기본 모드 색
// 책 더미: 오늘 공부한 양을 숫자 대신 책 1~3권으로. 별은 평점(30분 = '별 하나짜리')으로 읽혀서 쌓이는 그림을 골랐다.
//   빈 책은 그리지 않는다 — '덜 채웠다'로 보인다. 나도 남과 똑같이 보인다(정확한 기록은 통계)
// ★책으로 보이게 하는 단서 (2026-11-11 사용자 「막대바 같고 책이라고 잘 안 느껴진다」):
//   ① 오른쪽 끝의 종이 — 끝까지 닿고 위아래만 표지 색이 감싼다(옆에서 본 책). 가운데 떠 있으면 라벨로 읽힌다
//   ② 책등의 가는 밝은 띠 ③ 반듯하지 않게 어긋나 쌓인 모양(2권 이상이면 맨 위를 살짝 기울임).
//   색만 다른 납작한 막대는 막대그래프로 읽혔다. 견본을 4배로 그려 라이트·다크에서 보고 정했다
const BOOK_COVERS = ['#B5654A', '#4F7CAC', '#6B9A5B']; // 아래부터 테라코타·파랑·초록 표지
const BOOK_PAGES = '#FBF3E2';
const BOOK_WIDTH_RATIO = [1, 0.86, 0.94];
const BOOK_SHIFT = [0, 0.1, -0.07]; // 너비 대비 좌우 어긋남
// 미리보기 빌드에서만 「가짜 회원 채우기」(머리 줄 「스터디룸」 길게 누르기) — 정식 앱·OTA에서는 거짓이다 (previewFakeRoom.js)
const PREVIEW = isPreviewBuild(Updates.isEmbeddedLaunch, Platform.OS, Constants.expoConfig);
const STACK_LABEL = { 1: '오늘 1시간 미만 공부', 2: '오늘 1~3시간 공부', 3: '오늘 3시간 이상 공부' };
const EMPTY_ROOM = {};
const NO_BLOCKED_UIDS = [];
function BookStack({ level, width = 16, thick = 4.5 }) {
  if (!level) return null;
  const books = Array.from({ length: level }, (_, i) => i).reverse(); // 위 → 아래 순서로 그린다
  const r = Math.max(1, thick * 0.28);
  return (
    <View accessible accessibilityLabel={STACK_LABEL[level]} style={{ alignItems: 'center', gap: Math.max(0.8, thick * 0.2) }}>
      {books.map(i => {
        const w = width * BOOK_WIDTH_RATIO[i];
        const tilt = level >= 2 && i === level - 1 ? -6 : 0;
        return (
          <View key={i} style={{
            width: w, height: thick, backgroundColor: BOOK_COVERS[i],
            // 얇은 테두리 — 밝은 유색 좌석(라이트 네이비 등)에서 표지·종이 대비가 낮아 모양이 흐려진다 (아스트라 W-07)
            borderWidth: 0.6, borderColor: 'rgba(0,0,0,0.3)',
            borderTopLeftRadius: r, borderBottomLeftRadius: r, borderTopRightRadius: r * 0.4, borderBottomRightRadius: r * 0.4,
            flexDirection: 'row', alignItems: 'center', overflow: 'hidden',
            transform: [{ translateX: width * BOOK_SHIFT[i] }, { rotate: `${tilt}deg` }],
          }}>
            {/* 책등 띠 */}
            <View style={{ width: Math.max(0.8, w * 0.05), alignSelf: 'stretch', marginLeft: w * 0.16, backgroundColor: 'rgba(255,255,255,0.35)' }} />
            <View style={{ flex: 1 }} />
            {/* 종이 — 오른쪽 끝까지 */}
            <View style={{ width: Math.max(2, w * 0.26), height: Math.max(1, thick * 0.58), backgroundColor: BOOK_PAGES }} />
          </View>
        );
      })}
    </View>
  );
}

// 초대 랜딩 페이지 (GitHub Pages, main) — 메신저에서 tappable한 https 링크로 앱 열기/설치/코드 복사를
// 모두 처리. 링크 클릭 → 설치자는 yeolgong://join?code= 로 앱 입장 제안, 미설치자는 스토어로.
const LANDING_URL = 'https://lds77.github.io/suneung-timer-native/join.html';

// 클립보드 초대 코드 감지 — expo-clipboard 네이티브 모듈은 빌드 51+/vc60+에만 포함.
// 구빌드에 OTA로 이 코드가 실려도 require가 던지고 null 폴백 → 기능만 조용히 꺼짐 (durableAuthStorage와 동일 패턴)
let Clipboard = null;
try {
  const C = require('expo-clipboard');
  if (C && typeof C.getStringAsync === 'function') Clipboard = C;
} catch {}

export default function StudyRoomScreen({ visible, onClose }) {
  const app = useApp();
  const T = getTheme(app.settings.darkMode, app.settings.accentColor, app.settings.fontScale, app.settings.stylePreset);

  const [step, setStep] = useState('loading'); // loading | offline | intro | lobby | room
  const [profile, setProfile] = useState(null);
  const [roomId, setRoomId] = useState(null);
  const [snapshot, setRoomData] = useState(null);
  const roomData = snapshot?.roomId === roomId ? snapshot : EMPTY_ROOM;
  const [selectedFloor, setSelectedFloor] = useState(null);
  const [fakeSince, setFakeSince] = useState(null); // 미리보기 가짜 회원을 켠 시각(꺼짐 null)
  const [busy, setBusy] = useState(false);

  const scrollRef = useRef(null);
  // 폼 상태
  const [nickname, setNickname] = useState(app.settings.nickname || '');
  const [character, setCharacter] = useState(app.settings.mainCharacter || 'toru');
  const [roomName, setRoomName] = useState('');
  const [roomTheme, setRoomTheme] = useState('cafe'); // 방 생성 시 테마 (카페/독서실/교실)
  const [codeInput, setCodeInput] = useState('');
  const [customMin, setCustomMin] = useState(''); // 다같이 집중 직접 시간 입력
  const blockedUids = app.blockedRoomMembers.uids || NO_BLOCKED_UIDS;
  const [showRoster, setShowRoster] = useState(false); // '오늘 이 방' 리스트 펼침
  const [editing, setEditing] = useState(false);       // 프로필 수정 시트
  const [editNick, setEditNick] = useState('');
  const [editChar, setEditChar] = useState('toru');

  // 1초 틱 — 공부 중 멤버의 경과 표시용 (로컬 계산, 네트워크 없음)
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!visible || step !== 'room') return;
    const iv = setInterval(() => setTick(x => x + 1), 1000);
    return () => clearInterval(iv);
  }, [visible, step]);

  // 열 때 초기화: 프로필 → 방 조회
  useEffect(() => {
    if (!visible) {
      setStep('loading');
      setRoomData(null);
      setSelectedFloor(null);
      setFakeSince(null);
      return;
    }
    let alive = true;
    (async () => {
      setStep('loading');
      const p = await fetchProfile();
      if (!alive) return;
      if (p === null) {
        // 프로필 없음 = 미가입 (네트워크 실패도 여기로 — intro에서 재시도)
        setStep('intro');
        return;
      }
      setProfile(p);
      // '내 방' 값만 믿지 않는다 — 유령 정리로 명단에서 빠졌으면 여기서 돌아온다
      const { roomId: rid } = await reconcileMembership();
      if (!alive) return;
      setRoomId(rid);
      setStep(rid ? 'room' : 'lobby');
      const notice = takeMembershipNotice();
      if (notice) Alert.alert('스터디룸 안내', notice);
      // ★서버에 방 멤버십이 있으면 로컬 플래그도 켠다 (자가 치유)★
      // studyRoomEnabled는 여태 create/join/joinLounge에서만 켜졌다. 그런데 익명 uid는
      // iOS 키체인으로 재설치에도 살아남으므로(durableAuthStorage) **앱을 다시 깔면
      // 방 멤버십은 서버에 남고 로컬 설정만 초기화**되어 '방에 있는데 플래그는 false'가 된다.
      // 이 상태에선 방 화면은 자기 구독으로 멀쩡히 돌지만 useAppState의 스터디룸 작업이
      // 전부 꺼진다 — presence 동기화(타이머 종료가 남에게 안 보임)·하트비트·
      // 받은 응원 토스트·'우리 방 N명' pill. (2026-08-02 iOS 제보 2건의 공통 뿌리)
      if (rid && !app.settings.studyRoomEnabled) app.updateSettings({ studyRoomEnabled: true });
    })();
    return () => { alive = false; };
  }, [visible]);

  // 방 실시간 구독
  useEffect(() => {
    if (!visible || step !== 'room' || !roomId) return;
    setSelectedFloor(null);
    let swept = false;
    const unsub = subscribeRoom(roomId, data => {
      setRoomData({ roomId, ...data });
      // 이번 입장에서 명단과 상태를 모두 받은 뒤 한 번만 정리한다.
      if (!swept && data.room?.members && data.status !== undefined) {
        swept = true;
        sweepGhostMembers(roomId, findGhostMembers(data.room.members, data.status));
      }
    });
    // 입장 직후 내 presence 1회 반영 (이후엔 useAppState effect가 상태 변화 시 처리)
    const active = app.timers.find(t => t.type !== 'lap' && t.status === 'running') || null;
    syncPresence(buildPresence(active, {
      todaySec: todayStudySec(app.sessions, getToday()), today: getToday(),
      focusMode: app.focusMode, ultraFocusLevel: app.settings.ultraFocusLevel || 'normal', subjects: app.subjects,
    }), active);
    return unsub;
  }, [visible, step, roomId]);

  // 1초 로컬 틱에서 온기·스테일·공부 구간 만료도 함께 갱신한다.
  const members = useMemo(() => {
    if (!visible || step !== 'room') return [];
    const now = Date.now();
    const today = getToday();
    if (!fakeSince) return roomMemberViews(roomData, blockedUids, today, now);
    // 미리보기 가짜 회원은 이 계산의 입력에만 — roomData 상태·서버·다른 화면에는 안 닿는다
    const data = withPreviewFakes(roomData, { code: roomId, since: fakeSince, now, today });
    return roomMemberViews(data, withFakeHidden(blockedUids, data), today, now);
  }, [roomData, visible, step, blockedUids, tick, fakeSince, roomId]);
  const toggleFake = () => {
    if (roomId !== MAIN_LOUNGE_CODE) { app.showToastCustom('가짜 회원은 열공 라운지에서만 (미리보기)', 'toru'); return; }
    app.showToastCustom(fakeSince ? '가짜 회원을 치웠어요 (미리보기)' : '가짜 회원 약 95명을 채웠어요 (미리보기)', 'toru');
    setFakeSince(fakeSince ? null : Date.now());
  };
  const fakeNotice = () => app.showToastCustom('미리보기 가짜 회원입니다', 'toru');
  const myUid = getMyUid();
  const floorPlan = useMemo(() => roomFloorPlan(roomId, members, myUid, selectedFloor),
    [roomId, members, myUid, selectedFloor]);
  useEffect(() => {
    if (floorPlan.floors.length === 1 || selectedFloor !== floorPlan.floor) setSelectedFloor(null);
  }, [selectedFloor, floorPlan.floor, floorPlan.floors.length]);

  // ── 액션 ──
  const handleStart = async () => {
    const v = validateNickname(nickname);
    if (!v.ok) { Alert.alert('닉네임 확인', v.reason); return; }
    setBusy(true);
    const ok = await saveProfile({ nickname: v.value, character });
    setBusy(false);
    if (!ok) { Alert.alert('연결 실패', '네트워크를 확인하고 다시 시도해 주세요.'); return; }
    setProfile({ nickname: v.value, character });
    setStep('lobby');
  };

  const handleCreate = async () => {
    setBusy(true);
    const r = await createRoom(roomName, profile, roomTheme);
    setBusy(false);
    if (!r.ok) { Alert.alert('방 만들기 실패', r.reason); return; }
    app.updateSettings({ studyRoomEnabled: true });
    setRoomId(r.roomId);
    setStep('room');
  };

  const joinByCode = async (code) => {
    setBusy(true);
    const r = await joinRoom(code, profile);
    setBusy(false);
    if (!r.ok) { Alert.alert('참여 실패', r.reason); return; }
    app.updateSettings({ studyRoomEnabled: true });
    setRoomId(r.roomId);
    setStep('room');
  };
  const handleJoin = () => joinByCode(normalizeRoomCode(codeInput));

  // 스터디룸 초대 딥링크(yeolgong://join?code=) → 명시적 초대이므로 클립보드보다 우선.
  // 프로필 준비 + 로비/방 상태에서 입장 제안, 코드는 즉시 클리어(재프롬프트 방지)
  useEffect(() => {
    const code = app.pendingStudyRoomCode;
    if (!visible || !code || !profile || (step !== 'lobby' && step !== 'room')) return;
    app.setPendingStudyRoomCode?.(null);
    setCodeInput(code);
    Alert.alert('스터디룸 초대', `초대받은 방(${code})에 입장할까요?`, [
      { text: '나중에' },
      { text: '입장', onPress: () => joinByCode(code) },
    ]);
  }, [visible, step, profile, app.pendingStudyRoomCode]);

  // 클립보드 초대 코드 감지 — 로비 진입 시 1회, 복사해둔 코드가 있으면 바로 입장 제안
  // (초대 여정을 '코드 복사 → 앱 열기 → 확인 탭'으로 단축. 줌/디스코드 패턴)
  const clipPromptedRef = useRef(null);
  useEffect(() => {
    if (!visible || step !== 'lobby' || !Clipboard || !profile) return;
    if (app.pendingStudyRoomCode) return; // 딥링크 초대가 처리 중이면 클립보드 감지는 양보
    let alive = true;
    (async () => {
      try {
        const raw = await Clipboard.getStringAsync();
        const code = extractRoomCode(raw);
        if (!alive || !code || clipPromptedRef.current === code) return;
        clipPromptedRef.current = code; // 같은 코드로 반복 제안 방지 (거절 존중)
        setCodeInput(code);
        Alert.alert('초대 코드 발견', `복사한 코드 ${code}로 스터디룸에 입장할까요?`, [
          { text: '나중에' },
          { text: '입장', onPress: () => joinByCode(code) },
        ]);
      } catch {}
    })();
    return () => { alive = false; };
  }, [visible, step, profile, app.pendingStudyRoomCode]);

  const handleJoinLounge = async () => {
    setBusy(true);
    const r = await joinLounge(profile);
    setBusy(false);
    if (!r.ok) { Alert.alert('입장 실패', r.reason); return; }
    app.updateSettings({ studyRoomEnabled: true });
    setRoomId(r.roomId);
    setStep('room');
  };

  // ★ 아이폰: 초대 공유창이 떠 있는 동안에는 이 화면을 닫지 않는다 (2026-12-23, 에버보드에서 겪은 멈춤)
  //   iOS 26부터는 공유창 바깥을 누른 손길이 뒤의 우리 화면에도 들어온다. 그 손길이 왼쪽 위 「닫기」에 닿으면
  //   공유창만 사라지고 이 전체 화면 창은 빈 채로 남아 앱이 통째로 안 눌린다 — 공유창이 붙어 있는 창은 닫히지 않는다.
  //   앱을 골랐다 취소하면 끝났다는 답이 안 오므로, 막힌 손길이 있으면 잠시 뒤 스스로 푼다(닫기가 영영 막히지 않게)
  const shareUp = useRef(false);
  const shareTimer = useRef(null);
  const shareGoneSoon = () => {
    if (shareTimer.current) return; // 연달아 눌러도 미루지 않는다 — 처음 막힌 때부터 센다
    shareTimer.current = setTimeout(() => { shareTimer.current = null; shareUp.current = false; }, 800);
  };
  const closeUnlessSharing = () => {
    if (shareUp.current) { shareGoneSoon(); return; }
    onClose();
  };

  const handleShareCode = () => {
    const name = roomData.room?.name || '스터디룸';
    clearTimeout(shareTimer.current);
    shareTimer.current = null;
    shareUp.current = Platform.OS === 'ios';
    Share.share({
      message: `[열공메이트] "${name}" 스터디룸에 초대해요!\n아래 링크를 누르면 바로 입장할 수 있어요.\n${LANDING_URL}?code=${roomId}\n\n(방 코드: ${roomId})`,
    }).catch(() => {}).finally(shareGoneSoon);
  };

  const handleLeave = () => {
    Alert.alert('방 나가기', '이 방에서 나갈까요? 코드가 있으면 다시 들어올 수 있어요.', [
      { text: '취소', style: 'cancel' },
      { text: '나가기', style: 'destructive', onPress: async () => {
        await leaveRoom();
        setRoomId(null);
        setRoomData(null);
        setStep('lobby');
      } },
    ]);
  };

  const handleDisable = () => {
    Alert.alert('스터디룸 끄기', '방에서 나가고 서버의 내 정보(닉네임·공부 상태)를 삭제해요. 공부 기록은 폰에 그대로 남아요.', [
      { text: '취소', style: 'cancel' },
      { text: '끄고 삭제', style: 'destructive', onPress: async () => {
        setBusy(true);
        const r = await deleteMyData();
        setBusy(false);
        // 못 지웠으면 켠 채로 둔다 — 끄고 닫으면 서버에 이름이 남은 줄 모른다
        if (!r.ok) {
          Alert.alert('아직 지우지 못했어요', '서버에 연결하지 못해 내 정보가 그대로 남아 있어요. 인터넷에 연결한 뒤 다시 눌러 주세요.');
          return;
        }
        app.updateSettings({ studyRoomEnabled: false });
        setProfile(null); setRoomId(null); setRoomData(null);
        onClose();
        app.showToastCustom('스터디룸을 끄고 서버의 내 정보를 지웠어요', 'toru');
      } },
    ]);
  };

  // ── 렌더 ──
  const renderIntro = () => (
    <View>
      <View style={[S.card, { backgroundColor: T.card, borderColor: T.border }]}>
        <Text style={[S.cardTitle, { color: T.text }]}>열공라운지에서 같이 공부해요</Text>
        <Text style={[S.desc, { color: T.sub }]}>
          혼자 와도 공개 라운지에 앉을 수 있어요. 친구와는 방 코드로 만나요.{'\n'}
          공유되는 건 닉네임, 캐릭터, 지금 공부 상태(과목·타이머 이름, 공부 모드, 시작·끝 시각), 오늘 공부시간이에요.{'\n'}
          지난 기록·통계·플래너·할 일·메모는 공유되지 않아요.
        </Text>
      </View>
      <View style={[S.card, { backgroundColor: T.card, borderColor: T.border }]}>
        <Text style={[S.label, { color: T.sub }]}>친구에게 보일 캐릭터 (탭해서 변경)</Text>
        <View style={{ alignItems: 'center', marginVertical: 10 }}>
          <CharacterAvatar characterId={character} size={72} tappable onCharChange={setCharacter} />
        </View>
        <Text style={[S.label, { color: T.sub }]}>닉네임 (2~12자)</Text>
        <TextInput
          style={[S.input, { color: T.text, borderColor: T.border, backgroundColor: T.surface2 }]}
          value={nickname} onChangeText={setNickname} maxLength={12}
          placeholder="예: 수학왕지민" placeholderTextColor={T.sub} />
        <TouchableOpacity style={[S.primaryBtn, { backgroundColor: T.accent }]} onPress={handleStart} disabled={busy}>
          {busy ? <ActivityIndicator color="white" /> : <Text style={S.primaryBtnText}>시작하기</Text>}
        </TouchableOpacity>
        <Text style={[S.fineprint, { color: T.sub }]}>
          가입 절차 없이 익명으로 시작돼요. 앱을 삭제하면 스터디룸 정보는 복구할 수 없어요.
        </Text>
      </View>
    </View>
  );

  const renderLobby = () => (
    <View>
      <TouchableOpacity style={[S.card, { backgroundColor: T.card, borderColor: T.accent + '55' }]} onPress={handleJoinLounge} disabled={busy} activeOpacity={0.8}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={[S.iconBtn, { backgroundColor: T.accent + '18' }]}>
            <Ionicons name="people" size={18} color={T.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[S.cardTitle, { color: T.text }]}>공개 라운지 입장</Text>
            <Text style={{ fontSize: 12, color: T.sub, marginTop: 2 }}>전국의 열공메이트 유저들과 같이 공부해요</Text>
          </View>
          {busy ? <ActivityIndicator color={T.accent} /> : <Ionicons name="chevron-forward" size={18} color={T.sub} />}
        </View>
      </TouchableOpacity>
      <View style={[S.card, { backgroundColor: T.card, borderColor: T.border }]}>
        <Text style={[S.cardTitle, { color: T.text }]}>새 방 만들기</Text>
        <TextInput
          style={[S.input, { color: T.text, borderColor: T.border, backgroundColor: T.surface2 }]}
          value={roomName} onChangeText={setRoomName} maxLength={16}
          placeholder="방 이름 (예: 3반 스터디)" placeholderTextColor={T.sub} />
        <Text style={[S.label, { color: T.sub }]}>방 분위기</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
          {Object.entries(ROOM_THEMES).map(([key, th]) => (
            <TouchableOpacity key={key}
              style={[S.themeChip, {
                borderColor: roomTheme === key ? T.accent : T.border,
                backgroundColor: roomTheme === key ? T.accent + '14' : T.surface2,
              }]}
              onPress={() => setRoomTheme(key)} activeOpacity={0.7}>
              <Ionicons name={th.icon} size={15} color={roomTheme === key ? T.accent : T.sub} />
              <Text style={{ fontSize: 12, fontWeight: '800', color: roomTheme === key ? T.accent : T.sub }}>{th.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity style={[S.primaryBtn, { backgroundColor: T.accent }]} onPress={handleCreate} disabled={busy}>
          {busy ? <ActivityIndicator color="white" /> : <Text style={S.primaryBtnText}>방 만들기</Text>}
        </TouchableOpacity>
      </View>
      <View style={[S.card, { backgroundColor: T.card, borderColor: T.border }]}>
        <Text style={[S.cardTitle, { color: T.text }]}>코드로 참여</Text>
        <TextInput
          style={[S.input, { color: T.text, borderColor: T.border, backgroundColor: T.surface2, letterSpacing: 4, textAlign: 'center', fontWeight: '800' }]}
          value={codeInput} onChangeText={setCodeInput} maxLength={6} autoCapitalize="characters"
          placeholder="ABC123" placeholderTextColor={T.sub}
          onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 250)} />
        <TouchableOpacity style={[S.primaryBtn, { backgroundColor: T.accent }]} onPress={handleJoin} disabled={busy}>
          {busy ? <ActivityIndicator color="white" /> : <Text style={S.primaryBtnText}>참여하기</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );

  // 빈 좌석 탭 → 그 자리로 이동 (내 멤버 레코드에 seat 저장 — 서버 반영은 구독이 자동 갱신)
  const handleSit = async (seatNo) => {
    // 가짜 회원을 켠 동안의 빈자리는 실제와 다르다 — 내 진짜 자리를 서버에 옮기지 않는다
    if (fakeSince) { app.showToastCustom('미리보기 가짜 회원을 켠 동안은 자리를 옮기지 않아요', 'toru'); return; }
    Vibration.vibrate([0, 20]);
    await setMySeat(roomId, seatNo);
  };

  // ── 숨기기/신고 (H 최소 안전) ──
  const { hide: hideMember, clear: unblockAll, unhide: unhideMember } = app.blockedRoomMembers;
  const reportAndHide = async (m) => {
    hideMember(m.uid);
    const ok = await reportMember(roomId, m.uid, m.displayName, profile?.nickname);
    Alert.alert(ok ? '운영자에게 알렸어요' : '숨김 완료',
      ok ? '알려 주셔서 고마워요. 이 사용자는 이제 내 화면에서 숨겨져요.'
         : '해당 사용자를 숨겼어요. (운영자에게 알리지는 못했지만 숨김은 적용됐어요)');
  };
  // ── 응원 보내기 (D) ──
  // 공개 라운지 포함 모든 방에서 가능 (2026-07-25 사용자 결정) — 익명이라 아는 사이 밖으로
  // 나가는 게 오히려 이 기능의 본령이고, 자유 입력이 없어 UGC 위험도 없다(닉네임은 이미 방에서
  // 보이는 정보). 다같이 집중(B)의 라운지 미노출과는 별개 판단
  const handleCheer = async (m) => {
    Vibration.vibrate([0, 15]);
    const ok = await sendCheer(roomId, m.uid);
    if (!ok) { Alert.alert('응원 실패', '잠시 후 다시 시도해 주세요.'); return; }
    // 받는 사람에겐 익명으로 전해진다는 걸 보내는 쪽에도 알려 부담을 낮춘다
    app.showToastCustom(`${m.displayName}님에게 익명으로 응원을 보냈어요!`, profile?.character || 'toru');
  };

  // 숨기기/신고 (안전 조치) — 취소 포함 3개
  const safetyMenu = (m) => {
    Alert.alert(m.displayName, '이 사용자를 어떻게 할까요?', [
      { text: '숨기기', onPress: () => hideMember(m.uid) },
      { text: '숨기고 운영자에게 알리기', onPress: () => reportAndHide(m) },
      { text: '취소', style: 'cancel' },
    ]);
  };

  // 다른 사람 좌석 탭 → 응원/안전 조치 (내 자리는 제외).
  // ※안드로이드 Alert는 버튼이 최대 3개 — 4개를 넘기면 RN이 뒤를 잘라 '취소'가 사라지고
  //   기본 non-cancelable이라 숨기기/신고 말고는 빠져나갈 수 없게 된다. 그래서 2단계로 나눔
  const seatMenu = (m) => {
    if (isFakeUid(m.uid)) { fakeNotice(); return; }
    Alert.alert(m.displayName, '무엇을 할까요?', [
      // '익명으로'를 문구에 명시 — 누가 보냈는지 안 남는다는 걸 눌러보기 전에 알아야 부담이 없다
      { text: '익명으로 응원 보내기', onPress: () => handleCheer(m) },
      { text: '숨기기', onPress: () => safetyMenu(m) },
      { text: '취소', style: 'cancel' },
    ]);
  };

  // ── 프로필 수정 ──
  const openEditProfile = () => {
    setEditNick(profile?.nickname || '');
    setEditChar(profile?.character || 'toru');
    setEditing(true);
  };
  const handleSaveProfile = async () => {
    const v = validateNickname(editNick);
    if (!v.ok) { Alert.alert('닉네임 확인', v.reason); return; }
    setBusy(true);
    const ok = await updateProfile({ nickname: v.value, character: editChar });
    setBusy(false);
    if (!ok) { Alert.alert('저장 실패', '네트워크를 확인하고 다시 시도해 주세요.'); return; }
    setProfile(p => ({ ...(p || {}), nickname: v.value, character: editChar }));
    setEditing(false);
    app.showToastCustom('프로필을 수정했어요', editChar);
  };
  // 헤더 설정 버튼 — 프로필 수정 / 스터디룸 끄기
  const openSettingsMenu = () => {
    Alert.alert('스터디룸 설정', '', [
      { text: '프로필 수정', onPress: openEditProfile },
      { text: '스터디룸 끄기', style: 'destructive', onPress: handleDisable },
      { text: '취소', style: 'cancel' },
    ]);
  };

  // ── 다같이 집중 (B) ──
  const handleStartFocus = async (min) => {
    setBusy(true);
    const r = await startFocusSession(roomId, min, profile);
    setBusy(false);
    if (!r.ok) { Alert.alert('시작 실패', r.reason); return; }
  };
  const handleStartCustom = () => {
    const n = parseInt(customMin, 10);
    if (!n || n < 1 || n > FOCUS_SESSION_MAX_MIN) { Alert.alert('시간 확인', `1~${FOCUS_SESSION_MAX_MIN}분 사이로 입력해 주세요`); return; }
    setCustomMin('');
    handleStartFocus(n);
  };
  // '나도 시작' — 남은 시간만큼 내 카운트다운 켜기 (addTimer가 단일 타이머 가드·모드 선택 처리).
  // 모달을 닫아 집중 화면의 모드 선택/타이머가 보이게 한다.
  const handleJoinFocus = (remainingSec) => {
    const sec = Math.max(60, Math.round(remainingSec));
    onClose();
    setTimeout(() => app.addTimer({ type: 'countdown', label: '다같이 집중', totalSec: sec }), 320);
  };
  // 만료 세션 정리 — 세션 하나당 1회 (완주창 이후 노드 제거, 다음 세션 덮어쓰기도 함)
  const clearedFsRef = useRef(null);
  useEffect(() => {
    if (step !== 'room' || !roomId) return;
    const fs = roomData.room?.focusSession;
    if (!fs?.startedAt) return;
    const v = focusSessionView(fs, Date.now());
    if (v.expired && clearedFsRef.current !== fs.startedAt) {
      clearedFsRef.current = fs.startedAt;
      clearFocusSession(roomId);
    }
  }, [roomData, step, roomId]);

  const renderRoom = () => {
    const now = Date.now();
    // 다같이 집중 세션 상태 (배너/시작 카드 분기). 공개 라운지는 모르는 사람끼리라 미노출 — 그룹(코드) 방 전용
    const showFocusSession = !isLoungeCode(roomId);
    const fsv = focusSessionView(roomData.room?.focusSession, now);
    const iAmStudying = app.timers.some(t => t.type !== 'lap' && (t.status === 'running' || t.status === 'paused'));
    // 공부 모드 3단계 — 일반 녹색 / 집중 황금빛 주황 / 울트라 진홍. 라이트·다크별 색은 테마에서 받는다
    const MODE_COLOR = T.loungeModeColors;
    const MODE_LABEL = { book: '일반', fire: '집중', ultra: '울트라' };
    const { bySeat, floors, floor, displayCapacity } = floorPlan;
    const seated = members.length;
    const theme = themeOf(roomData.room?.theme);
    // 칸막이(독서실): 좌/우/위 3면 두꺼운 테두리로 부스 느낌
    const partitionStyle = {
      ...seatBorderWidths(1, theme.partition),
      ...(theme.partition && { borderTopLeftRadius: 4, borderTopRightRadius: 4 }),
    };

    const renderSeat = (no, ci) => {
      if (no === 0) return <View key={`aisle-${ci}`} style={{ flex: theme.aisleFlex || 0.5 }} />;
      const m = bySeat[no];
      const seatKey = roomSeatViewKey(no, m);
      const mine = m && m.uid === myUid;
      if (!m) {
        return (
          <TouchableOpacity key={seatKey}
            style={[S.seat, !theme.partition && S.seatEmptyTile, partitionStyle, { borderColor: T.border, opacity: theme.partition ? 0.55 : 1 }]}
            onPress={() => handleSit(no)} activeOpacity={0.6}>
            <DeskTop color={T.border} opacity={0.45} />
            <Text style={{ fontSize: 7, color: T.sub, opacity: 0.7, marginTop: 2 }}>빈자리</Text>
          </TouchableOpacity>
        );
      }
      // 숨긴 사용자 — 좌석은 점유 유지(배치 일관성), 정체만 익명화. 탭 → 다시 보기
      if (m.hidden) {
        return (
          <TouchableOpacity key={seatKey}
            style={[S.seat, partitionStyle, { borderColor: T.border, backgroundColor: T.surface2, opacity: 0.45 }]}
            onPress={() => isFakeUid(m.uid) ? fakeNotice() : Alert.alert('숨긴 사용자', '이 사용자를 다시 보이게 할까요?', [
              { text: '다시 보기', onPress: () => unhideMember(m.uid) },
              { text: '취소', style: 'cancel' },
            ])} activeOpacity={0.7}>
            <Ionicons name="eye-off-outline" size={16} color={T.sub} />
            <DeskTop color={T.border} opacity={0.6} />
            <Text style={[S.seatName, { color: T.sub }]} numberOfLines={1}>숨긴 사용자</Text>
          </TouchableOpacity>
        );
      }
      const { frame, desk, modeColor } = seatAppearance(m, T, theme, mine, theme.partition);
      const warm = m.studying ? 0 : (m.warm || 0); // 방금 전까지 공부한 자리 — 0~1, 30분에 걸쳐 옅어짐
      const stack = todayStack(m.todaySec);
      // 다른 사람 좌석은 탭 → 숨기기/신고 메뉴, 내 자리는 비탭
      const SeatCont = mine ? View : TouchableOpacity;
      return (
        <SeatCont key={seatKey}
          onPress={mine ? undefined : () => seatMenu(m)}
          onLongPress={mine ? undefined : () => seatMenu(m)}
          activeOpacity={0.7}
          style={[
            S.seat,
            partitionStyle,
            frame,
          ]}>
          {m.studying && (
            <Text style={[S.seatMode, { color: modeColor }]} numberOfLines={1}>{MODE_LABEL[m.mode] || '일반'}</Text>
          )}
          {/* 화면끔(📖) 몰입 중 — 화면을 끄고 공부하느라 백그라운드지만 자리비움 아님.
              책 뱃지로 '조용히 공부 중'을 긍정 표시 (자는 느낌의 달 대신). 책 색(갈색)으로 책답게 */}
          {m.screenOff && (
            <View style={[S.seatMoon, { backgroundColor: '#F3E9DA', borderColor: '#C79A6B' }]}>
              <Ionicons name="book" size={8} color="#8B5E34" />
            </View>
          )}
          {/* 최근 5분 내 받은 응원 — 엄지척 뱃지(2명 이상이면 수). 내 자리는 mineDot과 겹치지 않게 아래로 */}
          {m.cheer?.count > 0 && (
            <View style={[S.seatCheer, mine ? S.seatCheerMine : null, { backgroundColor: T.accent }]}>
              <Ionicons name="thumbs-up" size={8} color="white" />
              {m.cheer.count > 1 && <Text style={S.seatCheerCount}>{m.cheer.count}</Text>}
            </View>
          )}
          <StudySeatDesk character={m.character} {...desk} />
          <Text style={[S.seatName, { color: T.text }]} numberOfLines={1}>{m.displayName}</Text>
          {m.studying ? (
            <Text style={[S.seatInfo, { color: modeColor }]} numberOfLines={1}>
              {(m.subjectLabel || '공부')} {formatShort(Math.max(0, (now - m.startedAt) / 1000))}
            </Text>
          ) : warm > 0 ? (
            <Text style={[S.seatInfo, { color: T.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>방금 전</Text>
          ) : stack > 0 ? (
            <View style={S.seatStack}><BookStack level={stack} /></View>
          ) : (
            <Text style={[S.seatInfo, { color: T.sub }]} numberOfLines={1}>휴식</Text>
          )}
          {mine && <View style={[S.seatMineDot, { backgroundColor: T.accent }]} />}
        </SeatCont>
      );
    };

    return (
      <View>
        <View style={[S.card, { backgroundColor: T.card, borderColor: T.border }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={[S.cardTitle, { color: T.text }]} numberOfLines={1}>{roomData.room?.name || '스터디룸'}</Text>
              <Text style={{ fontSize: 13, color: T.sub, marginTop: 2 }}>코드 {roomId} · {seated}/{displayCapacity}석 이용 중</Text>
            </View>
            <TouchableOpacity style={[S.iconBtn, { backgroundColor: T.accent + '18' }]} onPress={handleShareCode}>
              <Ionicons name="share-outline" size={18} color={T.accent} />
            </TouchableOpacity>
          </View>
        </View>

        {/* 다같이 집중 세션 (B) — 활성 배너 또는 시작 카드. 공개 라운지에선 미노출 */}
        {showFocusSession && (fsv.active ? (
          <View style={[S.focusBanner, { backgroundColor: T.accent + '14', borderColor: T.accent + '55' }]}>
            {fsv.finished ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="checkmark-circle" size={22} color={T.accent} />
                <Text style={[S.focusBannerTitle, { color: T.accent }]}>다같이 {fsv.durationMin}분 집중 완주했어요!</Text>
              </View>
            ) : (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 }}>
                    <Ionicons name="flame" size={18} color={T.accent} />
                    <Text style={[S.focusBannerTitle, { color: T.text }]} numberOfLines={1}>
                      다같이 집중 {fsv.durationMin}분{fsv.byNick ? ` · ${fsv.byNick}님 시작` : ''}
                    </Text>
                  </View>
                  <Text style={[S.focusClock, { color: T.accent }]}>{fmtClock(fsv.remainingSec)}</Text>
                </View>
                {!iAmStudying && (
                  <TouchableOpacity style={[S.focusJoinBtn, { backgroundColor: T.accent }]} onPress={() => handleJoinFocus(fsv.remainingSec)} activeOpacity={0.85}>
                    <Ionicons name="play" size={14} color="white" />
                    <Text style={S.focusJoinText}>나도 지금 시작</Text>
                  </TouchableOpacity>
                )}
              </>
            )}
          </View>
        ) : (
          <View style={[S.focusStartCard, { backgroundColor: T.card, borderColor: T.border }]}>
            <Text style={[S.cardTitle, { color: T.text }]}>다같이 집중</Text>
            <Text style={{ fontSize: 11.5, color: T.sub, marginTop: 2 }}>같은 카운트다운으로 함께 몰입해요</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              {FOCUS_SESSION_OPTIONS.map(min => (
                <TouchableOpacity key={min} style={[S.focusMinBtn, { borderColor: T.accent, backgroundColor: T.accent + '10' }]}
                  onPress={() => handleStartFocus(min)} disabled={busy} activeOpacity={0.7}>
                  <Text style={{ fontSize: 14, fontWeight: '900', color: T.accent }}>{min}분</Text>
                </TouchableOpacity>
              ))}
              {/* 직접 입력 (1~180분) */}
              <View style={[S.focusCustomWrap, { borderColor: T.border, backgroundColor: T.surface2 }]}>
                <TextInput
                  style={[S.focusCustomInput, { color: T.text }]}
                  value={customMin} onChangeText={t => setCustomMin(typedNumber(t, 3))}
                  keyboardType="number-pad" placeholder="직접" placeholderTextColor={T.sub} maxLength={3} />
                <Text style={{ fontSize: 12, fontWeight: '700', color: T.sub }}>분</Text>
              </View>
              <TouchableOpacity style={[S.focusStartBtn, { backgroundColor: customMin ? T.accent : T.border }]}
                onPress={handleStartCustom} disabled={busy || !customMin} activeOpacity={0.8}>
                <Ionicons name="play" size={15} color="white" />
              </TouchableOpacity>
            </View>
          </View>
        ))}

        {/* 좌석 도면 — 테마별 배치(카페/독서실/교실), 빈자리 탭으로 이동 */}
        <View style={[S.floorCard, { backgroundColor: T.card, borderColor: T.border }]}>
          {floors.length > 1 && (
            <View style={S.floorTabs}>
              {floors.map(({ number, studying }) => (
                <TouchableOpacity key={number} accessibilityRole="tab" accessibilityState={{ selected: number === floor }}
                  accessibilityLabel={`${number}층, 지금 공부 중 ${studying}명`}
                  onPress={() => setSelectedFloor(number)}
                  style={[S.floorTab, { backgroundColor: number === floor ? T.accent + '18' : T.surface2,
                    borderColor: number === floor ? T.accent : T.border }]}>
                  <Text style={{ color: number === floor ? T.accent : T.text, fontWeight: '800' }}>{number}층</Text>
                  <Text style={{ fontSize: 11, color: T.sub, textAlign: 'center' }}>공부 중 {studying}명</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
          {theme.board && (
            <View style={S.chalkboard}>
              <Text style={{ fontSize: 10, fontWeight: '800', color: '#E8F0E8', letterSpacing: 4 }}>칠판</Text>
            </View>
          )}
          {zonesForFloor(theme, floor).map((zone, zi) => (
            <View key={zi} style={{ marginBottom: 10 }}>
              {!!zone.label && <Text style={[S.zoneLabel, { color: T.sub }]}>{zone.label}</Text>}
              {zone.rows.map((row, ri) => (
                <View key={ri} style={S.seatRow}>
                  {row.map((no, ci) => renderSeat(no, ci))}
                </View>
              ))}
            </View>
          ))}
          {/* 범례 — 온기와 책 더미가 무엇을 말하는지. 불빛은 '언제(방금)', 책은 '얼마나(오늘)'다 */}
          <View style={S.legendRow}>
            <View style={[S.legendSwatch, S.warmOutline, { backgroundColor: MODE_COLOR[WARM_LEGEND_MODE] + alphaHex(WARM_FILL_ALPHA), borderColor: MODE_COLOR[WARM_LEGEND_MODE] + alphaHex(WARM_BORDER_ALPHA) }]} />
            <Text style={[S.legendText, { color: T.sub }]}>옅은 점선과 공부하던 색이 남은 자리 = 방금 전</Text>
            <View style={{ width: 10 }} />
            <BookStack level={2} />
            <Text style={[S.legendText, { color: T.sub }]}>오늘 공부한 양</Text>
          </View>
          <Text style={{ fontSize: 10, color: T.sub, opacity: 0.7, textAlign: 'center' }}>
            빈 책상을 누르면 그 자리로 옮겨요 · 다른 사람 자리를 누르면 익명 응원
          </Text>
        </View>

        {/* 오늘 이 방 — 순위표가 아니라 '오늘 함께한 사람들' 명단 (2026-11-11).
            전엔 시상대 + 1·2·3 순번 + 공부시간 내림차순이라 '부담 없이 함께'와 어긋났다.
            공부 중 → 방금 전까지 → 나머지, 각 묶음 안은 자리 번호 순. 시간은 책 더미로만(나 포함) */}
        <View style={[S.card, { backgroundColor: T.card, borderColor: T.border, padding: 0, overflow: 'hidden' }]}>
          <TouchableOpacity style={S.rosterHead} onPress={() => setShowRoster(v => !v)} activeOpacity={0.7}>
            <Ionicons name="people-outline" size={16} color={T.accent} />
            <Text style={[S.cardTitle, { color: T.text, flex: 1, fontSize: 15 }]}>오늘 이 방</Text>
            <Ionicons name={showRoster ? 'chevron-up' : 'chevron-down'} size={16} color={T.sub} />
          </TouchableOpacity>
          {showRoster && (
              <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
                {roomRoster(members, bySeat).map((m, i) => {
                  const rowWarm = !m.studying && (m.warm || 0) > 0;
                  return (
                    <View key={m.uid} style={[S.rosterRow, { borderTopWidth: i > 0 ? 1 : 0, borderTopColor: T.border }]}>
                      {m.hidden ? (
                        <Ionicons name="eye-off-outline" size={18} color={T.sub} style={{ marginHorizontal: 3 }} />
                      ) : (
                        <CharacterAvatar characterId={m.character} size={22} />
                      )}
                      <Text style={[S.rosterName, { color: m.hidden ? T.sub : T.text }]} numberOfLines={1}>
                        {m.hidden ? '숨긴 사용자' : m.displayName}
                      </Text>
                      {!m.hidden && m.studying && (
                        <>
                          <View style={[S.rosterDot, { backgroundColor: MODE_COLOR[m.mode] || T.accent }]} />
                          <Text style={[S.rosterState, { color: MODE_COLOR[m.mode] || T.accent }]}>공부 중</Text>
                        </>
                      )}
                      {!m.hidden && rowWarm && (
                        <>
                          <View style={[S.rosterDot, { backgroundColor: (MODE_COLOR[m.warmMode] || MODE_COLOR.book) + alphaHex(0.45) }]} />
                          <Text style={[S.rosterState, { color: T.sub }]}>방금 전까지</Text>
                        </>
                      )}
                      <View style={S.rosterStack}>
                        {!m.hidden && <BookStack level={todayStack(m.todaySec)} width={22} thick={6} />}
                      </View>
                    </View>
                  );
                })}
                <View style={[S.legendRow, { marginTop: 10 }]}>
                  <BookStack level={1} /><Text style={[S.legendText, { color: T.sub }]}>1시간 미만</Text>
                  <View style={{ width: 8 }} />
                  <BookStack level={2} /><Text style={[S.legendText, { color: T.sub }]}>1~3시간</Text>
                  <View style={{ width: 8 }} />
                  <BookStack level={3} /><Text style={[S.legendText, { color: T.sub }]}>3시간 이상</Text>
                </View>
                <Text style={{ fontSize: 10, color: T.sub, opacity: 0.7, marginTop: 6, textAlign: 'center' }}>
                  공부 시간은 서로 대략으로만 보여요 · 내 정확한 기록은 통계에서
                </Text>
              </View>
          )}
        </View>

        {blockedUids.length > 0 && (
          <TouchableOpacity onPress={unblockAll} style={{ alignSelf: 'center', marginTop: 4, padding: 6 }}>
            <Text style={{ fontSize: 12, color: T.sub, textDecorationLine: 'underline' }}>숨긴 사용자 {blockedUids.length}명 · 모두 다시 보기</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity onPress={handleLeave} style={{ alignSelf: 'center', marginTop: 16, padding: 8 }}>
          <Text style={{ fontSize: 13, color: T.sub, textDecorationLine: 'underline' }}>방 나가기</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      {/* 안드 Modal은 창 밀어올리기(adjustPan)가 적용되지 않아 padding 방식으로 통일
          (키보드 이벤트 기반이라 Dialog 창에서도 동작) + 코드 입력 포커스 시 스크롤 보정 */}
      <KeyboardRoom style={{ flex: 1, backgroundColor: T.bg }}>
        <View style={[S.header, { borderBottomColor: T.border }]}>
          <TouchableOpacity onPress={closeUnlessSharing} style={S.iconBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="chevron-down" size={24} color={T.text} />
          </TouchableOpacity>
          <Text style={[S.headerTitle, { color: T.text }]}
            onLongPress={PREVIEW && step === 'room' ? toggleFake : undefined}>스터디룸</Text>
          {profile ? (
            <TouchableOpacity onPress={openSettingsMenu} style={S.iconBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="settings-outline" size={20} color={T.sub} />
            </TouchableOpacity>
          ) : <View style={S.iconBtn} />}
        </View>
        <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 16, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          {step === 'loading' && <ActivityIndicator color={T.accent} style={{ marginTop: 60 }} />}
          {step === 'intro' && renderIntro()}
          {step === 'lobby' && renderLobby()}
          {step === 'room' && renderRoom()}
        </ScrollView>

        {/* 토스트 재렌더 — App.js의 토스트는 루트 뷰에 있어 이 Modal(별도 네이티브 창) 뒤에 가린다.
            zIndex로는 못 뚫으므로 모달 안에도 같은 상태로 하나 더 그린다 (응원/프로필 수정 알림) */}
        <Toast message={app.toast.message} characterId={app.toast.char} visible={app.toast.visible} colors={T} />

        {/* 프로필 수정 — 닉네임/캐릭터. 방에 있으면 멤버 레코드까지 원자 갱신(updateProfile) */}
        <Modal visible={editing} transparent animationType="fade" onRequestClose={() => setEditing(false)}>
          <KeyboardRoom style={{ flex: 1 }}>
          <View style={S.editBackdrop}>
            <View style={[S.editSheet, { backgroundColor: T.card, borderColor: T.border }]}>
              <ScrollView style={{ flexGrow: 0, marginHorizontal: -4 }} contentContainerStyle={{ paddingHorizontal: 4 }} bounces={false} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={[S.cardTitle, { color: T.text }]}>프로필 수정</Text>
              <Text style={[S.label, { color: T.sub }]}>캐릭터 (탭해서 변경)</Text>
              <View style={{ alignItems: 'center', marginVertical: 10 }}>
                <CharacterAvatar characterId={editChar} size={64} tappable onCharChange={setEditChar} />
              </View>
              <Text style={[S.label, { color: T.sub }]}>닉네임 (2~12자)</Text>
              <TextInput
                style={[S.input, { color: T.text, borderColor: T.border, backgroundColor: T.surface2 }]}
                value={editNick} onChangeText={setEditNick} maxLength={12}
                placeholder="닉네임" placeholderTextColor={T.sub} />
              </ScrollView>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                <TouchableOpacity style={[S.editBtn, { backgroundColor: T.surface2 }]} onPress={() => setEditing(false)} disabled={busy}>
                  <Text style={[S.editBtnText, { color: T.sub }]}>취소</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[S.editBtn, { backgroundColor: T.accent }]} onPress={handleSaveProfile} disabled={busy}>
                  {busy ? <ActivityIndicator color="white" /> : <Text style={[S.editBtnText, { color: 'white' }]}>저장</Text>}
                </TouchableOpacity>
              </View>
            </View>
          </View>
          </KeyboardRoom>
        </Modal>
      </KeyboardRoom>
    </Modal>
  );
}

const S = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 12, paddingTop: Platform.OS === 'ios' ? 54 : 16, paddingBottom: 10,
    borderBottomWidth: 1,
  },
  headerTitle: { fontSize: 17, fontWeight: '900' },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, marginBottom: 12 },
  cardTitle: { fontSize: 16, fontWeight: '900' },
  desc: { fontSize: 13, lineHeight: 20, marginTop: 8 },
  label: { fontSize: 12, fontWeight: '700', marginTop: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, marginTop: 6 },
  primaryBtn: { borderRadius: 12, paddingVertical: 13, alignItems: 'center', marginTop: 12 },
  primaryBtnText: { color: 'white', fontSize: 15, fontWeight: '900' },
  fineprint: { fontSize: 11, lineHeight: 16, marginTop: 10, textAlign: 'center' },
  focusBanner: { borderRadius: 16, borderWidth: 1.5, padding: 14, marginBottom: 12 },
  focusBannerTitle: { fontSize: 15, fontWeight: '900', flexShrink: 1 },
  focusClock: { fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'], marginLeft: 8 },
  focusJoinBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 11, paddingVertical: 11, marginTop: 12 },
  focusJoinText: { color: 'white', fontSize: 14, fontWeight: '900' },
  focusStartCard: { borderRadius: 16, borderWidth: 1, padding: 14, marginBottom: 12 },
  focusMinBtn: { borderWidth: 1.5, borderRadius: 11, paddingVertical: 9, paddingHorizontal: 14, alignItems: 'center' },
  focusCustomWrap: { flexDirection: 'row', alignItems: 'center', gap: 3, borderWidth: 1, borderRadius: 11, paddingLeft: 10, paddingRight: 10, paddingVertical: 4 },
  focusCustomInput: { fontSize: 14, fontWeight: '800', minWidth: 34, paddingVertical: 4, textAlign: 'center' },
  focusStartBtn: { width: 40, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  floorCard: { borderRadius: 16, borderWidth: 1, padding: 12, paddingBottom: 8, marginBottom: 12 },
  floorTabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  floorTab: { flexGrow: 1, flexBasis: 68, minHeight: 44, paddingVertical: 5, paddingHorizontal: 3,
    borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  zoneLabel: { fontSize: 10, fontWeight: '800', marginBottom: 5, letterSpacing: 0.5 },
  seatRow: { flexDirection: 'row', gap: 6, marginBottom: 6 },
  seat: {
    flex: 1, height: 90, borderRadius: 10, borderWidth: 1, borderStyle: 'solid', // solid 명시 — 빈자리(dashed)→점유 전환 시 안드 borderStyle 미리셋 버그 방지
    alignItems: 'center', justifyContent: 'center', paddingVertical: 4, paddingHorizontal: 2, overflow: 'hidden',
  },
  seatMode: { fontSize: 7, fontWeight: '900', letterSpacing: 0.3, marginBottom: 1, maxWidth: '96%' },
  seatEmptyTile: { borderStyle: 'dashed', backgroundColor: 'transparent' },
  warmOutline,
  seatName: { fontSize: 8, fontWeight: '800', marginTop: 3, maxWidth: '96%' },
  seatInfo: { fontSize: 7.5, fontWeight: '700', marginTop: 1, maxWidth: '96%' },
  seatMineDot: { position: 'absolute', top: 4, right: 4, width: 7, height: 7, borderRadius: 4 },
  seatCheer: {
    position: 'absolute', top: 3, right: 3, flexDirection: 'row', alignItems: 'center', gap: 1,
    borderRadius: 7, paddingHorizontal: 3, paddingVertical: 1.5,
  },
  seatCheerMine: { top: undefined, right: 3, bottom: 3 }, // 내 자리는 우상단 mineDot과 겹치지 않게
  seatCheerCount: { fontSize: 7, fontWeight: '900', color: 'white' },
  rosterHead: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 14 },
  rosterRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  rosterRank: { fontSize: 11, fontWeight: '800', width: 16, textAlign: 'center' },
  rosterName: { flex: 1, fontSize: 13, fontWeight: '700' },
  rosterDot: { width: 6, height: 6, borderRadius: 3 },
  rosterTime: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  rosterState: { fontSize: 11, fontWeight: '700' },
  rosterStack: { width: 30, alignItems: 'center', justifyContent: 'center' },
  seatStack: { height: 17, justifyContent: 'center', marginTop: 1 },
  legendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, flexWrap: 'wrap', marginBottom: 4 },
  legendSwatch: { width: 12, height: 9, borderRadius: 3, borderWidth: 1 },
  legendText: { fontSize: 10 },
  editBackdrop: { flex: 1, backgroundColor: '#00000088', justifyContent: 'center', padding: 24 },
  editSheet: { borderRadius: 18, borderWidth: 1, padding: 18, flexShrink: 1 },
  editBtn: { flex: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  editBtnText: { fontSize: 14, fontWeight: '900' },
  seatMoon: { position: 'absolute', top: 3, left: 3, width: 13, height: 13, borderRadius: 7, borderWidth: 0.5, alignItems: 'center', justifyContent: 'center' },
  seatMineChip: { borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1.5 },
  themeChip: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    borderWidth: 1.5, borderRadius: 10, paddingVertical: 9,
  },
  chalkboard: {
    backgroundColor: '#3E6B4F', borderRadius: 8, paddingVertical: 6,
    alignItems: 'center', marginBottom: 12, marginHorizontal: 20,
  },
});
