// 번역표를 찾는 규칙 · 언어를 정하는 규칙 · 나라별 시험 이름
import { I, setLanguage, currentLanguage } from '../runtime';
import { pluralIndex, FORMS } from '../plural';
import { matchLanguage, isKoreanTag, LANGUAGES, isReady } from '../languages';
import { resolveChoice, firstChoice } from '../boot';
import { examPresets, EXAMS, EXAMS_BY_REGION } from '../regional';

afterEach(() => setLanguage('ko'));

describe('번역문 만들기', () => {
  test('처음에는 한국어다 — 아무것도 정하지 않으면 원래 코드가 돈다', () => {
    expect(I.ko).toBe(true);
    expect(currentLanguage()).toBe('ko');
    expect(I.max(10)).toBe(10);
  });
  test('값·어순·수에 따른 말·중괄호', () => {
    setLanguage('en', { dict: { '{0} 중 {1}일': '{1} {1|day|days} of {0}', '{{0}}': '{{{0}}}', '{0}월 {1}일': '{0:mon} {1}', '3월@@mon': 'Mar', '{0}분': '{0:02}m' } });
    expect(I.t('{0} 중 {1}일', 7, 1)).toBe('1 day of 7');
    expect(I.t('{0} 중 {1}일', 7, 3)).toBe('3 days of 7');
    expect(I.t('{0}월 {1}일', 3, 9)).toBe('Mar 9');
    expect(I.t('{0}분', 5)).toBe('05m');
    expect(I.t('{{0}}', 'x')).toBe('{x}');
  });
  test('빠진 번역은 영어로, 영어도 없으면 뜻표시를 뗀 원문', () => {
    setLanguage('ja', { dict: { 가: 'A' }, fallback: { 나: 'B' } });
    expect([I.t('가'), I.t('나'), I.t('다@@view')]).toEqual(['A', 'B', '다']);
  });
  test('번역하지 못한 값이 들어와도 템플릿 문자열과 같다', () => {
    setLanguage('en', { dict: { '{0}!': '{0}!' } });
    [undefined, null, 0, false, 'a', 1.5].forEach(v => expect(I.t('{0}!', v)).toBe(`${v}!`));
  });
  test('화면 자식 — null·false는 안 그리고, 글자뿐이면 글자 하나로', () => {
    setLanguage('en', { dict: { '총 {0}{1}': 'Total {0}{1}' } });
    expect(I.tx('총 {0}{1}', 3, false)).toBe('Total 3');
    expect(I.tx('총 {0}{1}', 0, null)).toBe('Total 0');
  });
  test('시각 — 24시간을 쓰는 나라와 AM/PM을 쓰는 나라', () => {
    setLanguage('de', {});
    expect([I.clock(0, 5), I.clock(21, 30)]).toEqual(['00:05', '21:30']);
    setLanguage('en', { dict: { '오전@@clock': 'AM', '오후@@clock': 'PM', '{0} {1}시 {2}분@@clock': '{1}:{2} {0}' } });
    expect([I.clock(0, 5), I.clock(12), I.clock(21, 30)]).toEqual(['12:05 AM', '12:00 PM', '9:30 PM']);
  });
  test('수에 따른 말 — 러시아어·폴란드어·아랍어', () => {
    expect([1, 2, 5, 11, 21, 22, 25].map(n => pluralIndex('ru', n))).toEqual([0, 1, 2, 2, 0, 1, 2]);
    expect([1, 2, 5, 12, 21, 22].map(n => pluralIndex('pl', n))).toEqual([0, 1, 2, 2, 2, 1]);
    expect([0, 1, 2, 3, 11, 100].map(n => pluralIndex('ar', n))).toEqual([0, 1, 2, 3, 4, 5]);
    expect(pluralIndex('en', '3')).toBe(1);
    expect(pluralIndex('en', '1')).toBe(0);
    Object.keys(FORMS).forEach(l => expect(LANGUAGES.some(x => x.id === l)).toBe(true));
  });
});

