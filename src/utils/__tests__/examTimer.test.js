// 웹 시험 타이머(exam/*.html)의 셈과 시험 표 — js/exam-core.js, js/exams.js
const C = require('../../../js/exam-core.js');
const { GROUPS, EXAMS } = require('../../../js/exams.js');
const { build } = require('../../../scripts/exam-pages.js');
const fs = require('fs');
const path = require('path');

const M = 60000;
const T0 = new Date(2026, 11, 24, 14, 10, 0).getTime();
const nine = EXAMS.find((x) => x.id === 'gong9');
const csat = EXAMS.find((x) => x.id === 'suneung');
const mode = (exam, type) => exam.modes.find((m) => m.type === type);

describe('시험 표', () => {
  test('id와 쪽 이름이 겹치지 않고, 갈래·근거·확인한 날이 있다', () => {
    expect(new Set(EXAMS.map((x) => x.id)).size).toBe(EXAMS.length);
    expect(new Set(EXAMS.map((x) => x.page)).size).toBe(EXAMS.length);
    EXAMS.forEach((x) => {
      expect(GROUPS.some((g) => g.id === x.group)).toBe(true);
      expect(x.page).toMatch(/^[a-z0-9-]+\.html$/);
      expect(x.basis).toMatch(/20\d\d/);
      expect(x.checked).toMatch(/^20\d\d-\d\d-\d\d$/);
      expect(x.say && x.app && x.find).toBeTruthy();
    });
  });
  test('모든 재는 방법이 바로 잴 수 있는 계획이 된다', () => {
    EXAMS.forEach((x) => x.modes.forEach((m) => {
      const plan = m.type === 'run' ? C.planRun(m.steps) : m.type === 'split' ? C.planSplit(m, m.parts) : C.planPick(m, m.subjects.map((s) => s.name));
      expect(plan.steps.length).toBeGreaterThan(0);
      plan.steps.forEach((s) => { expect(s.name).toBeTruthy(); expect(Number.isInteger(s.ms / M)).toBe(true); });
      expect(C.totalMs(plan)).toBeGreaterThan(0);
      if (m.type === 'pick') expect(m.subjects.some((s) => s.on)).toBe(true);
      if (m.type === 'split') expect(plan.over).toBe(0);
      (m.joins || []).forEach((j) => expect(m.subjects.findIndex((s) => s.name === j.before) - m.subjects.findIndex((s) => s.name === j.after)).toBe(1));
    }));
  });
  test('만들어 둔 쪽이 표와 같다', () => {
    const out = build();
    Object.keys(out).forEach((f) => expect(fs.readFileSync(path.join(__dirname, '../../../', f), 'utf8').replace(/\r\n/g, '\n')).toBe(out[f]));
  });
  test('9급은 110분, 새 수능은 발표된 과목 시간', () => {
    expect(mode(nine, 'run').steps).toEqual([{ name: '9급 필기', min: 110, q: 100 }]);
    expect(mode(nine, 'split').total).toBe(110);
    expect(mode(csat, 'pick').subjects.map((s) => s.min)).toEqual([80, 100, 70, 30, 40, 40, 30]);
  });
});

