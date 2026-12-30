// 앱이 지어 준 이름이 언어를 따라가는가 (i18n/ownNames.js) — 2026-12-27 사용자 폰: 영어로 바꿨는데 과목·예시 계획·할 일 칸이 한글로 남았다
const load = require('./loadInLanguage');
const { LANGUAGES } = require('../languages');

jest.setTimeout(20000); // 언어마다 앱을 여러 번 켠다. 가상 기기와 함께 돌리면 5초를 넘겨 실패로 나왔다 (2026-12-30)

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
  const reset = (s, now) => !!new Function('s', 'namedIn', 'toLang', 'return ' + line)(s, s?.nameLang, now);
  expect([reset({ onboardingDone: false, nameLang: 'en' }, 'ko'), reset({ onboardingDone: true, nameLang: 'en' }, 'ko'), reset({ onboardingDone: false }, 'ko'), reset({ onboardingDone: false }, 'en'), reset(null, 'en'), reset({ onboardingDone: false }, null)]).toEqual([true, false, false, true, false, false]); // 끝은 하나라도 못 읽은 날
  const babel = require('@babel/core');
  const todo = babel.transformSync(require('fs').readFileSync('src/screens/focus/TodoSection.js', 'utf8'), { filename: require('path').resolve('src/screens/focus/TodoSection.js'), babelrc: false, configFile: false, parserOpts: { plugins: ['jsx'] }, plugins: [[require('../../../i18n/babel-plugin'), { root: process.cwd() }]] }).code;
  expect(todo).toMatch(/name === appNames\.today \? TODAY_LIST/); expect(todo).toMatch(/name === appNames\.week \? WEEK_LIST/);
  expect(/const appNames = \{[^}]*\}/.exec(todo)[0]).not.toMatch(/today: ["']오늘["']/); // 번역을 거친 말이어야 견줄 수 있다
});

// ── 같은 날 저녁, 위 고침을 다시 확인하다 나온 것 ──
test('언어가 그대로면 손으로 적은 한글 이름을 건드리지 않는다 — 영어 화면의 「수학」「학원」이 켤 때마다 번역됐다', () => {
  for (const l of OTHERS) {
    const data = { settings: { nameLang: l }, subjects: [{ id: 'a', name: '수학' }], countupFavs: [{ id: 'c', label: '자유' }], favs: [{ id: 'f', label: '국어' }], ddays: [{ id: 'd', label: '수능 2027' }], todos: [], reviewNotes: [] };
    const week = { mon: { fixed: [{ id: 'x', label: '학원' }], plans: [{ id: 'p', label: '독서' }] } };
    const out = own(l).followNames(data);
    expect([l, out.subjects[0].name, out.countupFavs[0].label, out.favs[0].label, out.ddays[0].label]).toEqual([l, '수학', '자유', '국어', '수능 2027']);
    expect(own(l).followWeek(week, l)).toBe(week);
  }
});

test('손으로 고친 이름의 옛 표시는 뜻이 없다 — 다른 과목이 된 것에 옛 기록이 붙지 않고, 나중에 같은 글자를 적어도 되살아나지 않는다', () => {
  const renamed = name => ({ id: 'm', name, own: { l: 'ko', n: '수학', as: 'Math' } });
  const { subjectNamed } = own('en');
  expect(subjectNamed([renamed('Math')], '수학')?.id).toBe('m'); expect(subjectNamed([renamed('Physics')], '수학')).toBeNull();
  expect(own('ja').subjectNamed([renamed('Physics')], '수학')).toBeNull();
  expect(require('fs').readFileSync('src/widgets/widgetData.js', 'utf8')).toMatch(/if \(sub\.own\?\.n && sub\.own\.as === sub\.name && !subjIdByFirst\[sub\.own\.n\]\)/);
  // 영어에서 Algebra로 고치고 한국어로 돌아와 「Math」라고 손으로 적으면 그대로 「Math」다
  const home = own('ko').followNames({ settings: { nameLang: 'en' }, subjects: [renamed('Algebra')] });
  expect(home.subjects).toEqual([{ id: 'm', name: 'Algebra' }]);
  expect(own('ko').followNames({ ...home, subjects: [{ ...home.subjects[0], name: 'Math' }] }).subjects[0].name).toBe('Math');
});