describe('언어 정하기', () => {
  test('폰의 표시를 우리 언어로', () => {
    const cases = { pt_BR: 'pt-BR', 'pt-PT': 'pt', pt: 'pt', 'pt-AO': 'pt', ko_KR: 'ko', 'ko-KR': 'ko', en_US: 'en', 'ja-JP': 'ja', zh_TW: 'zh-Hant', 'zh_TW_#Hant': 'zh-Hant', 'zh-Hant-HK': 'zh-Hant', 'zh-Hans-CN': 'zh-Hans', zh_CN: 'zh-Hans', 'yue-Hant-HK': 'zh-Hant', in_ID: 'id', id_ID: 'id', 'pt-BR': 'pt-BR', es_419: 'es', sv_SE: 'en', '': 'en' };
    Object.entries(cases).forEach(([tag, id]) => expect([tag, matchLanguage(tag)]).toEqual([tag, id]));
  });
  test('아랍어는 화면 방향을 확인하기 전이라 영어로 연다', () => {
    expect(isReady('ar')).toBe(false);
    expect(matchLanguage('ar_EG')).toBe('en');
    expect(resolveChoice('ar', 'ar_EG')).toBe('en');
  });
  test('한국어 폰인가', () => {
    expect(['ko', 'ko_KR', 'ko-KP'].every(isKoreanTag)).toBe(true);
    expect(['kok_IN', 'en_KR', '', null].some(isKoreanTag)).toBe(false);
  });
  test('고른 언어가 폰의 언어보다 먼저다. 모르는 값이면 폰의 언어', () => {
    expect(resolveChoice('ko', 'en_US')).toBe('ko');
    expect(resolveChoice('ja', 'en_US')).toBe('ja');
    expect(resolveChoice('auto', 'th_TH')).toBe('th');
    expect(resolveChoice('??', 'th_TH')).toBe('th');
  });
  const store = data => ({ getItem: async k => (k in data ? data[k] : null) });
  test('한국어로 쓰던 사람은 영어 폰이어도 한국어 그대로다', async () => {
    expect(await firstChoice(store({ '@yeolgong/settings': '{"onboardingDone":true}' }))).toBe('ko');
  });
  test('처음 쓰는 사람은 폰의 언어로, 정해 둔 것이 있으면 그것으로', async () => {
    expect(await firstChoice(store({}))).toBe('auto');
    expect(await firstChoice(store({ '@yeolgong/settings': '{"onboardingDone":false}' }))).toBe('auto');
    expect(await firstChoice(store({ '@yeolgong/uiLanguage': 'ja', '@yeolgong/settings': '{"onboardingDone":true}' }))).toBe('ja');
  });
  test('저장소를 못 읽으면 정하지 않는다(다음에 다시 본다)', async () => {
    expect(await firstChoice({ getItem: async () => { throw new Error('x'); } })).toBe(null);
    expect(await firstChoice(store({ '@yeolgong/settings': '{깨짐' }))).toBe(null);
  });
});

