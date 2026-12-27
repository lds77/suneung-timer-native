// 앱이 지어 준 이름이 언어를 따라가는가 (i18n/ownNames.js) — 2026-12-27 사용자 폰: 영어로 바꿨는데 과목·예시 계획·할 일 칸이 한글로 남았다
const load = require('./loadInLanguage');
const { LANGUAGES } = require('../languages');

const OTHERS = LANGUAGES.map(l => l.id).filter(id => id !== 'ko');
const HANGUL = /[가-힣]/;
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const LEVELS = ['elementary_lower', 'elementary_upper', 'middle', 'high', 'nsuneung', 'university', 'exam_prep'];
const made = {}; // 언어마다 한 번만 묶는다
const loadInLanguage = (l, file) => (made[l] ||= load(l)).load(file);
const own = (l) => loadInLanguage(l, 'src/i18n/ownNames.js');

// 그 언어로 처음 켠 사람의 저장된 자료 — App.js의 처음 안내와 같은 함수들로 만든다
const firstRun = (l, level) => {
  const { SCHOOL_DEFAULT_SUBJECTS } = loadInLanguage(l, 'src/constants/presets.js');
  const { buildDefaultSchedule } = loadInLanguage(l, 'src/utils/scheduleTemplate.js');
  const { getSchoolDefaultFavs } = loadInLanguage(l, 'src/screens/focus/helpers.js');
  const subjects = SCHOOL_DEFAULT_SUBJECTS[level].map((s, i) => ({ id: `s${i}`, name: s.name, color: s.color }));
  return {
    data: {
      settings: { schoolLevel: level, ...(l === 'ko' ? {} : { nameLang: l }) }, subjects, favs: getSchoolDefaultFavs(level),
      countupFavs: loadInLanguage('ko', 'src/i18n/ownNames.js') && ['국어', '수학', '영어', '탐구', '자유'].map((k, i) => ({ id: `cf${i}`, label: made[l].I.ko ? k : made[l].I.t(k) })), ddays: [{ id: 'd', label: l === 'ko' ? '수능 2027' : 'Finals', date: '2027-11-18' }],
      todos: [{ id: 't', text: '숙제 하기', subjectId: 's1', subjectLabel: subjects[1].name }, { id: 'u', text: '장보기', subjectId: null, subjectLabel: null }],
      reviewNotes: [{ id: 'n', subjectId: 's0', subjectLabel: subjects[0].name }],
    },
    week: buildDefaultSchedule(level, subjects),
  };
};
const labels = ({ data, week }) => [
  ...data.subjects.map(s => s.name), ...data.favs.map(f => f.label), ...data.countupFavs.map(f => f.label), ...data.ddays.map(d => d.label), ...data.todos.map(t => t.subjectLabel).filter(Boolean),
  ...data.reviewNotes.map(n => n.subjectLabel), ...DAYS.flatMap(d => [...week[d].fixed, ...week[d].plans].map(b => b.label)),
];
const move = (l, { data, week }) => { const o = own(l); return { data: o.followNames(data), week: o.followWeek(week, data.settings.nameLang) }; };
const bare = x => JSON.parse(JSON.stringify(x, (k, v) => (k === 'nameLang' ? undefined : v)));

test('한국어로 쓰던 사람이 바꾸면 앱이 지은 이름에 한글이 남지 않고, 돌아오면 처음 그대로다 — 열아홉 언어, 학교급 일곱', () => {
  for (const level of LEVELS) {
    const ko = firstRun('ko', level); const before = JSON.stringify(ko);
    for (const l of OTHERS) {
      const there = move(l, ko); const left = labels(there).filter(x => HANGUL.test(x));
      expect([l, level, left]).toEqual([l, level, []]);
      expect(bare(move('ko', there))).toEqual(bare(ko));
      expect(there.data.settings.nameLang).toBe(l);
    }
    expect(JSON.stringify(ko)).toBe(before); // 받은 것을 고쳐 쓰지 않는다
  }
});

test('국어는 「한국어」, 영어는 「영어」가 된다 — 그 나라의 국어 시간으로 읽히면 국어 기록이 영어 기록이 된다', () => {
  const ko = firstRun('ko', 'middle');
  expect(move('en', ko).data.subjects.map(s => s.name)).toEqual(['Korean', 'Math', 'English', 'Science', 'Social Studies']);
  expect(move('ja', ko).data.subjects.map(s => s.name)).toEqual(['韓国語', '数学', '英語', '理科', '社会']);
  for (const l of OTHERS) { const [korean, , english] = move(l, ko).data.subjects; expect([l, korean.name === english.name]).toEqual([l, false]); }
  const en = move('en', ko);
  expect(en.data.todos[0].subjectLabel).toBe('Math'); expect(en.data.reviewNotes[0].subjectLabel).toBe('Korean');
  expect(en.data.ddays[0].label).toBe('Suneung 2027'); expect(en.data.todos[1]).toBe(ko.data.todos[1]);
  expect(en.week.mon.fixed.map(b => b.label)).toEqual(expect.arrayContaining(['Dinner', 'Sleep', 'School']));
});