test('겹쳐서 못 바꾼 이름은 겹치던 것을 지우면 따라오고, 한국어로 돌아오면 처음 그대로다', () => {
  const start = { settings: {}, subjects: [{ id: 'k', name: '수학' }, { id: 'm', name: 'Math' }] };
  const en = own('en').followNames(start); expect(en.subjects.map(s => s.name)).toEqual(['수학', 'Math']);
  expect(own('en').followNames(en).subjects).toBe(en.subjects); // 다시 켜도 더 바뀌지 않는다
  expect(own('en').followNames({ ...en, subjects: en.subjects.slice(0, 1) }).subjects[0].name).toBe('Math');
  expect(own('ko').followNames(en).subjects).toEqual(start.subjects);
  // 한국어로 돌아와 Math를 지우고 다시 영어로
  const back = own('ko').followNames(en); expect(own('en').followNames({ ...back, subjects: back.subjects.slice(0, 1) }).subjects[0].name).toBe('Math');
});

test('타이머 이름이 「constructor」여도 글자로 남는다', () => {
  for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) expect(own('en').followNames({ settings: {}, countupFavs: [{ id: 'c', label: name }], favs: [{ id: 'f', label: name }] })).toMatchObject({ countupFavs: [{ label: name }], favs: [{ label: name }] });
});

// 저장소와 함께 앱을 한 번 켠다(또는 백업을 되돌린 뒤 다시 읽는다) — useAppState의 그 부분을 그대로 돌리고, 화면에 담긴 것을 자동 저장처럼 다시 쓴다. broken: 이번에 못 읽는 것
const APP = require('fs').readFileSync('src/hooks/useAppState.js', 'utf8').replace(/\r/g, '');
const cut = (text, from, to) => { const at = text.indexOf(from); expect(at).toBeGreaterThan(-1); return text.slice(at + from.length, text.indexOf(to, at)); };
const STARTS = { 켜기: cut(APP, '  // 초기 로드\n  useEffect(', '\n  }, []);') + '\n  }', 복원: cut(APP, 'const reloadAllData = useCallback(', '\n  }, [soundPlayer]);') + '\n  }' };
const STORES = { weeklySchedule: 'WeeklySchedule', subjects: 'Subjects', countupFavs: 'CountupFavs', favs: 'Favs', ddays: 'DDays', todos: 'Todos', reviewNotes: 'ReviewNotes', settings: 'Settings' };
const toDisk = ({ data, week }) => Object.fromEntries(Object.entries({ ...data, weeklySchedule: week }).map(([k, v]) => ['@yeolgong/' + k, JSON.stringify(v)]));
const onDisk = (disk) => { const { weeklySchedule: week, ...data } = Object.fromEntries(Object.keys(STORES).map(k => [k, JSON.parse(disk['@yeolgong/' + k])])); return { data, week }; };
const openApp = async (l, disk, broken = [], how = '켜기') => {
  const db = { getItem: async k => { if (broken.some(b => k === '@yeolgong/' + b)) throw new Error('busy'); return disk[k] ?? null; }, setItem: async (k, v) => { disk[k] = v; } };
  const S = load('ko', { '@react-native-async-storage/async-storage': { __esModule: true, default: db } }).load('src/utils/storage.js'), { tidySavedSchedule } = require('../../screens/planner/helpers');
  const shown = { Settings: l === 'ko' ? {} : { nameLang: l }, Subjects: [], DDays: [], Todos: [], ReviewNotes: [], Favs: [], CountupFavs: [], WeeklySchedule: null };
  const scope = {
    ...S, ...own(l), currentLanguage: () => l, tidySavedSchedule, DEFAULT_SETTINGS: shown.Settings,
    lounge: { hydrate: async () => {}, reset() {} }, withTodoStore: async () => {}, soundPlayer: { pause() {} }, Notifications: {}, staleNotifCleanupDone: true, screenRef: {}, sessionsRef: {}, sessionDedupeRef: { current: new Map() },
    migrateSoundSettings: x => x, sweepOrphanExamTodos: todos => ({ todos }), applyDailyTodoReset: todos => ({ todos }), mergeTodoMissed: x => x,
  };
  const run = new Function('scope', `with (scope) { return (${STARTS[how]}); }`)(new Proxy(scope, {
    has: (_, k) => typeof k === 'string' && !(k in globalThis),
    get: (o, k) => (k === Symbol.unscopables ? undefined : k in o ? o[k] : (v) => { const name = String(k).replace(/^set/, ''); if (name in shown) shown[name] = typeof v === 'function' ? v(shown[name]) : v; }),
  }));
  await run(); for (let n = 0; n < 20; n++) await new Promise(r => setImmediate(r));
  for (const name of Object.values(STORES)) if (shown[name]) await S['save' + name](shown[name]); // 못 읽은 것에는 저장되지 않는다
  return onDisk(disk);
};
// 첫 안내를 마치고 그 언어로 쓰던 사람 — 처음 켤 때 덧붙는 칸까지 채워 둔다
const settled = (l) => { const x = firstRun(l, 'middle'); x.data.settings.onboardingDone = true; return openApp(l, toDisk(x)); };