describe('나라별 시험 이름', () => {
  test('언어마다 있고, 겹치거나 너무 길지 않다', () => {
    LANGUAGES.filter(l => l.id !== 'ko').forEach(({ id }) => {
      expect([id, !!EXAMS[id]]).toEqual([id, true]);
      Object.values(EXAMS[id]).forEach((list) => {
        expect(new Set(list).size).toBe(list.length); // 화면의 key로 쓴다
        list.forEach(x => expect([x, [...x].length <= 18]).toEqual([x, true]));
      });
    });
  });
  test('지역마다 따로 적은 표도 칸이 다 있고, 겹치거나 너무 길지 않다', () => {
    Object.entries(EXAMS_BY_REGION).forEach(([key, table]) => {
      const [, lang, region] = /^(.+)-([A-Z]{2})$/.exec(key) || [];
      expect([key, !!EXAMS[lang], !!region]).toEqual([key, true, true]);
      expect(Object.keys(table)).toEqual(['middle', 'high', 'univ', 'prep']);
      Object.values(table).forEach((list) => {
        expect([key, new Set(list).size, list.length >= 3]).toEqual([key, list.length, true]);
        list.forEach(x => expect([x, [...x].length <= 20]).toEqual([x, true]));
      });
    });
  });
  test('같은 말을 써도 폰의 지역에 맞는 시험 이름을 낸다', () => {
    const names = (school, region) => examPresets(school, region).map(e => e.label);
    setLanguage('en', {});
    expect(names('high', 'IN')).toEqual(['Board exam', 'JEE', 'NEET', 'CUET']);
    expect(names('high', 'NG')).toEqual(['WAEC', 'JAMB', 'NECO', 'Mock exam']);
    expect(names('high', 'IE')).toEqual(['Finals', 'Midterms', 'Mock exam', 'Entrance exam']); // 따로 적지 않은 나라는 언어의 것
    expect(names('high', '')).toEqual(['Finals', 'Midterms', 'Mock exam', 'Entrance exam']);
    setLanguage('es', {});
    expect([names('high', 'ES')[0], names('high', 'PE')[0], names('high', 'CO')[0]]).toEqual(['Selectividad', 'Examen de admisión', 'ICFES']);
    setLanguage('zh-Hant', {});
    expect([names('high', 'HK')[0], names('high', 'TW')[0]]).toEqual(['DSE', '學測']);
  });
  test('학교급에 맞게 고른다', () => {
    setLanguage('tr', {});
    expect(examPresets('high')[0]).toEqual({ label: 'YKS', date: null });
    expect(examPresets('elementary_upper')[0].label).toBe('LGS');
    expect(examPresets('exam_prep')[0].label).toBe('KPSS');
  });
});

