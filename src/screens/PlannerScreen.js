// src/screens/PlannerScreen.js
// 주간/월간 플래너 — 시각적 시간표 그리드

import React, { useState, useRef, useMemo, useCallback, useEffect } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, Switch,
  Modal, TextInput, Alert, StyleSheet, Platform,
  Dimensions, useWindowDimensions, StatusBar } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import KeyboardRoom from '../components/KeyboardRoom';
import { getTheme } from '../constants/colors';
import { FIXED_TYPES } from '../constants/presets';
import { generateId, formatDDay, calcDDay, getToday, toDateStr, formatShort, getWeekStartStr, weekBlockName } from '../utils/format';
import { dayOfWeekIndex, weekOrder, dowAt } from '../utils/week';
import { nextSuneung } from '../utils/suneungDate';
import { I } from '../i18n/runtime';
import { SHEET_GAP, sheetMax } from '../utils/sheetMax';
import { examPresets } from '../i18n/regional';
import { isManualSession, MANUAL_LABEL } from '../utils/manualSession';
import { useApp } from '../hooks/useAppState';
import RunningTimersBar from '../components/RunningTimersBar';
import TimeField from '../components/TimeField';
import ScheduleEditorScreen from './ScheduleEditorScreen';
import { stripLeadingEmoji } from './stats/helpers';
// 순수 배치/시간 로직은 planner/helpers.js로 분리 (테스트 대상)
import {
  DAY_KEYS, START_HOUR, END_HOUR, parseTimeToMin, minToStr,
  TKEY_SEP, makeTKey, tkeyWeek, tkeyPlan, weekStartOf, weekStartOfDateStr,
  isPlanInWeek, skipWeeksOf, weekKeyNow, weekOfPrevDay, isMidnightCrossing, spanMinutes, occupiedIntervalsForDay, intervalsOverlap, findFreeStartMin,
  planOwns, planDoneSec, planTotals,
} from './planner/helpers';

const TEMP_STORAGE_KEY = 'plannerTempAssignments';

const { width: SW } = Dimensions.get('window');
const isTablet = SW >= 600;

// ─── 그리드 상수 (시간 상수는 planner/helpers) ───
const TOTAL_HOURS = END_HOUR - START_HOUR;
const HOUR_H = 60;         // 1시간 = 60px
const GRID_H = TOTAL_HOURS * HOUR_H;
/** 좁은 칸에 적는 「부터 ~ 까지」. 다른 말에서는 그 말의 기호를 빈칸 없이 쓴다 — 유럽에서 물결표는 「약」이라는 뜻이다 */
const until = (end) => `${I.ko ? '~' : I.to.trim()}${end}`;
const TIME_COL_W = 42;
const DAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];
// 그 주의 순서로 늘어놓은 요일 열쇠와, 그 열쇠가 몇 번째 칸인지 (한국어는 일요일부터 — utils/week.js)
const weekKeys = () => weekOrder(DAY_KEYS);
const columnOf = key => weekKeys().indexOf(key);

// ─── 헬퍼 ───
const getTodayKey = () => {
  const d = new Date().getDay(); // 0=일, 1=월, ..., 6=토
  return DAY_KEYS[d]; // 일요일 기준 배열과 getDay() 인덱스 일치
};

const getWeekDates = (weekOffset = 0) => {
  const today = new Date();
  today.setHours(12, 0, 0, 0); // 한낮에서 하루씩 옮긴다 — 지금 시각이 없는 날(서머타임)에 하루를 건너뛰지 않게
  const first = new Date(today);
  first.setDate(today.getDate() - dayOfWeekIndex(today) + weekOffset * 7); // 이번 주의 첫날
  return DAY_KEYS.map((_, i) => {
    const d = new Date(first);
    d.setDate(first.getDate() + i);
    return d;
  });
};

// getWeekStartStr는 utils/format에서 import (로컬 기준)

// 현재 시간 → 그리드 상의 Y 위치 (px)
const getNowY = () => {
  const now = new Date();
  const totalMin = now.getHours() * 60 + now.getMinutes() - START_HOUR * 60;
  return Math.max(0, Math.min(GRID_H, totalMin));
};

// (isMidnightCrossing/occupiedIntervalsForDay/intervalsOverlap/findFreeStartMin은 planner/helpers)

// 블록 top/height 계산
// 자정 넘는 일정은 당일 그리드 끝(24:00)까지만 표시
const blockGeometry = (start, end) => {
  const effectiveEnd = isMidnightCrossing(start, end) ? '24:00' : end;
  const startMin = parseTimeToMin(start) - START_HOUR * 60;
  const endMin   = parseTimeToMin(effectiveEnd) - START_HOUR * 60;
  const top    = Math.max(0, startMin);
  const bottom = Math.min(GRID_H, endMin);
  return { top, height: Math.max(4, bottom - top) };
};

// 자정 넘는 일정의 다음 날 이어지는 블록 계산 (06:00 ~ end)
const carryoverGeometry = (end) => {
  const endMin = parseTimeToMin(end) - START_HOUR * 60;
  if (endMin <= 0) return null; // end가 06:00 이전이면 그리드에 안 보임
  return { top: 0, height: Math.min(endMin, GRID_H) };
};

