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
  expect(got.subjects).toBe(mine.subjects); expect(got.favs).toBe(mine.favs); // 「Math」가 이미 있어 「수학」을 겹치게 바꾸지 않는다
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