describe('짧은 길이와 좁은 칸', () => {
  test('h·m이 낯선 언어는 그 나라 글자로', () => {
    setLanguage('en', {}); expect([I.hm(2, 5), I.hm(2, 0), I.hm(0, 0)]).toEqual(['2h 5m', '2h', '0m']);
    setLanguage('ru', {}); expect(I.hm(2, 5)).toBe('2ч 5м');
    // 앱 화면의 짧은 길이 — 분만 있을 때 「50m」는 유럽에서 50미터로 읽힌다. 좁은 위젯은 짧은 꼴 그대로(hm)
    const short = (l, h, m) => { setLanguage(l, tablesFor(l)); return [I.short(h, m), I.hm(h, m)]; };
    expect(['es', 'de', 'ru', 'id', 'ja', 'th'].map((l) => short(l, 0, 50))).toEqual([['50 min', '50min'], ['50 min', '50min'], ['50 мин', '50м'], ['50 mnt', '50m'], ['50分', '50m'], ['50 นาที', '50m']]);
    expect([short('es', 1, 20), short('ko', 0, 50), short('ko', 1, 20)]).toEqual([['1h 20min', '1h 20min'], ['50m', '50m'], ['1h 20m', '1h 20m']]);
    // 프랑스어는 「1 h 20」 — 뒤의 분에는 글자를 붙이지 않는다. 분만 있으면 붙인다
    expect([short('fr', 1, 20), short('fr', 2, 0), short('fr', 0, 50)]).toEqual([['1 h 20', '1 h 20'], ['2 h', '2 h'], ['50\u00a0min', '50min']]);
  });
  test('통계 「요일별 공부량」의 시간은 한국어에서 가려지지 않는다 — 태블릿이나 큰 글자에서 「10h 45m」이 안 들면 두 줄로 꺾인다', () => {
    const [line] = require('fs').readFileSync('src/screens/StatsScreen.js', 'utf8').match(/<Text[^>]*S\.barTime[^>]*>/);
    expect(line).not.toMatch(/numberOfLines/); // 한 줄로 묶는 것은 글자를 줄여 맞추는 다른 언어뿐이다(I.fit)
    setLanguage('ko', {}); expect(I.fit).toBeNull();
    setLanguage('de', tablesFor('de')); expect(I.fit.numberOfLines).toBe(1);
  });
  test('쓴 사람의 한마디는 그 나라 따옴표로 감싼다 — 한국어는 그대로', () => {
    const say = (l) => { setLanguage(l, tablesFor(l)); return I.quote('한 걸음'); };
    expect(['ko', 'de', 'ja', 'ru', 'zh-Hans'].map(say)).toEqual(['"한 걸음"', '„한 걸음“', '「한 걸음」', '«한 걸음»', '“한 걸음”']);
  });
  // 「D-24」는 한국과 K팝을 아는 사람의 표기다 — 일본·대만 화면을 읽은 교정자들이 모두 낯설다고 했다 (2026-12-27)
  test('시험까지 남은 날은 그 나라 말로 — 한국어는 그대로', () => {
    const { tablesFor } = require('../tables');
    const seen = (lang) => { setLanguage(lang, tablesFor(lang)); return [324, 1, 0, -3].map(I.dday); };
    expect(seen('ko')).toEqual(['D-324', 'D-1', 'D-Day', 'D+3']);
    expect(I.examList()).toBe('D-Day');
    expect(seen('en')).toEqual(['324 days', '1 day', 'Today', '3 days ago']);
    expect(I.examList()).toBe('Exams');
    // 글자-숫자 꼴이 그 나라의 보통 표기인 곳은 그대로다
    expect(seen('fr')).toEqual(['J-324', 'J-1', 'Jour J', 'J+3']);
    expect(seen('id')).toEqual(['H-324', 'H-1', 'Hari H', 'H+3']);
    expect(seen('ru')).toEqual(['324 дня', '1 день', 'Сегодня', '3 дня назад']);
    const { LANGUAGES } = require('../languages');
    LANGUAGES.filter(l => l.id !== 'ko').forEach(({ id }) => {
      const [far, near, today, past] = seen(id);
      expect([id, /324/.test(far), /1/.test(near), /\d/.test(today), /3/.test(past)]).toEqual([id, true, true, false, true]);
      expect([id, new Set([far.replace('324', '3'), past]).size]).toEqual([id, 2]); // 남은 날과 지난 날이 같은 글이면 안 된다
      expect([id, [far, near, today, past, I.examList()].filter(s => /D-?Day|[\uac00-\ud7a3]|[{}|]/i.test(s))]).toEqual([id, []]);
    });
    setLanguage('ko', {});
  });
  test('번역문과 위젯 이름에 한국식 D-Day·D-14가 남지 않는다', () => {
    const fs = require('fs'), path = require('path'), root = path.resolve(__dirname, '../../..');
    const left = [];
    const look = (name, text) => text.split(/\r?\n/).forEach((line) => { const m = /\bD-?Day\b|\bD[-+]\d+/i.exec(line.replace(/^"[^"]*":/, '').replace(/^(source|[\w-]+)\t/, '')); if (m) left.push(`${name}: …${line.slice(Math.max(0, m.index - 20), m.index + 40)}`); });
    for (const f of fs.readdirSync(path.join(root, 'src/i18n/locales')).filter((x) => x.endsWith('.json'))) Object.values(JSON.parse(fs.readFileSync(path.join(root, 'src/i18n/locales', f), 'utf8'))).forEach((v) => look(f, v));
    for (const f of fs.readdirSync(path.join(root, 'i18n/native/texts')).filter((x) => x.endsWith('.tsv') && x !== 'source.tsv')) look(f, fs.readFileSync(path.join(root, 'i18n/native/texts', f), 'utf8'));
    expect(left).toEqual([]);
  });
  test('화면·위젯은 남은 날을 스스로 만들지 않고, 아이폰 위젯도 같은 글을 쓴다', () => {
    const fs = require('fs'), path = require('path');
    const root = path.resolve(__dirname, '../../..');
    const { LANGUAGES } = require('../languages');
    const files = fs.readdirSync(path.join(root, 'src'), { recursive: true }).map(String).filter(n => n.endsWith('.js') && !/__tests__|i18n/.test(n));
    const own = files.filter(n => /`\s?D[-+]\$\{/.test(fs.readFileSync(path.join(root, 'src', n), 'utf8')));
    expect(own).toEqual([]);
    const swift = fs.readFileSync(path.join(root, 'targets/widgets/L10n.swift'), 'utf8').replace(/\r/g, '');
    LANGUAGES.filter(l => l.id !== 'ko' && l.ready !== false).forEach(({ id }) => {
      const block = swift.split(`let ${id.replace('-', '')}Words: [String: String] = [`)[1].split('\n    ]')[0];
      const words = JSON.parse(fs.readFileSync(path.join(root, 'src/i18n/locales', `${id}.json`), 'utf8'));
      const app = ['D-{0}@@dday', 'D-Day@@dday', 'D+{0}@@dday'].map(k => words[k]);
      const phone = ['D-{0}', 'D-DAY', 'D+{0}'].map(k => (block.split('\n').find(l => l.trim().startsWith(`"${k}": `)) || '').replace(/^\s*"[^"]*": "/, '').replace(/",$/, ''));
      expect([id, phone]).toEqual([id, app]);
    });
    expect(fs.readFileSync(path.join(root, 'targets/widgets/SharedData.swift'), 'utf8')).toMatch(/func ddayLabel[\s\S]{0,120}L\("D-DAY"\)[\s\S]{0,80}L\("D-\{0\}", n\) : L\("D\+\{0\}", -n\)/);
  });
  test('해까지 있는 날짜도 그 나라 순서로 — 한국어와 모르는 글은 그대로', () => {
    const { tablesFor } = require('../tables');
    const at = (id) => { setLanguage(id, tablesFor(id)); return I.ymd('2026-12-05'); };
    expect(I.ymd('2026-12-05')).toBe('2026-12-05');
    expect({ en: at('en'), de: at('de'), ru: at('ru'), pl: at('pl'), nl: at('nl'), tr: at('tr'), es: at('es'), vi: at('vi'), ja: at('ja'), 'zh-Hant': at('zh-Hant') }).toEqual({
      en: 'Dec 5, 2026', de: '5.12.2026', ru: '05.12.2026', pl: '5.12.2026', nl: '5-12-2026', tr: '5 Ara 2026', es: '5/12/2026', vi: '5/12/2026', ja: '2026/12/5', 'zh-Hant': '2026/12/5',
    });
    expect(I.ymd('')).toBe('');
    expect(I.ymd(undefined)).toBeUndefined();
    setLanguage('ko');
  });

  test('화면은 저장된 날짜 글자를 그대로 적지 않는다', () => {
    const fs = require('fs'), path = require('path');
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.name === '__tests__' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
    const bad = ['screens', 'components'].flatMap((d) => walk(path.join(__dirname, '../..', d)))
      .flatMap((file) => fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((line) => /(^|>)\s*\{\w+\.date\}/.test(line) || /subtitle=\{today\}/.test(line)).map((line) => `${path.basename(file)}: ${line.trim().slice(0, 60)}`));
    expect(bad).toEqual([]);
  });

  test('백분율은 그 나라 자리로 — 화면과 위젯은 스스로 %를 붙이지 않고, 막대 길이는 늘 숫자%', () => {
    const { tablesFor } = require('../tables');
    const at = (id) => { setLanguage(id, tablesFor(id)); return I.pct(75); };
    expect([at('tr'), at('fr'), at('en'), at('de'), at('ko')]).toEqual(['%75', '75\u00a0%', '75%', '75\u00a0%', '75%']);
    setLanguage('ko');
    const fs = require('fs'), path = require('path'), root = path.join(__dirname, '../../..');
    const files = fs.readdirSync(path.join(root, 'src'), { recursive: true }).map(String).filter((n) => /^(screens|components|widgets)/.test(n) && n.endsWith('.js') && !/__tests__/.test(n));
    const lines = files.flatMap((n) => fs.readFileSync(path.join(root, 'src', n), 'utf8').split(/\r?\n/).map((line) => [n, line.trim()]));
    // 글자로 나가는 자리: {값}%< · ({값}%) · 줄 하나가 {값}% · `${값}%` (막대 길이와 자리는 뺀다)
    const own = lines.filter(([, l]) => /\}%(<|\)|$)/.test(l) || (/`\$\{[^`]*\}%`/.test(l) && !/(width|left|right|top|bottom|height|[xy][12]|cellPct)\s*[:=]/.test(l)));
    expect(own.filter(([, l]) => !/[가-힣]/.test(l.replace(/\/\/.*$/, ''))).map(([n, l]) => `${n}: ${l.slice(0, 80)}`)).toEqual([]);
    expect(lines.filter(([, l]) => /(width|left|height):[^,;]*I\.pct/.test(l))).toEqual([]);
    const swift = fs.readFileSync(path.join(root, 'targets/widgets/SharedData.swift'), 'utf8');
    expect(swift).toMatch(/func pctLabel[\s\S]*?"tr"[\s\S]*?%[\s\S]*?"fr"[\s\S]*?"de"/);
    for (const n of fs.readdirSync(path.join(root, 'targets/widgets')).filter((x) => x.endsWith('.swift') && x !== 'SharedData.swift')) expect(fs.readFileSync(path.join(root, 'targets/widgets', n), 'utf8')).not.toMatch(/\)%"/);
  });

  test('한국어에는 줄이는 속성이 붙지 않는다', () => {
    setLanguage('de', {}); expect(I.fit.numberOfLines).toBe(1);
    expect(I.fit2.numberOfLines).toBe(2); expect(I.seg).toMatchObject({ flex: undefined, flexGrow: 1, flexBasis: 'auto' });
    // 두 줄로 나뉘어도 「277h 48m」은 한 덩이다
    expect([I.whole('Effective 277h 48m'), I.whole('Эффективно 277ч 48м'), I.whole('21 days to go')]).toEqual(['Effective 277h\u00a048m', 'Эффективно 277ч\u00a048м', '21 days to go']);
    setLanguage('ko', {}); expect([I.fit, I.fit2, I.seg]).toEqual([null, null, null]);
    expect(I.whole('순공 277h 48m')).toBe('순공 277h 48m');
  });

  const { tablesFor } = require('../tables');
  // 스페인어처럼 숫자와 단위를 띄어 적는 말에서 「2 h 49」 다음 줄에 「min」만 떨어졌다 (2026-12-27)
  test('띄어 적는 단위도 숫자와 한 덩어리로 묶인다', () => {
    setLanguage('es', tablesFor('es'));
    expect([I.whole('Tiempo efectivo 2 h 49 min'), I.whole('Tiempo efectivo 49 min'), I.whole('Efektif 4j 11m'), I.whole('3 sesiones')])
      .toEqual(['Tiempo efectivo 2\u00a0h\u00a049\u00a0min', 'Tiempo efectivo 49\u00a0min', 'Efektif 4j\u00a011m', '3 sesiones']);
  });

  test('「지난주」를 문장 가운데에 넣을 때는 소문자로 — 독일어와 문장 첫머리는 그대로', () => {
    const line = (id) => { setLanguage(id, tablesFor(id)); return I.t('{0} 대비', I.t('지난주')); };
    expect(['en', 'es', 'fr', 'id', 'pt', 'de', 'tr', 'nl'].map(line)).toEqual(['vs. last week', 'vs. semana pasada', 'vs sem. dernière', 'vs. minggu lalu', 'vs. semana passada', 'vs. Vorwoche', 'Geçen hafta ile fark', 'T.o.v. vorige week']);
    setLanguage('ko', {}); expect(I.t('{0} 대비', '지난주')).toBe('지난주 대비');
  });
});

describe('다른 언어의 화면에서 걸리던 것 (2026-12-26)', () => {
  const { tablesFor } = require('../tables');
  const use = (id) => setLanguage(id, tablesFor(id));
  afterEach(() => setLanguage('ko'));

  test('맨 위 등급은 한국어에서만 SS — 유럽에서는 나치 친위대로 읽힌다. id와 셈은 그대로', () => {
    const { getTier, TIERS } = require('../../constants/presets');
    expect([getTier(103).label, getTier(103).id]).toEqual(['SS', 'SS']);
    use('de'); expect([getTier(103).label, getTier(103).id, getTier(99).label]).toEqual(['S++', 'SS', 'S+']);
    expect(TIERS.map((t) => t.label)).toEqual(['S++', 'S+', 'S', 'A', 'B', 'C']);
    const fs = require('fs'), path = require('path'), dir = path.join(__dirname, '../locales');
    fs.readdirSync(dir).filter((n) => /^[a-z]{2}(-[A-Za-z]+)?\.json$/.test(n)).forEach((n) => expect([n, Object.values(JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'))).filter((v) => /(^|[^A-Za-z])SS([^A-Za-z]|$)/.test(v))]).toEqual([n, []]));
  });

  test('날짜와 요일 — 한국어는 그대로, 다른 언어는 그 나라 순서로 적고 괄호 앞을 띈다', () => {
    expect([I.mdw('2026-12-22'), I.mdw('2025-12-22', 2026), I.mdw('')]).toEqual(['12/22(화)', '2025/12/22(월)', '']);
    use('en'); expect([I.mdw('2026-12-22'), I.mdw('2025-12-22', 2026)]).toEqual(['Dec 22 (Tue)', 'Dec 22, 2025 (Mon)']);
    use('es'); expect(I.mdw('2026-12-22')).toBe('22/12 (mar)');
    use('ja'); expect([I.mdw('2026-12-22'), I.hh(6), I.of(3, 12)]).toEqual(['12/22(火)', '6', '(3/12)']);
    use('zh-Hans'); expect([I.mdw('2026-12-06'), `${I.hh(6)}点`, I.of(0, 12)]).toEqual(['12/6（日）', '6点', '（0/12）']);
    use('de'); expect(I.hh(6)).toBe('06');
    use('ko'); expect([I.hh(6), I.of(3, 12)]).toEqual(['06', '(3/12)']);
  });

  test('주간 칸의 이름 — 한국어는 그대로, 다른 언어는 긴 낱말이 드는 크기로 줄이고 두 낱말은 두 줄로', () => {
    const { weekBlockName } = require('../../utils/format');
    expect(weekBlockName('외국어 영역', 34, 45)).toEqual({ text: '외국어 영역', style: null, lines: 1 });
    use('en');
    expect(weekBlockName('Math', 34, 45)).toMatchObject({ style: { fontSize: 10 }, lines: 1 });
    expect(weekBlockName('Science', 34, 45).style.fontSize).toBeLessThan(10);
    expect(weekBlockName('Social Studies', 34, 45)).toMatchObject({ lines: 2 });
    // 아이폰 글꼴은 이 셈보다 4~12% 넓다. 화면이 폭을 1.15로 나눠 넘긴다 — 그러지 않으면 「Engli…」로 잘린다(PlannerScreen nameFit)
    const ios = (name) => weekBlockName(name, 39 / 1.15, 60);
    for (const [name, em] of [['English', 3.9], ['Spanish', 4.32], ['History', 3.97], ['Physics', 4.14]]) {
      const { style, lines } = ios(name); // em: 아이폰으로 찍은 화면에서 잰 폭 ÷ 글자 크기
      if (lines === 1) expect([name, em * style.fontSize <= 39]).toEqual([name, true]);
    }
    // 태국어·힌디어 — 위아래 부호를 글자로 세면 7까지 작아졌다. 숫자는 안드로이드 굵은 글씨에서 잰 폭 ÷ 글자 크기
    for (const [name, em] of [['फ़िज़िक्स', 3.55], ['इंग्लिश', 2.61], ['ภาษาไทย', 4.31], ['ฟิสิกส์', 2.65], ['อังกฤษ', 3.17]]) {
      const { fontSize } = weekBlockName(name, 39, 60).style;
      expect([name, fontSize >= 8, em * fontSize <= 39]).toEqual([name, true, true]);
    }
    expect(weekBlockName('फ़िज़िक्स', 39, 60).style.fontSize).toBe(10);
    const planner = require('fs').readFileSync(require('path').resolve(__dirname, '../../screens/PlannerScreen.js'), 'utf8');
    expect(planner).toMatch(/weekBlockName\(label, \(DAY_W - 12\) \/ \(Platform\.OS === 'ios' \? 1\.15 : 1\) \/ fontScale, h \/ fontScale, /);
    expect(weekBlockName('Social Studies', 34, 30)).toMatchObject({ lines: 1 }); // 낮은 칸에는 두 줄이 안 들어간다
    expect(weekBlockName('Naturwissenschaften', 34, 45).style.fontSize).toBe(7);
  });

  test('주간의 좁은 칸 — 이름이 다 안 들어가면 앞말이 같은 과목은 갈리는 뒷말을 보인다', () => {
    const { weekBlockName } = require('../../utils/format'), { madeIn } = require('../ownNames');
    const shown = (names, width = 33, height = 40) => names.map((n) => weekBlockName(n, width, height, names).text);
    use('vi');
    const vi = ['Tiếng Hàn', 'Toán', 'Tiếng Anh', 'Khoa học'];
    expect(shown(vi)).toEqual(['Hàn', 'Toán', 'Anh', 'Khoa học']);
    expect(shown(vi, 33, 60)).toEqual(vi); // 두 줄이 드는 높은 칸
    expect(shown(vi, 70)).toEqual(vi); // 한 줄에 다 들어가는 넓은 칸
    expect(shown(['Tiếng Anh', 'Toán'])).toEqual(['Tiếng Anh', 'Toán']); // 헷갈릴 과목이 없다
    expect(shown(['Unit 1', 'Unit 2'], 20)).toEqual(['Unit 1', 'Unit 2']); // 숫자만 남으면 무슨 과목인지 모른다
    // 앱이 지어 주는 과목 이름 — 어느 말이든 한 줄뿐인 좁은 칸의 첫 낱말이 서로 다르다 (vi · id · it · fr에 앞말이 같은 과목이 있다)
    LANGUAGES.filter((l) => l.id !== 'ko').forEach(({ id }) => {
      use(id);
      const first = shown([...new Set(madeIn(id).filter(([kind]) => kind === 'subject').map(([, , n]) => n))], 33, 36).map((t) => t.split(' ')[0]);
      expect([id, first.filter((w, i) => first.indexOf(w) !== i)]).toEqual([id, []]);
    });
  });

  test('유럽 말의 문장은 물결표로 끝나지 않는다', () => {
    ['en', 'de', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'pt-BR', 'ru', 'tr', 'hi'].forEach((id) => {
      expect([id, Object.values(tablesFor(id)[0] || tablesFor(id)).filter((v) => typeof v === 'string' && /[^\d\s]~\s*$/m.test(v))]).toEqual([id, []]);
    });
  });
});
