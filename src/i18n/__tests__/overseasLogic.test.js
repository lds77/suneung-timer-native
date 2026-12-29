// 한국어가 아닌 화면에서만 드러나는 셈과 흐름 (2026-12-26, 해외 화면 논리 검토)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const loadInLanguage = require('./loadInLanguage');

const ROOT = path.resolve(__dirname, '../../..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const LANGS = ['ko', 'en', 'de', 'ja', 'th', 'ru'];
const LOCALES = fs.readdirSync(path.join(ROOT, 'src/i18n/locales')).map((f) => f.replace('.json', ''));
const table = (l) => JSON.parse(read(`src/i18n/locales/${l}.json`));

describe('취침은 끝나도 알리지 않는다 — 어느 언어에서나', () => {
  const week = '2026-12-27';
  const now = new Date(2026, 11, 28, 6).getTime();
  const plan = (sleep) => {
    const ws = { enabled: true };
    ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].forEach((d) => { ws[d] = { fixed: [sleep], plans: [{ id: 'p1', label: 'Math', targetMin: 60 }] }; });
    return ws;
  };
  test.each(LANGS)('%s — 기본 시간표의 이름으로 새로 넣은 취침', (lang) => {
    const { load, I } = loadInLanguage(lang, { 'react-native': { Platform: { OS: 'android' } } });
    const name = lang === 'ko' ? '취침' : I.t('취침');
    if (lang !== 'ko') expect(name).not.toBe('취침'); // 번역을 거친 이름으로 보는 것이 맞는지
    const block = { id: 'b', blockType: 'fixed', label: name, start: '23:30', end: '09:00', onlyWeek: week };
    expect(load('src/utils/plannerNotif.js').buildPlannerNotifSpecs({ weeklySchedule: plan(block), sessions: [], now })).toEqual([]);
  });
  test('언어를 바꾼 뒤 — 옛 언어의 이름이라도 종류가 남아 있으면 안 울린다', () => {
    const { load } = loadInLanguage('de', { 'react-native': { Platform: { OS: 'android' } } });
    const block = { id: 'b', blockType: 'fixed', type: 'sleep', label: 'Sleep', start: '23:30', end: '09:00', onlyWeek: week };
    expect(load('src/utils/plannerNotif.js').buildPlannerNotifSpecs({ weeklySchedule: plan(block), sessions: [], now })).toEqual([]);
  });
  test('「이번 주만」 고친 칸은 원래 칸의 종류를 물려받는다', () => {
    const src = read('src/screens/PlannerScreen.js');
    const from = src.indexOf('const handleSaveThisWeek = useCallback(') + 'const handleSaveThisWeek = useCallback('.length;
    const body = src.slice(from, src.indexOf('}, [updateDayData]);', from) + 1);
    let day = { fixed: [{ id: 'f1', type: 'sleep', label: 'Sleep', start: '23:00', end: '07:00' }, { id: 'f2', type: 'meal', label: 'Lunch', start: '12:00', end: '13:00' }], plans: [{ id: 'p1', label: 'Math', targetMin: 60 }] };
    const save = new Function('updateDayData', 'parseTimeToMin', 'generateId', 'setModal', 'skipWeeksOf', `return ${body}`)((_, f) => { day = f(day); }, (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; }, () => 'new', () => {}, require('../../screens/planner/helpers').skipWeeksOf);
    save('mon', 'f1', { id: 'f1', blockType: 'fixed', label: 'Sleep', start: '23:30', end: '09:00' }, week);
    expect(day.fixed[2]).toMatchObject({ id: 'new', type: 'sleep', onlyWeek: week, start: '23:30' });
    expect(day.fixed[0].skipWeeks).toEqual([week]);
    save('mon', 'p1', { id: 'p1', blockType: 'plan', label: 'Math', targetMin: 30 }, week);
    expect(day.plans[1]).toMatchObject({ id: 'new', onlyWeek: week, targetMin: 30 });
    expect('type' in day.plans[1]).toBe(false);
  });
});