describe('남은 시간', () => {
  test('끝날 시각에서 뺀다 — 세는 것을 빠뜨려도 맞는다', () => {
    const plan = C.planRun([{ name: 'a', min: 110 }]);
    const st = C.start(plan, T0);
    expect(C.leftOf(st, T0)).toBe(110 * M);
    expect(C.leftOf(C.settle(plan, st, T0 + 47 * M + 123), T0 + 47 * M + 123)).toBe(63 * M - 123);
  });
  test('끝나는 순간 끝난다. 늦게 돌아와도 끝난 시각이 남는다', () => {
    const plan = C.planRun([{ name: 'a', min: 110 }]);
    const st = C.start(plan, T0);
    expect(C.settle(plan, st, T0 + 110 * M - 1).phase).toBe('run');
    const late = C.settle(plan, st, T0 + 200 * M);
    expect(late.phase).toBe('done');
    expect(late.doneAt).toBe(T0 + 110 * M);
  });
  test('화면이 꺼진 사이 여러 칸이 지나면 한꺼번에 넘어간다', () => {
    const plan = C.planSplit(mode(nine, 'split'), mode(nine, 'split').parts); // 25 27 26 27 +5
    const st = C.settle(plan, C.start(plan, T0), T0 + 60 * M);
    expect(plan.steps[st.i].name).toBe('전문과목 1');
    expect(C.leftOf(st, T0 + 60 * M)).toBe(18 * M);
  });
  test('멈춘 동안은 줄지 않는다. 칸이 끝난 뒤에 멈춤을 누르면 다음 칸에서 멈춘다', () => {
    const plan = C.planSplit(mode(nine, 'split'), mode(nine, 'split').parts);
    let st = C.pause(plan, C.start(plan, T0), T0 + 10 * M);
    expect(C.leftOf(st, T0 + 500 * M)).toBe(15 * M);
    st = C.resume(st, T0 + 500 * M);
    expect(st.end).toBe(T0 + 515 * M);
    expect(plan.steps[C.pause(plan, st, T0 + 516 * M).i].name).toBe('영어');
  });
});

describe('과목별로 나눠 쓰기', () => {
  const m = mode(nine, 'split');
  test('일찍 넘어가도 전체는 110분이고, 남은 시간은 맨 뒤에 더해진다', () => {
    const plan = C.planSplit(m, m.parts);
    let st = C.start(plan, T0), now = T0;
    [20, 25, 20, 22].forEach((min) => { now += min * M; st = C.next(plan, st, now); });
    expect(plan.steps[st.i].name).toBe('마킹과 확인');
    expect(st.end).toBe(T0 + 110 * M);
    st = C.settle(plan, st, T0 + 110 * M);
    expect(st.phase).toBe('done');
    expect(C.finishLine(plan, st)).toBe('110분을 끝까지 채웠어요');
  });
  test('딱 110분으로 나눴는데 일찍 끝내면 확인하는 시간이 생긴다', () => {
    const plan = C.planSplit(m, [{ name: 'a', min: 55 }, { name: 'b', min: 55 }]);
    expect(C.settle(plan, C.start(plan, T0), T0 + 110 * M).phase).toBe('done');
    let st = C.next(plan, C.start(plan, T0), T0 + 50 * M);
    st = C.next(plan, st, T0 + 100 * M);
    expect([plan.steps[st.i].spare, st.end]).toEqual([true, T0 + 110 * M]);
  });
  test('0분인 과목은 건너뛴다. 넘친 분을 알려 준다', () => {
    const plan = C.planSplit(m, [{ name: 'a', min: 0 }, { name: 'b', min: 120 }]);
    expect(plan.over).toBe(10);
    expect(plan.steps[C.start(plan, T0).i].name).toBe('b');
  });
});

