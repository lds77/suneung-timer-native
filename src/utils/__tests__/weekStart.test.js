// 한 주의 첫날 — 한국어는 언제나 일요일, 다른 말의 화면은 폰의 지역을 따라 월요일일 수 있다 (2026-12-26)
let mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: jest.fn((k) => Promise.resolve(mockStore[k] ?? null)) } }));

const fs = require('fs');
const path = require('path');
const { I, setLanguage } = require('../../i18n/runtime');
const { weekStartFor } = require('../../i18n/languages');
const { dayOfWeekIndex, weekOrder, dowAt } = require('../week');
const { getWeekStartStr, toDateStr } = require('../format');
const { buildMonthCells } = require('../todoUtils');
const { buildHeatmapWeeks, buildMonthCalendarCells, buildWeekDays } = require('../../screens/stats/helpers');
const planner = require('../../screens/planner/helpers');
const { DAY_KEYS, weekStartOf, weekKeyNow, weekOfPrevDay, isPlanInWeek, tidyWeeklySchedule, occupiedIntervalsForDay, planTotals } = planner;
const names = require('../../i18n/ownNames');
const { getWidgetData } = require('../../widgets/widgetData');

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h);
const freeze = (d) => jest.useFakeTimers({ now: d, doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'clearTimeout'] });
afterEach(() => { jest.useRealTimers(); setLanguage('ko'); mockStore = {}; });

describe('폰이 말하는 첫날', () => {
  test.each([
    ['en-US', 'en', 0], ['en_GB', 'en', 1], ['en-AU', 'en', 1], ['en-CA', 'en', 0], ['en-KR', 'en', 0], ['ja-JP', 'ja', 0], ['zh-Hant-TW', 'zh-Hant', 0], ['zh_TW_#Hant', 'zh-Hant', 0],
    ['nl_NL', 'nl', 1], ['de-DE', 'de', 1], ['de-US', 'de', 0], ['pt-BR', 'pt-BR', 0], ['pt-PT', 'pt', 0], ['es-ES', 'es', 1], ['es-MX', 'es', 0], ['es-419', 'es', 0], ['vi_VN', 'vi', 1], ['id-ID', 'id', 0],
    ['ms-MY', 'ms', 1], ['th_TH', 'th', 0], ['hi-IN', 'hi', 0], ['ar-EG', 'en', 0],
    ['de', 'de', 1], ['en', 'en', 0], ['fr', 'fr', 1], ['', 'en', 0], // 지역이 없으면 언어로
    ['en_US_#u-fw-mon', 'en', 1], ['nl_NL_#u-fw-sun', 'nl', 0], ['en_#u-fw-mon-mu-celsius', 'en', 1], ['de_#u-mu-celsius', 'de', 1], // 사람이 고른 값이 먼저
  ])('%s (%s) → %i', (tag, id, want) => expect(weekStartFor(tag, id)).toBe(want));

  test('한국어 화면은 폰의 지역과 상관없이 일요일이다', () => {
    ['ko-KR', 'de-DE', 'ko_KR_#u-fw-mon', ''].forEach(tag => expect(weekStartFor(tag, 'ko')).toBe(0));
    setLanguage('ko', {}, 1);
    expect(I.week0).toBe(0);
  });
});

describe('일요일부터인 화면은 예전 셈과 똑같다', () => {
  test('주의 첫날·달력의 앞 빈칸·잔디의 끝', () => {
    for (let n = 0; n < 40; n++) {
      const d = at(2026, 12, 1 + n);
      freeze(d);
      const old = new Date(d); old.setDate(old.getDate() - old.getDay());
      expect(getWeekStartStr(0)).toBe(toDateStr(old));
      expect(weekStartOf(toDateStr(d))).toBe(toDateStr(old));
      const weeks = buildHeatmapWeeks([], 16, d);
      expect(weeks).toHaveLength(16);
      expect(weeks[15][0].date).toBe(toDateStr(old));
      jest.useRealTimers();
    }
    for (let m = 0; m < 24; m++) {
      const [y, mm] = [2026 + Math.floor(m / 12), m % 12], dow = new Date(y, mm, 1).getDay();
      expect(buildMonthCells(y, mm).findIndex(Boolean)).toBe(dow);
      expect(buildMonthCalendarCells([], y, mm, '2026-12-26').findIndex(Boolean)).toBe(dow);
    }
    expect(weekOrder(DAY_KEYS)).toBe(DAY_KEYS);
  });
});