test('이름이 든 것을 하나라도 못 읽은 날은 아무 이름도 바꾸지 않고, 다음에 켤 때 모두 바꾼다 — 주간 계획만 못 읽었더니 계획이 내내 앞 언어로 남았다', async () => {
  const ko = await settled('ko'), clean = await openApp('en', toDisk(ko));
  expect(labels(clean).filter(x => HANGUL.test(x))).toEqual([]); expect(clean.data.settings.nameLang).toBe('en');
  for (const how of ['켜기', '복원']) for (const store of Object.keys(STORES)) {
    const disk = toDisk(ko), first = await openApp('en', disk, [store], how);
    expect([how, store, labels(first)]).toEqual([how, store, labels(ko)]);
    if (store !== 'settings') expect([how, store, first.data.settings.nameLang]).toEqual([how, store, 'ko']); // 안 적으면 기본 설정의 지금 언어가 들어간다
    expect([how, store, bare(await openApp('en', disk))]).toEqual([how, store, bare(clean)]); // 두 번 바뀐 것도, 빠진 것도 없다
    expect(JSON.parse(disk['@yeolgong/settings']).nameLang).toBe('en');
  }
  // 이름과 상관없는 것을 못 읽은 날은 그대로 바꾼다
  expect(labels(await openApp('en', toDisk(ko), ['todoLog']))).toEqual(labels(clean));
});

test('돌아오는 날이나 언어가 그대로인 날에 못 읽은 것이 있어도, 앱이 지은 이름이 손으로 지은 이름으로 굳지 않는다', async () => {
  const ko = await settled('ko'), start = await settled('en');
  const disk = toDisk(ko), english = await openApp('en', disk);
  await openApp('ko', disk, ['weeklySchedule']);
  expect(bare(await openApp('ko', disk))).toEqual(bare(ko));
  expect(bare(await openApp('en', disk))).toEqual(bare(english));
  // 영어로 시작해 쓰던 사람이 설정만 못 읽은 날 — 이름이 어느 언어로 적힌 것인지 모르므로 손대지 않는다
  const mine = toDisk(start), same = await openApp('en', mine, ['settings']); expect(bare(same)).toEqual(bare(start));
  expect(labels(await openApp('ko', mine)).filter(x => /^(Math|English|Science|Dinner|Sleep|School)$/.test(x))).toEqual([]);
  // 설정이 아예 없어진 날도 — 한국어로 적힌 것으로 치면 영어 이름들이 손으로 지은 것으로 굳는다. 처음 타이머는 첫 안내 전이라 새로 깔리므로 뺀다
  const lasting = ({ data, week }) => labels({ data: { ...data, countupFavs: [] }, week }), korean = lasting(await openApp('ko', toDisk(start)));
  for (const how of ['켜기', '복원']) {
    const lost = toDisk(start); delete lost['@yeolgong/settings'];
    expect([how, labels(await openApp('en', lost, [], how))]).toEqual([how, labels(start)]);
    expect([how, lasting(await openApp('ko', lost))]).toEqual([how, korean]);
  }
  // 겹쳐서 미뤄 둔 이름도 — 과목을 못 읽은 날 「수학」 타이머가 「Math」가 되면, 다음부터 손으로 만든 「Math」에 공부가 적힌다
  const clash = await settled('ko'); clash.data.subjects = [{ id: 'b', name: 'Math' }]; clash.data.countupFavs = [{ id: 'c', label: '수학' }];
  const kept = toDisk(clash), timer = async broken => (await openApp('en', kept, broken)).data.countupFavs[0].label;
  expect([await timer(), await timer(['subjects']), await timer()]).toEqual(['수학', '수학', '수학']);
});

