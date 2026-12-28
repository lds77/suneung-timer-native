// 안드로이드 태블릿에서만 화면이 돌고, 폰은 세로 그대로인가 (2026-12-27 갤럭시탭 A7 제보)
const fs = require('fs');
const path = require('path');
const read = (rel) => fs.readFileSync(path.join(__dirname, rel), 'utf8').replace(/\r\n/g, '\n');

const PHONE = { width: 360, height: 780 };
const TAB_A7 = { width: 800, height: 1333 };
const turned = ({ width, height }) => ({ width: height, height: width });

// 화면 크기를 정해 두고 두 파일을 새로 불러온다
function load({ os = 'android', window: win, screen, lock = jest.fn(() => Promise.resolve()), missing = false }) {
  jest.resetModules();
  const dims = { window: win, screen };
  let onChange = null;
  const removed = jest.fn(), dismiss = jest.fn();
  let cleanup;
  jest.doMock('react', () => ({ useEffect: (f) => { cleanup = f(); } }));
  jest.doMock('react-native', () => ({
    Platform: { OS: os }, Keyboard: { dismiss },
    Dimensions: { get: (k) => dims[k], addEventListener: (_n, f) => { onChange = f; return { remove: removed }; } },
  }));
  jest.doMock('expo-screen-orientation', () => { if (missing) throw new Error('Cannot find native module'); return { lockPlatformAsync: lock }; });
  const util = require('../tabletScreen');
  const { useTabletRotation } = require('../../hooks/useTabletRotation');
  return { ...util, useTabletRotation, lock, removed, dismiss, resize: (s) => onChange({ window: s, screen: s }), unmount: () => cleanup?.() };
}

describe('태블릿인가', () => {
  it('짧은 변으로 본다 — 폰은 가로로 들어도 폰이다', () => {
    const { isBigScreen } = load({ window: PHONE, screen: PHONE });
    for (const s of [PHONE, turned(PHONE), { width: 412, height: 915 }, turned({ width: 412, height: 915 })]) expect(isBigScreen(s)).toBe(false);
    for (const s of [TAB_A7, turned(TAB_A7), { width: 601, height: 1007 }, { width: 744, height: 1133 }]) expect(isBigScreen(s)).toBe(true);
    expect(isBigScreen(undefined)).toBe(false);
  });

  it('켤 때 재는 값: 태블릿은 어느 쪽으로 들어도 태블릿, 폰을 가로로 들고 켜도 폰, 창을 반으로 나누면 폰 배치', () => {
    const at = (win, screen) => load({ window: win, screen }).startedOnTablet();
    expect(at(TAB_A7, TAB_A7)).toBe(true);
    // 가로로 든 작은 태블릿 — 창의 높이는 상태 줄과 내비게이션 줄을 뺀 526이지만 태블릿이다
    expect(at({ width: 1007, height: 526 }, { width: 1007, height: 601 })).toBe(true);
    expect(at({ width: 780, height: 330 }, turned(PHONE))).toBe(false);
    expect(at({ width: 400, height: 752 }, turned(TAB_A7))).toBe(false);
    expect(at(PHONE, PHONE)).toBe(false);
  });

  it('글자 배율과 토스트가 같은 판단을 쓴다', () => {
    expect(read('../../../App.js')).toContain('const _isTablet = startedOnTablet();');
    expect(read('../../components/Toast.js')).toContain('const isTablet = startedOnTablet();');
  });
});