// ─── 블록 추가/수정 모달 ───
// minStartTime: 이 시간 이전은 시작시간 선택 불가 (오늘의 현재 시간)
// allowScopeChoice: 새 공부계획 추가 시 '이번 주만 / 매주 반복' 선택 표시 (onSave에 scope 포함)
// recurringEdit: 매주 반복 계획 수정 중 → 저장/삭제 시 '이번 주만 / 매주 전체' 범위 선택
// fixedOnly: 고정일정 편집 전용 (타입을 fixed로 고정, 타입 토글 숨김)
function BlockModal({ visible, onClose, onSave, onDelete, initial, subjects, T, minStartTime, planOnly, fixedOnly, allowScopeChoice, recurringEdit, recurring }) {
  const { width: winW } = useWindowDimensions();
  const isTablet = winW >= 600;
  const tabletModalW = Math.min(640, Math.round(winW * 0.8));
  const [type, setType]           = useState(fixedOnly ? 'fixed' : (planOnly ? 'plan' : 'fixed'));
  const [label, setLabel]         = useState('');
  const [start, setStart]         = useState('08:00');
  const [end, setEnd]             = useState('09:00');
  const [color, setColor]         = useState('#95A5A6');
  const [subjectId, setSid]       = useState(null);
  const [targetMin, setTargetMin] = useState(60);
  const [useSchedule, setUseSchedule] = useState(false);
  const [scope, setScope]         = useState('once'); // 'once'(이번 주만) | 'weekly'(매주 반복)
  // 키보드가 뜨면 시간 입력칸이 가려지므로 그 줄을 화면 위로 끌어올린다 (KeyboardAvoidingView와 한 쌍)
  const sheetScrollRef = useRef(null);
  const timeRowY = useRef(0);
  const scrollToTimeRow = useCallback(() => {
    // 키보드가 올라오고 KAV가 높이를 줄인 뒤에 스크롤해야 위치가 맞는다
    setTimeout(() => sheetScrollRef.current?.scrollTo({ y: Math.max(0, timeRowY.current - 8), animated: true }), 250);
  }, []);
  // id가 있어야 진짜 수정 — 그리드 탭으로 시간만 프리필된 새 블록은 '추가'
  const isEdit = !!(initial && initial.id);

  useEffect(() => {
    if (visible) {
      if (initial) {
        setType(fixedOnly ? 'fixed' : (planOnly ? 'plan' : (initial.blockType || 'fixed')));
        setLabel(initial.label || '');
        setStart(initial.start || '08:00');
        setEnd(initial.end || '09:00');
        setColor(initial.color || '#95A5A6');
        setSid(initial.subjectId || null);
        setTargetMin(initial.targetMin || 60);
        setUseSchedule(!!initial.start);
      } else {
        setType(fixedOnly ? 'fixed' : (planOnly ? 'plan' : 'fixed'));
        setLabel('');
        setStart('08:00');
        setEnd('09:00');
        setColor('#95A5A6');
        setSid(null);
        setTargetMin(60);
        setUseSchedule(false);
      }
      setScope('once');
    }
  }, [visible, initial]);

  const COLORS = ['#95A5A6','#E8575A','#4A90D9','#5CB85C','#F5A623','#9B6FC3','#E17055','#00B894','#6C5CE7','#FF6B9D','#FDCB6E','#636E72'];

  const TARGET_PRESETS = [30, 60, 90, 120, 180];
  const fmtTarget = (min) => min < 60 ? `${min}분` : min % 60 === 0 ? `${min/60}시간` : `${Math.floor(min/60)}시간 ${min%60}분`;

  const handleSave = () => {
    if (!label.trim()) { Alert.alert('이름을 입력해주세요'); return; }
    const needsTime = type === 'fixed' || useSchedule;
    const startMin = parseTimeToMin(start);
    const endMin   = parseTimeToMin(end);
    const crossesMidnight = needsTime && endMin < startMin;

    if (needsTime) {
      if (endMin === startMin) { Alert.alert('시간 오류', '시작과 종료 시간이 같아요'); return; }
      // 공부 계획은 자정 넘김 불가 — 목표량이 '종료 - 시작'이라 음수가 된다 (일정편집과 동일)
      if (crossesMidnight && type === 'plan') {
        Alert.alert('종료 시간이 시작 시간보다 늦어야 해요'); return;
      }
    }

    // 고정 일정의 자정 넘김(취침 23:00~07:00 등)은 그리드가 이미 지원한다 —
    // blockGeometry가 당일 24:00까지, carryoverGeometry가 다음 날 이어지는 부분을 그리고
    // 빈 시간 계산도 감안한다. 예전엔 이 모달만 입력을 막아 일정편집에서만 만들 수 있었다(2026-08-02 통일)
    const computedTargetMin = needsTime ? spanMinutes(start, end) : targetMin;
    const payload = {
      id: initial?.id || generateId('blk_'),
      blockType: type,
      label: label.trim(),
      start: needsTime ? start : null,
      end:   needsTime ? end   : null,
      targetMin: computedTargetMin,
      color: type === 'plan' && subjectId ? (subjects.find(s => s.id === subjectId)?.color || color) : color,
      subjectId: type === 'plan' ? subjectId : null,
      // 범위 선택이 표시된 새 계획만 scope 전달 (수정/고정일정은 undefined)
      ...(allowScopeChoice && !isEdit && type === 'plan' ? { scope } : {}),
    };
    const commit = () => {
      // 매주 반복 계획 수정 → 적용 범위(이번 주만 / 매주 전체) 선택
      if (recurringEdit) {
        Alert.alert('수정 적용 범위', '매주 반복되는 일정이에요. 어떻게 적용할까요?', [
          { text: '이번 주만', onPress: () => onSave({ ...payload, editScope: 'thisWeek' }) },
          { text: '매주 전체', onPress: () => onSave({ ...payload, editScope: 'all' }) },
          { text: '취소', style: 'cancel' },
        ]);
        return;
      }
      onSave(payload);
    };

    // 타이핑으로 바뀐 뒤로는 오타(11:11 → 10:22)로도 쉽게 만들어지므로 한 번 확인 (일정편집과 같은 문구)
    if (crossesMidnight) {
      Alert.alert(
        '자정을 넘는 일정인가요?',
        `${start}에 시작해서 다음 날 ${end}에 끝나는 일정으로 저장돼요.`,
        [
          { text: '시간 고치기', style: 'cancel' },
          { text: '네, 맞아요', onPress: commit },
        ],
      );
      return;
    }
    commit();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      {/* 안드 Modal은 별도 창(Dialog)이라 app.config의 softwareKeyboardLayoutMode:'pan'이
          적용되지 않는다 — 키보드가 시간 입력칸을 덮는다(2026-08-02 실기기). 키보드 이벤트 기반인
          KeyboardAvoidingView는 Dialog에서도 동작하므로 스터디룸과 같은 방식으로 통일 */}
      <KeyboardRoom style={{ flex: 1, backgroundColor: '#00000055' }}>
      {/* 막은 화면 전체에 깐다 — 태블릿에서는 창이 화면보다 좁아 양옆이 밝은 채였고, 옆을 눌러도 닫히지 않았다 */}
      <TouchableOpacity style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} activeOpacity={1} onPress={onClose} />
      <TouchableOpacity style={{ flex: 1, minHeight: SHEET_GAP }} activeOpacity={1} onPress={onClose} />
      <View style={[{ backgroundColor: T.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 16, paddingHorizontal: 16, paddingBottom: 28, ...sheetMax(0.9) }, isTablet && { maxWidth: tabletModalW, width: '100%', alignSelf: 'center' }]}>
        {/* 헤더 */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: T.text }}>
            {I.ko ? (isEdit ? '일정 수정' : '일정 추가') : type === 'plan' ? I.planTitle(isEdit) : isEdit ? '고정 일정 수정' : '고정 일정 추가'}
          </Text>
          <TouchableOpacity onPress={onClose}>
            <Ionicons name="close" size={22} color={T.sub} />
          </TouchableOpacity>
        </View>
        <ScrollView ref={sheetScrollRef} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

        {/* 타입 선택 — 공부계획/고정일정 전용 모드에서는 숨김 */}
        {!planOnly && !fixedOnly && (
          <View style={{ flexDirection: 'row', backgroundColor: T.surface, borderRadius: 10, padding: 3, marginBottom: 12 }}>
            {[{ id: 'fixed', label: '고정 일정' }, { id: 'plan', label: '공부 계획' }].map(t => (
              <TouchableOpacity key={t.id} onPress={() => setType(t.id)} style={{
                flex: 1, paddingVertical: 6, borderRadius: 8, alignItems: 'center',
                backgroundColor: type === t.id ? T.accent : 'transparent',
              }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: type === t.id ? '#fff' : T.sub }}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* 이름 */}
        {type === 'plan' && subjects.length > 0 ? (
          <View style={{ marginBottom: 10 }}>
            <Text style={{ fontSize: 11, color: T.sub, fontWeight: '600', marginBottom: 5 }}>과목 선택</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
              {[{ id: null, name: '직접 입력', color: T.gray }, ...subjects].map(s => (
                <TouchableOpacity key={s.id || 'custom'} onPress={() => { setSid(s.id); if (s.id) setLabel(s.name); }}
                  style={{
                    paddingHorizontal: 9, paddingVertical: 5, borderRadius: 14,
                    backgroundColor: subjectId === s.id ? (s.color || T.accent) + '25' : T.surface,
                    borderWidth: 1.5, borderColor: subjectId === s.id ? (s.color || T.accent) : T.border,
                  }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: subjectId === s.id ? (s.color || T.accent) : T.sub }}>
                    {s.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : null}

        {(type === 'fixed' || !subjectId) && (
          <TextInput
            style={{ borderWidth: 1.5, borderColor: T.border, borderRadius: 10, padding: 10,
              fontSize: 14, color: T.text, backgroundColor: T.card, marginBottom: 10 }}
            placeholder={type === 'fixed' ? '예: 학교, 학원, 식사...' : '계획 이름'}
            placeholderTextColor={T.sub}
            value={label}
            onChangeText={setLabel}
          />
        )}

        {/* 새 공부계획: 이번 주만 / 매주 반복 선택 */}
        {allowScopeChoice && !isEdit && type === 'plan' && (
          <View style={{ marginBottom: 10 }}>
            <Text style={{ fontSize: 11, color: T.sub, fontWeight: '600', marginBottom: 5 }}>반복</Text>
            <View style={{ flexDirection: 'row', backgroundColor: T.surface, borderRadius: 10, padding: 3 }}>
              {[{ id: 'once', label: '이번 주만' }, { id: 'weekly', label: '매주 반복' }].map(s => (
                <TouchableOpacity key={s.id} onPress={() => setScope(s.id)} style={{
                  flex: 1, paddingVertical: 6, borderRadius: 8, alignItems: 'center',
                  backgroundColor: scope === s.id ? T.accent : 'transparent',
                }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: scope === s.id ? '#fff' : T.sub }}>{s.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={{ fontSize: 10, color: T.sub, marginTop: 4 }}>
              {scope === 'once' ? '이번 주에만 표시되는 일회성 계획이에요' : '매주 같은 요일에 반복되는 시간표 계획이에요'}
            </Text>
          </View>
        )}

        {/* 공부 계획 전용: 목표량 + 시간 배치 토글 */}
        {type === 'plan' && (
          <>
            <Text style={{ fontSize: 11, color: T.sub, fontWeight: '600', marginBottom: 5 }}>목표량</Text>
            <View style={{ flexDirection: 'row', gap: 5, marginBottom: 10 }}>
              {TARGET_PRESETS.map(min => {
                const sel = targetMin === min;
                return (
                  <TouchableOpacity key={min} onPress={() => {
                    setTargetMin(min);
                    if (useSchedule) setEnd(minToStr(Math.min(parseTimeToMin(start) + min, 24 * 60)));
                  }} style={{
                    flex: 1, paddingVertical: 6, borderRadius: 14, alignItems: 'center',
                    backgroundColor: sel ? T.accent : T.surface,
                    borderWidth: 1.5, borderColor: sel ? T.accent : T.border,
                  }}>
                    <Text {...I.fit} style={{ fontSize: 11, fontWeight: '700', color: sel ? '#fff' : T.sub }}>
                      {fmtTarget(min)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* 켜면 시간 입력줄이 아래에 새로 생긴다 — 그냥 두면 잘린 채 나오므로 그 줄까지 스크롤 */}
            <TouchableOpacity onPress={() => {
              const next = !useSchedule;
              setUseSchedule(next);
              if (next) {
                setEnd(minToStr(Math.min(parseTimeToMin(start) + targetMin, 24 * 60)));
                scrollToTimeRow();
              }
            }} style={{
              flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
              paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10,
              marginBottom: useSchedule ? 10 : 12,
              backgroundColor: T.surface,
              borderWidth: 1.5, borderColor: useSchedule ? T.accent + '55' : T.border,
            }}>
              <View>
                <Text style={{ fontSize: 14, fontWeight: '700', color: T.text }}>특정 시간에 배치</Text>
                <Text style={{ fontSize: 11, color: T.sub, marginTop: 2 }}>타임라인에 시간대로 표시돼요</Text>
              </View>
              <Switch
                value={useSchedule}
                onValueChange={(v) => {
                  setUseSchedule(v);
                  if (v) {
                    setEnd(minToStr(Math.min(parseTimeToMin(start) + targetMin, 24 * 60)));
                    scrollToTimeRow();
                  }
                }}
                trackColor={{ false: T.border, true: T.accent + '80' }}
                thumbColor={useSchedule ? T.accent : '#ccc'}
              />
            </TouchableOpacity>
          </>
        )}

        {/* 시간 피커 — 고정 일정은 항상, 공부 계획은 토글 ON일 때만 */}
        {(type === 'fixed' || useSchedule) && (
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}
            onLayout={(e) => { timeRowY.current = e.nativeEvent.layout.y; }}>
            <TimeField label="시작 시간" value={start} onChange={(v) => {
              setStart(v);
              // 시작이 종료를 넘어서면 종료를 밀어준다 — 단 공부 계획만.
              // 고정 일정은 자정 넘김이 정상 입력이라(23:00~07:00) 여기서 종료를 건드리면
              // 23을 치는 순간 07:00이 24:00으로 튄다
              if (type !== 'plan') return;
              const newStartMin = parseTimeToMin(v);
              const curEndMin   = parseTimeToMin(end);
              if (curEndMin <= newStartMin) {
                setEnd(minToStr(Math.min(newStartMin + targetMin, 24 * 60)));
              }
            }} T={T} onFocus={scrollToTimeRow} style={{ flex: 1 }} />
            {/* allowEndOfDay: 종료만 24('하루 끝')를 받는다 — 시작 칸은 23까지 */}
            <TimeField label="종료 시간" allowEndOfDay value={end} onChange={(v) => {
              setEnd(v);
              if (type === 'plan') {
                const diff = Math.round(parseTimeToMin(v) - parseTimeToMin(start));
                if (diff > 0) setTargetMin(diff);
              }
            }} T={T} onFocus={scrollToTimeRow} style={{ flex: 1 }} />
          </View>
        )}

        {/* 색상 (고정 일정 or 직접 입력 계획) */}
        {(type === 'fixed' || !subjectId) && (
          <View style={{ marginBottom: 12 }}>
            <Text style={{ fontSize: 11, color: T.sub, fontWeight: '600', marginBottom: 6 }}>색상</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
              {COLORS.map(c => (
                <TouchableOpacity key={c} onPress={() => setColor(c)}
                  style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: c,
                    borderWidth: color === c ? 3 : 0, borderColor: T.text }}>
                  {color === c && <Ionicons name="checkmark" size={14} color="#fff" style={{ margin: 4 }} />}
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}
        </ScrollView>

        {/* 버튼 */}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          {isEdit && (
            <TouchableOpacity onPress={() => {
              if (recurring) { // 이번 주에만 임시로 배치하는 창에서도 지우는 것은 계획이다 — 묻지 않고 매주 것을 통째로 지웠다
                Alert.alert('삭제', '매주 반복되는 일정이에요. 어떻게 삭제할까요?', [
                  { text: '이번 주만 삭제', onPress: () => onDelete(initial.id, initial.blockType, 'thisWeek') },
                  { text: '매주 삭제', style: 'destructive', onPress: () => onDelete(initial.id, initial.blockType, 'all') },
                  { text: '취소', style: 'cancel' },
                ]);
              } else {
                Alert.alert('삭제', '이 일정을 삭제할까요?', [
                  { text: '취소', style: 'cancel' },
                  { text: '삭제', style: 'destructive', onPress: () => onDelete(initial.id, initial.blockType) },
                ]);
              }
            }} style={{ flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center',
              backgroundColor: T.red + '18', borderWidth: 1.5, borderColor: T.red + '50' }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: T.red }}>삭제</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={handleSave} style={{
            flex: 2, paddingVertical: 12, borderRadius: 10, alignItems: 'center', backgroundColor: T.accent,
          }}>
            {/* 「수정」은 다른 언어에서 고치러 들어가는 단추(Edit)다 — 고친 것을 담는 단추는 「저장」이라 적는다 */}
            <Text style={{ fontSize: 14, fontWeight: '800', color: '#fff' }}>{isEdit ? (I.ko ? '수정' : '저장') : '추가'}</Text>
          </TouchableOpacity>
        </View>
      </View>
      </KeyboardRoom>
    </Modal>
  );
}

// ─── 공부계획 실행 바텀시트 ───
// doneSec: 누른 그날 이 계획으로 공부한 초 (오늘 것이 아닐 수 있다)
function PlanActionSheet({ visible, plan, isToday, doneSec, onClose, onEdit, onStart, onUnassign, onPostpone, onChangeTime, T }) {
  const { width: winW } = useWindowDimensions();
  const isTablet = winW >= 600;
  const tabletModalW = Math.min(640, Math.round(winW * 0.8));
  if (!plan) return null;
  const targetSec = (plan.targetMin || 0) * 60;
  const pct = targetSec > 0 ? Math.min(1, doneSec / targetSec) : 0;
  const doneMin = Math.round(doneSec / 60);
  const isDone = pct >= 1;
  const isTempAssigned = !!plan._tempAssigned;

  const startBtnColor = isDone ? T.green : (!isToday ? T.surface : (plan.color || T.accent));
  const startBtnText = isDone ? '완료' : (!isToday ? '오늘 일정만 실행 가능' : '▶ 지금 시작');
  const startBtnTextColor = (isDone || !isToday) ? T.sub : '#fff';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#00000055', justifyContent: 'flex-end' }}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onClose} />
      <View style={[{ backgroundColor: T.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36 }, isTablet && { maxWidth: tabletModalW, width: '100%', alignSelf: 'center', borderRadius: 20 }]}>
        {/* 헤더 */}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
          <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: plan.color || T.accent, marginRight: 10 }} />
          <Text style={{ flex: 1, fontSize: 17, fontWeight: '800', color: T.text }}>{plan.label}</Text>
          {isTempAssigned && (
            <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: T.accent + '20', marginRight: 8 }}>
              <Text style={{ fontSize: 10, fontWeight: '700', color: T.accent }}>임시 배치</Text>
            </View>
          )}
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="close" size={22} color={T.sub} />
          </TouchableOpacity>
        </View>

        {/* 시간 정보 */}
        {plan.start && plan.end && (
          <Text style={{ fontSize: 14, color: T.sub, marginBottom: 14 }}>
            {plan.start} ~ {plan.end}  ({plan.targetMin}분 목표)
          </Text>
        )}

        {/* 진행률 */}
        {targetSec > 0 && (
          <View style={{ marginBottom: 20 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
              <Text style={{ fontSize: 13, color: T.sub }}>완료 {doneMin}분 / {plan.targetMin}분</Text>
              <Text style={{ fontSize: 13, fontWeight: '800', color: isDone ? T.green : (plan.color || T.accent) }}>
                {I.pct(Math.round(pct * 100))}
              </Text>
            </View>
            <View style={{ height: 8, backgroundColor: T.surface, borderRadius: 4, overflow: 'hidden' }}>
              <View style={{
                height: 8,
                width: `${Math.round(pct * 100)}%`,
                backgroundColor: isDone ? T.green : (plan.color || T.accent),
                borderRadius: 4,
              }} />
            </View>
          </View>
        )}

        {/* 버튼 */}
        {isTempAssigned ? (
          <>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity onPress={onUnassign} style={{
              flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center',
              backgroundColor: T.red + '18', borderWidth: 1.5, borderColor: T.red + '50',
            }}>
              <Text {...I.fit} style={{ fontSize: 15, fontWeight: '700', color: T.red }}>배치 취소</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={isToday && !isDone ? onStart : undefined}
              disabled={!isToday || isDone}
              style={{
                flex: 2, paddingVertical: 14, borderRadius: 12, alignItems: 'center',
                backgroundColor: startBtnColor, opacity: (!isToday && !isDone) ? 0.5 : 1,
              }}>
              <Text style={{ fontSize: 15, fontWeight: '800', color: startBtnTextColor, ...(I.ko ? null : { textAlign: 'center' }) }}>
                {startBtnText}
              </Text>
            </TouchableOpacity>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <TouchableOpacity onPress={onChangeTime} activeOpacity={0.7} style={{
              flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
              paddingVertical: 12, borderRadius: 12,
              backgroundColor: T.accent + '12', borderWidth: 1.5, borderColor: T.accent + '55',
            }}>
              <Ionicons name="time-outline" size={16} color={T.accent} />
              <Text style={{ fontSize: 14, fontWeight: '800', color: T.accent }}>시간 변경</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onPostpone} activeOpacity={0.7} style={{
              flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
              paddingVertical: 12, borderRadius: 12,
              backgroundColor: T.accent + '12', borderWidth: 1.5, borderColor: T.accent + '55',
            }}>
              <Ionicons name="calendar-outline" size={16} color={T.accent} />
              <Text style={{ fontSize: 14, fontWeight: '800', color: T.accent }}>다른 날로</Text>
            </TouchableOpacity>
          </View>
          </>
        ) : (
          <>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity onPress={onEdit} style={{
              flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center',
              backgroundColor: T.surface, borderWidth: 1.5, borderColor: T.border,
            }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: T.text }}>수정</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={isToday && !isDone ? onStart : undefined}
              disabled={!isToday || isDone}
              style={{
                flex: 2, paddingVertical: 14, borderRadius: 12, alignItems: 'center',
                backgroundColor: startBtnColor, opacity: (!isToday && !isDone) ? 0.5 : 1,
              }}>
              <Text style={{ fontSize: 15, fontWeight: '800', color: startBtnTextColor, ...(I.ko ? null : { textAlign: 'center' }) }}>
                {startBtnText}
              </Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity onPress={onPostpone} activeOpacity={0.7} style={{
            flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
            paddingVertical: 12, borderRadius: 12, marginTop: 12,
            backgroundColor: T.accent + '12', borderWidth: 1.5, borderColor: T.accent + '55',
          }}>
            <Ionicons name="calendar-outline" size={16} color={T.accent} />
            <Text style={{ fontSize: 14, fontWeight: '800', color: T.accent }}>계획 다른 날로 미루기</Text>
          </TouchableOpacity>
          </>
        )}
      </View>
      </View>
    </Modal>
  );
}

// ─── 다른 날로 미루기 바텀시트 ───
function PostponeSheet({ visible, plan, originDateStr, onClose, onPick, T }) {
  const { width: winW } = useWindowDimensions();
  const isTablet = winW >= 600;
  const tabletModalW = Math.min(640, Math.round(winW * 0.8));
  const [pickerMonth, setPickerMonth] = useState(new Date());
  useEffect(() => {
    if (visible) setPickerMonth(originDateStr ? new Date(originDateStr + 'T00:00:00') : new Date());
  }, [visible, originDateStr]);
  if (!plan) return null;

  const todayStr = getToday();
  const monthStr = `${pickerMonth.getFullYear()}년 ${pickerMonth.getMonth() + 1}월`;
  const y = pickerMonth.getFullYear(), m = pickerMonth.getMonth();
  const first = new Date(y, m, 1), last = new Date(y, m + 1, 0);
  const cells = Array(dayOfWeekIndex(first)).fill(null);
  for (let d = 1; d <= last.getDate(); d++) {
    cells.push({ day: d, date: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}` });
  }
  const offsetDate = (off) => { const d = new Date(); d.setDate(d.getDate() + off); return toDateStr(d); };
  const quick = [{ label: '내일', off: 1 }, { label: '모레', off: 2 }, { label: '다음 주', off: 7 }];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#00000055', justifyContent: 'flex-end' }}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onClose} />
        <View style={[{ backgroundColor: T.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 34 }, isTablet && { maxWidth: tabletModalW, width: '100%', alignSelf: 'center', borderRadius: 20 }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <Text style={{ fontSize: 16, fontWeight: '900', color: T.text }}>다른 날로 미루기</Text>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close" size={22} color={T.sub} />
            </TouchableOpacity>
          </View>
          <Text style={{ fontSize: 13, color: T.sub, marginBottom: 14 }} numberOfLines={1}>{plan.label}</Text>

          {/* 빠른 선택 */}
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
            {quick.map(q => (
              <TouchableOpacity key={q.label} onPress={() => onPick(offsetDate(q.off))} style={{
                flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: 'center',
                backgroundColor: T.surface, borderWidth: 1.5, borderColor: T.border,
              }}>
                <Text {...I.fit} style={{ fontSize: 13, fontWeight: '700', color: T.text }}>{q.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* 월 이동 */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <TouchableOpacity onPress={() => setPickerMonth(new Date(y, m - 1, 1))} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="chevron-back" size={22} color={T.sub} />
            </TouchableOpacity>
            <Text style={{ fontSize: 15, fontWeight: '800', color: T.text }}>{monthStr}</Text>
            <TouchableOpacity onPress={() => setPickerMonth(new Date(y, m + 1, 1))} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="chevron-forward" size={22} color={T.sub} />
            </TouchableOpacity>
          </View>

          {/* 요일 헤더 */}
          <View style={{ flexDirection: 'row', marginBottom: 4 }}>
            {weekOrder(['일', '월', '화', '수', '목', '금', '토']).map((w, i) => (
              <Text key={i} style={{ flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '700', color: dowAt(i) === 0 ? T.red : (dowAt(i) === 6 ? T.accent : T.sub) }}>{w}</Text>
            ))}
          </View>

          {/* 날짜 그리드 — 헤더와 동일하게 주 단위 행 + flex:1 (퍼센트+wrap 정렬 어긋남 방지) */}
          <View>
            {Array.from({ length: Math.ceil(cells.length / 7) }).map((_, wi) => (
              <View key={`wk${wi}`} style={{ flexDirection: 'row' }}>
                {Array.from({ length: 7 }).map((__, ci) => {
                  const c = cells[wi * 7 + ci];
                  if (!c) return <View key={`e${wi}-${ci}`} style={{ flex: 1, height: 40 }} />;
                  const disabled = c.date < todayStr || c.date === originDateStr;
                  const dow = (first.getDay() + (c.day - 1)) % 7;
                  return (
                    <TouchableOpacity key={c.date} disabled={disabled} onPress={() => onPick(c.date)}
                      style={{ flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' }}>
                      <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center',
                        backgroundColor: c.date === todayStr ? T.accent + '18' : 'transparent' }}>
                        <Text style={{ fontSize: 14, fontWeight: c.date === todayStr ? '800' : '600',
                          color: disabled ? T.border : (dow === 0 ? T.red : (dow === 6 ? T.accent : T.text)) }}>{c.day}</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ─── 빈 시간 배치 바텀시트 ───
function QuickAssignSheet({ visible, plan, freeSlots, nowMin, notifOn, onClose, onAssignToday, onManual, onPostpone, T }) {
  const { width: winW } = useWindowDimensions();
  const isTablet = winW >= 600;
  const tabletModalW = Math.min(640, Math.round(winW * 0.8));
  if (!plan) return null;
  const futureSlots = freeSlots
    .filter(s => parseTimeToMin(s.end === '24:00' ? '24:00' : s.end) > nowMin)
    .map(s => {
      const clippedStart = Math.max(parseTimeToMin(s.start), nowMin);
      const end = parseTimeToMin(s.end === '24:00' ? '24:00' : s.end);
      return { ...s, start: minToStr(clippedStart), durationMin: end - clippedStart };
    })
    .filter(s => s.durationMin >= 30);

  const handleSlotTap = (start, assignEnd) => {
    onAssignToday(plan, start, assignEnd);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#00000055', justifyContent: 'flex-end' }}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onClose} />
        <View style={[{ backgroundColor: T.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 34, ...sheetMax(0.7) }, isTablet && { maxWidth: tabletModalW, width: '100%', alignSelf: 'center', borderRadius: 20 }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <Text style={{ fontSize: 16, fontWeight: '900', color: T.text }}>빈 시간에 배치</Text>
            <TouchableOpacity onPress={onClose}><Ionicons name="close" size={22} color={T.sub} /></TouchableOpacity>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: notifOn ? 8 : 16 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: plan.color || T.accent }} />
            <Text style={{ fontSize: 13, color: T.sub }}>{plan.label} · {plan.targetMin}분 목표</Text>
          </View>
          {/* 여기서 고른 시간은 이번 한 번뿐이라 플래너 알림이 안 걸린다(계획의 start는 그대로 비어 있다) — 알림을 켜 둔 사람에게만 말한다 */}
          {notifOn && (
            <Text style={{ fontSize: 12, color: T.sub, lineHeight: 17, marginBottom: 14 }}>
              여기서 정한 시간에는 시작 알림이 오지 않아요. 알림을 받으려면 계획에 시작 시간을 넣어 주세요.
            </Text>
          )}

          <ScrollView showsVerticalScrollIndicator={false}>
            {futureSlots.length === 0 ? (
              <Text style={{ fontSize: 14, color: T.sub, textAlign: 'center', paddingVertical: 20 }}>
                오늘 남은 빈 시간이 없어요
              </Text>
            ) : (
              futureSlots.map((slot, i) => {
                const assignEnd = minToStr(Math.min(parseTimeToMin(slot.start) + plan.targetMin, parseTimeToMin(slot.end === '24:00' ? '24:00' : slot.end)));
                const fits = slot.durationMin >= plan.targetMin;
                return (
                  <TouchableOpacity key={i} onPress={() => handleSlotTap(slot.start, assignEnd)} style={{
                    flexDirection: 'row', alignItems: 'center',
                    padding: 14, borderRadius: 12, marginBottom: 8,
                    backgroundColor: fits ? T.accent + '12' : T.surface,
                    borderWidth: 1.5, borderColor: fits ? T.accent + '50' : T.border,
                  }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, fontWeight: '800', color: fits ? T.accent : T.text }}>
                        {slot.start}{I.to}{assignEnd}
                      </Text>
                      <Text style={{ fontSize: 11, color: T.sub, marginTop: 2 }}>
                        빈 시간 {slot.durationMin >= 60 ? `${Math.floor(slot.durationMin/60)}시간${slot.durationMin%60>0?` ${slot.durationMin%60}분`:''}` : `${slot.durationMin}분`}
                        {!fits ? `  ·  목표 ${plan.targetMin}분 중 ${slot.durationMin}분 가능` : '  ·  목표 시간 전부 가능'}
                      </Text>
                    </View>
                    {fits && <Ionicons name="checkmark-circle" size={22} color={T.accent} />}
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>

          <TouchableOpacity onPress={onManual} style={{
            paddingVertical: 12, borderRadius: 12, alignItems: 'center',
            borderWidth: 1.5, borderColor: T.border, marginTop: 8,
          }}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: T.sub }}>직접 시간 설정하기</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onPostpone} activeOpacity={0.7} style={{
            flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
            paddingVertical: 12, borderRadius: 12, marginTop: 8,
            backgroundColor: T.accent + '12', borderWidth: 1.5, borderColor: T.accent + '55',
          }}>
            <Ionicons name="calendar-outline" size={16} color={T.accent} />
            <Text style={{ fontSize: 14, fontWeight: '800', color: T.accent }}>계획 다른 날로 미루기</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

// ─── 메인 화면 ───
export default function PlannerScreen({ navigation, route }) {
  const { width: winW, height: winH, fontScale } = useWindowDimensions();
  const isTablet = winW >= 600; // 동적 판별 — 회전 시 재계산 (모듈레벨 정적값 덮어쓰기)
  const insets = useSafeAreaInsets();
  const app = useApp();
  const T = getTheme(app.settings.darkMode, app.settings.accentColor, app.settings.fontScale, app.settings.stylePreset);
  const tabletMaxW = isTablet ? Math.round(winW * 0.83) : winW;
  const tabletModalW = Math.min(640, Math.round(winW * 0.8));
  const isLandscape = isTablet && winW > winH;

  const [viewMode, setViewMode]     = useState(route?.params?.tab || 'today'); // 'today' | 'weekly' | 'monthly'

  useFocusEffect(useCallback(() => {
    setToday(getToday());
    if (route?.params?.tab) {
      setViewMode(route.params.tab);
      // 사용 후 params 초기화 — 이후 탭 클릭 시 마지막 뷰 유지
      navigation.setParams({ tab: undefined });
    }
  }, [route?.params?.tab]));

  const [weekOffset, setWeekOffset] = useState(0);
  const [monthOffset, setMonthOffset] = useState(0);
  const [nowY, setNowY]             = useState(getNowY());
  const [today, setToday]           = useState(getToday);
  const [modal, setModal]             = useState(null);
  const [planSheet, setPlanSheet]     = useState(null);
  const [postponeSheet, setPostponeSheet] = useState(null);
  const [quickAssignPlan, setQuickAssignPlan] = useState(null);
  const [unschedCollapsed, setUnschedCollapsed] = useState(false); // 미배치 행 접기/펴기
  const [tempAssignments, setTempAssignments] = useState({});
  const tempLoadedRef = useRef(false);
  const [showScheduleEditor, setShowScheduleEditor] = useState(false);

  // ── D-Day 모달 상태 ──
  const [showDDayModal, setShowDDayModal] = useState(false);
  const [editingDDay, setEditingDDay]     = useState(null);
  const [ddLabel, setDdLabel]             = useState('');
  // 1일로 정규화 — 29~31일에 setMonth 이전/다음 이동 시 짧은 달 오버플로(2월 건너뜀 등) 방지
  const [ddPickerMonth, setDdPickerMonth] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1); });
  const [ddSelectedDates, setDdSelectedDates] = useState(new Set()); // 다중 날짜 선택
  const [selectedDate, setSelectedDate]   = useState(null); // 캘린더 탭한 날짜

  const scrollRef = useRef(null);
  const todayKey = getTodayKey();

  // 현재 시간을 10분 단위 올림으로 반환 (문자열)
  const getNowTimeStr = () => {
    const now = new Date();
    const h = now.getHours();
    const m = Math.ceil(now.getMinutes() / 10) * 10;
    if (m >= 60) return `${String(Math.min(h + 1, 23)).padStart(2, '0')}:00`;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  // 지난 요일 여부 (이번 주 기준)
  const isPastDay = useCallback((dayKey) => {
    if (weekOffset < 0) return true;
    if (weekOffset > 0) return false;
    return columnOf(dayKey) < columnOf(todayKey);
  }, [weekOffset, todayKey]);

  // 지난 시간 여부 (오늘 기준, 분 단위)
  const isPastTimeMin = useCallback((dayKey, timeMin) => {
    if (isPastDay(dayKey)) return true;
    if (dayKey !== todayKey || weekOffset !== 0) return false;
    const now = new Date();
    return timeMin < now.getHours() * 60 + now.getMinutes();
  }, [isPastDay, todayKey, weekOffset]);

  // 현재 시간 선 업데이트 (1분마다) — 날짜도 같이 본다. 앱을 켜 둔 채 토요일에서 일요일로 넘어가면
  // 주간 보기가 지난 주에 머물러, 지난 주의 한 번짜리 계획이 시작됐다
  useEffect(() => {
    const id = setInterval(() => { setNowY(getNowY()); setToday(getToday()); }, 60000);
    return () => clearInterval(id);
  }, []);

  // weeklySchedule 변경 시 유효하지 않은 tempAssignments 정리
  // (시간표 초기화 등으로 plan ID가 사라졌을 때 이전 임시 배치가 빈 시간을 막는 버그 방지)
  useEffect(() => {
    setTempAssignments(prev => {
      if (Object.keys(prev).length === 0) return prev;
      const validIds = new Set();
      const ws = app.weeklySchedule;
      if (ws) {
        DAY_KEYS.forEach(k => {
          (ws[k]?.plans || []).forEach(p => validIds.add(p.id));
        });
      }
      const next = {};
      let changed = false;
      Object.entries(prev).forEach(([k, val]) => {
        if (validIds.has(tkeyPlan(k))) next[k] = val;
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [app.weeklySchedule]);

  // tempAssignments AsyncStorage 로드 (마운트 시 1회)
  useEffect(() => {
    AsyncStorage.getItem(TEMP_STORAGE_KEY).then(raw => {
      if (raw) {
        try {
          const stored = JSON.parse(raw);
          const cutoff = getWeekStartStr(-1); // 지난 주까지만 유지
          const result = {};
          Object.entries(stored).forEach(([savedWeek, assignments]) => {
            Object.entries(assignments).forEach(([planId, val]) => {
              const weekStart = weekKeyNow(savedWeek, val.dayKey); // 주의 첫날이 바뀌었으면 지금 주의 열쇠로
              if (weekStart < cutoff) return; // 오래된 주 제거
              // 복합키(주차+계획)로 복원 → 같은 계획의 여러 주 배치가 서로 덮어쓰지 않음
              result[makeTKey(weekStart, planId)] = { start: val.start, end: val.end, dayKey: val.dayKey };
            });
          });
          if (Object.keys(result).length > 0) setTempAssignments(result);
        } catch (_) {}
      }
      tempLoadedRef.current = true;
    });
  }, []);

  // tempAssignments 변경 시 AsyncStorage 저장
  useEffect(() => {
    if (!tempLoadedRef.current) return;
    const byWeek = {};
    Object.entries(tempAssignments).forEach(([k, val]) => {
      const weekStart = tkeyWeek(k);
      const planId = tkeyPlan(k);
      if (!byWeek[weekStart]) byWeek[weekStart] = {};
      byWeek[weekStart][planId] = { start: val.start, end: val.end, dayKey: val.dayKey };
    });
    AsyncStorage.setItem(TEMP_STORAGE_KEY, JSON.stringify(byWeek)).catch(() => {});
  }, [tempAssignments]);

  // 초기 스크롤 — 현재 시간 근처로
  useEffect(() => {
    if (viewMode === 'weekly') {
      const targetY = Math.max(0, nowY - 120);
      setTimeout(() => scrollRef.current?.scrollTo({ y: targetY, animated: false }), 100);
    }
  }, [viewMode]);

  const weekDates = useMemo(() => getWeekDates(weekOffset), [weekOffset, today]);
  const DAY_W = Math.floor((tabletMaxW - TIME_COL_W) / 7);
  // 요일 칸의 이름(h가 0이면 한 줄). 폭은 칸의 테두리와 안쪽 여백을 뺀 것 — 아이폰 글꼴은 셈보다 4~12% 넓고(찍은 화면에서 잼, 그대로 두면 「Engli…」), 폰의 글자를 키우면 그만큼 덜 들어간다
  // 줄여 보여도 낭독기에는 온전한 이름을 준다 — 그리는 곳마다 accessibilityLabel
  const nameFit = (label, h) => weekBlockName(label, (DAY_W - 12) / (Platform.OS === 'ios' ? 1.15 : 1) / fontScale, h / fontScale, (app.subjects || []).map(s => s.name));
  const isThisWeek = weekOffset === 0;

  // weeklySchedule에서 특정 요일 데이터 가져오기
  const getDayData = useCallback((dayKey) => {
    const ws = app.weeklySchedule;
    if (!ws) return { fixed: [], plans: [] };
    return ws[dayKey] || { fixed: [], plans: [] };
  }, [app.weeklySchedule]);

  // 이번 주 7일의 날짜 문자열 (로컬 기준)
  const weekDateStrs = useMemo(() => weekDates.map(d => toDateStr(d)), [weekDates]);

  // 보고 있는 주의 계획 기록만 — 격자의 블록마다 전체 기록을 훑지 않게 미리 고른다
  const weekPlanSessions = useMemo(
    () => (app.sessions || []).filter(s => s.planId && weekDateStrs.includes(s.date)),
    [app.sessions, weekDateStrs]
  );

  // 주간 요약: 계획 총량 vs 실행 총량 (계획·일자별로 목표 시간까지만 합산해 과달성 왜곡 방지)
  const weekSummary = useMemo(
    () => planTotals(weekDateStrs, app.weeklySchedule, weekPlanSessions),
    [weekDateStrs, app.weeklySchedule, weekPlanSessions]
  );

  // 요일 데이터 업데이트 헬퍼
  const updateDayData = useCallback((dayKey, updater) => {
    const ws = app.weeklySchedule || { enabled: true };
    const current = ws[dayKey] || { fixed: [], plans: [] };
    app.setWeeklySchedule({ ...ws, enabled: true, [dayKey]: updater(current) });
  }, [app.weeklySchedule, app.setWeeklySchedule]);

  // 블록 저장 (추가 or 수정)
  // 타입이 변경된 경우(fixed→plan, plan→fixed) 기존 목록에서 해당 id 제거 후 새 목록에 추가
  const handleSave = useCallback(({ dayKey, block }) => {
    updateDayData(dayKey, (day) => {
      if (block.blockType === 'fixed') {
        // plans에 같은 id가 있으면 제거 (타입 변경 케이스)
        const plans = (day.plans || []).filter(p => p.id !== block.id);
        const existingFixed = (day.fixed || []).find(f => f.id === block.id);
        const fixed = existingFixed
          ? (day.fixed || []).map(f => f.id === block.id ? { ...f, ...block } : f)
          : [...(day.fixed || []), block];
        return { ...day, fixed, plans };
      } else {
        // fixed에 같은 id가 있으면 제거 (타입 변경 케이스)
        const fixed = (day.fixed || []).filter(f => f.id !== block.id);
        const existingPlan = (day.plans || []).find(p => p.id === block.id);
        const targetMin = block.start
          ? Math.round(parseTimeToMin(block.end) - parseTimeToMin(block.start))
          : (block.targetMin || 60);
        const plans = existingPlan
          ? (day.plans || []).map(p => p.id === block.id ? { ...p, ...block, targetMin } : p)
          : [...(day.plans || []), { ...block, targetMin }];
        return { ...day, fixed, plans };
      }
    });
    setModal(null);
  }, [updateDayData]);

  // 블록 삭제
  const handleDelete = useCallback((dayKey, blockId, blockType) => {
    updateDayData(dayKey, (day) => {
      if (blockType === 'fixed') {
        return { ...day, fixed: (day.fixed || []).filter(f => f.id !== blockId) };
      } else {
        return { ...day, plans: (day.plans || []).filter(p => p.id !== blockId) };
      }
    });
    setModal(null);
  }, [updateDayData]);

  // 매주 반복 계획/고정일정을 '이번 주만' 건너뛰기 (템플릿은 유지, skipWeeks에 해당 주 추가)
  const handleDeleteThisWeek = useCallback((dayKey, blockId, weekStart, blockType = 'plan') => {
    const arrKey = blockType === 'fixed' ? 'fixed' : 'plans';
    updateDayData(dayKey, (day) => ({
      ...day,
      [arrKey]: (day[arrKey] || []).map(b =>
        b.id === blockId
          ? { ...b, skipWeeks: [...new Set([...skipWeeksOf(b), weekStart])] }
          : b
      ),
    }));
    // 그 주에 임시로 배치해 둔 자리도 비운다 — 남아 있으면 지운 계획이 그대로 보인다
    setTempAssignments(prev => { const next = { ...prev }; delete next[makeTKey(weekStart, blockId)]; return next; });
    setModal(null);
  }, [updateDayData]);

  // 매주 반복 계획/고정일정을 '이번 주만' 수정 (원본은 이번 주 건너뛰고, 수정본을 일회성 onlyWeek 블록으로 생성)
  const handleSaveThisWeek = useCallback((dayKey, originalId, block, weekStart) => {
    const arrKey = block.blockType === 'fixed' ? 'fixed' : 'plans';
    updateDayData(dayKey, (day) => {
      const arr = (day[arrKey] || []).map(b =>
        b.id === originalId
          ? { ...b, skipWeeks: [...new Set([...skipWeeksOf(b), weekStart])] }
          : b
      );
      const targetMin = block.start
        ? Math.round(parseTimeToMin(block.end) - parseTimeToMin(block.start))
        : (block.targetMin || 60);
      const original = (day[arrKey] || []).find(b => b.id === originalId);
      // 원래 칸의 종류(취침)를 물려준다 — 이름만으로 가리면 언어를 바꾼 뒤 취침이 끝났다는 알림이 울린다
      const override = { ...(original?.type ? { type: original.type } : {}), ...block, id: generateId('blk_'), onlyWeek: weekStart, skipWeeks: undefined, targetMin };
      // 고치기 전에 한 공부를 이어받도록 무엇을 고친 것인지 남긴다 (helpers.planOwns)
      if (arrKey === 'plans' && original) override.fromPlan = { id: original.id, subjectId: original.subjectId, label: original.label };
      return { ...day, [arrKey]: [...arr, override] };
    });
    setModal(null);
  }, [updateDayData]);

  // 계획을 다른 날짜로 미루기: 원래 회차는 그 주만 비우고(반복=skip / 일회성=제거), 옮길 날에 일회성 복사본 생성
  const postponePlan = useCallback((plan, originDayKey, originDateStr, targetDateStr) => {
    if (!targetDateStr || targetDateStr === originDateStr) return;
    const ws = app.weeklySchedule || { enabled: true };
    const originWeekStart = weekStartOf(originDateStr);
    const td = new Date(targetDateStr + 'T00:00:00');
    const targetDayKey = DAY_KEYS[td.getDay()];
    const targetWeekStart = weekStartOf(targetDateStr);

    // 1) 원래 날 처리
    const originDay = ws[originDayKey] || { fixed: [], plans: [] };
    const originPlans = plan.onlyWeek
      ? (originDay.plans || []).filter(p => p.id !== plan.id)
      : (originDay.plans || []).map(p =>
          p.id === plan.id ? { ...p, skipWeeks: [...new Set([...skipWeeksOf(p), originWeekStart])] } : p);
    let next = { ...ws, enabled: true, [originDayKey]: { ...originDay, plans: originPlans } };

    // 2) 옮길 날에 일회성 복사본 추가 (원래 날 갱신본 위에서 읽어 같은 요일이어도 안전)
    // fromPlan은 두고 간다 — 다음 주 같은 요일로 옮기면 그날 원래 계획으로 한 공부를 두 번 세게 된다
    const { _tempAssigned, itemType, onlyWeek, skipWeeks, fromPlan, ...base } = plan;
    const moved = { ...base, id: generateId('blk_'), onlyWeek: targetWeekStart };

    // 시간이 정해진 계획이면 옮길 날에 같은 시간이 비어있는지 확인 → 겹치면 가까운 빈 시간으로 자동 조정
    let placeMsg = '';
    if (base.start && base.end) {
      const sMin = parseTimeToMin(base.start);
      const eMin = isMidnightCrossing(base.start, base.end) ? 24 * 60 : parseTimeToMin(base.end);
      const durationMin = Math.max(30, eMin - sMin);
      // 옮길 날의 점유: weeklySchedule(고정+계획) + 임시배치(빈 시간에 배치)까지 포함.
      // 원래 날 것은 위에서 비웠다. 옮기는 날에도 같은 매주 계획이 있으면(다음 주 같은 요일) 그 자리는 차 있다 — 빼고 셌더니 둘이 겹쳤다
      const tempIv = Object.entries(tempAssignments)
        .filter(([k, a]) => a.start && a.end && a.dayKey === targetDayKey && tkeyWeek(k) === targetWeekStart)
        .map(([, a]) => ({ start: parseTimeToMin(a.start), end: isMidnightCrossing(a.start, a.end) ? 24 * 60 : parseTimeToMin(a.end) }));
      // 대상이 오늘이면 현재 시각 이전(지난 시간)은 점유로 취급 → 지난 시간에 배치 방지, 현재 이후 빈 시간으로 자동 이동
      const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
      const pastIv = targetDateStr === getToday() ? [{ start: 0, end: nowMin }] : [];
      const intervals = [...occupiedIntervalsForDay(next, targetDayKey, targetWeekStart), ...tempIv, ...pastIv];
      if (intervalsOverlap(sMin, eMin, intervals)) {
        const slotStart = findFreeStartMin(durationMin, intervals, sMin);
        if (slotStart != null) {
          moved.start = minToStr(slotStart);
          moved.end = minToStr(slotStart + durationMin);
          placeMsg = ` ${moved.start}로 조정`;
        } else {
          delete moved.start;
          delete moved.end;
          placeMsg = ' (빈 시간이 없어 미배치)';
        }
      }
    }

    const targetDay = next[targetDayKey] || { fixed: [], plans: [] };
    next = { ...next, [targetDayKey]: { ...targetDay, plans: [...(targetDay.plans || []), moved] } };

    app.setWeeklySchedule(next);
    app.showToastCustom?.(`${td.getMonth() + 1}월 ${td.getDate()}일로 미뤘어요${placeMsg}`, 'taco');
  }, [app.weeklySchedule, app.setWeeklySchedule, app.showToastCustom, tempAssignments]);

  // 그리드 셀 탭 → 시간 계산 → 모달 열기
  const handleGridTap = useCallback((dayKey, tapY) => {
    const snappedMin = Math.floor(tapY / 10) * 10;
    const startMin = START_HOUR * 60 + snappedMin;
    // 지난 시간/요일은 탭 무시
    if (isPastTimeMin(dayKey, startMin)) return;
    const endMin = startMin + 30; // 기본 30분
    setModal({
      dayKey,
      allowScope: true, // 새 계획: '이번 주만 / 매주 반복' 선택 표시
      weekStart: getWeekStartStr(weekOffset),
      initial: {
        blockType: 'plan',
        start: minToStr(Math.min(startMin, 23 * 60 + 50)),
        end:   minToStr(Math.min(endMin, 24 * 60)),
      },
    });
  }, [isPastTimeMin, weekOffset]);

  // 주간 헤더 (요일 + 날짜)
  const renderWeekHeader = () => (
    <View style={{ backgroundColor: T.card, borderBottomWidth: 1, borderBottomColor: T.border }}>
      {/* 주간 네비게이션 — 컴팩트 인라인 */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingTop: 7, paddingBottom: 6 }}>
        <TouchableOpacity
          onPress={() => setWeekOffset(p => p - 1)}
          style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: T.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chevron-back" size={15} color={T.text} />
        </TouchableOpacity>
        <TouchableOpacity
          style={{ flex: 1, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 6 }}
          disabled={weekOffset === 0}
          onPress={() => setWeekOffset(0)}
        >
          <Text style={{ fontSize: 13, fontWeight: '800', color: T.text }}>{weekTitle}</Text>
          {weekOffset !== 0 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: T.accent, borderRadius: 10 }}>
              <Ionicons name="today-outline" size={9} color="#fff" />
              <Text style={{ fontSize: 9, fontWeight: '800', color: '#fff' }}>오늘</Text>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: T.accent + '18', borderRadius: 10 }}>
              <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: T.accent }} />
              <Text style={{ fontSize: 9, fontWeight: '700', color: T.accent }}>이번 주</Text>
            </View>
          )}
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setWeekOffset(p => p + 1)}
          style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: T.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chevron-forward" size={15} color={T.text} />
        </TouchableOpacity>
      </View>
      {/* 주간 요약 — 계획 대비 실행 (미래 주는 실행 데이터가 없으므로 계획만) */}
      {weekSummary.targetSec > 0 && weekOffset <= 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingBottom: 6, paddingHorizontal: 16 }}>
          <Text style={{ fontSize: 11, color: T.sub, fontWeight: '600' }}>계획 {formatShort(weekSummary.targetSec)}</Text>
          <View style={{ width: I.ko ? 110 : 80, height: 5, borderRadius: 3, backgroundColor: T.surface, overflow: 'hidden' }}>
            <View style={{ width: `${weekSummary.pct}%`, height: '100%', borderRadius: 3, backgroundColor: T.accent }} />
          </View>
          <Text style={{ fontSize: 11, color: T.text, fontWeight: '800' }}>실행 {formatShort(weekSummary.doneSec)} · {weekSummary.pct}%</Text>
        </View>
      )}
      {/* 다른 주 탐색 중: 요일 반복 템플릿임을 안내 (주별 달력으로 오해 방지) */}
      {weekOffset !== 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingBottom: 6, paddingHorizontal: 16 }}>
          <Ionicons name="repeat-outline" size={11} color={T.sub} />
          <Text style={{ fontSize: 10, color: T.sub, fontWeight: '600', ...(I.ko ? null : { flexShrink: 1 }) }} numberOfLines={I.ko ? 1 : 2}>시간표는 매주 반복돼요 · 여기서 수정하면 모든 주에 적용됩니다</Text>
        </View>
      )}
      {/* 요일 + 날짜 헤더 */}
      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: T.border }}>
        <View style={{ width: TIME_COL_W }} />
        {weekKeys().map((key, i) => {
          const date = weekDates[i];
          const isToday = isThisWeek && key === todayKey;
          return (
            <View key={key} style={{ width: DAY_W, alignItems: 'center', paddingVertical: 4, borderLeftWidth: 1, borderLeftColor: T.border + '60' }}>
              <Text style={{ fontSize: 10, fontWeight: '700', color: key === 'sat' ? T.accent : key === 'sun' ? T.red : T.sub }}>
                {DAY_LABELS[DAY_KEYS.indexOf(key)]}
              </Text>
              <View style={{
                width: 22, height: 22, borderRadius: 11, marginTop: 2,
                backgroundColor: isToday ? T.accent : 'transparent',
                alignItems: 'center', justifyContent: 'center',
              }}>
                <Text style={{ fontSize: 12, fontWeight: isToday ? '800' : '600',
                  color: isToday ? '#fff' : key === 'sat' ? T.accent : key === 'sun' ? T.red : T.text }}>
                  {date.getDate()}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );

  // 그리드 (시간 + 블록)
  const renderGrid = () => (
    <View style={{ flexDirection: 'row' }}>
      {/* 시간 컬럼 — 06~23 라벨 + 하단 24 라벨 */}
      <View style={{ width: TIME_COL_W, borderRightWidth: 1, borderRightColor: T.border }}>
        {Array.from({ length: TOTAL_HOURS }).map((_, i) => {
          const hour = START_HOUR + i;
          const isKey = hour % 3 === 0; // 06·09·12·15·18·21 강조
          return (
            <View key={i} style={{ height: HOUR_H, justifyContent: 'flex-start', paddingTop: 2, alignItems: 'flex-end', paddingRight: 6 }}>
              <Text style={{ fontSize: isKey ? 11 : 10, color: isKey ? T.accent : T.sub, fontWeight: isKey ? '800' : '500' }}>
                {String(hour).padStart(2, '0')}
              </Text>
            </View>
          );
        })}
        {/* 24 라벨 */}
        <View style={{ height: 14, justifyContent: 'flex-start', paddingTop: 1, alignItems: 'flex-end', paddingRight: 6 }}>
          <Text style={{ fontSize: 11, color: T.accent, fontWeight: '800' }}>24</Text>
        </View>
      </View>

      {/* 요일별 컬럼 */}
      {weekKeys().map((key, di) => {
        const dayData = getDayData(key);
        const isToday = isThisWeek && key === todayKey;
        const dayDateStr = weekDateStrs[di]; // 이 컬럼의 실제 날짜 (계획 달성률 계산용)
        const blockName = (label, h) => {
          const { text, style, lines } = nameFit(label, h);
          return <Text accessibilityLabel={label} style={{ fontSize: 10, fontWeight: '800', color: '#fff', ...style }} numberOfLines={lines}>{text}</Text>;
        };
        const TOTAL_ROWS = TOTAL_HOURS; // 06:00~24:00 (18행, 마지막 행 하단이 24:00)

        // 전날 자정 넘는 일정 → 이 날 상단에 이어서 표시
        const prevKey = weekKeys()[(di - 1 + 7) % 7];
        const prevData = getDayData(prevKey), prevWeek = weekOfPrevDay(key, weekDateStrs[0]);
        const carryovers = [
          ...(prevData.fixed || []).filter(f => f.start && f.end && isMidnightCrossing(f.start, f.end) && isPlanInWeek(f, prevWeek, prevKey)),
          ...(prevData.plans || []).filter(p => p.start && p.end && isMidnightCrossing(p.start, p.end) && isPlanInWeek(p, prevWeek, prevKey)),
        ];

        return (
          <View key={key} style={{ width: DAY_W, borderLeftWidth: 1, borderLeftColor: T.border + '60', position: 'relative', backgroundColor: isToday ? T.accent + '06' : 'transparent' }}>

            {/* 시간 행 — 정상 레이아웃 흐름 + 10분 구분선 */}
            {Array.from({ length: TOTAL_ROWS }).map((_, i) => (
              <View key={i} style={{
                height: HOUR_H,
                borderTopWidth: 1,
                borderTopColor: T.sub + '70',
                position: 'relative',
              }}>
                {/* 10분 구분선 */}
                <View style={{ position: 'absolute', top: 10, left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: T.sub, opacity: 0.3 }} />
                <View style={{ position: 'absolute', top: 20, left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: T.sub, opacity: 0.3 }} />
                {/* 30분 구분선 */}
                <View style={{ position: 'absolute', top: 30, left: 0, right: 0, height: 1, backgroundColor: T.sub, opacity: 0.6 }} />
                {/* 10분 구분선 */}
                <View style={{ position: 'absolute', top: 40, left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: T.sub, opacity: 0.3 }} />
                <View style={{ position: 'absolute', top: 50, left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: T.sub, opacity: 0.3 }} />
              </View>
            ))}

            {/* 탭 영역 */}
            <TouchableOpacity
              activeOpacity={0.7}
              style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
              onPress={(e) => handleGridTap(key, e.nativeEvent.locationY)}
            />

            {/* 지난 시간대 오버레이 */}
            {(() => {
              let pastH = 0;
              if (weekOffset < 0) {
                // 지난 주 전체
                pastH = GRID_H;
              } else if (isThisWeek) {
                if (isPastDay(key)) pastH = GRID_H;       // 이번 주 지난 요일 전체
                else if (key === todayKey) pastH = nowY;  // 오늘은 현재 시간까지
              }
              if (pastH <= 0) return null;
              return (
                <View pointerEvents="none" style={{
                  position: 'absolute', top: 0, left: 0, right: 0, height: pastH,
                  backgroundColor: T.text === '#E8E8F2' ? '#ffffff14' : '#00000014',
                }} />
              );
            })()}

            {/* 전날에서 자정 넘어 이어지는 블록 */}
            {carryovers.map(b => {
              const geo = carryoverGeometry(b.end);
              if (!geo) return null;
              const blockColor = b.color || '#95A5A6';
              return (
                <View key={`carry_${b.id}`} style={{
                  position: 'absolute', left: 1, right: 1, top: geo.top, height: geo.height,
                  backgroundColor: blockColor,
                  borderRadius: 4, borderLeftWidth: 3, borderLeftColor: blockColor,
                  paddingHorizontal: 3, paddingVertical: 2, overflow: 'hidden',
                  elevation: 2,
                }}>
                  <Text style={{ fontSize: 9, color: '#ffffffCC' }} numberOfLines={1}>↪{until(b.end)}</Text>
                  {geo.height > 20 && blockName(b.label, geo.height)}
                </View>
              );
            })}

            {/* 고정 일정 블록 — 탭하면 정보 + 편집 화면 안내 (무반응이면 고장으로 느껴짐) */}
            {(dayData.fixed || []).filter(f => isPlanInWeek(f, weekDateStrs[0], key)).map(f => {
              const { top, height } = blockGeometry(f.start, f.end);
              if (height < 4) return null;
              const blockColor = f.color || '#95A5A6';
              return (
                <TouchableOpacity key={f.id}
                  activeOpacity={0.75}
                  onPress={() => Alert.alert(
                    f.label,
                    `${f.start}${I.to}${f.end}${isMidnightCrossing(f.start, f.end) ? ' (익일)' : ''}`,
                    [
                      { text: '닫기', style: 'cancel' },
                      { text: '이번 주만 휴무', onPress: () => handleDeleteThisWeek(key, f.id, weekDateStrs[0], 'fixed') },
                      { text: '수정', onPress: () => setModal({ dayKey: key, fixedEdit: true, weekStart: weekDateStrs[0], initial: { ...f, blockType: 'fixed' } }) },
                      { text: '시간표 편집(매주)', onPress: () => setShowScheduleEditor(true) },
                    ],
                  )}
                  style={{
                    position: 'absolute', left: 1, right: 1, top, height,
                    backgroundColor: blockColor,
                    borderRadius: 4, borderLeftWidth: 3, borderLeftColor: blockColor,
                    paddingHorizontal: 3, paddingVertical: 2, overflow: 'hidden',
                    elevation: 2,
                  }}
                >
                  <Text style={{ fontSize: 9, color: '#ffffffCC' }} numberOfLines={1}>{f.start}{height > 14 && (I.ko || DAY_W >= 66) ? until(isMidnightCrossing(f.start, f.end) ? '익일' : f.end) : ''}</Text>
                  {height > 20 && blockName(f.label, height)}
                </TouchableOpacity>
              );
            })}

            {/* 공부 계획 블록 (start 있는 것만, 이번 주 해당분만) + 오늘만 임시 배치 */}
            {[
              ...(dayData.plans || []).filter(p => isPlanInWeek(p, weekDateStrs[0], key) && p.start && p.end && tempAssignments[makeTKey(weekDateStrs[0], p.id)]?.dayKey !== key),
              ...Object.entries(tempAssignments)
                .filter(([k, v]) => tkeyWeek(k) === weekDateStrs[0] && v.dayKey === key)
                .map(([k, times]) => {
                  const plan = (dayData.plans || []).find(p => p.id === tkeyPlan(k));
                  return plan ? { ...plan, start: times.start, end: times.end, _tempAssigned: true } : null;
                })
                .filter(Boolean),
            ].map(p => {
              const { top, height } = blockGeometry(p.start, p.end);
              if (height < 4) return null;
              const blockColor = p.color || T.accent;
              return (
                <TouchableOpacity key={p.id}
                  style={{
                    position: 'absolute', left: 1, right: 1, top, height,
                    backgroundColor: blockColor + 'E0',
                    borderRadius: 4, borderLeftWidth: 3, borderLeftColor: blockColor,
                    paddingHorizontal: 3, paddingVertical: 2, overflow: 'hidden',
                    elevation: 2,
                  }}
                  onPress={() => setPlanSheet({ plan: p, dayKey: key, dateStr: dayDateStr })}
                >
                  <Text style={{ fontSize: 9, color: '#ffffffCC' }} numberOfLines={1}>{p.start}{height > 14 && (I.ko || DAY_W >= 66) ? until(p.end) : ''}</Text>
                  {height > 20 && blockName(p.label, height)}
                  {/* 달성률 미니바 — 그 날짜에 이 계획으로 공부한 기록이 있을 때만 */}
                  {(() => {
                    const doneSec = planDoneSec(p, weekPlanSessions, dayDateStr);
                    if (doneSec <= 0 || height <= 24) return null;
                    const pct = Math.min(100, Math.round(doneSec / Math.max(60, (p.targetMin || 60) * 60) * 100));
                    return (
                      <View style={{ position: 'absolute', left: 3, right: 3, bottom: 2, height: 3, borderRadius: 2, backgroundColor: '#ffffff45', overflow: 'hidden' }}>
                        <View style={{ width: `${pct}%`, height: '100%', backgroundColor: '#fff' }} />
                      </View>
                    );
                  })()}
                </TouchableOpacity>
              );
            })}

            {/* 오늘 현재 시간 선 */}
            {isToday && nowY >= 0 && nowY <= GRID_H && (
              <View style={{ position: 'absolute', top: nowY - 1, left: -4, right: 0, flexDirection: 'row', alignItems: 'center', zIndex: 10 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: T.red }} />
                <View style={{ flex: 1, height: 2, backgroundColor: T.red }} />
              </View>
            )}
          </View>
        );
      })}
    </View>
  );

  // ── D-Day → 시험 할일 연결 시트 ──
  const [ddayTodoSheet, setDdayTodoSheet] = useState(null); // 열려 있는 D-Day 객체
  const [examTodoInput, setExamTodoInput] = useState('');
  const addExamTodo = () => {
    const text = examTodoInput.trim();
    if (!text || !ddayTodoSheet) return;
    app.addTodo({ text, scope: 'exam', ddayId: ddayTodoSheet.id });
    setExamTodoInput('');
  };

  // ── D-Day CRUD 헬퍼 ──
  const DDAY_PRESETS = !I.ko ? examPresets(app.settings.schoolLevel) : [
    // 수능은 오늘 기준 다음 수능 (utils/suneungDate — 해마다 손으로 바꾸던 것, 2026-12-15)
    (() => { const s = nextSuneung(getToday()); return { label: s.label, date: s.date }; })(),
    { label: '중간고사', date: null }, { label: '기말고사', date: null }, { label: '모의고사', date: null },
  ];

  // 선택된 날짜 Set 토글
  const toggleDdDate = (dateStr) => {
    setDdSelectedDates(prev => {
      const next = new Set(prev);
      if (next.has(dateStr)) next.delete(dateStr); else next.add(dateStr);
      return next;
    });
  };

  // 선택된 날짜들 → 정렬 배열, 시작일, 일수 계산
  const ddSortedDates = useMemo(() => [...ddSelectedDates].sort(), [ddSelectedDates]);
  const ddStartDate = ddSortedDates.length > 0 ? ddSortedDates[0] : null;
  const ddEndDate = ddSortedDates.length > 0 ? ddSortedDates[ddSortedDates.length - 1] : null;
  const ddComputedDays = ddStartDate && ddEndDate
    ? Math.round((new Date(ddEndDate + 'T00:00:00') - new Date(ddStartDate + 'T00:00:00')) / 86400000) + 1
    : 0;
  // YYYY-MM-DD → M/D 형식으로 축약
  const fmtMD = (dateStr) => { if (!dateStr) return ''; const [, m, d] = dateStr.split('-'); return I.ko ? `${parseInt(m)}/${parseInt(d)}` : I.md(parseInt(m), parseInt(d)); };
  const ddDateLabel = ddSelectedDates.size === 0 ? '' : ddSelectedDates.size === 1 ? fmtMD(ddStartDate) : `${fmtMD(ddStartDate)} ~ ${fmtMD(ddEndDate)} (${ddComputedDays}일)`;

  // 달력의 달은 언제나 그 달 1일로 둔다 — 29~31일에서 한 달을 넘기면 2월을 건너뛰고 3월이 나왔다
  const pickerMonthOf = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
  const openAddDDay = (prefillDate) => {
    setEditingDDay(null);
    setDdLabel('');
    setDdSelectedDates(prefillDate ? new Set([prefillDate]) : new Set());
    setDdPickerMonth(pickerMonthOf(prefillDate ? new Date(prefillDate + 'T00:00:00') : new Date()));
    setShowDDayModal(true);
  };
  const openEditDDay = (dd) => {
    setEditingDDay(dd);
    setDdLabel(dd.label);
    // 기존 date + days → 날짜 Set 복원
    const dates = new Set();
    if (dd.date) {
      const days = dd.days || 1;
      for (let i = 0; i < days; i++) {
        const d = new Date(dd.date + 'T00:00:00');
        d.setDate(d.getDate() + i);
        dates.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
      }
      setDdPickerMonth(pickerMonthOf(new Date(dd.date + 'T00:00:00')));
    }
    setDdSelectedDates(dates);
    setShowDDayModal(true);
  };
  const handleSaveDDay = () => {
    if (!ddLabel.trim() || ddSelectedDates.size === 0) { app.showToastCustom('이름과 날짜를 선택하세요', 'paengi'); return; }
    const saveDate = ddStartDate;
    const saveDays = ddComputedDays;
    if (editingDDay) {
      app.updateDDay(editingDDay.id, { label: ddLabel.trim(), date: saveDate, days: saveDays });
      app.showToastCustom('일정 수정 완료!', 'taco');
    } else {
      if (app.ddays.length >= 10) { app.showToastCustom('일정은 최대 10개까지!', 'paengi'); return; }
      app.addDDay({ label: ddLabel.trim(), date: saveDate, days: saveDays });
      app.showToastCustom('일정 추가 완료!', 'taco');
    }
    setShowDDayModal(false);
  };
  const handleDeleteDDay = (dd) => {
    Alert.alert('일정 삭제', `"${dd.label}"을 삭제할까요?`, [
      { text: '취소', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: () => app.removeDDay(dd.id) },
    ]);
  };

  // ── 월간 캘린더 데이터 ──
  const ddPickerStr = I.ko ? `${ddPickerMonth.getFullYear()}.${String(ddPickerMonth.getMonth() + 1).padStart(2, '0')}` : `${ddPickerMonth.getFullYear()}년 ${ddPickerMonth.getMonth() + 1}월`;
  const ddPickerCells = useMemo(() => {
    const y = ddPickerMonth.getFullYear(), m = ddPickerMonth.getMonth();
    const first = new Date(y, m, 1), last = new Date(y, m + 1, 0);
    const cells = Array(dayOfWeekIndex(first)).fill(null);
    for (let d = 1; d <= last.getDate(); d++) {
      const ds = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, date: ds });
    }
    return cells;
  }, [ddPickerMonth]);

  // 날짜별 공부 시간 (초) 맵
  const studyByDate = useMemo(() => {
    const map = {};
    (app.sessions || []).forEach(s => {
      if (!s.date || !s.durationSec) return;
      map[s.date] = (map[s.date] || 0) + s.durationSec;
    });
    return map;
  }, [app.sessions]);

  // D-Day 날짜 셋 (시험 기간 포함)
  const ddayDateMap = useMemo(() => {
    const map = {}; // { 'YYYY-MM-DD': { label, color, isStart, isEnd, isExamRange } }
    (app.ddays || []).forEach(dd => {
      if (!dd.date) return;
      const days = dd.days || 1;
      for (let i = 0; i < days; i++) {
        const d = new Date(dd.date + 'T00:00:00');
        d.setDate(d.getDate() + i);
        const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        map[ds] = { label: dd.label, isPinned: dd.isPrimary, isStart: i === 0, isEnd: i === days - 1, days };
      }
    });
    return map;
  }, [app.ddays]);

  // 월간 뷰 렌더링
  const renderMonthly = () => {
    const now = new Date();
    const targetDate = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
    const targetYear = targetDate.getFullYear();
    const targetMonth = targetDate.getMonth();
    const daysInMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
    const firstDow = dayOfWeekIndex(targetDate);

    const cells = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);

    // 마지막 행도 7개로 패딩
    const paddedCells = [...cells];
    while (paddedCells.length % 7 !== 0) paddedCells.push(null);
    const rows = [];
    for (let i = 0; i < paddedCells.length; i += 7) rows.push(paddedCells.slice(i, i + 7));
    const cellPct = `${100 / 7}%`;
    // 아이패드에서 셀 높이를 화면 높이 기준으로 동적 계산 (달력 6주 기준)
    const totalRows = Math.ceil(cells.length / 7);
    const cellH = isTablet ? Math.max(72, Math.floor((winH * 0.52) / totalRows)) : 64;
    const todayStr = getToday();
    // 선택된 날짜의 상세 정보
    const selDateStr = selectedDate;
    const selStudySec = selDateStr ? (studyByDate[selDateStr] || 0) : 0;
    const selEvents = selDateStr ? (app.ddays || []).filter(dd => {
      if (!dd.date) return false;
      const start = new Date(dd.date + 'T00:00:00');
      const end = new Date(start);
      end.setDate(end.getDate() + (dd.days || 1) - 1);
      const sel = new Date(selDateStr + 'T00:00:00');
      return sel >= start && sel <= end;
    }) : [];
    const selSessions = selDateStr ? (app.sessions || []).filter(s => s.date === selDateStr) : [];

    // 공부량 기준 색상 농도
    const getStudyDotOpacity = (dateStr) => {
      const sec = studyByDate[dateStr] || 0;
      if (sec === 0) return 0;
      if (sec < 1800) return 0.25;   // ~30분
      if (sec < 3600) return 0.45;   // ~1시간
      if (sec < 7200) return 0.65;   // ~2시간
      return 0.85;
    };

    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[{ paddingHorizontal: 8, paddingTop: 8, paddingBottom: insets.bottom + 80 }, isTablet && { maxWidth: tabletMaxW, alignSelf: 'center', width: '100%' }]}>
        {/* 요일 헤더 */}
        <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: T.border }}>
          {weekOrder(DAY_LABELS).map((l, i) => (
            <View key={i} style={{ width: cellPct, alignItems: 'center', paddingVertical: 6 }}>
              <Text style={{ fontSize: isTablet ? 13 : 11, fontWeight: '700', color: dowAt(i) === 0 ? T.red : dowAt(i) === 6 ? T.accent : T.sub }}>{l}</Text>
            </View>
          ))}
        </View>

        {/* 날짜 셀 그리드 — 행별 flex:1 */}
        <View style={{ borderBottomWidth: 1, borderBottomColor: T.border }}>
          {rows.map((row, rowIdx) => (
            <View key={rowIdx} style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: T.border }}>
              {row.map((d, colIdx) => {
                const idx = rowIdx * 7 + colIdx;
                const dotSize = isTablet ? 7 : 5;
                if (!d) return (
                  <View key={`e${idx}`} style={{
                    width: cellPct, height: cellH,
                    borderRightWidth: colIdx < 6 ? 1 : 0, borderRightColor: T.border,
                  }} />
                );
                const dateStr = `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                const isToday = dateStr === todayStr;
                const isSel = dateStr === selectedDate;
                const dow = new Date(targetYear, targetMonth, d).getDay();
                const isPast = dateStr < todayStr;
                const ddayInfo = ddayDateMap[dateStr];
                const studyOp = getStudyDotOpacity(dateStr);
                const daysLeft = calcDDay(dateStr);

                return (
                  <TouchableOpacity key={idx} activeOpacity={0.6}
                    onPress={() => setSelectedDate(isSel ? null : dateStr)}
                    onLongPress={() => { if (!isPast) openAddDDay(dateStr); }}
                    style={{
                      width: cellPct, height: cellH, padding: 4,
                      borderRightWidth: colIdx < 6 ? 1 : 0, borderRightColor: T.border,
                      backgroundColor: isSel ? T.accent + '12' : ddayInfo ? (T.accent + '10') : 'transparent',
                    }}>
                    {/* 날짜 숫자 */}
                    <View style={{ alignItems: 'center', marginBottom: 4 }}>
                      <View style={{
                        width: isTablet ? 28 : 22, height: isTablet ? 28 : 22,
                        borderRadius: isTablet ? 14 : 11,
                        alignItems: 'center', justifyContent: 'center',
                        backgroundColor: isToday ? T.accent : isSel ? T.accent + '30' : 'transparent',
                        borderWidth: isSel && !isToday ? 1.5 : 0,
                        borderColor: T.accent,
                      }}>
                        <Text style={{ fontSize: isTablet ? 15 : 12, fontWeight: isToday ? '900' : '600',
                          color: isToday ? '#fff' : dow === 0 ? T.red : dow === 6 ? T.accent : T.text }}>
                          {d}
                        </Text>
                      </View>
                    </View>

                    {/* 공부 기록 도트 */}
                    {(isPast || isToday) && studyOp > 0 && (
                      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 2, marginBottom: 3 }}>
                        {[...Array(Math.ceil(studyOp * 3))].map((_, i) => (
                          <View key={i} style={{ width: dotSize, height: dotSize, borderRadius: dotSize / 2, backgroundColor: T.accent, opacity: 0.7 + i * 0.1 }} />
                        ))}
                      </View>
                    )}

                    {/* D-Day 이벤트 마커 */}
                    {ddayInfo && (
                      // 외국말 시험 이름은 한 낱말이 길다 — 칸의 안쪽 여백까지 쓰고, 그래도 길면 음절에서 나눈다 (네덜란드어 「Eindexame/n」, 2026-12-26)
                      <Text style={[{ fontSize: isTablet ? 9 : 8, fontWeight: '800', color: T.accent, textAlign: 'center' }, I.ko ? null : { marginHorizontal: -3 }]}
                        numberOfLines={I.ko ? 1 : 2} {...(I.ko ? null : { android_hyphenationFrequency: 'normal' })}>
                        {ddayInfo.label}
                      </Text>
                    )}

                    {/* D-Day 임박 뱃지 */}
                    {ddayInfo && ddayInfo.isStart && daysLeft !== null && daysLeft >= 0 && daysLeft <= 14 && (
                      <View style={{ backgroundColor: daysLeft <= 3 ? T.red : T.accent, borderRadius: 4, paddingHorizontal: 3, alignSelf: 'center', marginTop: 1 }}>
                        <Text style={{ fontSize: 7, fontWeight: '800', color: '#fff' }} {...I.fit}>
                          {I.dday(daysLeft)}
                        </Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>

        {/* ── 선택된 날짜 상세 ── */}
        {selectedDate && (
          <View style={{ marginTop: 12, backgroundColor: T.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: T.border }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <Text style={{ fontSize: 15, fontWeight: '800', color: T.text }}>
                {(() => {
                  const d = new Date(selectedDate + 'T00:00:00');
                  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${['일','월','화','수','목','금','토'][d.getDay()]})`;
                })()}
              </Text>
              {!selectedDate || selectedDate >= todayStr ? (
                <TouchableOpacity onPress={() => openAddDDay(selectedDate)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8, backgroundColor: T.accent }}>
                  <Ionicons name="add" size={13} color="#fff" />
                  <Text style={{ fontSize: 11, fontWeight: '800', color: '#fff' }}>일정 추가</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {/* 공부 기록 */}
            {selStudySec > 0 && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: T.surface, borderRadius: 8 }}>
                <Ionicons name="time-outline" size={14} color={T.accent} />
                <Text style={{ fontSize: 13, fontWeight: '700', color: T.text }}>
                  공부 {Math.floor(selStudySec / 3600)}시간 {Math.round((selStudySec % 3600) / 60)}분
                </Text>
                <Text style={{ fontSize: 11, color: T.sub, marginLeft: 'auto' }}>{selSessions.length}세션</Text>
              </View>
            )}

            {/* 세션 상세 */}
            {selSessions.length > 0 && (
              <View style={{ gap: 4, marginBottom: selEvents.length > 0 ? 10 : 0 }}>
                {selSessions.map((sess, i) => {
                  const subj = (app.subjects || []).find(s => s.id === sess.subjectId);
                  const sessLabel = (stripLeadingEmoji(sess.label) || '').trim(); // \p{Emoji}에는 숫자도 들어 있어 「25분 집중」이 「분 집중」이 됐다
                  return (
                    <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: subj?.color || T.accent }} />
                      <Text style={{ fontSize: 12, fontWeight: '600', color: T.text }} numberOfLines={1}>
                        {subj?.name || sessLabel || '과목 없음'}
                      </Text>
                      {/* 타이머 없이 넣은 기록 표시 (utils/manualSession.js) */}
                      {isManualSession(sess) && (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, borderWidth: 1, borderColor: T.sub + '60', borderRadius: 5, paddingHorizontal: 4 }}>
                          <Ionicons name="create-outline" size={10} color={T.sub} />
                          <Text style={{ fontSize: 10, color: T.sub, fontWeight: '700' }}>{MANUAL_LABEL}</Text>
                        </View>
                      )}
                      <Text style={{ fontSize: 11, color: T.sub, marginLeft: 'auto' }}>
                        {Math.round((sess.durationSec || 0) / 60)}분
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}

            {/* 해당 날짜 이벤트 */}
            {selEvents.length > 0 && (
              <View style={{ gap: 6 }}>
                {selEvents.map(dd => (
                  <TouchableOpacity key={dd.id} activeOpacity={0.75} onPress={() => setDdayTodoSheet(dd)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: T.accent + '10', borderRadius: 8 }}>
                    <Ionicons name="flag" size={14} color={T.accent} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: T.text }}>{dd.label}</Text>
                      <Text style={{ fontSize: 11, color: T.sub }}>{I.ymd(dd.date)}{dd.days > 1 ? ` (${dd.days}일간)` : ''} · {formatDDay(dd.date)}</Text>
                    </View>
                    <TouchableOpacity onPress={() => openEditDDay(dd)} style={{ padding: 4 }}>
                      <Ionicons name="pencil-outline" size={14} color={T.sub} />
                    </TouchableOpacity>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* 아무 데이터도 없을 때 */}
            {selStudySec === 0 && selEvents.length === 0 && (
              <Text style={{ fontSize: 13, color: T.sub, textAlign: 'center', paddingVertical: 8 }}>
                {selectedDate < todayStr ? '공부 기록이 없어요' : '등록된 일정이 없어요'}
              </Text>
            )}
          </View>
        )}

        {/* ── D-Day 이벤트 목록 ── */}
        <View style={{ marginTop: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, paddingHorizontal: 4 }}>
            <Text style={{ fontSize: 15, fontWeight: '800', color: T.text }}>일정 · D-Day</Text>
            <TouchableOpacity onPress={() => openAddDDay(null)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 5, paddingHorizontal: 12, borderRadius: 20, backgroundColor: T.accent }}>
              <Ionicons name="add" size={14} color="#fff" />
              <Text style={{ fontSize: 12, fontWeight: '800', color: '#fff' }}>추가</Text>
            </TouchableOpacity>
          </View>

          {(app.ddays || []).length === 0 && (
            <View style={{ paddingVertical: 24, alignItems: 'center', backgroundColor: T.card, borderRadius: 14, borderWidth: 1, borderColor: T.border }}>
              <Ionicons name="calendar-outline" size={32} color={T.sub} />
              <Text style={{ fontSize: 13, color: T.sub, marginTop: 8 }}>등록된 일정이 없어요</Text>
              <Text style={{ fontSize: 11, color: T.sub, marginTop: 2, ...(I.ko ? null : { textAlign: 'center' }) }}>시험, 모의고사 등 중요 일정을 추가해보세요</Text>
            </View>
          )}

          {(app.ddays || []).sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(dd => {
            const days = calcDDay(dd.date);
            const isPast = days !== null && days < 0;
            const isUrgent = days !== null && days >= 0 && days <= 14;
            const examTodos = app.getExamTodos?.(dd.id) || [];
            const examDone = examTodos.filter(t => t.done).length;
            return (
              <TouchableOpacity key={dd.id} activeOpacity={0.8} onPress={() => setDdayTodoSheet(dd)} style={{
                flexDirection: 'row', alignItems: 'center', gap: 10,
                paddingVertical: 10, paddingHorizontal: 12, marginBottom: 6,
                backgroundColor: T.card, borderRadius: 12, borderWidth: 1,
                borderColor: isUrgent ? T.accent + '60' : T.border,
                opacity: isPast ? 0.5 : 1,
              }}>
                {/* 고정(핀) 토글 */}
                <TouchableOpacity onPress={() => app.setPrimaryDDay(dd.id)}>
                  <Ionicons name={dd.isPrimary ? 'star' : 'star-outline'} size={18} color={dd.isPrimary ? T.gold : T.sub} />
                </TouchableOpacity>

                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: T.text }}>{dd.label}</Text>
                  <Text style={{ fontSize: 11, color: T.sub }}>
                    {I.ymd(dd.date)}{dd.days > 1 ? ` · ${dd.days}일간` : ''}
                    {examTodos.length > 0 ? `  ·  할 일 ${examDone}/${examTodos.length}` : '  ·  탭해서 할 일 추가'}
                  </Text>
                </View>

                {/* D-Day 뱃지 */}
                <View style={{
                  paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8,
                  backgroundColor: days === 0 ? T.red : isUrgent ? T.accent : T.surface,
                }}>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: days === 0 || isUrgent ? '#fff' : T.text }}>
                    {formatDDay(dd.date)}
                  </Text>
                </View>

                {/* 편집/삭제 */}
                <TouchableOpacity onPress={() => openEditDDay(dd)} style={{ padding: 4 }}>
                  <Ionicons name="pencil-outline" size={14} color={T.sub} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleDeleteDDay(dd)} style={{ padding: 4 }}>
                  <Ionicons name="close-circle-outline" size={16} color={T.red} />
                </TouchableOpacity>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
    );
  };

  // 미배치 계획 (start 없는 plans) 패널
  const unscheduledPlans = useMemo(() => {
    const result = {};
    DAY_KEYS.forEach(key => {
      const plans = (getDayData(key).plans || []).filter(p => !p.start && isPlanInWeek(p, weekDateStrs[0], key));
      if (plans.length > 0) result[key] = plans;
    });
    return result;
  }, [getDayData, app.weeklySchedule, weekDateStrs]);

  const hasUnscheduled = Object.keys(unscheduledPlans).length > 0;

  // 이번 주에 아직 안 옮긴(임시배치 제외) 미배치 계획 수 — 접힘 바 배지용
  const unscheduledCount = useMemo(() => {
    const ws = getWeekStartStr(weekOffset);
    return Object.entries(unscheduledPlans).reduce((sum, [key, plans]) =>
      sum + plans.filter(p => tempAssignments[makeTKey(ws, p.id)]?.dayKey !== key).length, 0);
  }, [unscheduledPlans, tempAssignments, weekOffset]);

  // 오늘 타임라인 아이템 (고정 + 시간배치 계획 + 오늘만 임시배치, 시간순)
  const todayAllItems = useMemo(() => {
    const dayData = getDayData(todayKey);
    const todayWeek = getWeekStartStr(0);
    const tempPlans = Object.entries(tempAssignments)
      .filter(([k, v]) => tkeyWeek(k) === todayWeek && v.dayKey === todayKey)
      .map(([k, times]) => {
        const plan = (dayData.plans || []).find(p => p.id === tkeyPlan(k));
        return plan ? { ...plan, start: times.start, end: times.end, itemType: 'plan', _tempAssigned: true } : null;
      }).filter(Boolean);
    return [
      ...(dayData.fixed || []).filter(f => isPlanInWeek(f, todayWeek, todayKey)).map(f => ({ ...f, itemType: 'fixed' })),
      ...(dayData.plans || []).filter(p => isPlanInWeek(p, todayWeek, todayKey) && p.start && p.end && tempAssignments[makeTKey(todayWeek, p.id)]?.dayKey !== todayKey).map(p => ({ ...p, itemType: 'plan' })),
      ...tempPlans,
    ].sort((a, b) => parseTimeToMin(a.start) - parseTimeToMin(b.start));
  }, [getDayData, todayKey, today, app.weeklySchedule, tempAssignments]); // today: 한 주 뒤 같은 요일에 깨어나면 요일은 같고 주가 다르다

  // 특정 요일의 빈 시간 슬롯 계산 (30분 이상)
  // excludeId: 시간 변경 중인 계획 자신은 점유에서 제외 → 현재 자리도 빈 시간으로 다시 보임
  // weekStart: 그 날이 든 주 — 보고 있는 주로 보면 다른 주에 간 일정으로 오늘의 빈 시간을 셌다
  const getDayFreeSlots = useCallback((dayKey, excludeId, weekStart) => {
    const dd = getDayData(dayKey);
    // tempAssignments 중 같은 요일/주차에 배치된 항목도 점유 시간으로 포함
    const tempItems = Object.entries(tempAssignments)
      .filter(([k, a]) => tkeyPlan(k) !== excludeId && tkeyWeek(k) === weekStart && a.dayKey === dayKey && a.start && a.end)
      .map(([, a]) => ({ start: a.start, end: a.end }));
    // 전날에서 자정 넘어온 일정(예: 수면 23:00~07:00)은 이 날 오전을 점유 → 00:00~끝 블록으로 포함
    const prevKey = DAY_KEYS[(DAY_KEYS.indexOf(dayKey) - 1 + 7) % 7];
    const prevDd = getDayData(prevKey);
    const carryItems = [...(prevDd.fixed || []), ...(prevDd.plans || [])]
      .filter(it => it.start && it.end && isMidnightCrossing(it.start, it.end) && isPlanInWeek(it, weekOfPrevDay(dayKey, weekStart), prevKey))
      .map(it => ({ start: '00:00', end: it.end }));
    const items = [
      ...carryItems,
      ...(dd.fixed || []).filter(f => isPlanInWeek(f, weekStart, dayKey)).map(f => ({ ...f })),
      ...(dd.plans || []).filter(p => p.id !== excludeId && p.start && p.end && isPlanInWeek(p, weekStart, dayKey)).map(p => ({ ...p })),
      ...tempItems,
    ].sort((a, b) => parseTimeToMin(a.start) - parseTimeToMin(b.start));
    const MIN_GAP = 30;
    const slots = [];
    // 하루 시작(06:00)부터 추적 → 첫 일정 이전 오전 빈 시간, 일정 없는 날 전체도 추천됨
    let prevEnd = START_HOUR * 60;
    for (const item of items) {
      const s = parseTimeToMin(item.start);
      const e = isMidnightCrossing(item.start, item.end) ? 24 * 60 : parseTimeToMin(item.end);
      if (s - prevEnd >= MIN_GAP) {
        slots.push({ start: minToStr(prevEnd), end: minToStr(s), durationMin: s - prevEnd });
      }
      prevEnd = Math.max(prevEnd, e);
    }
    if (24 * 60 - prevEnd >= MIN_GAP) {
      slots.push({ start: minToStr(prevEnd), end: '24:00', durationMin: 24 * 60 - prevEnd });
    }
    return slots;
  }, [getDayData, tempAssignments]);


  // 주간 제목 문자열
  const weekTitle = useMemo(() => {
    const dates = weekDates;
    const first = dates[0];
    const last  = dates[6];
    if (first.getMonth() === last.getMonth()) {
      return `${first.getFullYear()}년 ${first.getMonth() + 1}월`;
    }
    return `${first.getMonth() + 1}월 ~ ${last.getMonth() + 1}월`;
  }, [weekDates]);

  const monthTitle = useMemo(() => {
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
    return `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
  }, [monthOffset, today]);

  // ─── 오늘 뷰 렌더링 ───
  const renderToday = () => {
    const dayData = getDayData(todayKey);
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const allItems = todayAllItems;
    const curWeekStart = getWeekStartStr(0);
    const unscheduled = (dayData.plans || []).filter(p => isPlanInWeek(p, curWeekStart, todayKey) && !p.start && tempAssignments[makeTKey(curWeekStart, p.id)]?.dayKey !== todayKey);

    // 전체 진행률
    const plansWithTarget = (dayData.plans || []).filter(p => isPlanInWeek(p, curWeekStart, todayKey) && (p.targetMin || 0) > 0);
    const totalTargetSec = plansWithTarget.reduce((sum, p) => sum + p.targetMin * 60, 0);
    const totalDoneSec = plansWithTarget.reduce((sum, p) => {
      const done = app.getPlanCompletedSec?.(p) || 0;
      const running = (app.timers || []).find(t => planOwns(p, t.planId) && (t.status === 'running' || t.status === 'paused'));
      return sum + done + (running ? running.elapsedSec : 0);
    }, 0);
    const overallPct = totalTargetSec > 0 ? Math.min(1, totalDoneSec / totalTargetSec) : 0;
    const totalDoneMin = Math.round(totalDoneSec / 60);
    const totalTargetMin = Math.round(totalTargetSec / 60);
    const remainMin = Math.max(0, totalTargetMin - totalDoneMin);

    const dateStr = `${now.getMonth() + 1}월 ${now.getDate()}일 ${['일', '월', '화', '수', '목', '금', '토'][now.getDay()]}요일`;

    const nowLabel = `${String(Math.floor(nowMin/60)).padStart(2,'0')}:${String(nowMin%60).padStart(2,'0')}`;

    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[{ padding: 16 }, isTablet && { maxWidth: tabletMaxW, alignSelf: 'center', width: '100%' }]}>

        {/* ── 헤더: 날짜 + 진행률 통합 카드 ── */}
        <View style={{
          backgroundColor: T.card, borderRadius: T.cardRadius,
          padding: 16, borderWidth: 1, borderColor: T.border, marginBottom: 16,
        }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: totalTargetSec > 0 ? 10 : 0 }}>
            <Text style={{ fontSize: 17, fontWeight: '900', color: T.text }}>{dateStr}</Text>
            {totalTargetSec > 0 && (
              <Text style={{ fontSize: 28, fontWeight: '900', color: overallPct >= 1 ? T.green : T.accent, lineHeight: 32 }}>
                {I.pct(Math.round(overallPct * 100))}
              </Text>
            )}
          </View>
          {totalTargetSec > 0 && (
            <>
              <View style={{ height: 8, backgroundColor: T.surface, borderRadius: 4, overflow: 'hidden', marginBottom: 6 }}>
                <View style={{ height: 8, width: `${Math.round(overallPct * 100)}%`, backgroundColor: overallPct >= 1 ? T.green : T.accent, borderRadius: 4 }} />
              </View>
              <Text style={{ fontSize: 12, color: T.sub }}>
                {totalDoneMin}분 완료 · {totalTargetMin}분 목표
                {remainMin > 0 ? `  ·  ${remainMin}분 남음` : '  ·  달성!'}
              </Text>
            </>
          )}
        </View>

        {/* ── 계획 추가 — 상시 진입점 (이번 주만/매주 선택 가능) ── */}
        <TouchableOpacity
          onPress={() => setModal({ dayKey: todayKey, allowScope: true, weekStart: curWeekStart })}
          style={{
            flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
            borderWidth: 1.5, borderColor: T.accent + '50', borderStyle: 'dashed',
            borderRadius: 12, paddingVertical: 10, marginBottom: 14, backgroundColor: T.accent + '08',
          }}>
          <Ionicons name="add-circle-outline" size={16} color={T.accent} />
          <Text style={{ fontSize: 13, fontWeight: '700', color: T.accent }}>오늘 계획 추가</Text>
        </TouchableOpacity>

        {/* ── 첫 방문 안내 카드 ── */}
        {!app.settings.plannerGuideSeen && (
          <View style={{
            backgroundColor: T.accent + '12', borderRadius: T.cardRadius,
            borderWidth: 1.5, borderColor: T.accent + '40',
            padding: 14, marginBottom: 14,
          }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <Ionicons name="calendar-outline" size={20} color={T.accent} style={{ marginTop: 1 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: T.accent, marginBottom: 4 }}>
                  학교급에 맞는 기본 시간표가 설정됐어요!
                </Text>
                <Text style={{ fontSize: 12, color: T.text, lineHeight: 18 }}>
                  주간 탭에서 시간표를 확인하고, 화면 맨 아래 오른쪽 <Text style={{ fontWeight: '800' }}>반복설정</Text> 버튼으로 내 일정에 맞게 수정해보세요.
                </Text>
                <TouchableOpacity
                  onPress={() => { setShowScheduleEditor(true); app.updateSettings({ plannerGuideSeen: true }); }}
                  style={{
                    marginTop: 10, paddingVertical: 7, paddingHorizontal: 14,
                    backgroundColor: T.accent, borderRadius: 10,
                    alignSelf: 'flex-start',
                  }}>
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#fff' }}>지금 편집하기</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity
                onPress={() => app.updateSettings({ plannerGuideSeen: true })}
                style={{ padding: 2 }}>
                <Ionicons name="close" size={18} color={T.sub} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ── 일정 없음 ── */}
        {allItems.length === 0 && unscheduled.length === 0 && (
          <View style={{ alignItems: 'center', paddingVertical: 40 }}>
            <Ionicons name="calendar-outline" size={48} color={T.sub + '40'} />
            <Text style={{ fontSize: 15, color: T.sub, marginTop: 12 }}>오늘 일정이 없어요</Text>
            <TouchableOpacity onPress={() => setViewMode('weekly')} style={{ marginTop: 12,
              paddingHorizontal: 16, paddingVertical: 8, backgroundColor: T.accent, borderRadius: 20 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: '#fff' }}>주간 시간표에서 추가하기</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── 타임라인 리스트 ── */}
        {allItems.map((item, idx) => {
          const startMin = parseTimeToMin(item.start);
          const endMin = isMidnightCrossing(item.start, item.end) ? 24 * 60 : parseTimeToMin(item.end);
          const isPast = endMin <= nowMin;
          const isCurrent = startMin <= nowMin && nowMin < endMin;
          const isFixed = item.itemType === 'fixed';
          const blockColor = item.color || (isFixed ? '#95A5A6' : T.accent);

          // 계획 진행률
          let doneSec = 0, targetSec = 0, pct = 0, isDone = false, isRunning = false, runningSec = 0;
          if (!isFixed) {
            doneSec = app.getPlanCompletedSec?.(item) || 0;
            targetSec = (item.targetMin || 0) * 60;
            const runningTimer = (app.timers || []).find(t => planOwns(item, t.planId) && (t.status === 'running' || t.status === 'paused'));
            runningSec = runningTimer ? runningTimer.elapsedSec : 0;
            const currentSec = doneSec + runningSec;
            pct = targetSec > 0 ? Math.min(1, currentSec / targetSec) : 0;
            isDone = pct >= 1;
            isRunning = !!runningTimer;
          }

          const prevEnd = idx > 0 ? (isMidnightCrossing(allItems[idx-1].start, allItems[idx-1].end) ? 24*60 : parseTimeToMin(allItems[idx-1].end)) : 0;
          // 이전 항목이 현재 진행 중(아직 안 끝남)인 경우도 다음 upcoming 항목 앞에 "지금" 표시
          const prevIsCurrent = idx > 0 && parseTimeToMin(allItems[idx-1].start) <= nowMin && prevEnd > nowMin;
          const showNowLine = !isPast && startMin > nowMin && (prevEnd <= nowMin || prevIsCurrent);
          const prevItemEnd = idx > 0
            ? (isMidnightCrossing(allItems[idx-1].start, allItems[idx-1].end) ? 24*60 : parseTimeToMin(allItems[idx-1].end))
            : null;
          const gapMin = prevItemEnd !== null ? startMin - prevItemEnd : 0;

          return (
            <React.Fragment key={item.id}>

              {/* 빈 시간 구분 */}
              {gapMin >= 30 && !showNowLine && (
                <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 4 }}>
                  <View style={{ flex: 1, height: 1, backgroundColor: T.border }} />
                  <Text style={{ fontSize: 10, color: T.sub, marginHorizontal: 8, opacity: 0.7 }}>
                    {gapMin >= 60
                      ? `${Math.floor(gapMin/60)}시간${gapMin%60>0?` ${gapMin%60}분`:''} 여유`
                      : `${gapMin}분 여유`}
                  </Text>
                  <View style={{ flex: 1, height: 1, backgroundColor: T.border }} />
                </View>
              )}

              {/* 지금 구분선 (pill 형태) */}
              {showNowLine && (
                <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 8 }}>
                  <View style={{ flex: 1, height: 1.5, backgroundColor: T.red + '50' }} />
                  <View style={{ backgroundColor: T.red, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, marginHorizontal: 8 }}>
                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#fff' }}>지금 {nowLabel}</Text>
                  </View>
                  <View style={{ flex: 1, height: 1.5, backgroundColor: T.red + '50' }} />
                </View>
              )}

              <TouchableOpacity
                activeOpacity={0.75}
                onPress={isFixed
                  ? () => Alert.alert(item.label, `${item.start}${I.to}${item.end}${isMidnightCrossing(item.start, item.end) ? ' (익일)' : ''}`, [
                      { text: '닫기', style: 'cancel' },
                      { text: '이번 주만 휴무', onPress: () => handleDeleteThisWeek(todayKey, item.id, curWeekStart, 'fixed') }, // 누를 때가 아니라 그릴 때의 주 — 토요일 밤에 연 창을 자정 넘어 누르면 다음 토요일이 쉬었다
                      { text: '수정', onPress: () => setModal({ dayKey: todayKey, fixedEdit: true, weekStart: curWeekStart, initial: { ...item, blockType: 'fixed' } }) },
                      { text: '시간표 편집(매주)', onPress: () => setShowScheduleEditor(true) },
                    ])
                  : () => setPlanSheet({ plan: item, dayKey: todayKey, dateStr: getToday() })}
                style={{
                  flexDirection: 'row', alignItems: 'center',
                  backgroundColor: isCurrent ? blockColor + '14' : (isDone ? T.surface : T.card),
                  borderRadius: 10, paddingVertical: 9, paddingHorizontal: 10, marginBottom: 6,
                  borderWidth: isCurrent ? 2 : 1,
                  borderColor: isCurrent ? blockColor + '80' : T.border,
                  borderLeftWidth: 4,
                  borderLeftColor: blockColor,
                  opacity: isPast && !isCurrent ? 0.45 : 1,
                }}
              >
                {/* 시간 컬럼 */}
                <View style={{ width: 52, marginRight: 10 }}>
                  <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '800', color: isCurrent ? blockColor : (isPast ? T.sub : T.text) }}>
                    {item.start}
                  </Text>
                  <Text numberOfLines={I.ko ? 1 : 2} style={{ fontSize: 10, color: T.sub }}>
                    {isMidnightCrossing(item.start, item.end) ? '익일' + item.end : item.end}
                  </Text>
                </View>

                {/* 정보 영역 */}
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    {isFixed && (
                      <View style={{ backgroundColor: T.surface, paddingHorizontal: 4, paddingVertical: 1, borderRadius: 3 }}>
                        <Text style={{ fontSize: 9, color: T.sub, fontWeight: '700' }}>고정</Text>
                      </View>
                    )}
                    {isRunning && (
                      <View style={{ backgroundColor: T.red, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 3 }}>
                        <Text style={{ fontSize: 9, color: '#fff', fontWeight: '700' }}>실행 중</Text>
                      </View>
                    )}
                    {isDone && !isRunning && <Ionicons name="checkmark-circle" size={13} color={T.green} />}
                    <Text style={{
                      fontSize: 14, fontWeight: '700', flex: 1,
                      color: isDone ? T.sub : (isPast ? T.sub : T.text),
                      textDecorationLine: isDone ? 'line-through' : 'none',
                    }} numberOfLines={1}>
                      {item.label}
                    </Text>
                  </View>

                  {/* 진행률 바 + 시간 */}
                  {!isFixed && targetSec > 0 && (
                    <View style={{ marginTop: 4 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        <View style={{ flex: 1, height: 3, backgroundColor: T.surface, borderRadius: 2, overflow: 'hidden' }}>
                          <View style={{ height: 3, width: `${Math.min(100, Math.round(pct * 100))}%`, backgroundColor: isDone ? T.green : blockColor, borderRadius: 2 }} />
                        </View>
                        <Text style={{ fontSize: 9, fontWeight: '700', color: isDone ? T.green : T.sub, minWidth: 24, textAlign: 'right' }}>
                          {I.pct(Math.round(pct * 100))}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 10, color: T.sub, marginTop: 2 }}>
                        {(() => {
                          const curSec = doneSec + runningSec;
                          const doneM = Math.floor(curSec / 60);
                          const targetM = Math.round(targetSec / 60);
                          const remainM = Math.max(0, targetM - doneM);
                          return isDone ? `${doneM}분 완료` : `${doneM}분 / ${targetM}분${remainM > 0 ? ` · 남은 ${remainM}분` : ''}`;
                        })()}
                      </Text>
                    </View>
                  )}
                </View>

                {/* 액션 버튼 */}
                {!isFixed && !isDone && !isRunning && (
                  <TouchableOpacity
                    onPress={(e) => {
                      e.stopPropagation?.();
                      const hasRunning = (app.timers || []).some(t => t.status === 'running' || t.status === 'paused');
                      if (hasRunning) { app.showToastCustom?.('타이머가 이미 실행 중이에요!', 'toru'); return; }
                      app.startFromPlan?.(item);
                      navigation.navigate('Focus');
                    }}
                    style={{
                      width: 36, height: 36, borderRadius: 18,
                      backgroundColor: blockColor,
                      alignItems: 'center', justifyContent: 'center', marginLeft: 8,
                    }}>
                    <Ionicons name="play" size={14} color="#fff" />
                  </TouchableOpacity>
                )}
                {isRunning && (
                  <TouchableOpacity
                    onPress={() => navigation.navigate('Focus')}
                    style={{
                      width: 36, height: 36, borderRadius: 18,
                      backgroundColor: T.red,
                      alignItems: 'center', justifyContent: 'center', marginLeft: 8,
                    }}>
                    <Ionicons name="eye-outline" size={14} color="#fff" />
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            </React.Fragment>
          );
        })}

        {/* 마지막 항목 뒤 "지금" 구분선 */}
        {allItems.length > 0 && (() => {
          const lastEnd = isMidnightCrossing(allItems[allItems.length-1].start, allItems[allItems.length-1].end)
            ? 24*60 : parseTimeToMin(allItems[allItems.length-1].end);
          if (lastEnd <= nowMin) return (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 8 }}>
              <View style={{ flex: 1, height: 1.5, backgroundColor: T.red + '50' }} />
              <View style={{ backgroundColor: T.red, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, marginHorizontal: 8 }}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: '#fff' }}>지금 {nowLabel}</Text>
              </View>
              <View style={{ flex: 1, height: 1.5, backgroundColor: T.red + '50' }} />
            </View>
          );
          return null;
        })()}

        {/* ── 시간 미배치 계획 ── */}
        {unscheduled.length > 0 && (
          <View style={{ marginTop: 4 }}>
            {/* allItems가 없어서 "지금" 구분선이 안 나왔을 때 여기서 대신 표시 */}
            {allItems.length === 0 && (
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
                <View style={{ flex: 1, height: 1.5, backgroundColor: T.red + '50' }} />
                <View style={{ backgroundColor: T.red, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, marginHorizontal: 8 }}>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: '#fff' }}>지금 {nowLabel}</Text>
                </View>
                <View style={{ flex: 1, height: 1.5, backgroundColor: T.red + '50' }} />
              </View>
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8, marginTop: 4 }}>
              <View style={{ flex: 1, height: 1, backgroundColor: T.border }} />
              <Text style={{ fontSize: 11, fontWeight: '700', color: T.sub }}>시간 미배치</Text>
              <View style={{ flex: 1, height: 1, backgroundColor: T.border }} />
            </View>
            {unscheduled.map((p) => {
              const doneSec = app.getPlanCompletedSec?.(p) || 0;
              const runningT = (app.timers || []).find(t => planOwns(p, t.planId) && (t.status === 'running' || t.status === 'paused'));
              const curSec = doneSec + (runningT ? runningT.elapsedSec : 0);
              const targetSec = (p.targetMin || 0) * 60;
              const pct = targetSec > 0 ? Math.min(1, curSec / targetSec) : 0;
              const isDone = pct >= 1;
              const pc = p.color || T.accent;
              return (
                <View key={p.id} style={{
                  flexDirection: 'row', alignItems: 'center',
                  backgroundColor: T.card, borderRadius: 10,
                  paddingVertical: 9, paddingHorizontal: 10, marginBottom: 6,
                  borderWidth: 1, borderColor: T.border,
                  borderLeftWidth: 4, borderLeftColor: pc,
                  borderStyle: 'dashed',
                }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: T.text, marginBottom: p.targetMin > 0 ? 3 : 0 }} numberOfLines={1}>{p.label}</Text>
                    {p.targetMin > 0 && (
                      <View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          <View style={{ flex: 1, height: 3, backgroundColor: T.surface, borderRadius: 2, overflow: 'hidden' }}>
                            <View style={{ height: 3, width: `${Math.round(pct * 100)}%`, backgroundColor: isDone ? T.green : pc, borderRadius: 2 }} />
                          </View>
                          <Text style={{ fontSize: 9, fontWeight: '700', color: isDone ? T.green : T.sub }}>{I.pct(Math.round(pct * 100))}</Text>
                        </View>
                        <Text style={{ fontSize: 10, color: T.sub, marginTop: 2 }}>
                          {(() => {
                            const doneM = Math.floor(curSec / 60);
                            const targetM = p.targetMin;
                            const remainM = Math.max(0, targetM - doneM);
                            return isDone ? `${doneM}분 완료` : `${doneM}분 / ${targetM}분${remainM > 0 ? ` · 남은 ${remainM}분` : ''}`;
                          })()}
                        </Text>
                      </View>
                    )}
                  </View>
                  <View style={{ flexDirection: 'row', gap: 5, marginLeft: 8 }}>
                    <TouchableOpacity
                      onPress={() => {
                        const hasRunning = (app.timers || []).some(t => t.status === 'running' || t.status === 'paused');
                        if (hasRunning) { app.showToastCustom?.('타이머가 이미 실행 중이에요!', 'toru'); return; }
                        app.startFromPlan?.(p);
                        navigation.navigate('Focus');
                      }}
                      style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, borderWidth: 1.5, borderColor: pc }}>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: pc }}>실행</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setQuickAssignPlan({ plan: p, dayKey: todayKey, dateStr: getToday() })}
                      style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, backgroundColor: pc }}>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: '#fff' }}>배치</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        <View style={{ height: insets.bottom + 20 }} />
      </ScrollView>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: T.bg }}>
      <StatusBar barStyle={T.text === '#E8E8F2' ? 'light-content' : 'dark-content'} />
      <RunningTimersBar />

      {/* 상단 헤더 — 월간일 때만 네비게이션 표시 (주간은 renderWeekHeader에 통합) */}
      {viewMode === 'monthly' && (
        <View style={[{ backgroundColor: T.card, borderBottomWidth: 1, borderBottomColor: T.border, paddingHorizontal: 16, paddingVertical: 8 }, isTablet && { alignItems: 'center' }]}>
          <View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, isTablet && { maxWidth: tabletMaxW, width: '100%' }]}>
            <TouchableOpacity
              onPress={() => setMonthOffset(p => p - 1)}
              style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: T.surface, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="chevron-back" size={18} color={T.text} />
            </TouchableOpacity>
            <TouchableOpacity
              style={{ flex: 1, alignItems: 'center' }}
              disabled={monthOffset === 0}
              onPress={() => setMonthOffset(0)}
            >
              <Text style={{ fontSize: 16, fontWeight: '800', color: T.text }}>{monthTitle}</Text>
              {monthOffset !== 0 ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3, paddingHorizontal: 10, paddingVertical: 2, backgroundColor: T.accent, borderRadius: 12 }}>
                  <Ionicons name="today-outline" size={10} color="#fff" />
                  <Text style={{ fontSize: 10, fontWeight: '800', color: '#fff' }}>오늘로 이동</Text>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 3, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: T.accent + '18', borderRadius: 12 }}>
                  <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: T.accent }} />
                  <Text style={{ fontSize: 10, fontWeight: '700', color: T.accent }}>이번 달</Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setMonthOffset(p => p + 1)}
              style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: T.surface, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="chevron-forward" size={18} color={T.text} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* 오늘 뷰 */}
      {viewMode === 'today' && renderToday()}

      {/* 주간 뷰 */}
      {viewMode === 'weekly' && (
        <>
          <View style={isTablet && { maxWidth: tabletMaxW, width: '100%', alignSelf: 'center' }}>
            {renderWeekHeader()}
            {/* 미배치 계획 — 헤더 아래 고정 (스크롤과 무관하게 항상 보임, 탭하여 접기/펴기) */}
            {hasUnscheduled && unschedCollapsed && (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setUnschedCollapsed(false)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6,
                  borderBottomWidth: 1, borderBottomColor: T.border, backgroundColor: T.card }}>
                <Ionicons name="chevron-down" size={13} color={T.sub} />
                <Text style={{ fontSize: 11, fontWeight: '700', color: T.sub }}>미배치 계획</Text>
                {unscheduledCount > 0 && (
                  <View style={{ minWidth: 16, paddingHorizontal: 5, height: 16, borderRadius: 8, backgroundColor: T.accent, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 9, fontWeight: '800', color: '#fff' }}>{unscheduledCount}</Text>
                  </View>
                )}
                <Text style={{ fontSize: 9, color: T.sub, marginLeft: 'auto' }}>탭하여 펼치기</Text>
              </TouchableOpacity>
            )}
            {hasUnscheduled && !unschedCollapsed && (
              <View style={{ borderBottomWidth: 1, borderBottomColor: T.border, backgroundColor: T.card }}>
                {/* 접기 헤더 — 전체 너비, '접기' 글자로 토글 가능함을 명시 */}
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => setUnschedCollapsed(true)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingTop: 6, paddingBottom: 4 }}>
                  <Ionicons name="albums-outline" size={12} color={T.sub} />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: T.sub }}>미배치 계획</Text>
                  {unscheduledCount > 0 && (
                    <View style={{ minWidth: 16, paddingHorizontal: 5, height: 16, borderRadius: 8, backgroundColor: T.accent, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontSize: 9, fontWeight: '800', color: '#fff' }}>{unscheduledCount}</Text>
                    </View>
                  )}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: 'auto' }}>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: T.sub }}>접기</Text>
                    <Ionicons name="chevron-up" size={13} color={T.sub} />
                  </View>
                </TouchableOpacity>
                {/* 요일별 미배치 칩 행 */}
                <View style={{ flexDirection: 'row' }}>
                <View style={{ width: TIME_COL_W }} />
                {weekKeys().map((key) => {
                  const plans = (unscheduledPlans[key] || []).filter(p => tempAssignments[makeTKey(weekDateStrs[0], p.id)]?.dayKey !== key);
                  const past = isPastDay(key);
                  return (
                    <View key={key} style={{
                      width: DAY_W, borderLeftWidth: 1, borderLeftColor: T.border + '60',
                      paddingHorizontal: 2, paddingVertical: 4, gap: 3,
                    }}>
                      {plans.map(p => (
                        past ? (
                          // 지난 요일: 비활성 표시만
                          <View key={p.id} style={{
                            paddingHorizontal: 3, paddingVertical: 3, borderRadius: 4,
                            backgroundColor: T.surface,
                            borderLeftWidth: 2, borderLeftColor: T.border,
                            opacity: 0.4,
                          }}>
                            <Text accessibilityLabel={p.label} style={{ fontSize: 9, fontWeight: '600', color: T.sub, textDecorationLine: 'line-through' }} numberOfLines={1}>
                              {nameFit(p.label, 0).text}
                            </Text>
                            <Text style={{ fontSize: 8, color: T.sub }}>{p.targetMin}분</Text>
                          </View>
                        ) : (
                          // 오늘·미래 요일: 빈 시간 추천
                          <TouchableOpacity key={p.id}
                            onPress={() => setQuickAssignPlan({ plan: p, dayKey: key, dateStr: weekDateStrs[columnOf(key)] })}
                            style={{
                              paddingHorizontal: 3, paddingVertical: 3, borderRadius: 4,
                              backgroundColor: (p.color || T.accent) + '22',
                              borderLeftWidth: 2, borderLeftColor: p.color || T.accent,
                            }}>
                            <Text accessibilityLabel={p.label} style={{ fontSize: 9, fontWeight: '700', color: p.color || T.accent }} numberOfLines={1}>
                              {nameFit(p.label, 0).text}
                            </Text>
                            <Text style={{ fontSize: 8, color: T.sub }}>{p.targetMin}분</Text>
                          </TouchableOpacity>
                        )
                      ))}
                    </View>
                  );
                })}
                </View>
              </View>
            )}
          </View>
          <ScrollView ref={scrollRef} style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
            <View style={isTablet && { maxWidth: tabletMaxW, width: '100%', alignSelf: 'center' }}>
            {renderGrid()}
            <View style={{ height: insets.bottom + 20 }} />
            </View>
          </ScrollView>
        </>
      )}

      {/* 월간 뷰 */}
      {viewMode === 'monthly' && renderMonthly()}

      {/* 블록 추가/수정 모달 (공부계획 전용) */}
      {modal && (
        <BlockModal
          visible={!!modal}
          onClose={() => setModal(null)}
          onSave={(block) => {
            if (modal.tempOnly) {
              // 오늘만 임시 배치
              const tws = modal.weekStart || getWeekStartStr(weekOffset);
              setTempAssignments(prev => ({ ...prev, [makeTKey(tws, block.id)]: { start: block.start, end: block.end, dayKey: modal.dayKey } }));
              setModal(null);
            } else {
              const weekStart = modal.weekStart || getWeekStartStr(weekOffset);
              const { scope, editScope, ...rest } = block;
              if (editScope === 'thisWeek') {
                // 매주 반복 계획 → 이번 주만 수정
                handleSaveThisWeek(modal.dayKey, rest.id, rest, weekStart);
              } else if (editScope === 'all') {
                // 매주 반복 계획 → 매주 전체 수정 (기존 동작)
                handleSave({ dayKey: modal.dayKey, block: rest });
              } else {
                // 새 계획: scope 선택('이번 주만') → onlyWeek 마킹 (진입점이 기록한 주 기준)
                const finalBlock = scope === 'once'
                  ? { ...rest, onlyWeek: weekStart }
                  : rest;
                handleSave({ dayKey: modal.dayKey, block: finalBlock });
              }
            }
          }}
          onDelete={(id, type, editScope) =>
            editScope === 'thisWeek'
              ? handleDeleteThisWeek(modal.dayKey, id, modal.weekStart || getWeekStartStr(weekOffset), type)
              : handleDelete(modal.dayKey, id, type)
          }
          initial={modal.initial || null}
          subjects={app.subjects || []}
          T={T}
          planOnly={!modal.fixedEdit}
          fixedOnly={!!modal.fixedEdit}
          allowScopeChoice={!!modal.allowScope}
          recurringEdit={!!(modal.initial?.id && !modal.tempOnly && !modal.initial?.onlyWeek)}
          recurring={!!(modal.initial?.id && !modal.initial?.onlyWeek)}
          minStartTime={
            (modal.dayKey === todayKey && weekOffset === 0) ? getNowTimeStr() : undefined
          }
        />
      )}

      {/* 공부계획 실행 바텀시트 */}
      <PlanActionSheet
        visible={!!planSheet}
        plan={planSheet?.plan}
        isToday={planSheet?.dateStr === getToday()}
        doneSec={planSheet ? planDoneSec(planSheet.plan, app.sessions, planSheet.dateStr) : 0}
        onClose={() => setPlanSheet(null)}
        onUnassign={() => {
          if (planSheet?.plan?.id) {
            const uws = weekStartOfDateStr(planSheet.dateStr || weekDateStrs[columnOf(planSheet.dayKey)]);
            setTempAssignments(prev => {
              const next = { ...prev };
              delete next[makeTKey(uws, planSheet.plan.id)];
              return next;
            });
          }
          setPlanSheet(null);
        }}
        onEdit={() => {
          const p = planSheet.plan;
          const dk = planSheet.dayKey;
          const isTmp = !!p._tempAssigned;
          // 보고 있는 주(weekOffset)가 아니라 창이 가리키는 날짜의 주 — 다음 주를 보다 오늘 화면으로 돌아와 고치면 다음 주가 바뀌었다
          const weekStart = weekStartOfDateStr(planSheet.dateStr || weekDateStrs[columnOf(dk)]);
          setPlanSheet(null);
          setModal({ dayKey: dk, tempOnly: isTmp, weekStart, initial: { ...p, blockType: 'plan' } });
        }}
        onStart={() => {
          // 시트를 열어 둔 채 날짜가 넘어갔으면 시작하지 않는다
          if (planSheet?.dateStr !== getToday()) {
            app.showToastCustom?.('날짜가 바뀌었어요. 다시 골라 주세요', 'toru');
            setPlanSheet(null);
            return;
          }
          const hasRunning = (app.timers || []).some(t => t.status === 'running' || t.status === 'paused');
          if (hasRunning) {
            app.showToastCustom?.('타이머가 이미 실행 중이에요!', 'toru');
            return;
          }
          app.startFromPlan?.(planSheet.plan);
          setPlanSheet(null);
          navigation.navigate('Focus');
        }}
        onPostpone={() => {
          const { plan, dayKey, dateStr } = planSheet;
          setPlanSheet(null);
          setPostponeSheet({ plan, dayKey, dateStr: dateStr || weekDateStrs[columnOf(dayKey)] });
        }}
        onChangeTime={() => {
          const { plan, dayKey, dateStr } = planSheet;
          setPlanSheet(null);
          // 임시 배치는 유지한 채 빈 시간 시트 재오픈 (취소해도 원래 배치 보존)
          // freeSlots 계산에서 본인 자리는 제외 → 현재 위치도 다시 고를 수 있음
          setQuickAssignPlan({ plan, dayKey, dateStr: dateStr || weekDateStrs[columnOf(dayKey)] });
        }}
        T={T}
      />

      <PostponeSheet
        visible={!!postponeSheet}
        plan={postponeSheet?.plan}
        originDateStr={postponeSheet?.dateStr}
        onClose={() => setPostponeSheet(null)}
        onPick={(targetDateStr) => {
          const p = postponeSheet.plan;
          // 임시 배치된 계획은 원래 날의 임시 배치를 먼저 해제 (안 그러면 옮긴 뒤에도 원래 날에 남음)
          if (p._tempAssigned) {
            const ows = weekStartOfDateStr(postponeSheet.dateStr || weekDateStrs[columnOf(postponeSheet.dayKey)]);
            setTempAssignments(prev => { const n = { ...prev }; delete n[makeTKey(ows, p.id)]; return n; });
          }
          postponePlan(p, postponeSheet.dayKey, postponeSheet.dateStr, targetDateStr);
          setPostponeSheet(null);
        }}
        T={T}
      />

      <QuickAssignSheet
        visible={!!quickAssignPlan}
        plan={quickAssignPlan?.plan}
        freeSlots={quickAssignPlan ? getDayFreeSlots(quickAssignPlan.dayKey, quickAssignPlan.plan?.id, weekStartOfDateStr(quickAssignPlan.dateStr || weekDateStrs[columnOf(quickAssignPlan.dayKey)])) : []}
        // 오늘(실제 날짜)이면 현재 시각 이후만, 미래 날짜면 전체 표시
        // 주의: 요일(dayKey)만 비교하면 같은 요일의 미래 주차도 '오늘'로 오판 → 실제 날짜(dateStr)로 비교
        nowMin={quickAssignPlan?.dateStr === getToday() ? new Date().getHours() * 60 + new Date().getMinutes() : 0}
        notifOn={app.settings.notifEnabled && app.settings.plannerNotifEnabled}
        onClose={() => setQuickAssignPlan(null)}
        onAssignToday={(plan, start, end) => {
          if (start && end) {
            const aws = weekStartOfDateStr(quickAssignPlan.dateStr || weekDateStrs[columnOf(quickAssignPlan.dayKey)]);
            setTempAssignments(prev => ({ ...prev, [makeTKey(aws, plan.id)]: { start, end, dayKey: quickAssignPlan.dayKey } }));
          }
          setQuickAssignPlan(null);
        }}
        onManual={() => {
          const isToday = quickAssignPlan.dateStr === getToday();
          const defaultStart = isToday ? getNowTimeStr() : '08:00';
          setModal({
            dayKey: quickAssignPlan.dayKey,
            tempOnly: true,
            weekStart: weekStartOfDateStr(quickAssignPlan.dateStr || weekDateStrs[columnOf(quickAssignPlan.dayKey)]),
            initial: { ...quickAssignPlan.plan, blockType: 'plan', start: defaultStart,
              end: minToStr(Math.min(parseTimeToMin(defaultStart) + (quickAssignPlan.plan.targetMin || 60), 24 * 60)) },
          });
          setQuickAssignPlan(null);
        }}
        onPostpone={() => {
          const { plan, dayKey, dateStr } = quickAssignPlan;
          setQuickAssignPlan(null);
          setPostponeSheet({ plan, dayKey, dateStr: dateStr || weekDateStrs[columnOf(dayKey)] });
        }}
        T={T}
      />

      {/* ── 하단 세그먼트 바: 오늘 / 주간 / 월간 / 반복설정 ── */}
      <View style={{
        flexDirection: 'row', alignItems: 'center',
        backgroundColor: T.card, borderTopWidth: 1, borderTopColor: T.border,
        paddingHorizontal: isTablet ? Math.round((winW - tabletMaxW) / 2) + 10 : 10,
        paddingTop: 6,
        paddingBottom: Platform.OS === 'android' ? 6 : Math.max(insets.bottom, 6),
        gap: 8,
      }}>
        {/* 탭 그룹 박스 */}
        <View style={{
          flex: 1, flexDirection: 'row',
          backgroundColor: T.surface, borderRadius: 12,
          borderWidth: 1, borderColor: T.border,
          padding: 3, gap: 2,
        }}>
          {[
            { id: 'today', label: '오늘', icon: 'today-outline' },
            { id: 'weekly', label: '주간', icon: 'calendar-outline' },
            { id: 'monthly', label: '월간', icon: 'grid-outline' },
          ].map(m => {
            const sel = viewMode === m.id;
            return (
              <TouchableOpacity key={m.id} onPress={() => setViewMode(m.id)} style={{
                flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
                paddingVertical: 7, borderRadius: 9,
                backgroundColor: sel ? T.accent : 'transparent', ...I.seg,
              }}>
                <Ionicons name={m.icon} size={14} color={sel ? '#fff' : T.sub} />
                <Text {...I.fit} style={{ fontSize: 12, fontWeight: '700', color: sel ? '#fff' : T.sub, ...(I.ko ? null : { flexShrink: 1 }) }}>{m.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {/* 반복설정 버튼 */}
        <TouchableOpacity onPress={() => setShowScheduleEditor(true)} style={{
          flexDirection: 'row', alignItems: 'center', gap: 4,
          paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10,
          backgroundColor: T.surface, borderWidth: 1, borderColor: T.border,
        }}>
          <Ionicons name="repeat-outline" size={13} color={T.accent} />
          <Text style={{ fontSize: 11, fontWeight: '800', color: T.accent }}>반복설정</Text>
        </TouchableOpacity>
      </View>

      {/* D-Day 시험 할일 시트 — D-Day와 시험 준비 할 일 연결 */}
      <Modal visible={!!ddayTodoSheet} transparent animationType="slide" onRequestClose={() => setDdayTodoSheet(null)}>
        <KeyboardRoom style={{ flex: 1, backgroundColor: '#00000055' }}>
          {/* 막은 화면 전체에 깐다 — 태블릿에서는 창이 화면보다 좁아 양옆이 밝은 채였고, 옆을 눌러도 닫히지 않았다 */}
          <TouchableOpacity style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} activeOpacity={1} onPress={() => setDdayTodoSheet(null)} />
          <TouchableOpacity style={{ flex: 1, minHeight: SHEET_GAP }} activeOpacity={1} onPress={() => setDdayTodoSheet(null)} />
          <View style={[{ backgroundColor: T.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: insets.bottom + 24, ...sheetMax(0.78) }, isTablet && { maxWidth: tabletModalW, width: '100%', alignSelf: 'center' }]}>
            {ddayTodoSheet && (() => {
              const dd = ddayTodoSheet;
              const todos = app.getExamTodos?.(dd.id) || [];
              const doneCnt = todos.filter(t => t.done).length;
              const daysLeft = calcDDay(dd.date);
              const remainTodos = todos.length - doneCnt;
              const perDay = daysLeft > 0 && remainTodos > 0 ? Math.ceil(remainTodos / daysLeft) : 0;
              return (
                <>
                  {/* 헤더 */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      <Ionicons name="flag" size={16} color={T.accent} />
                      <Text style={{ fontSize: 16, fontWeight: '900', color: T.text, flexShrink: 1 }} numberOfLines={1}>{dd.label}</Text>
                      <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: daysLeft === 0 ? T.red : T.accent }}>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: '#fff' }}>{formatDDay(dd.date)}</Text>
                      </View>
                    </View>
                    <TouchableOpacity onPress={() => setDdayTodoSheet(null)} style={{ padding: 2 }}>
                      <Ionicons name="close" size={22} color={T.sub} />
                    </TouchableOpacity>
                  </View>
                  <Text style={{ fontSize: 11, color: T.sub, marginBottom: 12 }}>{I.ymd(dd.date)}{dd.days > 1 ? ` · ${dd.days}일간` : ''}</Text>

                  {/* 진행률 + 하루 권장량 */}
                  {todos.length > 0 && (
                    <View style={{ marginBottom: 10 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4, ...(I.ko ? null : { flexWrap: 'wrap', columnGap: 8 }) }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: T.text }}>시험 준비 할 일 {doneCnt}/{todos.length}</Text>
                        {daysLeft > 0 && remainTodos > 0 && (
                          <Text style={{ fontSize: 11, color: T.sub }}>하루 {perDay}개씩 하면 끝나요</Text>
                        )}
                        {remainTodos === 0 && <Text style={{ fontSize: 11, color: T.green, fontWeight: '700' }}>준비 완료!</Text>}
                      </View>
                      <View style={{ height: 6, borderRadius: 3, backgroundColor: T.surface, overflow: 'hidden' }}>
                        <View style={{ width: `${Math.round(doneCnt / todos.length * 100)}%`, height: '100%', backgroundColor: remainTodos === 0 ? T.green : T.accent }} />
                      </View>
                    </View>
                  )}

                  {/* 할일 목록 */}
                  <ScrollView style={{ maxHeight: 280 }} keyboardShouldPersistTaps="handled">
                    {todos.length === 0 && (
                      <Text style={{ fontSize: 12, color: T.sub, textAlign: 'center', paddingVertical: 16, lineHeight: 18 }}>
                        이 시험을 위해 할 일을 추가해보세요{'\n'}예: 기출 3개년 풀기 · 오답노트 정리 · 단어 암기
                      </Text>
                    )}
                    {todos.map(t => (
                      <TouchableOpacity key={t.id} onPress={() => app.toggleTodo(t.id)}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 8 }}>
                        <View style={{
                          width: 20, height: 20, borderRadius: 5, borderWidth: 2,
                          borderColor: t.done ? T.green : T.border, backgroundColor: t.done ? T.green : 'transparent',
                          alignItems: 'center', justifyContent: 'center',
                        }}>
                          {t.done && <Ionicons name="checkmark" size={13} color="#fff" />}
                        </View>
                        <Text style={{ flex: 1, fontSize: 14, color: t.done ? T.sub : T.text, textDecorationLine: t.done ? 'line-through' : 'none' }}>{t.text}</Text>
                        <TouchableOpacity onPress={() => app.removeTodo(t.id)} style={{ padding: 4 }}>
                          <Ionicons name="close" size={15} color={T.sub} />
                        </TouchableOpacity>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  {/* 할일 추가 입력 */}
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                    <TextInput
                      style={{ flex: 1, borderWidth: 1.5, borderColor: T.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, color: T.text, backgroundColor: T.bg }}
                      placeholder="할 일 추가 (예: 기출 풀기)"
                      placeholderTextColor={T.sub}
                      value={examTodoInput}
                      onChangeText={setExamTodoInput}
                      onSubmitEditing={addExamTodo}
                      returnKeyType="done"
                      blurOnSubmit={false}
                    />
                    <TouchableOpacity onPress={addExamTodo} style={{ paddingHorizontal: 14, borderRadius: 10, backgroundColor: T.accent, alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="add" size={20} color="#fff" />
                    </TouchableOpacity>
                  </View>
                </>
              );
            })()}
          </View>
        </KeyboardRoom>
      </Modal>

      {/* 주간 플래너 편집 모달 */}
      <ScheduleEditorScreen visible={showScheduleEditor} onClose={() => setShowScheduleEditor(false)} />

      {/* ── D-Day 추가/수정 모달 ── */}
      <Modal visible={showDDayModal} transparent onRequestClose={() => { setShowDDayModal(false); setEditingDDay(null); }} animationType="fade">
        {/* 글자판이 뜨면 창이 줄고 달력까지는 넘겨 본다. 단추는 그 아래 늘 보인다 — 예전에는 글자판이 달력 아랫줄과 「추가」를 덮었다(2026-12-29) */}
        <KeyboardRoom style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' }}>
        <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 20, paddingVertical: SHEET_GAP }}>
          <View style={[{ backgroundColor: T.card, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: T.border, ...sheetMax(0.85) }, isTablet && { maxWidth: tabletModalW, width: '100%', alignSelf: 'center' }]}>
            <ScrollView style={{ flexGrow: 0, marginHorizontal: -4 }} contentContainerStyle={{ paddingHorizontal: 4 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="always">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <Ionicons name="calendar-outline" size={18} color={T.accent} />
                <Text style={{ fontSize: 16, fontWeight: '800', color: T.text }}>{editingDDay ? '일정 수정' : '일정 추가'}</Text>
              </View>

              {/* 프리셋 */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
                {DDAY_PRESETS.map(p => (
                  <TouchableOpacity key={p.label}
                    style={{ paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6, borderWidth: 1, borderColor: ddLabel === p.label ? T.accent : T.border }}
                    onPress={() => { setDdLabel(p.label); if (p.date) { setDdSelectedDates(new Set([p.date])); const d = new Date(p.date + 'T00:00:00'); setDdPickerMonth(new Date(d.getFullYear(), d.getMonth(), 1)); } }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: ddLabel === p.label ? T.accent : T.sub }}>{p.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* 이름 입력 */}
              <TextInput value={ddLabel} onChangeText={setDdLabel} placeholder="이름 (예: 중간고사)" placeholderTextColor={T.sub} maxLength={I.max(15)}
                style={{ borderWidth: 1, borderColor: T.border, backgroundColor: T.surface, color: T.text, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 8 }} />

              {/* 캘린더 피커 (다중 선택) */}
              <View style={{ backgroundColor: T.surface, borderRadius: 10, padding: 8, borderWidth: 1, borderColor: T.border }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <TouchableOpacity onPress={() => setDdPickerMonth(p => { const d = new Date(p); d.setMonth(d.getMonth() - 1); return d; })}>
                    <Text style={{ color: T.accent, fontSize: 16, paddingHorizontal: 8 }}>◀</Text>
                  </TouchableOpacity>
                  <Text style={{ color: T.text, fontSize: 14, fontWeight: '800' }}>{ddPickerStr}</Text>
                  <TouchableOpacity onPress={() => setDdPickerMonth(p => { const d = new Date(p); d.setMonth(d.getMonth() + 1); return d; })}>
                    <Text style={{ color: T.accent, fontSize: 16, paddingHorizontal: 8 }}>▶</Text>
                  </TouchableOpacity>
                </View>
                <View style={{ flexDirection: 'row', marginBottom: 2 }}>
                  {weekOrder('일월화수목금토'.split('')).map((d, i) => <Text key={i} style={{ flex: 1, textAlign: 'center', fontSize: 11, color: T.sub, fontWeight: '600' }}>{d}</Text>)}
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                  {ddPickerCells.map((cell, i) => {
                    if (!cell) return <View key={`e${i}`} style={{ width: '14.28%', height: 32 }} />;
                    const sel = ddSelectedDates.has(cell.date);
                    // 시작~끝 사이 범위 표시
                    const inRange = ddStartDate && ddEndDate && cell.date >= ddStartDate && cell.date <= ddEndDate;
                    return (
                      <TouchableOpacity key={cell.date} style={{ width: '14.28%', height: 32, alignItems: 'center', justifyContent: 'center' }}
                        onPress={() => toggleDdDate(cell.date)}>
                        <View style={[
                          { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
                          sel && { backgroundColor: T.accent },
                          !sel && inRange && { backgroundColor: T.accent + '25' },
                        ]}>
                          <Text style={{ fontSize: 13, fontWeight: sel ? '800' : '500', color: sel ? 'white' : T.text }}>{cell.day}</Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* 선택된 날짜 요약 */}
              {ddSelectedDates.size > 0 && (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: T.accent + '15' }}>
                    <Ionicons name="calendar" size={12} color={T.accent} />
                    <Text style={{ fontSize: 12, fontWeight: '700', color: T.accent }}>{ddDateLabel}</Text>
                  </View>
                </View>
              )}
            </ScrollView>

            {/* 버튼 */}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <TouchableOpacity style={{ flex: 1, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: T.border, alignItems: 'center' }}
                onPress={() => { setShowDDayModal(false); setEditingDDay(null); }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: T.sub }}>취소</Text>
              </TouchableOpacity>
              <TouchableOpacity style={{ flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: T.accent, alignItems: 'center' }}
                onPress={handleSaveDDay}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#fff' }}>{editingDDay ? (I.ko ? '수정' : '저장') : '추가'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        </KeyboardRoom>
      </Modal>
    </View>
  );
}