test('한국어로만 쓰면 켤 때 저장소를 한 번씩만 읽고, 이름을 보느라 쓰는 것이 없다', async () => {
  const disk = toDisk(await settled('ko')), before = JSON.stringify(disk);
  for (const [how, broken] of [['켜기', []], ['복원', []], ['켜기', ['subjects']]]) {
    const did = [], watched = new Proxy(disk, { get: (o, k) => { did.push('읽기 ' + String(k)); return o[k]; }, set: (o, k, v) => { did.push('쓰기 ' + k); o[k] = v; return true; } });
    await openApp('ko', watched, broken, how);
    const reads = did.slice(0, did.findIndex(x => x.startsWith('쓰기'))); // 처음 쓰기부터는 자동 저장을 흉내 낸 것이다
    expect([how, reads.filter(x => x.endsWith('weeklySchedule'))]).toEqual([how, ['읽기 @yeolgong/weeklySchedule']]);
    expect([how, reads.filter((x, i) => reads.indexOf(x) !== i)]).toEqual([how, []]);
    expect([how, JSON.stringify(disk)]).toEqual([how, before]);
  }
});

test('한국어로만 쓰면 설정을 못 읽은 날에도 「이번 주만」은 지난주 것까지만 남는다 — 두 주를 남기는 것은 말을 바꿔 본 사람의 것뿐이다', async () => {
  const { getWeekStartStr } = require('../../utils/format'), plan = n => ({ id: 'w' + n, label: '모의고사', targetMin: 60, onlyWeek: getWeekStartStr(n) });
  const ko = await settled('ko'); ko.week = { ...ko.week, wed: { fixed: [], plans: [plan(-2), plan(-1), plan(0)] } };
  for (const how of ['켜기', '복원']) for (const broken of [[], ['settings']]) {
    const { week } = await openApp('ko', toDisk(ko), broken, how);
    expect([how, broken, week.wed.plans.map(p => p.id)]).toEqual([how, broken, ['w-1', 'w0']]);
  }
});

test('날짜 고르는 칩의 괄호는 그 말의 것이다. 중국어의 이름 칸은 전각 괄호 앞을 띄우지 않는다', () => {
  const chip = l => loadInLanguage(l, 'src/utils/todoUtils.js').dateChipLabel('2026-12-31', '2026-12-27');
  expect(['ko', 'zh-Hant', 'zh-Hans', 'ja', 'en'].map(chip)).toEqual(['12/31(목)', '12/31（四）', '12/31（四）', '12/31(木)', 'Dec 31 (Thu)']);
  for (const l of ['zh-Hans', 'zh-Hant']) { own(l); expect(made[l].I.t('닉네임 {0}', made[l].I.of(3, 12))).toMatch(/^\S+（3\/12）$/); }
});

