// 주간 리포트와 목표 달성 창이 「말하는 주」와 「세는 주」가 같은지 (2026-12-23)
// 예전: 리포트 머리는 「오늘까지 7일」인데 숫자는 달력 주(일~토)라 토요일이 아니면 어긋났고,
// 지난 주를 보며 열어도 「이번 주」라고 적었다. 목표 달성 창은 주간 탭에서 넘겨 본 주를 「이번 주」로 보여 줬다.
const fs = require('fs');
const path = require('path');
const { buildWeekDays, weekReportLabels, buildReportText } = require('../helpers');

const SESSIONS = [
  { date: '2026-12-19', durationSec: 5400 }, // 지난 주 토
  { date: '2026-12-20', durationSec: 3600 }, // 이번 주 일
  { date: '2026-12-23', durationSec: 1800 },
  { date: '2026-12-23', durationSec: 600 },
];

describe('한 주(일~토) 계산', () => {
  test('일요일부터 토요일까지 일곱 날, 그 주 기록만 센다', () => {
    const week = buildWeekDays(SESSIONS, '2026-12-20', '2026-12-23');
    expect(week.map(d => d.day).join('')).toBe('일월화수목금토');
    expect(week[0].date).toBe('2026-12-20');
    expect(week[6].date).toBe('2026-12-26');
    expect(week.map(d => d.sec)).toEqual([3600, 0, 0, 2400, 0, 0, 0]);
    expect(week[3]).toMatchObject({ isToday: true, isFuture: false, sessions: 2 });
    expect(week[4]).toMatchObject({ isToday: false, isFuture: true });
  });
  test('기록이 아직 없어도 일곱 날을 낸다', () => {
    expect(buildWeekDays(undefined, '2026-12-20', '2026-12-23')).toHaveLength(7);
  });
});

describe('주간 리포트의 기간과 이름', () => {
  const labels = (start, offset) => weekReportLabels(buildWeekDays(SESSIONS, start, '2026-12-23'), offset);
  test('기간은 세는 주와 같다 — 수요일에 열어도 오늘에서 끝나지 않는다', () => {
    expect(labels('2026-12-20', 0)).toEqual({ name: '이번 주', prev: '지난주', range: '2026-12-20 ~ 2026-12-26' });
  });
  test('지난 주를 보며 열면 지난 주라고 말한다', () => {
    expect(labels('2026-12-13', -1)).toEqual({ name: '지난 주', prev: '전주', range: '2026-12-13 ~ 2026-12-19' });
    expect(labels('2026-11-29', -3).name).toBe('3주 전');
  });
  test('글로 공유할 때도 같은 주를 말하고, 할 일은 「오늘」이라고 적는다', () => {
    const base = { weekTotal: 5400, weekPrev: 3600, topSubject: '수학', avgDensity: 80, streak: 2, studyDays: 1, focusStats: {}, todoRate: null };
    const last = buildReportText({ ...base, weekName: '지난 주', prevName: '전주' });
    expect(last).toContain('지난 주 공부시간: ');
    expect(last).toContain('전주보다 +');
    expect(last).not.toContain('이번 주');
    expect(last).not.toContain('할 일');
    const now = buildReportText({ ...base, todoRate: 60 });
    expect(now).toContain('이번 주 공부시간: ');
    expect(now).toContain('지난주보다 +');
    expect(now).toContain('오늘 할 일 완료율: 60%');
  });
});

describe('화면이 그 값을 쓴다', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../StatsScreen.js'), 'utf8').replace(/\r\n/g, '\n');
  const between = (from, to) => { const a = src.indexOf(from); expect(a).toBeGreaterThan(-1); const b = src.indexOf(to, a); expect(b).toBeGreaterThan(a); return src.slice(a, b); };
  const report = between('── 주간 리포트 카드 모달 ──', '── 오늘 리포트 카드 모달 ──');
  test('리포트 카드: 머리의 기간·이름표가 보고 있는 주를 따른다', () => {
    expect(report).toContain('title="주간 리포트" subtitle={weekLabels.range}');
    expect(report).toContain('{weekLabels.name} 계획 달성률');
    expect(report).toContain('{weekLabels.prev} 대비');
    expect(report).toContain('{weekLabels.name} 성과 자랑하기');
    expect(report.replace(/\{\/\*[\s\S]*?\*\/\}/g, '')).not.toContain('이번 주');
  });
  test('리포트 카드: 할 일은 오늘 것이라 이번 주를 볼 때만, 「오늘」이라고 적는다', () => {
    expect(report).toMatch(/\{weekOffset === 0 && \(\(\) => \{\n\s*const wTodos = app\.getTodayTodos\(\);/);
    expect(report).toContain('오늘 할 일 완료율');
  });
  test('목표 달성 창: 주간 탭에서 어느 주를 보고 있든 이번 주를 센다', () => {
    const goal = between('이번 주 달성 현황 */', '목표 시간 안내 */');
    expect(goal.match(/thisWeekData\./g)).toHaveLength(3);
    expect(goal.replace(/thisWeekData/g, '')).not.toContain('weekData');
    expect(src).toMatch(/const thisWeekData = useMemo\(\(\) => buildWeekDays\(app\.sessions, getWeekStartStr\(0\), today\)/);
  });
});

// 리포트 카드는 그림으로 친구에게 간다 — 「2026-12-20 ~ 2026-12-26」은 한국에서만 자연스럽다 (2026-12-27, 일본어 화면 검토)
describe('주간 리포트의 기간은 그 나라 날짜로', () => {
  const { setLanguage } = require('../../../i18n/runtime');
  const range = (lang) => {
    setLanguage(lang, lang === 'ko' ? {} : { dict: require(`../../../i18n/locales/${lang}.json`) });
    return weekReportLabels(buildWeekDays(SESSIONS, '2026-12-20', '2026-12-23'), 0).range;
  };
  afterEach(() => setLanguage('ko'));
  test.each([['ko', '2026-12-20 ~ 2026-12-26'], ['ja', '2026/12/20〜2026/12/26'], ['en', 'Dec 20, 2026 – Dec 26, 2026'], ['de', '20.12.2026 – 26.12.2026']])('%s', (lang, want) => {
    expect(range(lang)).toBe(want);
  });
});