describe('과목 골라 이어 재기', () => {
  const m = mode(csat, 'pick');
  test('통합사회와 통합과학 사이에 15분, 다른 과목 사이에서는 기다린다', () => {
    const plan = C.planPick(m, ['통합과학', '통합사회', '한국사']);
    expect(plan.steps.map((s) => [s.name, s.ms / M, s.wait])).toEqual([['한국사', 30, false], ['통합사회', 40, true], ['시험지 걷고 나눠 주는 시간', 15, false], ['통합과학', 40, false]]);
    let st = C.settle(plan, C.start(plan, T0), T0 + 45 * M);
    expect([st.phase, st.i, st.doneAt]).toEqual(['wait', 1, T0 + 30 * M]);
    st = C.go(plan, st, T0 + 60 * M);
    expect(C.upcoming(plan, st, T0 + 60 * M)).toEqual([{ at: T0 + 100 * M, last: false }, { at: T0 + 115 * M, last: false }, { at: T0 + 155 * M, last: true }]);
    st = C.settle(plan, st, T0 + 155 * M);
    expect(C.finishLine(plan, st)).toBe('한국사·통합사회·통합과학 110분을 끝까지 채웠어요');
  });
  test('과목 하나, 중간에 넘어간 때의 끝 문장', () => {
    const one = C.planPick(m, ['국어']);
    expect(C.finishLine(one, C.settle(one, C.start(one, T0), T0 + 80 * M))).toBe('국어 80분을 끝까지 채웠어요');
    const two = C.planPick(m, ['통합사회', '통합과학']);
    const skipRest = C.next(two, C.settle(two, C.start(two, T0), T0 + 41 * M), T0 + 41 * M);
    expect([two.steps[skipRest.i].name, skipRest.cut]).toEqual(['통합과학', false]);
    const early = C.next(two, C.start(two, T0), T0 + 30 * M);
    expect(C.finishLine(two, C.settle(two, early, T0 + 900 * M))).toBe('오늘 연습을 마쳤어요');
  });
});

test('시험 삼아 줄여 재도 끝 문장은 원래 시간', () => {
  const plan = C.shrink(C.planSplit(mode(nine, 'split'), mode(nine, 'split').parts), 20);
  const st = C.settle(plan, C.start(plan, T0), T0 + 100 * 1000);
  expect([st.phase, C.finishLine(plan, st)]).toEqual(['done', '110분을 끝까지 채웠어요']);
});

describe('소리를 걸어 둘 시각', () => {
  test('저절로 이어지는 칸은 모두, 기다리는 칸에서 멈춘다. 멈춘 동안은 없다', () => {
    const plan = C.planRun([{ name: 'a', min: 50 }, { name: '쉬는 시간', min: 10, rest: true }, { name: 'b', min: 50 }, { name: 'c', min: 30, wait: true }]);
    const st = C.start(plan, T0);
    expect(C.upcoming(plan, st, T0).map((u) => [(u.at - T0) / M, u.last])).toEqual([[50, false], [60, false], [110, false]]);
    expect(C.upcoming(plan, C.pause(plan, st, T0 + M), T0 + M)).toEqual([]);
  });
});

describe('집중과 휴식 되풀이 (뽀모도로)', () => {
  const names = (o) => C.planSets(o).steps.map((s) => `${s.name} ${s.ms / M}${s.rest ? '쉼' : ''}`);
  test('네 세트 — 마지막 집중이 끝나면 끝난다. 쉬는 시간으로 끝나지 않는다', () => {
    expect(names({ focus: 25, rest: 5, long: 15, count: 4 })).toEqual(['집중 1/4 25', '휴식 5쉼', '집중 2/4 25', '휴식 5쉼', '집중 3/4 25', '휴식 5쉼', '집중 4/4 25']);
  });
  test('네 번마다 길게 쉰다 — 짧은 휴식보다 짧아지지는 않는다', () => {
    expect(names({ focus: 25, rest: 5, long: 15, count: 8 }).filter((x) => /긴/.test(x))).toEqual(['긴 휴식 15쉼']);
    expect(names({ focus: 25, rest: 5, long: 15, count: 8 })[7]).toBe('긴 휴식 15쉼');
    expect(names({ focus: 90, rest: 40, long: 30, count: 8 })[7]).toBe('긴 휴식 40쉼');
  });
  test('한 세트면 번호가 없고, 휴식이 0분이면 집중만 이어진다', () => {
    expect(names({ focus: 50, rest: 10, long: 20, count: 1 })).toEqual(['집중 50']);
    expect(names({ focus: 30, rest: 0, long: 0, count: 3 })).toEqual(['집중 1/3 30', '집중 2/3 30', '집중 3/3 30']);
  });
  test('저절로 이어지고, 끝난 자리의 글은 쉬는 시간을 빼고 센다', () => {
    const plan = C.planSets({ focus: 25, rest: 5, long: 15, count: 4 }); let st = C.start(plan, T0);
    expect(C.upcoming(plan, st, T0).map((u) => (u.at - T0) / M)).toEqual([25, 30, 55, 60, 85, 90, 115]);
    st = C.settle(plan, st, T0 + 115 * M); expect(st.phase).toBe('done'); expect(C.finishLine(plan, st)).toBe('4세트 100분을 끝까지 채웠어요');
    const one = C.planSets({ focus: 25, rest: 5, long: 15, count: 1 }); expect(C.finishLine(one, C.settle(one, C.start(one, T0), T0 + 25 * M))).toBe('25분을 끝까지 채웠어요');
  });
  test('일찍 넘기면 다 채웠다고 하지 않는다. 쉬는 시간을 줄인 것은 괜찮다', () => {
    const plan = C.planSets({ focus: 25, rest: 5, long: 15, count: 2 });
    let st = C.next(plan, C.settle(plan, C.start(plan, T0), T0 + 25 * M), T0 + 26 * M); expect(st.i).toBe(2);
    expect(C.finishLine(plan, C.settle(plan, st, T0 + 60 * M))).toBe('2세트 50분을 끝까지 채웠어요');
    st = C.next(plan, C.start(plan, T0), T0 + 3 * M); expect(C.finishLine(plan, C.settle(plan, st, T0 + 60 * M))).toBe('오늘은 여기까지 했어요');
  });
  test('시험 삼아 줄여도 끝난 자리의 글은 원래 시간이다', () => {
    const plan = C.shrink(C.planSets({ focus: 25, rest: 5, long: 15, count: 4 }), 4); expect(C.finishLine(plan, C.settle(plan, C.start(plan, T0), T0 + M))).toBe('4세트 100분을 끝까지 채웠어요');
  });
});

