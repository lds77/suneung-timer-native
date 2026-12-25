// 시험 타이머 — 표를 읽어 이어 재기에 넘기는 항목이 맞는지, 옛 수능 탭에서 하던 일이 그대로 되는지
import TABLE from '../../constants/examTable.json';
import { EXAM_DAY, FIRST_EXAM } from '../../constants/exams';
import { appTable } from '../../../scripts/exam-table-app';
import {
  examGroups, examModes, firstExam, gapOf, pickItems, runParts, restBetween, splitPlan, splitLeft, splitItems, movePartUp,
  totals, sequenceName, examLabel, minText, CUSTOM_GROUP,
} from '../examTimer';
import { seqFlipCore, inStudyBreak, buildPhaseNotifSpecs } from '../timerCore';
import { seqFavFields, seqStartFromFav, isRestItem } from '../seqFav';
import { getSessionSubject } from '../../screens/stats/helpers';

const exam = (id) => TABLE.exams.find(e => e.id === id);
const mode = (id, modeId) => examModes(exam(id)).find(m => m.id === modeId);
const short = (items) => items.map(it => `${it.isBreak ? '(쉼) ' : ''}${it.label} ${it.totalSec / 60}`);
const running = (items, startedAt = 0) => ({
  id: 't1', type: 'sequence', status: 'running', label: items[0].label, color: items[0].color, startedAt, resumedAt: startedAt,
  elapsedSecAtResume: 0, elapsedSec: 0, pauseCount: 0, seqPhase: 'work', seqIndex: 0, seqItems: items, seqTotal: items.length,
  seqBreakSec: 0, totalSec: items[0].totalSec,
});
// 처음부터 끝까지 이어 재기 — 남은 기록과 끝난 시각
const finish = (items, startedAt = 0) => {
  let t = running(items, startedAt); const sessions = []; let endAt = startedAt;
  for (let i = 0; i < items.length * 2 + 2 && t.status === 'running'; i++) {
    const len = t.seqPhase === 'work' ? t.totalSec : t.seqBreakSec;
    endAt = t.resumedAt + len * 1000;
    const r = seqFlipCore({ ...t, elapsedSec: len }, endAt);
    if (r.session) sessions.push(r.session);
    t = r.next;
  }
  return { sessions, endAt, status: t.status };
};