describe('월요일부터인 화면', () => {
  beforeEach(() => setLanguage('nl', {}, 1));

  test('머리글의 요일과 그 아래 날짜의 요일이 맞는다 — 달력 셋과 잔디', () => {
    expect(weekOrder(['일', '월', '화', '수', '목', '금', '토'])).toEqual(['월', '화', '수', '목', '금', '토', '일']);
    expect([0, 1, 2, 3, 4, 5, 6].map(dowAt)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    for (let m = 0; m < 24; m++) {
      const [y, mm] = [2026 + Math.floor(m / 12), m % 12];
      [buildMonthCells(y, mm), buildMonthCalendarCells([], y, mm, '2026-12-26')].forEach((cells) => {
        cells.forEach((c, i) => { if (c) expect(new Date(c.date + 'T00:00:00').getDay()).toBe(dowAt(i % 7)); });
        expect(cells.findIndex(Boolean)).toBeLessThan(7);
      });
    }
    buildHeatmapWeeks([], 16, at(2026, 12, 27)).forEach(week => week.forEach((d, i) => expect(new Date(d.date + 'T00:00:00').getDay()).toBe(dowAt(i))));
  });

  test('일요일은 이번 주의 마지막 날이다 — 새 주가 아니다', () => {
    freeze(at(2026, 12, 27)); // 일요일
    expect(getWeekStartStr(0)).toBe('2026-12-21');
    expect(getWeekStartStr(1)).toBe('2026-12-28');
    expect(weekStartOf('2026-12-27')).toBe('2026-12-21');
    expect(weekStartOf('2026-12-28')).toBe('2026-12-28');
    expect(dayOfWeekIndex(at(2026, 12, 27))).toBe(6);
    expect(buildHeatmapWeeks([], 2, at(2026, 12, 27))[1].map(d => d.date)).toEqual(['21', '22', '23', '24', '25', '26', '27'].map(d => `2026-12-${d}`));
    expect(buildWeekDays([], getWeekStartStr(0), '2026-12-27').map(d => d.day).join('')).toBe('월화수목금토일');
  });

  test('위젯의 이번 주도 월요일부터 — 하루 평균은 지난 날수로 나눈다', async () => {
    freeze(at(2026, 12, 23)); // 수요일: 월·화·수 사흘째
    const rec = (date, durationSec) => ({ id: date, date, subjectId: 's1', durationSec });
    mockStore = { '@yeolgong/subjects': JSON.stringify([{ id: 's1', name: 'Math', color: '#000' }]), '@yeolgong/sessions': JSON.stringify([rec('2026-12-20', 9000), rec('2026-12-21', 1800), rec('2026-12-23', 3600)]) };
    const nl = await getWidgetData();
    expect([nl.weekTotalSec, nl.weekAvgSec]).toEqual([5400, 1800]); // 일요일(20일)은 지난 주
    setLanguage('ko');
    const ko = await getWidgetData();
    expect([ko.weekTotalSec, ko.weekAvgSec]).toEqual([14400, 3600]); // 한국어는 일요일부터 나흘째
  });

  test('밤을 넘긴 일정은 주의 첫날(월)에 지난 주 일요일 것을 본다', () => {
    const sleep = { id: 's', start: '23:00', end: '07:00', onlyWeek: '2026-12-21' };
    const ws = { sun: { fixed: [sleep], plans: [] } };
    expect(occupiedIntervalsForDay(ws, 'mon', '2026-12-28')).toEqual([{ start: 0, end: 420 }]);
    expect(occupiedIntervalsForDay(ws, 'mon', '2026-12-21')).toEqual([]);
  });
});

describe('첫날이 바뀌어도(말이나 폰의 지역을 바꾼 뒤, 다른 폰의 백업을 넣은 뒤) 계획은 제 날짜에 있다', () => {
  const plan = { id: 'p', label: 'Math', targetMin: 30 };
  const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return toDateStr(d); };
  const days = Array.from({ length: 35 }, (_, i) => addDays('2026-12-06', i));
  const dayKeyOf = date => DAY_KEYS[new Date(date + 'T00:00:00').getDay()];
  const first = (w) => setLanguage('en', {}, w);
  // 첫날이 from인 화면에서 12/23이 든 주의 그 요일에 적고, to인 화면에서 다섯 주 동안 어느 날에 보이는지
  const shown = (dayKey, from, to, make) => {
    first(from);
    const week = weekStartOf('2026-12-23'), meant = addDays(week, weekOrder(DAY_KEYS).indexOf(dayKey)), p = make(week);
    first(to);
    return { meant, on: days.filter(d => dayKeyOf(d) === dayKey && isPlanInWeek(p, weekStartOf(d), dayKey)), p };
  };

  test.each([[0, 0], [1, 1], [0, 1], [1, 0]])('%i에서 적고 %i에서 읽어도 일곱 요일 모두 — 「이번 주만」은 그날에만, 「이번 주 쉬기」는 그날만 빠진다', (from, to) => {
    DAY_KEYS.forEach((k) => {
      const once = shown(k, from, to, w => ({ ...plan, onlyWeek: w }));
      expect([k, once.on]).toEqual([k, [once.meant]]);
      const rest = shown(k, from, to, w => ({ ...plan, skipWeeks: [w] }));
      expect([k, days.filter(d => dayKeyOf(d) === k && !rest.on.includes(d))]).toEqual([k, [rest.meant]]);
    });
  });

  test.each([[0, 1], [1, 0]])('%i에서 적은 것을 %i에서 정리해도 그날까지는 남고, 그 주가 지나면 지운다', (from, to) => {
    DAY_KEYS.forEach((k) => {
      const { meant, p } = shown(k, from, to, w => ({ ...plan, onlyWeek: w }));
      const tidyOn = (date) => { const week = weekStartOf(date); return tidyWeeklySchedule({ enabled: true, [k]: { fixed: [], plans: [p] } }, week, addDays(week, -7))[k].plans.length; };
      expect([k, tidyOn(addDays(meant, -6)), tidyOn(meant), tidyOn(addDays(weekStartOf(meant), 7))]).toEqual([k, 1, 1, 0]);
    });
  });

  test('오늘만 옮겨 둔 계획의 열쇠도 같은 셈으로 옮긴다', () => {
    first(0);
    expect(weekKeyNow('2026-12-20', 'sun')).toBe('2026-12-20'); // 일요일부터면 그대로
    expect(weekKeyNow('2026-12-21', 'sun')).toBe('2026-12-27');
    expect(weekKeyNow('2026-12-21', 'wed')).toBe('2026-12-20');
    first(1);
    expect(weekKeyNow('2026-12-20', 'sun')).toBe('2026-12-14');
    expect(weekKeyNow('2026-12-20', 'mon')).toBe('2026-12-21');
    expect(weekKeyNow('깨진 값', 'mon')).toBe('깨진 값');
  });

  test('밤을 넘긴 일정은 전날이 든 주로 본다 — 한국어의 일요일 칸에는 지난주 토요일 것', () => {
    setLanguage('ko');
    expect(weekOfPrevDay('sun', '2026-12-20')).toBe('2026-12-13');
    expect(weekOfPrevDay('mon', '2026-12-20')).toBe('2026-12-20');
    first(1);
    expect(weekOfPrevDay('mon', '2026-12-21')).toBe('2026-12-14');
    expect(weekOfPrevDay('sun', '2026-12-21')).toBe('2026-12-21');
  });

  test('부르는 곳은 모두 요일을 함께 넘긴다 — 빠뜨리면 첫날을 바꾼 사람의 일요일 계획이 한 주 어긋난다', () => {
    const src = path.resolve(__dirname, '../..'), calls = [];
    const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) return e.name === '__tests__' || walk(p);
      if (!e.name.endsWith('.js')) return null;
      const code = fs.readFileSync(p, 'utf8');
      return [...code.matchAll(/isPlanInWeek\(/g)].forEach((m) => {
        let depth = 1, i = m.index + m[0].length, commas = 0;
        for (; depth > 0; i++) { if (code[i] === '(') depth++; else if (code[i] === ')') depth--; else if (code[i] === ',' && depth === 1) commas++; }
        calls.push([e.name, code.slice(m.index, i), commas]);
      });
    });
    walk(src);
    expect(calls.length).toBeGreaterThan(12);
    expect(calls.filter(c => c[2] !== 2)).toEqual([]);
  });
});

