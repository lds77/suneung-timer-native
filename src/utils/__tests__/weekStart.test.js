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
const { DAY_KEYS, weekStartOf, isPlanInWeek, tidyWeeklySchedule, occupiedIntervalsForDay } = require('../../screens/planner/helpers');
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

describe('첫날이 바뀌어도(말이나 폰의 지역을 바꾼 뒤) 이번 주 계획은 그대로다', () => {
  const plan = { id: 'p', label: 'Math', targetMin: 30 };
  test('일요일 열쇠로 넣은 것을 월요일 화면이 본다 — 정리할 때 지워지지 않는다', () => {
    setLanguage('nl', {}, 1);
    const once = { ...plan, onlyWeek: '2026-12-20' }, rest = { ...plan, skipWeeks: ['2026-12-20'] };
    expect(isPlanInWeek(once, '2026-12-21')).toBe(true);
    expect(isPlanInWeek(once, '2026-12-14')).toBe(false);
    expect(isPlanInWeek(once, '2026-12-28')).toBe(false);
    expect(isPlanInWeek(rest, '2026-12-21')).toBe(false);
    expect(isPlanInWeek(rest, '2026-12-28')).toBe(true);
    const ws = { enabled: true, wed: { fixed: [], plans: [once, rest] } };
    expect(tidyWeeklySchedule(ws, '2026-12-21', '2026-12-14')).toBe(ws);
    expect(tidyWeeklySchedule(ws, '2026-12-28', '2026-12-21').wed.plans.map(p => p.onlyWeek)).toEqual([undefined]); // 지난 주가 되면 지운다
  });
  test('월요일 열쇠로 넣은 것을 한국어(일요일) 화면이 본다', () => {
    const once = { ...plan, onlyWeek: '2026-12-21' };
    expect(isPlanInWeek(once, '2026-12-20')).toBe(true);
    expect(isPlanInWeek(once, '2026-12-27')).toBe(false);
    expect(tidyWeeklySchedule({ wed: { plans: [once] } }, '2026-12-20', '2026-12-13').wed.plans).toHaveLength(1);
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
  const app = read('hooks/useAppState.js');
  expect(app).toMatch(/weekFirst\.setDate\(now\.getDate\(\) - dayOfWeekIndex\(now\)\)/);
  expect(app).not.toMatch(/thisSunday/);
});