// ── 2026-12-29 외부 검토 — 손으로 지은 이름을 가려내는 법, 타이머와 과목 ──
test('다른 언어 화면에서 손으로 지은 한국어 이름은 언어를 바꿔도 그대로다 — 바로 전까지 쓰던 언어의 앱 이름만 옮긴다', () => {
  const mine = {
    data: { settings: { nameLang: 'en' }, subjects: [{ id: 'a', name: '수학' }, { id: 'b', name: 'Science' }], favs: [{ id: 'f', label: '시작' }, { id: 'g', label: '평일 기본', seqItems: [{ label: '국어' }] }], countupFavs: [{ id: 'c', label: '자유' }], ddays: [{ id: 'd', label: '수능 2027' }], todos: [], reviewNotes: [] },
    week: { mon: { fixed: [{ id: 'x', label: '학원' }], plans: [{ id: 'p', label: '독서' }, { id: 'q', label: 'Dinner' }] } },
  };
  const names = ({ data, week }) => [...data.subjects.map(s => s.name), ...data.favs.flatMap(f => [f.label, ...(f.seqItems || []).map(i => i.label)]), data.countupFavs[0].label, data.ddays[0].label, ...week.mon.fixed.map(b => b.label), ...week.mon.plans.map(b => b.label)];
  const [math, , ...rest] = names(mine);
  for (const l of OTHERS.filter(x => x !== 'en')) {
    const there = move(l, mine), got = names(there);
    expect([l, got[0], ...got.slice(2, -1)]).toEqual([l, math, ...rest.slice(0, -1)]);
    expect([l, got[1], got[got.length - 1]]).not.toEqual([l, 'Science', 'Dinner']); // 앱이 영어로 지은 것은 따라간다
    expect([l, bare(move('en', there))]).toEqual([l, bare(mine)]);
  }
  expect(names(move('ko', mine)).slice(0, 2)).toEqual(['수학', '과학']);
  // 언어 표시가 없는 자료(옛 백업)는 한국어로 지은 것이다
  expect(HANGUL.test(own('en').followNames({ settings: {}, subjects: [{ id: 'a', name: '수학' }] }).subjects[0].name)).toBe(false);
});

test('단추 글자와 같은 이름(「시작」)은 앱이 지은 이름이 아니고, 별표로 담기는 앱의 이름은 모두 알아본다', () => {
  const read = f => require('fs').readFileSync(f, 'utf8').replace(/\r/g, ''), said = text => [...text.matchAll(/\b(?:name|label): '([^']+)'/g)].map(m => m[1]);
  const subjects = read('src/screens/SubjectsScreen.js');
  const made = [
    ...said(cut(subjects, 'const ROUTINES = {', '\n};')), ...said(cut(subjects, 'const STUDY_METHODS = {', '\n};')), ...said(read('src/screens/focus/FavoritesCard.js')),
    ...[...cut(read('src/screens/FocusScreen.js'), 'const SEQ_LABELS = [', ']').matchAll(/'([^']+)'/g)].map(m => m[1]), '타임어택', '연속모드', '쉬는시간', '다같이 집중', '60분', '120분',
  ];
  const { knows } = own('ko'); expect(new Set(made).size).toBeGreaterThan(70);
  expect([...new Set(made)].filter(n => knows(n, 'timer', 'ko') !== n)).toEqual([]);
  expect(['시작', '저장', '완료', '취소', '삭제', '확인', '설정', '닫기', '추가'].filter(n => knows(n, 'timer', 'ko'))).toEqual([]);
  const favs = [{ id: 'a', label: '시작' }, { id: 'b', label: '평일 기본', seqItems: [{ label: '숙제' }, { label: '완료' }] }];
  const [plain, starred] = own('en').followNames({ settings: {}, favs }).favs;
  expect([plain, starred.seqItems[1]]).toEqual([favs[0], favs[1].seqItems[1]]);
  expect([starred.label, starred.seqItems[0].label].filter(n => HANGUL.test(n))).toEqual([]);
});

// 즐겨찾기로 잰 공부가 어느 과목에 적히는가 — 시작할 때 넘기는 칸(FavoritesCard)과 기록할 때의 줄(useAppState)을 그대로
const SPEC = /const spec = (I\.ko \|\| given\.subjectId[^\n]*?);\n/.exec(APP)[1];
const studied = (l, fav, subjects) => {
  const { subjectNamed } = own(l), given = { label: fav.label, subjectId: fav.subjectId || null };
  const spec = new Function('I', 'given', 'subjectNamed', 'subjectsRef', 'return ' + SPEC)(made[l].I, given, subjectNamed, { current: subjects });
  return loadInLanguage(l, 'src/screens/stats/helpers.js').getSessionSubject(spec, subjects).id;
};