test('두 번 바꿔도(한국어 → 영어 → 힌디어) 뜻이 흐려지지 않고, 다른 언어에서 시작한 사람도 따라간다', () => {
  const hi = move('hi', move('en', firstRun('ko', 'middle')));
  expect(hi.data.subjects[0].name).toBe('कोरियाई'); expect(hi.data.subjects[2].name).toBe('अंग्रेज़ी');
  const start = firstRun('en', 'high'); const de = move('de', start);
  // 영어판의 「English」는 어느 언어에서든 영어 과목이다. 「Foreign Language」는 무엇인지 몰라 그대로 둔다
  expect(de.data.subjects.map(s => s.name)).toEqual(['Englisch', 'Mathe', 'Foreign Language', 'NaWi', 'Sozialkunde', 'Geschichte']);
  expect(bare(move('en', de))).toEqual(bare(start));
});

test('손으로 지은 이름은 그대로다 — 처음부터 지은 것, 바뀐 뒤에 고친 것, 이미 있는 이름', () => {
  const { followNames } = own('en');
  const mine = { settings: {}, subjects: [{ id: 'a', name: '수학 심화' }, { id: 'b', name: 'Math' }, { id: 'c', name: '수학' }], favs: [{ id: 'f', label: '우리 반 루틴' }] };
  const got = followNames(mine);
  const names = d => d.subjects.map(x => x.name);
  expect(names(got)).toEqual(names(mine)); expect(names(own('ko').followNames(got))).toEqual(names(mine)); expect(got.favs).toBe(mine.favs); // 「Math」가 이미 있어 「수학」을 겹치게 바꾸지 않는다
  const moved = followNames({ settings: {}, subjects: [{ id: 'a', name: '국어' }] });
  const renamed = { ...moved, subjects: [{ ...moved.subjects[0], name: 'Korean poems' }] };
  expect(own('ko').followNames(renamed).subjects[0].name).toBe('Korean poems');
});

test('한국어로만 쓰는 사람의 자료는 같은 객체 그대로 돌아온다', () => {
  const { followNames, followWeek } = own('ko'); const { data, week } = firstRun('ko', 'high'); const got = followNames(data);
  for (const k of Object.keys(data)) expect([k, got[k] === data[k]]).toEqual([k, true]);
  expect(followWeek(week, undefined)).toBe(week);
  expect(followNames({ settings: null, subjects: null, ddays: null, todos: null, reviewNotes: undefined, favs: null, countupFavs: null }).settings).toBeNull();
});

test('프리셋에 새 이름을 더하면 규칙의 목록에도 있어야 한다', () => {
  const p = loadInLanguage('ko', 'src/constants/presets.js'); const { KINDS } = own('ko');
  const subjects = [...p.SUBJECT_PRESETS, ...Object.values(p.SCHOOL_DEFAULT_SUBJECTS).flat(), ...loadInLanguage('en', 'src/constants/presets.js').SCHOOL_DEFAULT_SUBJECTS.exam_prep.map((_, i) => ({ name: ['이론', '문제풀이', '모의고사'][i] }))].map(s => s.name);
  const blocks = [...Object.values(p.DEFAULT_SCHEDULES).flatMap(d => [d.weekday, d.weekend]).flatMap(d => [...(d?.fixed || []), ...(d?.plans || [])]).map(b => b.label), ...p.FIXED_TYPES.filter(t => t.type !== 'custom').map(t => t.label)];
  expect(subjects.filter(x => !KINDS.subject.includes(x))).toEqual([]);
  expect(blocks.filter(x => !KINDS.block.includes(x))).toEqual([]);
  expect(LEVELS.flatMap(l => loadInLanguage('ko', 'src/screens/focus/helpers.js').getSchoolDefaultFavs(l)).map(f => f.label).filter(x => !KINDS.timer.includes(x))).toEqual([]);
});

