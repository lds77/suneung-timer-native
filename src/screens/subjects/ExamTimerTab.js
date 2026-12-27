// 과목 탭 「시험 타이머」 — 시험을 고르고, 과목을 고르거나 시간을 나눠 바로 잰다.
// 옛 「수능」 탭(고등·N수생 전용)을 모두가 쓰는 칸으로 넓힌 것이다. 수능 시뮬레이션은 수능 묶음 안에 그대로 있다.
//
// 재는 일은 새로 만들지 않았다: 여러 칸이면 app.startSequence(이어 재기), 한 칸이면 app.addTimer(카운트다운).
// 계산은 utils/examTimer.js(순수·테스트 대상), 시험의 과목·분은 constants/examTable.json(웹과 같은 표), 글은 constants/exams.js.
//
// 세로에서는 시작 단추가 고른 시험 바로 밑에 붙고, 가로 2단(wide)에서는 오른쪽 칸으로 빠진다 — 두 칸이 따로
// 스크롤되므로 상태는 useExamTimer 하나에 모은다.
import React, { useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import NumberField from '../../components/NumberField';
import { EXAM_TEXT as X, EXAM_GAPS } from '../../constants/exams';
import { resolveIcon } from '../focus/helpers';
import { seqStartFromFav } from '../../utils/seqFav';
import {
  CUSTOM_GROUP, examGroups, examModes, firstExam, gapOf, minText, pickItems, runParts, restBetween, sequenceName,
  examLabel, splitPlan, splitLeft, splitItems, movePartUp, totals,
} from '../../utils/examTimer';

const GROUPS = examGroups();

export function useExamTimer({ app, school, navigation }) {
  const saved = app.settings.examTimer || {};
  // 직접 고르기 전까지는 학교급·마지막에 잰 시험을 따라간다. 학교급이 바뀌면 고른 것도 놓는다
  const [chosen, setChosen] = useState(null); // { school, group, exam }
  const [modeOf, setModeOf] = useState({});   // 시험 id → 재는 방법 id
  const [picked, setPicked] = useState([]);   // 고른 과목 이름
  const [plans, setPlans] = useState({});     // 시험 id/방법 id → 나눠 풀기에서 고친 시간
  const [gap, setGap] = useState(() => gapOf(saved));

  const cur = chosen && chosen.school === school ? chosen : firstExam(school, saved);
  const group = GROUPS.find(g => g.id === cur.group) || GROUPS[GROUPS.length - 1];
  const exam = group.exams.find(e => e.id === cur.exam) || null;
  const modes = useMemo(() => (exam ? examModes(exam) : []), [exam]);
  const mode = modes.find(m => m.id === modeOf[exam?.id]) || modes[0] || null;
  // 「나눠서」가 둘인 시험이 있다(법무사 1·2교시, 전산세무회계의 회계·세무). 시험 이름만으로 기억하면 한쪽에서 정한 시간이 다른 쪽에 나온다
  const planKey = `${exam?.id}/${mode?.id}`;
  const plan = mode?.type === 'split' ? plans[planKey] || splitPlan(mode, saved.split?.[planKey]) : null;

  const open = (groupId, examId) => {
    setChosen({ school, group: groupId, exam: examId });
    setPicked([]);
  };
  const begin = (items, name) => {
    if (!items.length) { app.showToastCustom(X.pickFirst, 'paengi'); return; }
    const one = items.length === 1 ? items[0] : null;
    const ok = one
      ? app.addTimer({ type: 'countdown', label: one.label, color: one.color, totalSec: one.totalSec })
      : app.startSequence({ items, breakSec: 0, seqName: name, seqIcon: 'flag-outline', seqColor: items[0].color });
    if (!ok) return; // 이미 재는 중이거나 알림을 묻는 중 — 화면을 넘기지 않는다
    app.updateSettings({
      examTimer: {
        ...saved, school, exam: exam.id, gap,
        ...(plan ? { split: { ...saved.split, [planKey]: plan.map(({ name: n, min }) => ({ name: n, min })) } } : {}),
      },
    });
    setPicked([]);
    navigation.navigate('Focus');
  };

  return {
    app, school, group, exam, modes, mode, picked, plan, gap,
    openGroup: (g) => open(g.id, g.exams.length === 1 ? g.exams[0].id : g.exams.find(e => e.id === firstExam(school, saved).exam)?.id || null),
    toggleExam: (e) => open(group.id, exam?.id === e.id && group.exams.length > 1 ? null : e.id),
    setMode: (m) => { setModeOf(prev => ({ ...prev, [exam.id]: m.id })); setPicked([]); },
    toggle: (name) => setPicked(prev => (prev.includes(name) ? prev.filter(n => n !== name) : [...prev, name])),
    setAll: () => setPicked(prev => (prev.length === mode.subjects.length ? [] : mode.subjects.map(s => s.name))),
    setGap,
    setPlan: (next) => setPlans(prev => ({ ...prev, [planKey]: next })),
    // 한 과목만 재기
    startOne: (it) => begin([{ label: examLabel(exam, it.name), color: it.color, totalSec: it.min * 60 }], ''),
    begin,
    // 직접 만들기 — 집중 탭의 커스텀 타이머 창(타임어택·연속모드)을 연다
    openBuilder: (kind) => navigation.navigate('Focus', { openAdd: kind }),
    savedSets: (app.favs || []).filter(f => f.type === 'sequence' && f.seqItems?.length),
    startSaved: (fav) => {
      if (app.startSequence({ ...seqStartFromFav(fav), seqName: fav.label, seqIcon: fav.icon, seqColor: fav.color })) navigation.navigate('Focus');
    },
  };
}

// ── 고르는 쪽 (가로 2단에서는 왼쪽 칸) ──
export function ExamPicker({ x, T, fs, wide = false }) {
  const S = useMemo(() => createStyles(fs), [fs]);
  const { group, exam } = x;
  return (
    <>
      <View style={S.chips}>
        {GROUPS.map(g => {
          const on = g.id === group.id;
          return (
            <TouchableOpacity key={g.id} onPress={() => x.openGroup(g)} accessibilityRole="button" accessibilityState={{ selected: on }}
              style={[S.chip, { backgroundColor: on ? T.accent : T.card, borderColor: on ? T.accent : T.border }]}>
              <Text style={[S.chipT, { color: on ? 'white' : T.text }]}>{g.name}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {group.id === CUSTOM_GROUP ? <CustomExam x={x} T={T} S={S} /> : group.exams.map(e => {
        const on = exam?.id === e.id;
        const only = group.exams.length === 1; // 하나뿐이면 늘 펼쳐 둔다. 묶음 이름에 이미 들어 있으면(수능) 같은 말을 두 번 적지 않는다
        return (
          <React.Fragment key={e.id}>
            {!(only && group.name.includes(e.name)) && (
              <TouchableOpacity activeOpacity={only ? 1 : 0.7} disabled={only} onPress={() => x.toggleExam(e)}
                accessibilityRole={only ? 'header' : 'button'} accessibilityState={only ? undefined : { expanded: on }}
                style={[S.examHead, { backgroundColor: T.card, borderColor: on && !only ? T.accent : T.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[S.examName, { color: T.text }]}>{e.name}</Text>
                  <Text style={[S.small, { color: T.sub, marginTop: 2 }]}>{e.say}</Text>
                </View>
                {!only && <Ionicons name={on ? 'chevron-up' : 'chevron-down'} size={18} color={T.sub} />}
              </TouchableOpacity>
            )}
            {on && <ExamBody x={x} T={T} S={S} start={wide ? null : <ExamStartCard x={x} T={T} fs={fs} />} />}
          </React.Fragment>
        );
      })}
    </>
  );
}

function ExamBody({ x, T, S, start }) {
  const { exam, modes, mode } = x;
  const joined = modes.length <= 3; // 넷부터는 한 줄에 붙이면 「1교시 나눠서」가 잘린다 — 떼어서 다음 줄로 넘긴다
  return (
    <View style={{ marginBottom: 6 }}>
      {modes.length > 1 && (
        <View style={joined ? [S.modeRow, { borderColor: T.border }] : S.modeWrap}>
          {modes.map(m => {
            const on = m.id === mode.id;
            return (
              <TouchableOpacity key={m.id} onPress={() => x.setMode(m)} accessibilityRole="button" accessibilityState={{ selected: on }}
                style={[joined ? S.modeBtn : S.modeChip, { backgroundColor: on ? T.accent : T.surface2 }]}>
                <Text style={[S.modeT, { color: on ? 'white' : T.sub }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{m.name}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
      {!!mode.note && <Text style={[S.note, { color: T.sub }]}>{mode.note}</Text>}

      {(mode.type === 'day' || mode.type === 'pick') && <SubjectList x={x} T={T} S={S} />}
      {mode.type === 'run' && <StepList x={x} T={T} S={S} />}
      {mode.type === 'split' && <SplitList x={x} T={T} S={S} />}
      {start}

      {!!mode.timeNote && <Text style={[S.tiny, { color: T.sub }]}>{mode.timeNote}</Text>}
      {!!exam.basis && <Text style={[S.tiny, { color: T.sub }]}>{X.basis(exam.basis)}</Text>}
      <Text style={[S.tiny, { color: T.sub }]}>{X.disclaimer}</Text>
    </View>
  );
}

const RestPill = ({ rest, T, S }) => (
  <View style={S.restRow}>
    <View style={{ width: 1, height: 20, backgroundColor: T.border, marginLeft: 18 }} />
    <View style={[S.restPill, { backgroundColor: T.surface2 }]}>
      <Ionicons name={rest.name === X.lunch ? 'restaurant-outline' : 'cafe-outline'} size={11} color={T.sub} />
      <Text style={[S.tinyT, { color: T.sub }]}>{rest.name} {X.minutes(rest.min)}</Text>
    </View>
  </View>
);

const PlayBtn = ({ x, it, S }) => (
  <TouchableOpacity style={[S.playBtn, { backgroundColor: it.color }]} onPress={() => x.startOne(it)}
    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="button" accessibilityLabel={X.a11yStartOne(it.name, it.min)}>
    <Ionicons name="caret-forward" size={14} color="white" />
  </TouchableOpacity>
);

// 과목을 골라 이어 재기 · 한 과목만 재기 (옛 수능 탭의 「실제 시간표」와 「자유 선택」)
function SubjectList({ x, T, S }) {
  const { mode, picked, gap } = x;
  const isDay = mode.type === 'day';
  return (
    <>
      {!isDay && (
        <View style={S.gapRow}>
          <Text style={[S.small, { color: T.sub, fontWeight: '700' }]}>{X.gapLabel}</Text>
          {EXAM_GAPS.map(g => (
            <TouchableOpacity key={g} onPress={() => x.setGap(g)} hitSlop={{ top: 6, bottom: 6 }}
              accessibilityRole="button" accessibilityState={{ selected: gap === g }}
              style={[S.gapChip, { borderColor: gap === g ? T.accent : T.border, backgroundColor: gap === g ? T.accent + '18' : T.card }]}>
              <Text style={[S.small, { fontWeight: '700', color: gap === g ? T.accent : T.sub }]}>{g ? X.minutes(g) : X.gapNone}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {mode.subjects.map((s, i) => {
        const sel = picked.includes(s.name);
        const prev = i > 0 ? mode.subjects[i - 1] : null;
        const rest = isDay && prev && (sel || picked.includes(prev.name)) ? restBetween(mode, prev, s) : null;
        return (
          <React.Fragment key={s.name}>
            {rest && <RestPill rest={rest} T={T} S={S} />}
            <TouchableOpacity activeOpacity={0.7} onPress={() => x.toggle(s.name)}
              accessibilityRole="checkbox" accessibilityState={{ checked: sel }}
              style={[S.row, { backgroundColor: T.card, borderColor: sel ? T.accent : T.border }]}>
              <View style={[S.dot, { borderColor: sel ? T.accent : T.border, backgroundColor: sel ? T.accent : 'transparent' }]}>
                {sel && <Ionicons name="checkmark" size={14} color="white" />}
              </View>
              <View style={[S.bar, { backgroundColor: s.color }]} />
              <View style={{ flex: 1 }}>
                <View style={S.nameRow}>
                  <Text style={[S.name, { color: T.text }]}>{s.name}</Text>
                  {!!s.period && (
                    <View style={[S.period, { backgroundColor: s.color + '18' }]}>
                      <Text style={[S.periodT, { color: s.color }]}>{s.period}</Text>
                    </View>
                  )}
                </View>
                {isDay
                  ? <Text style={[S.tinyT, { color: T.sub, marginTop: 2 }]}>{s.start} ~ {s.end}</Text>
                  : !!s.q && <Text style={[S.tinyT, { color: T.sub, marginTop: 2 }]}>{X.questions(s.q)}</Text>}
              </View>
              <Text style={[S.min, { color: T.accent }]}>{X.minutes(s.min)}</Text>
              <PlayBtn x={x} it={s} S={S} />
            </TouchableOpacity>
          </React.Fragment>
        );
      })}
      <TouchableOpacity style={[S.allBtn, { backgroundColor: T.surface2 }]} onPress={x.setAll} accessibilityRole="button">
        <Text style={[S.small, { fontWeight: '700', color: T.accent }]}>{picked.length === mode.subjects.length ? X.clearAll : X.selectAll}</Text>
      </TouchableOpacity>
    </>
  );
}

// 차례가 정해진 시험 — 이어서 통째로 재고, 칸이 여럿이면 하나만 잴 수도 있다
function StepList({ x, T, S }) {
  const { mode } = x;
  const many = mode.steps.filter(s => !s.rest).length > 1;
  return mode.steps.map((s, i) => (s.rest ? <RestPill key={i} rest={s} T={T} S={S} /> : (
    <View key={i} style={[S.row, { backgroundColor: T.card, borderColor: T.border }]}>
      <View style={[S.bar, { backgroundColor: s.color }]} />
      <View style={{ flex: 1 }}>
        <Text style={[S.name, { color: T.text }]}>{s.name}</Text>
        {!!s.q && <Text style={[S.tinyT, { color: T.sub, marginTop: 2 }]}>{X.questions(s.q)}</Text>}
      </View>
      <Text style={[S.min, { color: T.accent }]}>{X.minutes(s.min)}</Text>
      {many && <PlayBtn x={x} it={s} S={S} />}
    </View>
  )));
}

// 정해진 시간을 과목마다 나눠 풀기 — 분을 고치고, 푸는 차례를 바꾼다
function SplitList({ x, T, S }) {
  const { mode, plan } = x;
  const left = splitLeft(mode, plan);
  const changed = plan.some((p, i) => p.name !== mode.parts[i]?.name || p.min !== mode.parts[i]?.min);
  return (
    <>
      {plan.map((p, i) => (
        <View key={p.name} style={[S.row, { backgroundColor: T.card, borderColor: T.border }]}>
          <TouchableOpacity disabled={i === 0} onPress={() => x.setPlan(movePartUp(plan, i))} style={S.upBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }} accessibilityRole="button" accessibilityLabel={X.a11yMoveUp(p.name)}>
            {i > 0 && <Ionicons name="arrow-up" size={16} color={T.sub} />}
          </TouchableOpacity>
          <View style={[S.bar, { backgroundColor: p.color }]} />
          <View style={{ flex: 1 }}>
            <Text style={[S.name, { color: T.text }]}>{p.name}</Text>
            {!!p.q && <Text style={[S.tinyT, { color: T.sub, marginTop: 2 }]}>{X.questions(p.q)}</Text>}
          </View>
          <NumberField value={p.min} min={1} max={mode.total} colors={T} size="sm"
            onChange={(min) => x.setPlan(plan.map((q, k) => (k === i ? { ...q, min } : q)))} />
        </View>
      ))}
      <View style={S.splitFoot}>
        <Text style={[S.small, { flex: 1, color: left < 0 ? T.red : T.sub }]}>
          <Text style={{ fontWeight: '800', color: left < 0 ? T.red : T.text }}>{X.splitTotal(mode.total - left, mode.total)}</Text>
          {'  '}{left < 0 ? X.splitOver(-left) : left > 0 ? X.splitSpare(mode.spare, left) : X.splitFull}
        </Text>
        {changed && (
          <TouchableOpacity onPress={() => x.setPlan(mode.parts)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }} accessibilityRole="button">
            <Text style={[S.small, { fontWeight: '700', color: T.accent }]}>{X.reset}</Text>
          </TouchableOpacity>
        )}
      </View>
    </>
  );
}

// 저장해 둔 이어 재기를 다 도는 데 걸리는 분 — 칸 사이에 끼는 휴식까지
export const savedMin = (fav) => {
  const { items, breakSec } = seqStartFromFav(fav);
  return totals(items).total + Math.max(0, items.length - 1) * breakSec / 60;
};

// 목록에 없는 시험 — 앱에 있던 커스텀 타이머 창으로 만들고, 저장한 것은 여기서도 바로 시작한다
function CustomExam({ x, T, S }) {
  return (
    <>
      <View style={[S.card, { backgroundColor: T.card, borderColor: T.border }]}>
        <Text style={[S.examName, { color: T.text }]}>{X.customTitle}</Text>
        <Text style={[S.small, { color: T.sub, marginTop: 4, marginBottom: 12 }]}>{X.customBody}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[{ kind: 'sequence', icon: 'list-outline', label: X.customSeq }, { kind: 'countdown', icon: 'alarm-outline', label: X.customOne }].map(b => (
            <TouchableOpacity key={b.kind} onPress={() => x.openBuilder(b.kind)} accessibilityRole="button"
              style={[S.makeBtn, { borderColor: T.accent, backgroundColor: T.accent + '12' }]}>
              <Ionicons name={b.icon} size={15} color={T.accent} />
              <Text style={[S.makeT, { color: T.accent }]}>{b.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      <Text style={[S.note, { color: T.sub, marginTop: 8 }]}>{X.savedTitle}</Text>
      {x.savedSets.length === 0 && <Text style={[S.small, { color: T.sub }]}>{X.savedEmpty}</Text>}
      {x.savedSets.map(f => (
        <View key={f.id} style={[S.row, { backgroundColor: T.card, borderColor: T.border }]}>
          <Ionicons name={resolveIcon(f.icon) || 'clipboard-outline'} size={18} color={f.color} />
          <Text style={[S.name, { flex: 1, color: T.text }]} numberOfLines={2}>{f.label}</Text>
          <Text style={[S.min, { color: T.accent }]}>{minText(savedMin(f))}</Text>
          <TouchableOpacity style={[S.playBtn, { backgroundColor: f.color }]} onPress={() => x.startSaved(f)}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="button" accessibilityLabel={X.start(f.label)}>
            <Ionicons name="caret-forward" size={14} color="white" />
          </TouchableOpacity>
        </View>
      ))}
    </>
  );
}

// ── 시작하는 쪽 (세로: 고른 시험 밑, 가로 2단: 오른쪽 칸) ──
export function ExamStartCard({ x, T, fs, wide = false }) {
  const S = useMemo(() => createStyles(fs), [fs]);
  const { exam, mode, picked, plan, gap } = x;
  if (!exam || !mode) return null; // 직접 만들기이거나 아직 시험을 안 골랐다

  const isPick = mode.type === 'day' || mode.type === 'pick';
  if (isPick && picked.length === 0) {
    // 세로에서는 아무것도 안 골랐으면 비워 둔다. 가로 2단은 오른쪽이 텅 비므로 한 줄로 알린다
    return wide ? (
      <View style={{ alignItems: 'center', paddingTop: 60, gap: 10 }}>
        <Ionicons name="flag-outline" size={36} color={T.border} />
        <Text style={[S.small, { color: T.sub, textAlign: 'center' }]}>{X.pickHint}</Text>
      </View>
    ) : null;
  }

  const name = sequenceName(exam, mode);
  const parts = isPick ? [pickItems(exam, mode, picked, gap)]
    : mode.type === 'split' ? [splitItems(exam, mode, plan)] : runParts(exam, mode);
  const flow = isPick ? mode.subjects.filter(s => picked.includes(s.name)).map(s => s.name).join(' → ') : '';
  const button = isPick ? X.simulation(exam.name) : name;

  return parts.map((items, i) => {
    const sum = totals(items);
    const off = items.length === 0; // 나눠 풀기에서 시험 시간을 넘긴 때
    return (
      <View key={i} style={[S.startCard, { backgroundColor: T.card, borderColor: T.accent }]}>
        {isPick && <Text style={[S.makeT, { color: T.text, marginBottom: 4 }]}>{X.picked(picked.length)}</Text>}
        {!!flow && <Text style={[S.tinyT, { color: T.sub, marginBottom: 4 }]}>{flow}</Text>}
        {!off && (
          <Text style={[S.tinyT, { color: T.sub, marginBottom: 8 }]}>
            {X.sum(minText(sum.study), sum.rest ? minText(sum.rest) : null, minText(sum.total))}
          </Text>
        )}
        <TouchableOpacity disabled={off} onPress={() => x.begin(items, parts.length > 1 ? `${name} ${i + 1}` : name)}
          accessibilityRole="button" accessibilityState={{ disabled: off }}
          style={[S.startBtn, { backgroundColor: off ? T.border : T.accent }]}>
          <Ionicons name="caret-forward" size={15} color="white" />
          <Text style={S.startT}>{parts.length > 1 ? X.startPart(button, i + 1) : X.start(button)}</Text>
        </TouchableOpacity>
      </View>
    );
  });
}

const createStyles = (fs) => {
  const f = (n) => Math.round(n * fs);
  return StyleSheet.create({
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
    chip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
    chipT: { fontSize: f(13), fontWeight: '800' },

    examHead: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 8 },
    examName: { fontSize: f(16), fontWeight: '900' },

    modeRow: { flexDirection: 'row', marginBottom: 10, borderRadius: 10, overflow: 'hidden', borderWidth: 1 },
    modeBtn: { flex: 1, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center' },
    modeWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
    modeChip: { flexGrow: 1, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, alignItems: 'center' },
    modeT: { fontSize: f(13), fontWeight: '800' },
    note: { fontSize: f(12), fontWeight: '700', lineHeight: f(18), marginBottom: 8 },

    gapRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 8 },
    gapChip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },

    row: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, borderWidth: 1.5, padding: 10, marginBottom: 6, minHeight: 54 },
    dot: { width: 20, height: 20, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    bar: { width: 4, height: 30, borderRadius: 2 },
    nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 5, rowGap: 2 },
    name: { fontSize: f(14), fontWeight: '700' },
    period: { borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
    periodT: { fontSize: f(10), fontWeight: '700' },
    min: { fontSize: f(15), fontWeight: '900', minWidth: 44, textAlign: 'center' },
    playBtn: { width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
    upBtn: { width: 22, height: 34, alignItems: 'center', justifyContent: 'center' },

    restRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, marginBottom: 4, gap: 8 },
    restPill: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },

    allBtn: { alignSelf: 'center', marginTop: 6, marginBottom: 8, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8 },
    splitFoot: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2, marginBottom: 8, paddingHorizontal: 2 },

    card: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 8 },
    makeBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 10, borderWidth: 1, paddingVertical: 12, paddingHorizontal: 6 },
    makeT: { flexShrink: 1, fontSize: f(13), fontWeight: '800' },

    startCard: { borderRadius: 14, padding: 14, borderWidth: 1.5, marginTop: 6, marginBottom: 6 },
    startBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 13, paddingHorizontal: 10, borderRadius: 10 },
    startT: { flexShrink: 1, color: 'white', fontSize: f(14), fontWeight: '800' },

    small: { fontSize: f(12), lineHeight: f(18) },
    tiny: { fontSize: f(11), lineHeight: f(16), marginTop: 4 },
    tinyT: { fontSize: f(11), lineHeight: f(16), fontWeight: '600' },
  });
};