test('처음 타이머로 잰 공부는 언어를 바꿔도 재던 과목에 적힌다 — 「수학」을 「Math」로 바꾸면 손으로 만든 「Math」 과목에 적혔다', () => {
  for (const l of OTHERS) {
    const word = k => own(l).followNames({ settings: {}, subjects: [{ id: 'x', name: k }] }).subjects[0].name;
    const start = {
      data: {
        settings: {}, subjects: [{ id: 'a', name: '수학' }, { id: 'b', name: word('수학') }, { id: 'k', name: '국어' }], ddays: [], todos: [], reviewNotes: [],
        countupFavs: [{ id: 'cf_math', label: '수학' }, { id: 'cf_kor', label: '국어' }, { id: 'cf_free', label: '자유' }], favs: [{ id: 'f', label: '국어', subjectId: null }, { id: 'g', label: '빠르게 끝내기', seqItems: [{ label: '수학' }, { label: '국어' }] }],
      },
      week: {},
    };
    const there = move(l, start), { subjects, countupFavs, favs } = there.data;
    expect([l, ...[...countupFavs.slice(0, 2), favs[0], ...favs[1].seqItems].map(f => studied(l, f, subjects))]).toEqual([l, 'a', 'k', 'k', 'a', 'k']);
    expect([l, countupFavs[0].label, countupFavs[1].label, HANGUL.test(countupFavs[2].label)]).toEqual([l, subjects[0].name, word('국어'), false]); // 타이머는 재던 과목과 같은 이름으로 보인다
    expect([l, bare(move('ko', there))]).toEqual([l, JSON.parse(JSON.stringify(start).replace(',"subjectId":null', ''))]);
    // 한글로 남은 과목의 이름을 그 자리에서 고쳐도, 다른 언어로 또 바꿔도, 돌아와도 그 과목이다
    const renamed = { ...there, data: { ...there.data, subjects: subjects.map(s => (s.id === 'a' ? { ...s, name: 'Algebra' } : s)) } };
    for (const to of [l, l === 'de' ? 'ja' : 'de', 'ko']) { const { data } = move(to, renamed); expect([l, to, ...data.countupFavs.slice(0, 2).map(f => studied(to, f, data.subjects))]).toEqual([l, to, 'a', 'k']); }
  }
});

test('이을 과목이 없는데 새 이름이 다른 과목의 이름이면 타이머 이름을 바꾸지 않는다. 이미 번호가 있으면 그 번호다', () => {
  const { followNames } = own('en');
  const alone = followNames({ settings: {}, subjects: [{ id: 'b', name: 'Math' }], countupFavs: [{ id: 'c', label: '수학' }], favs: [{ id: 'f', label: '수학', subjectId: 'z' }] });
  expect([alone.countupFavs[0].label, alone.countupFavs[0].subjectId, alone.favs[0].label, alone.favs[0].subjectId]).toEqual(['수학', undefined, '수학', 'z']);
  const numbered = followNames({ settings: {}, subjects: [{ id: 'z', name: '수학 심화' }, { id: 'a', name: '수학' }], countupFavs: [{ id: 'c', label: '수학', subjectId: 'z' }] });
  expect(numbered.countupFavs[0]).toMatchObject({ label: '수학', subjectId: 'z' }); // 「Math」는 이제 다른 과목(a)의 이름이다
  // 겹치던 과목을 지우면 다음에 켤 때 따라온다
  const both = followNames({ settings: {}, subjects: [{ id: 'a', name: '수학' }, { id: 'b', name: 'Math' }], countupFavs: [{ id: 'c', label: '수학' }] });
  expect(both.countupFavs[0]).toMatchObject({ label: '수학', subjectId: 'a' });
  expect(followNames({ ...both, subjects: both.subjects.slice(0, 1) }).countupFavs[0]).toMatchObject({ label: 'Math', subjectId: 'a' });
});