test('지난 기록은 고쳐 쓰지 않고 읽어 준다 — 과목이 안 이어진 「국어」 기록도 바뀐 과목에 붙는다', () => {
  const h = loadInLanguage('en', 'src/screens/stats/helpers.js');
  expect(h.stripLeadingEmoji('📘 국어')).toBe('Korean'); expect(h.stripLeadingEmoji('수능 특강')).toBe('수능 특강');
  expect(h.getSessionSubject({ label: '국어' }, [{ id: 's0', name: 'Korean', color: '#1' }])).toEqual({ id: 's0', name: 'Korean', color: '#1' });
  const k = loadInLanguage('ko', 'src/screens/stats/helpers.js');
  expect(k.stripLeadingEmoji('📘 국어')).toBe('국어');
});

test('할 일 칸의 처음 이름은 언어와 상관없는 표시로 저장된다', () => {
  const { TODAY_LIST, WEEK_LIST } = own('en'); expect([TODAY_LIST, WEEK_LIST]).toEqual(['오늘', '이번주']);
  const src = require('fs').readFileSync('src/hooks/useAppState.js', 'utf8'), todo = require('fs').readFileSync('src/screens/focus/TodoSection.js', 'utf8');
  expect(src).toMatch(/todoLists: \[\{ id: 'week', name: WEEK_LIST \}\],\s+todoLabelToday: TODAY_LIST,/);
  expect(src.match(/= followNames\(\{/g)).toHaveLength(2); expect(src.match(/followWeek\(ws,/g)).toHaveLength(2); // 처음 읽을 때와 백업을 되돌릴 때
  expect(todo.match(/updateSettings\(\{ todoLists: [^;]*;/g).filter(x => /\btodoLists\.(map|filter)|\.\.\.todoLists/.test(x))).toEqual([]); // 번역된 이름을 저장하지 않는다
});

// ── 2026-12-27 오후 독립 검토에서 나온 것 — 언어를 바꾼 사람의 이름과 기록 ──
test('손으로 적은 이름이 다녀온 언어의 앱 이름과 같아도(한국어 화면의 「Math」) 돌아오면 그대로다', () => {
  const english = { 국어: 'Korean', 수학: 'Math', 학교: 'School' };
  for (const path of [['en'], ['en', 'ja'], ['ja', 'en'], ['de', 'en', 'hi'], ['en', 'en']]) {
    const mine = {
      data: { settings: {}, subjects: ['국어', english.수학, '영어'].map((name, i) => ({ id: 's' + i, name })), todos: [{ id: 't', subjectId: 's1', subjectLabel: 'Math' }], countupFavs: [{ id: 'c', label: 'Math' }], favs: [], ddays: [], reviewNotes: [] },
      week: Object.fromEntries(DAYS.map(d => [d, { fixed: [{ id: 'f' + d, label: english.학교 }, { id: 'g' + d, label: '취침' }], plans: [{ id: 'p' + d, label: 'Math', subjectId: 's1' }] }])),
    };
    const back = move('ko', path.reduce((x, l) => move(l, x), mine));
    const names = x => JSON.parse(JSON.stringify(x, (k, v) => (k === 'nameLang' || k === 'own' ? undefined : v)));
    expect([path, names(back)]).toEqual([path, names(mine)]);
  }
  // 거꾸로도 — 영어로 쓰면서 손으로 적은 「수학」
  const en = { settings: { nameLang: 'en' }, subjects: [{ id: 'a', name: '수학' }] };
  expect(own('en').followNames(own('ko').followNames(en)).subjects).toEqual(en.subjects);
});

test('번호 없이 이름만 든 기록이 언어를 바꿔도 과목에 붙는다', () => {
  const subjectOf = (l, label, subjects) => loadInLanguage(l, 'src/screens/stats/helpers.js').getSessionSubject({ label }, subjects).id;
  // 영어로 시작해 잰 「Math」 — 한국어·독일어로 바꾼 뒤에도 그 과목이다
  const start = firstRun('en', 'middle');
  for (const l of OTHERS.filter(x => x !== 'en').concat('ko')) { const { subjects } = move(l, start).data; expect([l, ...start.data.subjects.map(s => subjectOf(l, s.name, subjects))]).toEqual([l, 's0', 's1', 's2', 's3', 's4']); }
  // 적힌 글자 그대로의 과목이 먼저다 — 손으로 만든 「Math」가 있어 「수학」이 안 바뀐 사람, 표에는 있고 앱이 짓지는 않는 과목(물리)
  expect(['수학', 'Math', '물리'].map(x => subjectOf('en', x, [{ id: 'm', name: 'Math' }, { id: 's', name: '수학' }, { id: 'p', name: '물리' }]))).toEqual(['s', 'm', 'p']);
  // 위젯도 같은 규칙
  const widget = require('fs').readFileSync('src/widgets/widgetData.js', 'utf8');
  expect(widget).toMatch(/subjIdByName\[label\] \|\| subjIdByName\[pastName\(label\)\] \|\| subjIdByFirst\[label\]/);
});

test('한국어가 아닌 화면에서 잰 기록에는 이름이 같은 과목의 번호를 적는다 — 한국어는 하던 그대로', () => {
  const src = require('fs').readFileSync('src/hooks/useAppState.js', 'utf8');
  const line = /const spec = (I\.ko \|\| given\.subjectId[^\n]*?);\r?\n/.exec(src)[1];
  const run = (l, given, subjects) => new Function('I', 'given', 'subjectNamed', 'subjectsRef', 'return ' + line)(own(l) && made[l].I, given, own(l).subjectNamed, { current: subjects }).subjectId;
  const list = [{ id: 'k', name: 'Korean' }, { id: 'm', name: 'Math' }];
  expect([run('en', { label: 'Math' }, list), run('en', { label: '수학' }, list), run('en', { label: 'Math', subjectId: 'x' }, list), run('en', { label: 'Free' }, list), run('en', { label: '' }, null)]).toEqual(['m', 'm', 'x', null, null]);
  const given = { label: '수학' }; expect(run('ko', given, [{ id: 'm', name: '수학' }])).toBeUndefined();
  expect(src).toMatch(/const newSess = buildSessionRecord\(spec, \{/);
});

test('「이번 주만」 고친 계획은 원래 이름도 따라간다 — 안 따라가면 고치기 전 공부를 놓친다', () => {
  const week = { mon: { fixed: [], plans: [{ id: 'q', label: '독서', fromPlan: { id: 'p', subjectId: null, label: '독서' } }] } };
  const en = own('en').followWeek(week, undefined), [plan] = en.mon.plans;
  expect(plan.fromPlan.label).toBe(plan.label); expect(HANGUL.test(plan.label)).toBe(false);
  expect(own('ko').followWeek(en, 'en')).toEqual(week);
  expect(own('ko').followWeek(week, undefined)).toBe(week);
});

test('영어 이름은 Math로 지었든 Maths로 지었든 알아본다. 지역의 표는 한 번만 만든다', () => {
  const at = (l, region) => load(l, { 'src/i18n/boot.js': { phoneRegion: () => { at.asked++; return region; } } }).load('src/i18n/ownNames.js');
  at.asked = 0;
  const subject = name => ({ settings: { nameLang: 'en' }, subjects: [{ id: 'm', name }] });
  expect(['Math', 'Maths'].flatMap(n => ['GB', 'US', ''].map(r => at('ko', r).followNames(subject(n)).subjects[0].name))).toEqual(Array(6).fill('수학'));
  const gb = at('en', 'GB'); at.asked = 0;
  expect(Array.from({ length: 300 }, () => gb.pastName('수학')).every(x => x === 'Maths')).toBe(true); expect(at.asked).toBe(1);
});

test('첫 안내를 마치기 전에 언어를 고르면 처음 타이머를 그 언어로 다시 깔고, 할 일 칸은 번역된 말로도 처음 이름을 알아본다', () => {
  const src = require('fs').readFileSync('src/hooks/useAppState.js', 'utf8');
  const line = /if \((s && !s\.onboardingDone[^\n]*)\) cuf = null;\r?\n\s+\(\{ settings: s,[^\n]*followNames/.exec(src)[1];
  const reset = (s, now) => !!new Function('s', 'namedIn', 'currentLanguage', 'return ' + line)(s, s?.nameLang, () => now);
  expect([reset({ onboardingDone: false, nameLang: 'en' }, 'ko'), reset({ onboardingDone: true, nameLang: 'en' }, 'ko'), reset({ onboardingDone: false }, 'ko'), reset({ onboardingDone: false }, 'en'), reset(null, 'en')]).toEqual([true, false, false, true, false]);
  const babel = require('@babel/core');
  const todo = babel.transformSync(require('fs').readFileSync('src/screens/focus/TodoSection.js', 'utf8'), { filename: require('path').resolve('src/screens/focus/TodoSection.js'), babelrc: false, configFile: false, parserOpts: { plugins: ['jsx'] }, plugins: [[require('../../../i18n/babel-plugin'), { root: process.cwd() }]] }).code;
  expect(todo).toMatch(/name === appNames\.today \? TODAY_LIST/); expect(todo).toMatch(/name === appNames\.week \? WEEK_LIST/);
  expect(/const appNames = \{[^}]*\}/.exec(todo)[0]).not.toMatch(/today: ["']오늘["']/); // 번역을 거친 말이어야 견줄 수 있다
});