describe('화면 돌리기', () => {
  it('태블릿이면 돌게 풀고, 폰이면 아무것도 부르지 않는다', () => {
    const tab = load({ window: TAB_A7, screen: TAB_A7 }); tab.useTabletRotation();
    expect(tab.lock.mock.calls).toEqual([[{ screenOrientationConstantAndroid: 13 }]]);
    const phone = load({ window: PHONE, screen: PHONE }); phone.useTabletRotation();
    expect(phone.lock).not.toHaveBeenCalled();
  });

  it('돌아간 뒤에는 다시 부르지 않고, 접는 폰을 접으면 세로로 묶고 펴면 다시 푼다', () => {
    const open = { width: 690, height: 829 };
    const h = load({ window: open, screen: open }); h.useTabletRotation();
    h.resize(turned(open)); h.resize(open);
    expect(h.lock).toHaveBeenCalledTimes(1);
    h.resize({ width: 344, height: 882 }); h.resize(open);
    expect(h.lock.mock.calls.map(([o]) => o.screenOrientationConstantAndroid)).toEqual([13, 1, 13]);
    h.unmount(); expect(h.removed).toHaveBeenCalledTimes(1);
  });

  it('키보드가 뜬 채 돌리면 키보드를 내린다 — 옛 방향으로 비운 자리가 칸을 덮거나 지나치게 민다', () => {
    const h = load({ window: TAB_A7, screen: TAB_A7 }); h.useTabletRotation(); expect(h.dismiss).not.toHaveBeenCalled();
    h.resize({ ...TAB_A7, height: 1300 }); expect(h.dismiss).not.toHaveBeenCalled(); // 돌린 것이 아니면 그대로
    h.resize(turned(TAB_A7)); expect(h.dismiss).toHaveBeenCalledTimes(1);
    h.resize(TAB_A7); expect(h.dismiss).toHaveBeenCalledTimes(2);
  });

  it('한 번 못 풀었으면 다음에 화면이 바뀔 때 다시 푼다', async () => {
    const lock = jest.fn().mockRejectedValueOnce(new Error('no activity')).mockResolvedValue(undefined);
    const h = load({ window: TAB_A7, screen: TAB_A7, lock }); h.useTabletRotation();
    await new Promise((r) => setImmediate(r));
    h.resize(turned(TAB_A7)); h.resize(TAB_A7); expect(lock).toHaveBeenCalledTimes(2);
  });

  it('아이폰·아이패드에서는 손대지 않고, 이 기능이 없는 옛 앱에서도 앱이 죽지 않는다', () => {
    const ipad = load({ os: 'ios', window: { width: 744, height: 1133 }, screen: { width: 744, height: 1133 } }); ipad.useTabletRotation();
    expect(ipad.lock).not.toHaveBeenCalled();
    const old = load({ window: TAB_A7, screen: TAB_A7, missing: true });
    expect(() => old.useTabletRotation()).not.toThrow();
    expect(read('../../hooks/useTabletRotation.js')).not.toMatch(/^import .*expo-screen-orientation/m);
  });

  it('앱이 켜지면 온보딩보다 먼저 부른다', () => {
    expect(read('../../../App.js')).toMatch(/function Root\(\) \{\n {2}useTabletRotation\(\);/);
  });
});

describe('새 스토어 판의 플러그인', () => {
  jest.doMock('expo/config-plugins', () => ({ withAndroidManifest: (c) => c, withMainActivity: (c) => c, AndroidConfig: {} }));
  const plugin = require('../../../plugins/withTabletRotation');
  const KT = 'package x\n\nimport android.os.Build\nimport android.os.Bundle\n\nclass MainActivity : ReactActivity() {\n  override fun onCreate(savedInstanceState: Bundle?) {\n    setTheme(R.style.AppTheme);\n    super.onCreate(null)\n  }\n}\n';

  it('폰은 앱이 뜨기 전에 세로로 묶고, 화면이 바뀌면 다시 정한다', () => {
    const out = plugin.addRotation(KT);
    expect(out.indexOf('turnWithTablet(resources.configuration)')).toBeLessThan(out.indexOf('super.onCreate(null)'));
    expect(out).toMatch(/smallestScreenWidthDp >= 600\) ActivityInfo\.SCREEN_ORIENTATION_FULL_USER\s+else ActivityInfo\.SCREEN_ORIENTATION_PORTRAIT/);
    expect(out).toMatch(/super\.onConfigurationChanged\(newConfig\)\n\s+turnWithTablet\(newConfig\)/);
    expect(plugin.addRotation(out)).toBe(out);
  });

  it('매니페스트는 켜는 순간 홈 화면의 방향을 따른다 — 세로로 묶거나 처음부터 풀면 태블릿이나 폰이 시작 그림에서 한 번 돈다', () => {
    const activity = { $: { 'android:name': '.MainActivity', 'android:screenOrientation': 'portrait' } };
    jest.resetModules();
    jest.doMock('expo/config-plugins', () => ({ withAndroidManifest: (c, f) => { f({ modResults: {} }); return c; }, withMainActivity: (c) => c, AndroidConfig: { Manifest: { getMainActivityOrThrow: () => activity } } }));
    require('../../../plugins/withTabletRotation')({});
    expect(activity.$['android:screenOrientation']).toBe('behind');
  });

  it('틀이 바뀌어 넣을 자리가 없으면 빌드를 멈춘다', () => {
    expect(() => plugin.addRotation(KT.replace('super.onCreate(null)', 'super.onCreate(savedInstanceState)'))).toThrow(/super\.onCreate/);
  });

  it('JS와 같은 기준을 쓰고, 앱 설정에 들어 있고, 폰의 세로 고정은 그대로다', () => {
    expect(plugin.TABLET_MIN).toBe(load({ window: PHONE, screen: PHONE }).TABLET_MIN);
    const cfg = read('../../../app.config.js');
    expect(cfg).toContain("'./plugins/withTabletRotation'");
    expect(cfg).toContain("orientation: 'portrait'");
  });
});