describe('켤 때의 정리 — 한 주의 첫날이 바뀌었다 돌아와도 이번 주와 지난주 것은 남는다', () => {
  // 앱을 켤 때와 백업을 되돌린 뒤에 시간표를 정리하는 두 줄을 그대로 꺼내 돌린다. saved: 저장된 것 { ws, nameLang }
  const app = fs.readFileSync(path.resolve(__dirname, '../../hooks/useAppState.js'), 'utf8');
  const TIDY = { 켜기: /const tidy = (tidy\w+\(followWeek\(ws, .*\));/.exec(app)[1], 복원: /if \(ws\) setWeeklySchedule\((tidy\w+\(followWeek\(ws, .*\))\);/.exec(app)[1] };
  const open = (lang, first, saved, how = '켜기') => {
    setLanguage(lang, {}, first);
    const scope = { ...planner, ...names, getWeekStartStr, ws: saved.ws, namedIn: saved.nameLang, toLang: lang };
    const ws = new Function('scope', `with (scope) { return ${TIDY[how]}; }`)(scope);
    return { ws, nameLang: names.followNames({ settings: { nameLang: saved.nameLang } }).settings.nameLang };
  };
  const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return toDateStr(d); };
  const keyOf = date => DAY_KEYS[new Date(date + 'T00:00:00').getDay()];
  const noon = date => freeze(new Date(date + 'T12:00:00'));
  // 그 날들에만 있는 일정 하나씩과, 그 날들만 쉬는 매주 일정 — 지금 첫날로 센 열쇠로 적는다
  const written = (dates) => {
    const ws = { enabled: true };
    DAY_KEYS.forEach((k) => { ws[k] = { fixed: [], plans: [{ id: 'weekly', skipWeeks: dates.filter(d => keyOf(d) === k).map(weekStartOf) }] }; });
    dates.forEach((d) => { ws[keyOf(d)].fixed.push({ id: d, onlyWeek: weekStartOf(d) }); ws[keyOf(d)].plans.push({ id: d, onlyWeek: weekStartOf(d) }); });
    return ws;
  };
  const seenOn = (ws, d) => ['fixed', 'plans'].map(list => ws[keyOf(d)][list].filter(b => isPlanInWeek(b, weekStartOf(d), keyOf(d))).map(b => b.id));

  test.each(['켜기', '복원'])('한국어(일요일부터) → 독일어(월요일부터) → 한국어 — 일요일에 해 둔 계획과 달성률이 그대로 있다 (%s)', (how) => {
    freeze(at(2026, 12, 29)); // 화요일
    const once = (id, label) => ({ id, label, targetMin: 60, onlyWeek: '2026-12-27' });
    const days = Array.from({ length: 7 }, (_, i) => addDays('2026-12-27', i)), did = [{ date: '2026-12-27', planId: 'a', durationSec: 3600 }];
    const start = { ws: { enabled: true, sun: { fixed: [], plans: [once('a', '오답 정리')] }, tue: { fixed: [], plans: [once('b', '실전 문제')] } } };
    const ko = open('ko', 0, start, how);
    expect(planTotals(days, ko.ws, did).pct).toBe(50);
    const back = open('ko', 0, open('de', 1, ko, how), how);
    expect(planTotals(days, back.ws, did).pct).toBe(50);
    expect(back.ws).toBe(start.ws);
  });

  test.each([[0, 1], [1, 0]])('무슨 요일에 바꾸든(첫날 %i ↔ %i) 어느 첫날로 세어도 이번 주이거나 지난주인 것은 남고, 네 주 지난 것은 지운다', (from, to) => {
    for (let n = 0; n < 14; n++) {
      const today = addDays('2026-12-20', n);
      noon(today);
      const near = [...new Set([0, 1].flatMap((w) => { setLanguage('en', {}, w); const week = weekStartOf(today); return Array.from({ length: 14 }, (_, i) => addDays(week, i - 7)); }))];
      const old = Array.from({ length: 7 }, (_, i) => addDays(today, -28 - i));
      setLanguage('en', {}, from);
      let saved = { ws: written([...old, ...near]), nameLang: 'en' };
      for (const [w, how] of [[from, '켜기'], [to, '복원'], [from, '복원'], [to, '켜기']]) {
        saved = open(w ? 'en' : 'ko', w, saved, how);
        near.forEach(d => expect([today, w, d, seenOn(saved.ws, d)]).toEqual([today, w, d, [[d], [d]]]));
        old.forEach(d => expect([today, w, d, seenOn(saved.ws, d)]).toEqual([today, w, d, [[], ['weekly']]]));
      }
      jest.useRealTimers();
    }
  });

  test('일요일 밤에 시작한 「이번 주만」 일정은 월요일에 켜도 그 아침까지 있다', () => {
    freeze(at(2026, 12, 28)); // 월요일
    const night = { id: 'n', start: '21:00', end: '07:00', onlyWeek: '2026-12-21' };
    const { ws } = open('de', 1, { ws: { enabled: true, sun: { fixed: [night], plans: [] } }, nameLang: 'de' });
    expect(occupiedIntervalsForDay(ws, 'mon', '2026-12-28')).toEqual([{ start: 0, end: 420 }]);
  });

  test('한국어로만 쓰면 첫날이 바뀔 일이 없어 하던 그대로다 — 일회성은 이번 주부터, 휴무 표는 지난주부터', () => {
    for (let n = 0; n < 14; n++) {
      const today = addDays('2026-12-20', n);
      noon(today);
      setLanguage('ko');
      const week = weekStartOf(today), days = Array.from({ length: 28 }, (_, i) => addDays(week, i - 21));
      for (const how of ['켜기', '복원']) {
        const { ws, nameLang } = open('ko', 0, { ws: written(days) }, how);
        expect(nameLang).toBeUndefined();
        days.forEach(d => expect([today, d, seenOn(ws, d)]).toEqual([today, d, [d >= week ? [d] : [], [...(d < addDays(week, -7) ? ['weekly'] : []), ...(d >= week ? [d] : [])]]]));
      }
      jest.useRealTimers();
    }
  });
});

test('화면들은 요일 순서와 주의 첫날을 utils/week.js에서 받는다', () => {
  const read = f => fs.readFileSync(path.resolve(__dirname, '../..', f), 'utf8').replace(/\r\n/g, '\n');
  const planner = read('screens/PlannerScreen.js');
  expect(planner).not.toMatch(/weekDateStrs\[DAY_KEYS\.indexOf/);      // 칸의 자리는 columnOf로
  expect(planner).not.toMatch(/Array\((first|targetDate)\.getDay\(\)\)/);
  expect(planner.match(/\{weekKeys\(\)\.map\(/g)).toHaveLength(3);     // 요일 머리 · 격자의 칸 · 미배치 칩
  // 요일 이름을 늘어놓는 자리는 모두 weekOrder를 거친다
  ['screens/PlannerScreen.js', 'screens/StatsScreen.js', 'screens/focus/TodoFormSheet.js'].forEach((f) => {
    expect(read(f)).not.toMatch(/\{\s*(DAY_LABELS|DAYS_KR|\['일', '월'[^\]]*\]|'일월화수목금토'\.split\(''\))\.map\(/);
  });
  // 처음 켤 때 시험 날짜를 고르는 달력도 같은 순서다
  const first = read('../App.js');
  expect(first).toContain("weekOrder('일월화수목금토'.split('')).map(");
  expect(first).toContain('Array(dayOfWeekIndex(first)).fill(null)');
  expect(first).toMatch(/import \{ dayOfWeekIndex, weekOrder \} from '\.\/src\/utils\/week'/);
  const app = read('hooks/useAppState.js');
  expect(app).toMatch(/weekFirst\.setDate\(now\.getDate\(\) - dayOfWeekIndex\(now\)\)/);
  expect(app).not.toMatch(/thisSunday/);
});