// ── 2026-12-29 가상 태블릿 — 한국어 첫 안내의 「기말고사」 단추로 넣은 디데이가 독일어 화면에 그대로 남았다 ──
test('단추로 고른 디데이 이름도 언어를 따라간다 — 여러 언어를 거쳐 돌아오면 처음 그대로고, 손으로 지은 이름은 어디서나 그대로다', () => {
  const buttons = [...new Set(['App.js', 'src/screens/PlannerScreen.js'].flatMap(f => [...require('fs').readFileSync(f, 'utf8').matchAll(/\{ label: '([^']+)', date: null \}/g)].map(m => m[1])))];
  expect(buttons).toEqual(expect.arrayContaining(['중간고사', '기말고사', '원서접수', '면접']));
  const ddays = (...names) => ({ settings: {}, ddays: names.map((label, i) => ({ id: 'd' + i, label, date: '2027-07-01' })) });
  const go = (d, ...path) => path.reduce((x, l) => own(l).followNames(x), d), names = d => d.ddays.map(x => x.label);
  const picked = ddays(...buttons), mine = ddays('기말고사 대비', '학교 축제', 'Finals', 'Klausur');
  for (const l of OTHERS) {
    expect([l, names(go(picked, l)).filter(n => HANGUL.test(n))]).toEqual([l, []]);
    for (const path of [[l], ['en', l], [l, 'ja', 'de']]) {
      expect([path, go(picked, ...path, 'ko').ddays]).toEqual([path, picked.ddays]);
      expect([path, names(go(mine, ...path)), go(mine, ...path, 'ko').ddays]).toEqual([path, names(mine), mine.ddays]);
    }
  }
  // 다른 말의 단추로 넣은 이름도 같다(번역표의 말이 그 말의 단추 글자와 같아야 알아본다). 그 나라 시험의 이름은 옮기지 않는다
  const from = (l, ...labels) => ({ ...ddays(...labels), settings: { nameLang: l } }), en = from('en', 'Finals', 'SAT');
  expect([['de'], ['de', 'ko'], ['de', 'ko', 'en']].map(path => names(go(en, ...path)))).toEqual([['Klausur', 'SAT'], ['기말고사', 'SAT'], ['Finals', 'SAT']]);
  for (const [l, mid, final] of [['vi', 'Giữa kỳ', 'Cuối kỳ'], ['th', 'กลางภาค', 'ปลายภาค'], ['es', 'Parcial', 'Final'], ['pt', 'Teste', 'Prova final']]) expect([l, names(go(from(l, mid, final), 'en'))]).toEqual([l, ['Midterms', 'Finals']]);
});

// ── 내보낸 뒤에 번역을 고칠 때 ──
const FROZEN = require('./ownNamesFrozen.json'); // scripts/own-names.js가 적는다

test('한 번 적어 둔 이름은 번역을 고친 뒤에도 앱이 지은 이름으로 알아본다 — 못 알아보면 그 말로 지은 과목이 언어를 따라가지 않는다', () => {
  const lost = [], fresh = [];
  expect(Object.keys(FROZEN.names).sort()).toEqual([...OTHERS].sort());
  for (const l of OTHERS) {
    const o = own(l);
    for (const [kind, keys] of Object.entries(FROZEN.names[l])) for (const [key, names] of Object.entries(keys)) for (const n of names) if (o.knows(n, kind, l) !== key) lost.push(`${l} ${kind} 「${key}」 ${n}`);
    for (const [kind, key, n] of o.madeIn(l)) if (!FROZEN.names[l][kind]?.[key]?.includes(n)) fresh.push(`${l} ${kind} 「${key}」 ${n}`);
  }
  // 고친 번역이 있으면: 내보내기 전(released가 null)에는 node scripts/own-names.js --write, 내보낸 뒤에는 ownNames.js의 PAST에 옛 말을 적고 --write
  expect({ lost, fresh }).toEqual({ lost: [], fresh: [] });
});

test('옛 번역(PAST)으로 지은 과목도 언어를 따라가고, 돌아오면 그때의 말 그대로다. 새로 짓는 이름은 지금 번역이다', () => {
  const en = own('en'), de = own('de'); en.PAST.en = { 수학: ['Arithmetic'] }; de.PAST.en = { 수학: ['Arithmetic'] };
  try {
    const old = { settings: { nameLang: 'en' }, subjects: [{ id: 'a', name: 'Arithmetic' }, { id: 'b', name: 'Arithmetic II' }] };
    const there = de.followNames(old); expect(there.subjects.map(x => x.name)).toEqual(['Mathe', 'Arithmetic II']);
    expect(en.followNames(there).subjects.map(x => x.name)).toEqual(['Arithmetic', 'Arithmetic II']);
    expect(en.followNames({ settings: {}, subjects: [{ id: 'a', name: '수학' }] }).subjects[0].name).toMatch(/^Maths?$/);
  } finally { delete en.PAST.en; delete de.PAST.en; }
});