describe('글자', () => {
  test('숫자와 시각', () => {
    expect([C.digits(110 * M), C.digits(110 * M - 1), C.digits(59999), C.digits(1), C.digits(0)]).toEqual(['110:00', '110:00', '1:00', '0:01', '0:00']);
    expect([C.spoken(90 * M), C.spoken(61000), C.spoken(9000)]).toEqual(['90분', '1분 1초', '9초']);
    expect(C.clock(T0, T0)).toBe('오후 2:10');
    expect(C.clock(new Date(2026, 11, 25, 0, 5).getTime(), T0)).toBe('내일 오전 12:05');
  });
});

describe('직접 만든 시험의 주소', () => {
  const exam = { name: '우리 반, 모의 & 고사', steps: [{ name: '국어 3.5', min: 80, rest: false }, { name: '쉬는 시간', min: 20, rest: true }, { name: '~수학', min: 100, rest: false }] };
  test('보낸 그대로 돌아온다', () => {
    expect(C.decodeShare(C.encodeShare(exam))).toEqual({ name: '우리 반, 모의 & 고사', steps: [{ name: '국어 3.5', min: 80, rest: false }, { name: '쉬는 시간', min: 20, rest: true }, { name: '수학', min: 100, rest: false }] });
  });
  test('이상한 주소는 버리고, 너무 긴 것은 자른다', () => {
    ['', '#', '#t=', '#t=국어', '#t=국어.0', '#t=국어.abc', '#t=%E0%A4%A.10', '#t=~쉼.10', `#t=${Array(30).fill('a.1').join()}`, '#t=a.1&n=x&evil=1'].forEach((h) => expect(C.decodeShare(h)).toBeNull());
    expect(C.decodeShare(`#t=${'가'.repeat(50)}.9999`).steps[0]).toEqual({ name: '가'.repeat(20), min: 600, rest: false });
  });
  test('보이지 않는 글자와 방향을 뒤집는 글자는 지운다', () => {
    expect(C.cleanName('국\u202e어\u200b \n 1')).toBe('국 어 1');
    expect(C.decodeShare('#t=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E.10').steps[0].name).toBe('<img src=x onerror=a');
  });
});