test('주간 목표 — 소수점이 쉼표인 숫자판으로 적어도 같은 시간이다', () => {
  const { parseHours } = require('../../utils/format');
  expect(['1,5', '1.5', '0,5', '10', '7'].map(parseHours)).toEqual([1.5, 1.5, 0.5, 10, 7]);
  expect([parseHours(''), parseHours(null), parseHours('-')].every(Number.isNaN)).toBe(true);
  expect(read('src/screens/SubjectsScreen.js')).toMatch(/const h = parseHours\(goalInput\);/);
});

describe('스터디룸을 켜 둔 채 다른 언어로 바꾼 사람', () => {
  const room = (lang) => {
    const log = [];
    const snap = v => ({ exists: () => v != null, val: () => v ?? null });
    const server = { 'users/U1/roomId': 'ABCDEF', 'rooms/ABCDEF': { name: '친구 방', members: { U2: { nickname: '친구' } } }, 'users/U1': { nickname: 'me', character: 'toru', roomId: 'ABCDEF' } };
    const { load } = loadInLanguage(lang, {
      'expo-constants': { __esModule: true, default: { expoConfig: { extra: { firebase: { databaseURL: 'https://x' } } } } },
      '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } },
      'src/utils/durableAuthStorage.js': { durableAuthStorage: {} },
      'firebase/app': { initializeApp: () => { log.push('연결'); return {}; }, getApps: () => [], getApp: () => ({}) },
      'firebase/auth': {
        initializeAuth: () => ({ currentUser: null, onAuthStateChanged(cb) { setTimeout(() => cb({ uid: 'U1' }), 0); return () => {}; } }), getAuth: () => ({}), getReactNativePersistence: () => ({}),
        signInAnonymously: async (a) => { log.push('로그인'); a.currentUser = { uid: 'U1' }; return { user: { uid: 'U1' } }; },
      },
      'firebase/database': {
        getDatabase: () => ({}), ref: (db, p) => p || '/', serverTimestamp: () => 'ts', push: () => ({ key: 'k' }),
        get: async (p) => { log.push(`읽기 ${p}`); return snap(server[p]); }, set: async (p) => { log.push(`쓰기 ${p}`); }, update: async (p) => { log.push(`쓰기 ${p}`); }, remove: async (p) => { log.push(`지우기 ${p}`); },
        runTransaction: async (p, f) => { log.push(`쓰기 ${p}`); return { committed: true, snapshot: snap(f(server[p] ?? null)) }; },
        onValue: (p) => { log.push(`구독 ${p}`); return () => {}; }, onDisconnect: () => ({ update: async () => {}, cancel: async () => {}, set: async () => {} }),
      },
    });
    return { R: load('src/utils/studyRoom.js'), log };
  };
  test('한국어 — 이 폰에 저장된 계정으로 명단을 맞춘다(새로 만들지 않는다)', async () => {
    const { R, log } = room('ko');
    await R.reconcileMembership();
    expect(log).toEqual(expect.arrayContaining(['연결', '읽기 users/U1/roomId']));
    expect(log).not.toContain('로그인');
  });
  test('영어 — 서버로 아무것도 나가지 않는다', async () => {
    const { R, log } = room('en');
    await R.reconcileMembership();
    expect([await R.ensureSignedIn(), log]).toEqual([null, []]);
  });
  test('방 구독·배너·초대 링크도 쓸 수 있을 때만', () => {
    const state = read('src/hooks/useAppState.js');
    expect(state).not.toMatch(/if \(loading \|\| !settings\.studyRoomEnabled\)/);
    expect(state.match(/if \(loading \|\| !settings\.studyRoomEnabled \|\| !isStudyRoomAvailable\(\)\)/g)).toHaveLength(2);
    [read('App.js'), read('src/screens/FocusScreen.js')].forEach((s) => {
      expect(s).not.toMatch(/(?<!isStudyRoomAvailable\(\) && )app\.settings\.studyRoomEnabled && app\.myStudyRoom/);
    });
    expect(read('App.js')).toMatch(/go = isStudyRoomAvailable\(\) \? \(\) => \{[^}]*setPendingStudyRoomCode[^}]*\} : \(\) => \{[^}]*Alert\.alert\(/);
  });
});