describe('창(Modal)', () => {
  const files = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    if (e.isDirectory()) { if (e.name !== '__tests__') walk(path.join(dir, e.name)); } else if (e.name.endsWith('.js')) files.push(path.join(dir, e.name));
  });
  walk(path.join(__dirname, '../..')); files.push(path.join(__dirname, '../../../App.js'));
  // <Modal …> 여는 자리를 통째로 — 속성 값 안의 >(화살표 함수)에 속지 않게 중괄호 깊이를 센다
  const modals = files.flatMap((f) => {
    const s = fs.readFileSync(f, 'utf8');
    return [...s.matchAll(/<Modal\b/g)].map((m) => {
      let i = m.index, depth = 0;
      for (; i < s.length; i++) { if (s[i] === '{') depth++; else if (s[i] === '}') depth--; else if (s[i] === '>' && depth === 0) break; }
      return { where: `${path.basename(f)}:${s.slice(0, m.index).split('\n').length}`, tag: s.slice(m.index, i + 1), file: path.basename(f) };
    });
  });

  it('안드로이드 뒤로 가기로 닫힌다 — 문구를 따라 써야 풀리는 챌린지 창만 일부러 뺀다', () => {
    expect(modals.length).toBeGreaterThan(40);
    expect(modals.filter((m) => !m.tag.includes('onRequestClose')).map((m) => m.file)).toEqual(['ChallengeModal.js']);
  });

  it('설정 탭에서 아래로 올라오는 창은 목록이 길면 안에서 넘어간다 (가로로 든 작은 태블릿은 높이가 600dp)', () => {
    const s = read('../../screens/SettingsScreen.js');
    for (const v of ['FocusPicker', 'ColorPicker', 'HeaderBgPicker', 'StylePicker', 'FontPicker', 'GoalPicker', 'SchoolPicker', 'TodoDayPicker']) {
      const from = s.indexOf(`<Modal visible={show${v}}`);
      expect(s.slice(from, s.indexOf('</Modal>', from))).toContain('<ScrollView');
    }
  });

  it('결과 창은 위쪽만 넘어가고, 자기평가와 완료 단추는 늘 보이는 자리에 있다', () => {
    const s = read('../../screens/focus/ResultModal.js');
    const scroll = s.slice(s.indexOf('<ScrollView'), s.indexOf('</ScrollView>'));
    expect(scroll).toContain('점수 상세'); expect(scroll).not.toContain('오늘 공부 어땠나요?'); expect(s).toContain('S.selfRatingSheet, sheetMax(');
  });
});

