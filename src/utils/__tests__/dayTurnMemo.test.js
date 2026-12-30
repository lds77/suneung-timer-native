// 앱을 켜 둔 채 날이 바뀌면, 기억해 둔 셈(useMemo)도 새 날짜로 다시 센다 (2026-12-29)
// 과목 탭의 「이번 주」가 기록만 보고 있어, 새 주가 되어도 지난주 합계가 이번 주 것으로 보였다.
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const format = require('../format');
const { I } = require('../../i18n/runtime');

const ROOT = path.resolve(__dirname, '../../..');
const parse = (file) => {
  const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const { program } = parser.parse(source, { sourceType: 'module', plugins: ['jsx'] });
  return { program, code: n => source.slice(n.start, n.end) };
};
const walk = (node, see) => {
  if (!node || typeof node !== 'object') return;
  if (node.type) see(node);
  Object.values(node).forEach(v => (Array.isArray(v) ? v.forEach(c => walk(c, see)) : walk(v, see)));
};
const isMemo = n => n?.type === 'CallExpression' && (n.callee.name === 'useMemo' || n.callee.property?.name === 'useMemo');

afterEach(() => { jest.useRealTimers(); I.week0 = 0; });

describe('자정을 넘긴 화면', () => {
  // 화면의 선언을 실제 소스에서 꺼내, 의존성이 같으면 기억한 값을 돌려주는 작은 useMemo로 두 번 그린다
  const drawnTwice = (file, name, uses, vars) => {
    const { program, code } = parse(file);
    const screen = program.body.map(n => n.declaration || n).find(n => n.type === 'FunctionDeclaration' && /Screen$/.test(n.id.name));
    const lines = screen.body.body.filter(n => n.type === 'VariableDeclaration' && uses.test(code(n))).map(code).join('\n');
    const kept = [];
    let i = 0;
    const useMemo = (make, deps) => {
      const old = kept[i];
      if (!old || old.deps.some((d, k) => !Object.is(d, deps[k]))) kept[i] = { deps, v: make() };
      return kept[i++].v;
    };
    const given = { ...format, ...vars, useMemo };
    const run = new Function(...Object.keys(given), `${lines}\nreturn ${name};`);
    return (at) => { i = 0; jest.useFakeTimers({ now: new Date(at) }); return run(...Object.values(given)); };
  };

  test.each([['일요일부터', 0, '2026-12-26T23:50:00', '2026-12-27T00:10:00'], ['월요일부터', 1, '2026-12-27T23:50:00', '2026-12-28T00:10:00']])(
    '과목 탭의 「이번 주」는 새 주가 되면 0부터 (주가 %s)', (_, first, before, after) => {
      I.week0 = first;
      const app = { sessions: [{ date: before.slice(0, 10), subjectId: 's1', durationSec: 3600 }] };
      const week = drawnTwice('src/screens/SubjectsScreen.js', 'weekSubjSec', /getWeekStartStr\(|^const weekSubjSec/, { app });
      expect(week(before)).toEqual({ s1: 3600 });
      expect(week(after)).toEqual({});
    });

  test('집중 탭의 D-Day는 14일 앞으로 다가온 날 나타나고, 지난 날 사라진다', () => {
    const app = { ddays: [{ id: 'a', date: '2026-12-28' }, { id: 'b', date: '2027-01-12' }] };
    const shown = drawnTwice('src/screens/FocusScreen.js', 'smartDDs', /^const smartDDs/, { app });
    expect(shown('2026-12-28T23:50:00').map(d => d.id)).toEqual(['a']);
    expect(shown('2026-12-29T00:10:00').map(d => d.id)).toEqual(['b']);
  });
});

describe('타이머 없이 켜 둔 화면도 날이 바뀌면 한 번 다시 그린다 (useDayTurn)', () => {
  const run = () => {
    const app = { on: {}, drawn: 0, off: 0 };
    let day, stop;
    jest.isolateModules(() => {
      const react = {
        useState: (init) => { if (day === undefined) day = init(); return [day, (next) => { if (next !== day) { day = next; app.drawn++; } }]; },
        useEffect: (fn) => { stop = fn(); },
      };
      jest.doMock('react', () => ({ __esModule: true, ...react, default: react }));
      jest.doMock('react-native', () => ({ AppState: { addEventListener: (name, fn) => { app.on[name] = fn; return { remove: () => { app.off++; } }; } } }));
      require('../../hooks/useDayTurn').default();
    });
    return { app, day: () => day, stop: () => stop() };
  };

  test('켜 둔 채 자정을 넘기면 1분 안에, 나갔다 돌아오면 그때', () => {
    jest.useFakeTimers({ now: new Date('2026-12-26T23:58:30') });
    const { app, day, stop } = run();
    jest.advanceTimersByTime(60000);
    expect([day(), app.drawn]).toEqual(['2026-12-26', 0]); // 날짜가 그대로면 그리지 않는다
    jest.advanceTimersByTime(60000);
    expect([day(), app.drawn]).toEqual(['2026-12-27', 1]);
    jest.setSystemTime(new Date('2026-12-28T07:00:00')); // 나가 있는 동안에는 시계가 멈춰 있었다
    app.on.change('background');
    expect(day()).toBe('2026-12-27');
    app.on.change('active');
    expect([day(), app.drawn]).toEqual(['2026-12-28', 2]);
    stop();
    jest.setSystemTime(new Date('2026-12-29T07:00:00'));
    jest.advanceTimersByTime(120000);
    expect([day(), app.off]).toEqual(['2026-12-28', 1]);
  });

  test('앱의 상태를 쥔 AppProvider가 그것을 쓴다', () => {
    const { program, code } = parse('src/hooks/useAppState.js');
    const provider = program.body.map(n => n.declaration || n).find(n => n.id?.name === 'AppProvider');
    expect(provider.body.body.map(code)).toContain('useDayTurn();');
  });
});

test('오늘을 보고 세는 useMemo는 모두 날짜를 의존성에 둔다', () => {
  // 「날짜를 아는」 이름: 그릴 때마다 오늘을 보는 값(const today = getToday() 등)과, 그런 이름을 의존성에 둔 메모
  const asksToday = (n) => {
    let hit = false;
    walk(n, (x) => {
      if (x.type === 'CallExpression' && ['getToday', 'getWeekStartStr', 'calcDDay', 'formatDDay', 'currentTodoDay', 'liveStreak'].includes(x.callee.name)) hit = true;
      if (x.type === 'CallExpression' && x.callee.object?.name === 'Date' && x.callee.property?.name === 'now') hit = true;
      if (x.type === 'NewExpression' && x.callee.name === 'Date' && !x.arguments.length) hit = true;
    });
    return hit;
  };
  const files = [];
  const collect = dir => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).forEach((e) => {
    if (e.isDirectory()) { if (e.name !== '__tests__') collect(`${dir}/${e.name}`); } else if (e.name.endsWith('.js')) files.push(`${dir}/${e.name}`);
  });
  collect('src');
  const looked = [], missing = [];
  [...files, 'App.js'].forEach((file) => {
    const { program, code } = parse(file);
    const memos = [], knows = new Set();
    walk(program, (n) => {
      if (n.type !== 'VariableDeclarator' || !n.init) return;
      const names = n.id.type === 'Identifier' ? [n.id.name] : (n.id.elements || []).slice(0, 1).map(e => e?.name);
      if (isMemo(n.init)) memos.push({ name: names[0], make: n.init.arguments[0], deps: n.init.arguments[1]?.elements || [] });
      else if (!/Function/.test(n.init.type) && (asksToday(n.init) || /^useState\(getToday\)$/.test(code(n.init)))) names.forEach(x => knows.add(x));
    });
    const fresh = d => asksToday(d) || (d.type === 'Identifier' && (d.name === 'tick' || knows.has(d.name))); // tick: 스터디룸의 1초 시계
    for (let more = true; more;) { more = false; memos.forEach((m) => { if (!knows.has(m.name) && m.deps.some(fresh)) { knows.add(m.name); more = true; } }); }
    memos.filter(m => asksToday(m.make)).forEach((m) => { looked.push(m.name); if (!m.deps.some(fresh)) missing.push(`${file} ${m.name}`); });
  });
  expect(looked.length).toBeGreaterThan(10); // 훑기가 살아 있는지
  expect(missing).toEqual([]);
});