test('나만의 챌린지 문구 — 문장부호만 적어도 똑같이 치면 풀린다', () => {
  const { sameText } = require('../runtime');
  const expr = read('src/screens/focus/ChallengeModal.js').match(/const challengeMatch = (.+);/)[1];
  const match = (ko, input, target) => new Function('I', 'sameText', 'challengeInput', 'challengeTarget', `return ${expr}`)({ ko }, sameText, input, target);
  expect([match(false, '!!!', '!!!'), match(false, 'back to work', 'Back to work!'), match(false, 'no', '!!!'), match(false, '', '!!!')]).toEqual([true, true, false, false]);
  expect([match(true, '집중 ', '집중'), match(true, '집중!', '집중')]).toEqual([true, false]);
});

// 시간대는 프로세스마다 하나다 — 시간대마다 새 프로세스로 돌린다
describe('서머타임이 있는 나라의 셈', () => {
  const script = `
    const { load } = require(${JSON.stringify(path.join(__dirname, 'loadInLanguage.js'))})('en', { 'react-native': { Platform: { OS: 'android' } } });
    const H = load('src/screens/stats/helpers.js'), M = load('src/utils/manualSession.js');
    const p = n => String(n).padStart(2, '0'), ds = d => d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    const bad = { grid: 0, hour: [], manual: [] };
    for (let i = 0; i < 365; i++) {
      for (let m = 30; m < 300; m += 60) { const now = new Date(2026, 0, 1 + i, 0, m), days = H.buildHeatmapWeeks([], 4, now).flat(); if (days.some(x => x.isFuture !== (x.date > ds(now)))) bad.grid++; }
      const at = new Date(2026, 0, 1 + i, 10), got = H.buildHourlyDetail([{ startedAt: at.getTime(), durationSec: 3600, label: 'x' }], []).filter(x => x.sec > 0).map(x => x.hour + ':' + x.sec).join();
      if (got !== '10:3600') bad.hour.push(ds(at));
      const r = M.validateManualEntry({ date: ds(at), start: '10:00', end: '11:00', now: new Date(2027, 5, 1).getTime() });
      if (!r.ok || r.startedAt !== at.getTime()) bad.manual.push(ds(at));
    }
    console.log(JSON.stringify(bad));`;
  test.each(['Asia/Seoul', 'America/New_York', 'Europe/Berlin', 'America/Santiago', 'Africa/Cairo'])('%s — 1년 내내 오늘 칸·시간대 칸·직접 입력이 맞다', (TZ) => {
    const out = execFileSync(process.execPath, ['-e', script], { cwd: ROOT, env: { ...process.env, TZ, NODE_ENV: 'test' }, encoding: 'utf8' });
    expect(JSON.parse(out)).toEqual({ grid: 0, hour: [], manual: [] });
  }, 60000);
});