describe('가로로 든 태블릿의 배치', () => {
  it('타이머 동그라미는 높이에 맞춰 줄고, 10인치 이상과 세로는 전과 같은 크기다', () => {
    const line = (name) => read('../../screens/FocusScreen.js').match(new RegExp(`const ${name} = (.*);`))[1];
    const size = (name, winW, winH) => {
      const isTablet = winW >= 600, isLandscape = isTablet && winW > winH;
      // eslint-disable-next-line no-new-func
      return new Function('isTablet', 'isLandscape', 'winW', 'winH', `const fitHeight = ${line('fitHeight')}; return ${line(name)};`)(isTablet, isLandscape, winW, winH);
    };
    for (const [w, h] of [[800, 1333], [1333, 800], [1180, 820], [1024, 768], [601, 1007], [360, 780]]) {
      expect(size('RING_SIZE', w, h)).toBe(w >= 600 ? Math.min(w * 0.38, 340) : Math.min(w - 72, 340));
    }
    // 8.7인치 가로(화면 1007x601, 상태 줄과 내비게이션 줄을 뺀 창은 526): 라운지 줄·카드 머리·단추·아래 탭까지 서고도 남는 크기
    expect(size('RING_SIZE', 1007, 526)).toBeLessThanOrEqual(526 - 350);
    expect(size('RING_SIZE', 1007, 526)).toBeGreaterThanOrEqual(160);
    expect(size('RING_SIZE_FULL', 1007, 526)).toBeLessThanOrEqual(526 - 320);
    expect(size('RING_SIZE_FULL', 1007, 526)).toBeGreaterThan(size('RING_SIZE', 1007, 526));
    expect(size('RING_SIZE_FULL', 1333, 800)).toBe(460);
  });

  it('잠금 화면과 챌린지 창은 가로에서 둘로 나뉘고, 세로와 폰은 전과 같다', () => {
    const app = read('../../../App.js'); const chal = read('../../screens/focus/ChallengeModal.js');
    expect(app).toContain('const wideLock = isTabletLock && winW > winH;');
    // 미는 도중에 돌리면 손잡이가 처음 자리로 — 이 줄은 「잠기지 않았으면 그리지 않는다」보다 앞에 있어야 한다(훅의 순서)
    const back = app.indexOf('useEffect(() => { slideX.setValue(0); slideOpacity.setValue(1); }, [wideLock]);');
    expect(back).toBeGreaterThan(0); expect(back).toBeLessThan(app.indexOf('if (!app.screenLocked) return null;'));
    expect(app).toMatch(/wideLock \? \(\s*<View style=\{\{ flexDirection: 'row'/);
    expect(app).toMatch(/position: 'absolute', left: 0, right: 0, bottom: Math\.max\(80, insets\.bottom \+ 40\) \}\}>\{slide\}/);
    expect(chal).toContain('const wide = winW >= 600 && winW > winH;');
  });

  it('「전체」 보기는 상태 줄과 아래 줄을 비우고 그린다', () => {
    const s = read('../../screens/FocusScreen.js'); const from = s.indexOf('<Modal visible={landscapeTimerOpen}');
    expect(s.slice(from, s.indexOf('</Modal>', from))).toContain('paddingTop: insets.top, paddingBottom: insets.bottom');
  });
  it('기기를 돌려도 집중 탭의 본문은 새로 만들어지지 않는다 — 적던 할 일과 오답이 창째 사라졌다', () => {
    const src = read('../../screens/FocusScreen.js');
    // 본문은 한 곳에만 그린다. 가로와 세로 갈래에 하나씩 두면 돌릴 때마다 그 안의 창이 닫힌다
    expect(src.match(/\{renderMainSections\(\)\}/g)).toHaveLength(1);
    expect(src.match(/ref=\{mainScrollRef\}/g)).toHaveLength(1);
    // 그 한 곳은 방향을 가르는 식(? :) 안이 아니다
    expect(src).toMatch(/\{\(timerViewMode !== 'full' \|\| isLandscape\) && \(\n\s*<View style=\{\{ flex: 1, flexDirection: isLandscape \? 'row' : 'column' \}\}>\n\s*<ScrollView ref=\{mainScrollRef\}/);
    // 할 일과 오답노트가 그 본문 안에 있다(다른 곳으로 옮기면 이 시험도 함께 본다)
    const main = src.slice(src.indexOf('const renderMainSections = '), src.indexOf('const renderSideSections = '));
    expect(main).toContain('<TodoSection ');
  });
});