describe('시험 표 (웹과 같은 표의 사본)', () => {
  // 웹 표(js/exams.js)만 고치고 앱 표를 안 만들면 여기서 걸린다 → node scripts/exam-table-app.js
  it('웹 시험 타이머의 표와 똑같다', () => {
    expect(TABLE).toEqual(appTable());
    expect(TABLE.exams.length).toBeGreaterThanOrEqual(36);
  });
  it('모든 시험을 모든 방법으로 잴 수 있고, 시간이 표와 맞는다', () => {
    TABLE.exams.forEach(e => examModes(e).forEach(m => {
      const sets = m.type === 'run' ? runParts(e, m) : m.type === 'split' ? [splitItems(e, m, splitPlan(m, null))]
        : [pickItems(e, m, m.subjects.map(s => s.name), 0)];
      const items = sets.flat();
      const work = (m.steps || m.parts || m.subjects).filter(s => !s.rest);
      expect(items.filter(it => !it.isBreak).length).toBeGreaterThanOrEqual(work.length);
      items.forEach(it => { expect(it.label).toBeTruthy(); expect(it.totalSec).toBeGreaterThanOrEqual(60); });
      expect(totals(items).study).toBe(m.type === 'split' ? m.total : work.reduce((s, it) => s + it.min, 0));
      sets.forEach(list => { expect(list[0].isBreak).toBeFalsy(); expect(list[list.length - 1].isBreak).toBeFalsy(); });
    }));
  });
  it('한 시험 안의 이어 재기 이름이 겹치지 않는다 — 1차와 2차를 즐겨찾기에서 가릴 수 있게', () => {
    expect(sequenceName(exam('realtor'), mode('realtor', examModes(exam('realtor')).find(m => m.name === '2차').id))).toBe('공인중개사 2차');
    TABLE.exams.forEach(e => {
      const names = examModes(e).filter(m => m.type === 'run').map(m => sequenceName(e, m));
      expect(new Set(names).size).toBe(names.length);
    });
  });
  it('시험마다 묶음·근거·확인한 날이 있고, 분은 1 이상의 정수다', () => {
    const groups = TABLE.groups.map(g => g.id);
    TABLE.exams.forEach(e => {
      expect(groups).toContain(e.group);
      ['name', 'short', 'say', 'basis', 'checked'].forEach(k => expect(e[k]).toBeTruthy());
      examModes(e).forEach(m => (m.steps || m.parts || m.subjects).forEach(it => {
        expect(it.name).toBeTruthy();
        expect(Number.isInteger(it.min) && it.min >= 1).toBe(true);
        expect(it.color).toMatch(/^#[0-9A-F]{6}$/i);
      }));
    });
  });
  it('새 수능의 과목과 시간', () => {
    expect(mode('suneung', 'pick').subjects.map(s => `${s.name} ${s.min}`)).toEqual([
      '국어 80', '수학 100', '영어 70', '한국사 30', '통합사회 40', '통합과학 40', '제2외국어/한문 30']);
  });
  it('9급은 한 번에 110분', () => {
    expect(short(runParts(exam('gong9'), mode('gong9', 'whole'))[0])).toEqual(['9급 필기 110']);
  });
  it('같은 시험 안에서 과목 색이 겹치지 않는다', () => {
    TABLE.exams.flatMap(examModes).forEach(m => {
      const colors = (m.steps || m.parts || m.subjects).filter(s => !s.rest).map(s => s.color);
      expect(new Set(colors).size).toBe(colors.length);
    });
  });
  it('묶음은 표의 차례 그대로이고 직접 만들기가 맨 뒤다. 시험이 없는 묶음은 안 보인다', () => {
    expect(examGroups().map(g => g.name)).toEqual([...TABLE.groups.map(g => g.name), '직접 만들기']);
    const empty = { groups: [{ id: 'a', name: '빈 묶음' }], exams: [] };
    expect(examGroups(empty).map(g => g.id)).toEqual([CUSTOM_GROUP]);
  });
  it('앱이 모르는 재는 방법이 표에 더해져도 그 방법만 빠진다', () => {
    const e = { id: 'x', modes: [{ id: 'new', type: 'listen' }, { id: 'a', type: 'run', steps: [{ name: '필기', min: 60 }] }] };
    expect(examModes(e).map(m => m.id)).toEqual(['a']);
    expect(examGroups({ groups: [{ id: 'g', name: 'g' }], exams: [{ ...e, group: 'g', modes: [e.modes[0]] }] })).toHaveLength(1);
  });
});

describe('처음 펼칠 시험', () => {
  it('고등·N수생은 수능, 공시생은 9급, 대학생은 자격증 목록, 나머지는 직접 만들기', () => {
    expect(firstExam('high').exam).toBe('suneung');
    expect(firstExam('nsuneung').exam).toBe('suneung');
    expect(firstExam('exam_prep').exam).toBe('gong9');
    expect(firstExam('university')).toEqual({ group: 'cert', exam: null });
    expect(firstExam('university', null, { groups: [{ id: 'cert', name: '자격증' }], exams: [] })).toEqual({ group: CUSTOM_GROUP, exam: null });
    ['elementary_lower', 'elementary_upper', 'middle', undefined].forEach(s =>
      expect(firstExam(s)).toEqual({ group: CUSTOM_GROUP, exam: null }));
    Object.values(FIRST_EXAM).forEach(id => expect(exam(id)).toBeTruthy());
  });
  it('마지막에 잰 시험이 먼저 나오고, 학교급을 바꾸면 따라오지 않는다', () => {
    expect(firstExam('university', { school: 'university', exam: 'gong9' })).toEqual({ group: 'gong', exam: 'gong9' });
    expect(firstExam('exam_prep', { school: 'high', exam: 'suneung' }).exam).toBe('gong9');
  });
  it('표에서 없어진 시험을 기억하고 있어도 학교급에 맞는 시험으로 연다', () => {
    expect(firstExam('high', { school: 'high', exam: '없어진시험' }).exam).toBe('suneung');
  });
});

describe('수능 — 실제 시간표', () => {
  const day = mode('suneung', 'day');
  const all = day.subjects.map(s => s.name);

  it('하루 시간표의 과목은 표의 수능 과목과 빠짐없이 같다', () => {
    expect(EXAM_DAY.suneung.slots.map(s => s.name)).toEqual(mode('suneung', 'pick').subjects.map(s => s.name));
  });
  it('끝 시각은 표의 분으로 계산한다', () => {
    expect(day.subjects.map(s => `${s.start}~${s.end}`)).toEqual([
      '08:40~10:00', '10:30~12:10', '13:10~14:20', '14:50~15:20', '15:35~16:15', '16:30~17:10', '17:35~18:05']);
  });
  it('전체를 고르면 08:40에 시작해 18:05에 끝나고, 쉬는 시간은 기록에 남지 않는다', () => {
    const items = pickItems(exam('suneung'), day, all);
    expect(short(items)).toEqual([
      '1교시 국어 80', '(쉼) 쉬는시간 30', '2교시 수학 100', '(쉼) 점심시간 60', '3교시 영어 70', '(쉼) 쉬는시간 30',
      '4교시 한국사 30', '(쉼) 쉬는시간 15', '4교시 통합사회 40', '(쉼) 시험지 걷고 나눠 주는 시간 15', '4교시 통합과학 40',
      '(쉼) 쉬는시간 25', '5교시 제2외국어/한문 30']);
    const start = new Date(2027, 10, 18, 8, 40).getTime();
    const r = finish(items, start);
    expect(r.status).toBe('completed');
    expect(new Date(r.endAt).getHours() * 60 + new Date(r.endAt).getMinutes()).toBe(18 * 60 + 5);
    expect(r.sessions.map(s => `${s.label} ${s.durationSec / 60}`)).toEqual(items.filter(it => !it.isBreak).map(it => `${it.label} ${it.totalSec / 60}`));
    expect(totals(items)).toEqual({ study: 390, rest: 175, total: 565 });
  });
  it('사이 과목을 빼면 그만큼 비고, 고른 차례와 상관없이 시험 차례로 잰다', () => {
    expect(short(pickItems(exam('suneung'), day, ['영어', '국어']))).toEqual(['1교시 국어 80', '(쉼) 점심시간 190', '3교시 영어 70']);
  });
  it('쉬는 칸에 있는 동안은 휴식이고, 알림도 집중하라고 하지 않는다', () => {
    const items = pickItems(exam('suneung'), day, ['통합사회', '통합과학']);
    expect(items[1].isBreak).toBe(true);
    expect(inStudyBreak({ ...running(items), seqIndex: 1 })).toBe(true);
    expect(buildPhaseNotifSpecs(running(items), 0).find(s => s.title.includes('시험지')).body).toBe('잠깐 쉬어요');
  });
});

describe('수능 — 과목 고르기', () => {
  const pick = mode('suneung', 'pick');
  it('처음 값은 옛 「자유 선택」처럼 과목 사이 20분, 통합사회와 통합과학 사이는 늘 15분', () => {
    expect(gapOf(undefined)).toBe(20);
    expect(gapOf({ gap: 0 })).toBe(0);
    expect(gapOf({ gap: 7 })).toBe(20);
    expect(short(pickItems(exam('suneung'), pick, ['한국사', '통합과학', '통합사회'], 20))).toEqual([
      '수능 한국사 30', '(쉼) 쉬는시간 20', '수능 통합사회 40', '(쉼) 시험지 걷고 나눠 주는 시간 15', '수능 통합과학 40']);
  });
  it('쉬기를 없애면 바로 이어진다', () => {
    expect(short(pickItems(exam('suneung'), pick, ['국어', '수학'], 0))).toEqual(['수능 국어 80', '수능 수학 100']);
    expect(restBetween(pick, pick.subjects[0], pick.subjects[1], 0)).toBeNull();
  });
  it('하나만 고르면 한 칸 — 한 과목만 재기와 같은 이름이다', () => {
    expect(short(pickItems(exam('suneung'), pick, ['영어'], 20))).toEqual(['수능 영어 70']);
    expect(short(pickItems(exam('suneung'), mode('suneung', 'day'), ['영어']))).toEqual(['수능 영어 70']);
    expect(pickItems(exam('suneung'), pick, [], 20)).toEqual([]);
  });
  it('이어 재기의 이름은 옛 수능 탭과 같다 (별표로 저장한 분과 맞게)', () => {
    expect(sequenceName(exam('suneung'), pick)).toBe('수능 시뮬레이션');
    expect(sequenceName(exam('suneung'), mode('suneung', 'day'))).toBe('수능 시뮬레이션 (실제 시간표)');
    expect(sequenceName(exam('gong9'), mode('gong9', 'split'))).toBe('9급 공무원');
  });
  it('별표로 저장했다가 다시 시작해도 쉬는 칸이 공부가 되지 않고, 사이에 휴식이 더 끼지 않는다', () => {
    const items = pickItems(exam('suneung'), pick, ['통합사회', '통합과학', '제2외국어/한문'], 10);
    const again = seqStartFromFav(seqFavFields(running(items)));
    expect(again.breakSec).toBe(0);
    expect(again.items).toEqual(items.map(it => ({ ...it, isBreak: !!it.isBreak })));
    expect(items.filter(isRestItem)).toHaveLength(2);
  });
});

describe('9급 — 과목별로 나눠서', () => {
  const m = mode('gong9', 'split');
  it('남는 시간은 마킹과 확인으로 붙어 모두 110분이 된다', () => {
    const items = splitItems(exam('gong9'), m, splitPlan(m));
    expect(short(items)).toEqual(['9급 국어 25', '9급 영어 27', '9급 전문과목 1 26', '9급 전문과목 2 27', '9급 마킹과 확인 5']);
    expect(totals(items)).toEqual({ study: 110, rest: 0, total: 110 });
    expect(finish(items).sessions.reduce((s, x) => s + x.durationSec, 0)).toBe(110 * 60);
  });
  it('딱 맞게 나누면 남는 칸이 없고, 넘치면 시작할 항목이 없다', () => {
    const plan = splitPlan(m);
    const full = plan.map((p, i) => (i === 0 ? { ...p, min: p.min + splitLeft(m, plan) } : p));
    expect(splitItems(exam('gong9'), m, full)).toHaveLength(4);
    const over = full.map((p, i) => (i === 0 ? { ...p, min: p.min + 1 } : p));
    expect(splitLeft(m, over)).toBe(-1);
    expect(splitItems(exam('gong9'), m, over)).toEqual([]);
  });
  it('푸는 차례를 바꾼다', () => {
    const plan = movePartUp(splitPlan(m), 1);
    expect(plan.map(p => p.name)).toEqual(['영어', '국어', '전문과목 1', '전문과목 2']);
    expect(movePartUp(plan, 0)).toBe(plan);
  });
  it('저장해 둔 분과 차례를 되살린다. 표가 바뀌어 맞지 않으면 표의 예시로 연다', () => {
    const saved = [{ name: '전문과목 1', min: 30 }, { name: '국어', min: 20 }, { name: '영어', min: 25 }, { name: '전문과목 2', min: 30 }];
    expect(splitPlan(m, saved).map(p => `${p.name} ${p.min} ${p.q}`)).toEqual(['전문과목 1 30 25', '국어 20 25', '영어 25 25', '전문과목 2 30 25']);
    [null, 'x', saved.slice(1), saved.map(p => ({ ...p, min: 60 })), saved.map(p => ({ ...p, min: 0 })),
      saved.map(p => ({ ...p, name: '국어' })), [{ ...saved[0], name: '한국사' }, ...saved.slice(1)]].forEach(bad =>
      expect(splitPlan(m, bad)).toBe(m.parts));
  });
});

describe('차례가 정해진 시험의 틀 (앞으로 표에 더해질 시험)', () => {
  const e = { id: 'x', name: '예시 시험', short: '예시', modes: [{ id: 'a', type: 'run', steps: [
    { name: '1과목', min: 60 }, { name: '쉬는 시간', min: 20, rest: true }, { name: '2과목', min: 60 },
    { name: '점심', min: 60, rest: true }, { name: '3과목', min: 50, wait: true }, { name: '예시 4과목', min: 40 }] }] };
  it('쉬는 시간이 끼고, 눌러야 시작하는 칸에서 부가 나뉜다. 부의 끝에 남은 쉬는 칸은 뺀다', () => {
    const parts = runParts(e, examModes(e)[0]);
    expect(parts.map(short)).toEqual([['예시 1과목 60', '(쉼) 쉬는 시간 20', '예시 2과목 60'], ['예시 3과목 50', '예시 4과목 40']]);
  });
  it('시험 이름은 한 번만 붙는다', () => {
    expect(examLabel(e, '예시 4과목')).toBe('예시 4과목');
  });
  it('시간 글', () => {
    expect([minText(45), minText(60), minText(110)]).toEqual(['45분', '1시간', '1시간 50분']);
  });
});

describe('통계에서 묶이는 과목', () => {
  const name = (label, subjects = []) => getSessionSubject({ label }, subjects).name;
  it('새 과목은 사회·과학으로, 이미 쌓인 탐구 기록은 그대로 탐구로 남는다', () => {
    expect(name('4교시 통합사회')).toBe('사회');
    expect(name('수능 통합과학')).toBe('과학');
    expect(name('수능 제2외국어/한문')).toBe('제2외국어');
    expect(name('4교시 탐구 1')).toBe('탐구');
    expect(name('수능 탐구 2')).toBe('탐구');
    expect(getSessionSubject({ label: '4교시 탐구 1' }, []).color).toBe('#E17055');
  });
  it('내 과목에 같은 이름이 있으면 그 과목으로 묶인다', () => {
    const mine = [{ id: 's1', name: '통합사회', color: '#111111' }, { id: 's2', name: '영어', color: '#222222' }];
    expect(getSessionSubject({ label: '4교시 통합사회' }, mine).id).toBe('s1');
    expect(getSessionSubject({ label: '9급 영어' }, mine).id).toBe('s2');
  });
});