describe('다른 나라 사람이 처음 여는 화면 (2026-12-26, 첫 사용 검토)', () => {
  const LEVELS = ['middle', 'high', 'nsuneung', 'university', 'exam_prep'];
  const names = (list) => list.map((x) => x.name || x.label);
  const appJs = read('App.js');

  test.each(LANGS)('%s — 견본 시간표의 계획은 그 학교급의 기본 과목 이름과 같다', (lang) => {
    const { load } = loadInLanguage(lang);
    const { SCHOOL_DEFAULT_SUBJECTS: subjects, DEFAULT_SCHEDULES: plans } = load('src/constants/presets.js');
    for (const level of LEVELS) for (const day of ['weekday', 'weekend']) {
      expect([level, day, names(plans[level][day].plans).filter((x) => !names(subjects[level]).includes(x))]).toEqual([level, day, []]);
    }
  });

  test('자격증 공부에 한국 공무원 시험 과목이, 대학 과목에 「자격증」이 없다 — 한국어는 그대로다', () => {
    const of = (lang) => loadInLanguage(lang).load('src/constants/presets.js').SCHOOL_DEFAULT_SUBJECTS;
    expect(names(of('en').exam_prep)).toEqual(['Theory', 'Practice questions', 'Mock exam']);
    expect(names(of('en').university)).toHaveLength(3);
    expect(names(of('ko').exam_prep)).toEqual(['국어', '영어', '한국사', '행정학', '행정법']);
    expect(names(of('ko').university)).toEqual(['전공', '교양', '영어', '자격증']);
  });

  test('하루 목표의 처음 값 — 다른 나라는 1~4시간, 한국은 2~5시간(2026-12-28에 낮춤, 안드로이드 1.0.47과 같다)', () => {
    const src = appJs.slice(appJs.indexOf('const SCHOOL_OPTIONS = ['), appJs.indexOf('];', appJs.indexOf('const SCHOOL_OPTIONS = [')) + 2);
    const goals = (ko) => Object.fromEntries(new Function('I', src + ' return SCHOOL_OPTIONS;')({ ko }).filter((o) => LEVELS.includes(o.school)).map((o) => [o.school, o.goal]));
    expect(goals(false)).toEqual({ middle: 60, high: 120, nsuneung: 240, university: 180, exam_prep: 240 });
    expect(goals(true)).toEqual({ middle: 120, high: 180, nsuneung: 300, university: 180, exam_prep: 300 });
    const [, ko, other] = /useState\(I\.ko \? (\d+) : (\d+)\);/.exec(appJs);   // 처음 골라진 고등학생과 같아야 한다
    expect([+ko, +other]).toEqual([goals(true).high, goals(false).high]);
  });

  test('곰이 맨 앞이고 처음 고른 친구다 — 이름도 아이콘도 곰인 앱이다', () => {
    const list = (lang) => loadInLanguage(lang).load('src/constants/characters.js').CHARACTER_LIST;
    expect(list('en')[0]).toBe('totoru');
    expect(list('ko')).toEqual(['toru', 'paengi', 'taco', 'totoru']);
    expect([...list('en')].sort()).toEqual([...list('ko')].sort());
    expect(appJs).toContain('useState(CHARACTER_LIST[0])');
  });

  test('아무것도 하기 전에 폰 설정으로 보내는 「정확한 알람」 창은 어느 언어에도 없다 — 1.0.47부터 창 자체를 없앴다', () => {
    for (const f of ['src/hooks/useAppState.js', 'App.js']) expect(read(f)).not.toMatch(/exactAlarmGuideShown|show\w*ExactAlarm\w*Modal/i);
  });

  test('한 번도 고른 적이 없으면 「지난번 선택」을 붙이지 않는다', () => {
    expect(appJs).toMatch(/const isLast = !!app\.settings\.guideMode && /);
  });

  test('시각 사이는 줄표로, 한국어는 물결로, 일본어·중국어는 빈칸 없는 전각 물결로', () => {
    expect(LANGS.map((l) => loadInLanguage(l).I.to)).toEqual([' ~ ', ' – ', ' – ', '〜', ' – ', ' – ']);
    expect(['zh-Hant', 'zh-Hans'].map((l) => loadInLanguage(l).I.to)).toEqual(['～', '～']);
    expect(['ko', 'en', 'ja', 'zh-Hant'].map((l) => loadInLanguage(l).I.paren('x'))).toEqual(['(x)', '(x)', '（x）', '（x）']);
    for (const f of ['src/screens/PlannerScreen.js', 'src/screens/ScheduleEditorScreen.js', 'src/screens/StatsScreen.js', 'src/screens/stats/components/DayDetail.js']) {
      expect([f, read(f).match(/(?:start\}|startH\}|Str\})\s?~\s?(?:\{|\$\{)(?!plan\.end)/g)]).toEqual([f, null]);
    }
  });

  // 인도네시아어에서 h는 「날」(hari)로 읽힌다 — 달력 칸 밑의 「2h」가 이틀로 보였다 (2026-12-27)
  test('시간 단위 h·m을 화면이 직접 적지 않는다', () => {
    for (const f of ['src/screens/StatsScreen.js', 'src/screens/FocusScreen.js', 'src/screens/PlannerScreen.js', 'src/screens/SubjectsScreen.js', 'src/screens/stats/components/DayDetail.js']) {
      expect([f, read(f).split(/\r?\n/).filter((l) => />\d+h\+?</.test(l) || (/\}h[`\s]/.test(l) && !/I\.ko/.test(l))).map((l) => l.trim().slice(0, 80))]).toEqual([f, []]);
    }
    const { I } = loadInLanguage('id'); expect([I.hm(2, 0), I.hm(0, 45), I.cap('malam')]).toEqual(['2j', '45m', 'Malam']);
    expect(loadInLanguage('ko').I.hm(2, 0)).toBe('2h');
  });

  // 「오늘 계획 추가」로 연 창의 제목이 달력 일정과 같은 「Add event」였다 (2026-12-27, 영어 화면을 읽다가)
  test('공부 계획을 넣는 창의 제목은 달력 일정과 다른 말이다', () => {
    const same = LOCALES.filter((l) => { const t = table(l); return t['일정 추가@@plan'] === t['일정 추가'] || t['일정 수정@@plan'] === t['일정 수정']; });
    expect(same).toEqual([]);
    expect(loadInLanguage('en').I.planTitle(false)).toBe('Add plan');
    expect(read('src/screens/PlannerScreen.js')).toContain("{I.ko ? (isEdit ? '일정 수정' : '일정 추가') : type === 'plan' ? I.planTitle(isEdit) : isEdit ? '고정 일정 수정' : '고정 일정 추가'}");
  });

  test('과목 하나를 고르는 칸의 이름은 단수다', () => {
    const plural = { en: 'Subjects', de: 'Fächer', es: 'Materias', fr: 'Matières', it: 'Materie', nl: 'Vakken', pl: 'Przedmioty', pt: 'Disciplinas', 'pt-BR': 'Matérias', ru: 'Предметы', tr: 'Dersler' };
    for (const l in plural) expect([l, table(l)['과목'], table(l)['과목@@one'] === table(l)['과목']]).toEqual([l, plural[l], false]);
  });

  test('세션 수를 곱하기처럼 적지 않는다', () => {
    for (const l of ['en', 'de', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'pt-BR', 'tr']) expect([l, table(l)['{0}회']]).toEqual([l, '{0}']);
  });

  // 통계 월간과 시험 날짜 고르기가 스무 언어에서 모두 「2026.12」라고 적었다 (2026-12-27, 화면을 언어마다 읽다가)
  test('한국식 달 이름 「2026.12」은 한국어 화면에만 나온다', () => {
    for (const f of ['App.js', 'src/screens/StatsScreen.js', 'src/screens/PlannerScreen.js']) {
      const lines = read(f).split(/\r?\n/);
      const makers = lines.filter((l) => /getFullYear\(\)\}\.\$\{/.test(l));
      expect([f, makers.length]).toEqual([f, 1]);
      if (/= I\.ko \? /.test(makers[0])) continue; // 만드는 자리에서 이미 가른다
      const name = /const (\w+) =/.exec(makers[0])[1];
      // 그 밖의 쓰임은 기록을 고르는 자리(하이픈으로 바꿔 견주기·의존성)와 I.ko로 가르는 한 줄뿐이다
      const shown = lines.filter((l) => l.includes(name) && l !== makers[0] && !new RegExp(`${name}\\.replace\\('\\.', '-'\\)|, ${name}\\]|I\\.ko \\? ${name} :`).test(l));
      expect([f, shown]).toEqual([f, []]);
    }
  });
});
