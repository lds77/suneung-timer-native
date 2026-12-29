// 앱이 지어 준 이름이 언어를 따라가게 한다 (2026-12-27)
//
// 기본 과목(국어·수학), 예시 계획(저녁 식사·취침), 할 일 칸(오늘·이번주), 처음 타이머(45분), 단추로 고른 디데이(기말고사)는 앱이 그때의 언어로 지어 저장해 둔 이름이다.
// 언어를 바꾸면 이 이름들만 옛 언어로 남아, 바꾼 사람에게는 번역이 덜 된 것처럼 보였다(사용자 폰: 영어로 바꿨는데 과목과 계획이 한글).
//
// 규칙
//   1) 바로 전까지 쓰던 언어로 앱이 지은 이름과 글자가 똑같을 때만 새 언어로 바꾼다. 손으로 고친 이름은 그대로다
//   2) 바꾼 것에는 처음 이름을 함께 적는다(own: l 처음 언어 · n 처음 이름 · as 지금 보이는 이름). 돌아오면 번역을 거꾸로 하지 않고 처음 이름을 쓴다
//   3) 지난 기록은 고쳐 쓰지 않는다. 보일 때만 읽어 준다(pastName)
//   4) 한국어로만 쓰는 사람의 자료는 읽기만 하고 그대로 돌려준다(같은 객체)
//   5) 손으로 지은 이름이 새 언어의 앱 이름과 글자가 같으면(한국어 화면에서 적은 「Math」) 그것도 own에 적어 둔다 — 안 적으면 돌아올 때 「수학」으로 바뀐다
//   6) 번호 없이 이름만 든 타이머의 공부는 이름이 같은 과목에 적힌다. 이름을 바꾸기 전에 재던 과목의 번호를 이어 두고(own.s — 돌아오면 뗀다),
//      새 이름이 다른 과목의 이름이면 바꾸지 않는다 — 「수학」이 「Math」가 되어, 손으로 만든 「Math」 과목에 공부가 적혔다 (2026-12-29)
//
// ★해외판이 나간 뒤에 KINDS나 SPOKEN의 번역을 고치면 옛 말을 PAST에 적을 것★ — 안 적으면 그 말로 지은 이름이 손으로 지은 것으로 보여 더는 따라가지 않는다.
//   내보낸 이름은 __tests__/ownNamesFrozen.json에 적혀 있고(scripts/own-names.js), 못 알아보게 되면 테스트가 어느 말인지 알려 준다
//
// ★한국 학생의 「국어·영어」는 번역표를 쓰지 않는다★ — 표의 「국어」는 그 나라의 국어 시간(영어판 English · 힌디어판 हिंदी)이라,
//   그대로 쓰면 국어를 공부한 기록이 영어 기록으로 읽힌다. 「한국어」와 「영어」라는 뜻으로 따로 적는다.
import { currentLanguage, I } from './runtime';
import { tablesFor } from './tables';
import { englishFor } from './english';
import { phoneRegion } from './boot';

// 할 일 칸의 처음 이름 — 저장할 때는 언어와 상관없이 이 글자로 적고(「이름을 안 바꿨다」는 표시), 보일 때 번역한다. 「D-Day」 칸과 같은 방식
export const TODAY_LIST = '오늘';
export const WEEK_LIST = '이번주';

const SPOKEN = {
  국어: { en: 'Korean', ja: '韓国語', 'zh-Hant': '韓文', 'zh-Hans': '韩语', th: 'ภาษาเกาหลี', vi: 'Tiếng Hàn', id: 'B. Korea', ms: 'Bahasa Korea', tr: 'Korece', hi: 'कोरियाई', es: 'Coreano', pt: 'Coreano', 'pt-BR': 'Coreano', it: 'Coreano', fr: 'Coréen', de: 'Koreanisch', nl: 'Koreaans', ru: 'Корейский', pl: 'Koreański', ar: 'الكورية' },
  영어: { en: 'English' }, // 다른 언어의 표에서는 「영어」가 이미 영어라는 뜻이다. 영어판만 「Foreign Language」
};

const SUBJECT = ['국어', '수학', '영어', '과학', '사회', '한국사', '기타', '전공', '교양', '자격증', '행정학', '행정법', '이론', '문제풀이', '모의고사'];
export const KINDS = {
  subject: SUBJECT,
  block: [...SUBJECT, '독서', '야간자율학습', '점심 식사', '저녁 식사', '취침', '학교', '학원', '과외', '운동', '식사', '출근/아르바이트', '이동'],
  timer: [...SUBJECT, '탐구', '자유', '뽀모 10+5', '뽀모 15+5', '뽀모 25+5', '뽀모 50+10', '15분', '20분', '25분', '30분', '45분', '90분', '1시간', '2시간'],
  dday: ['중간고사', '기말고사', '모의고사', '원서접수', '전국연합', '졸업', '필기시험', '실기시험', '면접', '경시대회'], // 처음 안내와 플래너의 단추. 수능은 아래 SUNEUNG
};
// 별표를 누르거나 연속모드를 저장해 타이머에 담길 수 있는 앱의 이름(한국어) — 루틴·공부법과 그 항목(SubjectsScreen), 즐겨찾기 편집의 칩, 연속모드 낱말, 계획에서 시작한 타이머.
// 번역표에 있는 말을 모두 앱의 이름으로 보면, 단추 글자와 같은 「시작」이라는 타이머까지 바뀐다. 새로 만들면 여기에도 적는다(테스트가 알려 준다)
const STARRED = new Set([
  ...KINDS.block,
  '방과후 기본', '빠르게 끝내기', '독서 + 공부', '집중 모드', '주말/방학', '평일 기본', '시험 집중', '주말/휴일', '수능 올인', '단과 몰입', '시험 기간', '과제 집중', '집중 학습', '문제풀이 집중',
  '숙제', '복습', '사회/과학', '역사', '탐구 1', '탐구 2', '전공 2', '과제', '핵심 과목', '보조 과목', '오답 정리', '암기',
  '두뇌 워밍업', '미션 스프린트', '소리 + 묵독', '인터리빙 학습', '40-10 법칙', '시험 루프', '52-17 법칙', '울트라디안 90', '하드 스타트',
  '쉬운 과목', '어려운 과목', '미션 1', '미션 2', '미션 3', '소리내어 읽기', '묵독', '과목 A', '과목 B', '집중', '완전 휴식', '문제 풀기', '채점/오답', '깊은 집중',
  '3분 어택', '5분 어택', '10분 어택', '5분', '40분', '60분', '80분', '120분', '탐구1', '탐구2', '제2외국어', '자유공부',
  '공부', '휴식', '점심', '저녁', '쉬는시간', '쉬는 시간', '연속모드', '타임어택', '다같이 집중',
]);
// 내보낸 뒤에 고친 옛 번역 — { 언어: { 한국어 열쇠: ['옛 말'] } }. 알아보기만 하고 새로 지을 때는 쓰지 않는다
export const PAST = {};
const SUNEUNG = /^수능( \d{4})?$/; // 디데이 프리셋(utils/suneungDate). 한국의 시험 이름이라 뜻을 옮기지 않고 소리대로

// 영어는 나라에 따라 Math와 Maths다 — 지을 때는 폰의 지역 것(mine)으로, 알아볼 때는 둘 다 본다(다른 나라에서 만든 백업·지역을 바꾼 폰).
// 한 번만 만든다: 부를 때마다 표를 새로 베끼면 옛 기록이 많은 사람의 통계가 멈칫한다
let en = null;
const english = () => { const base = tablesFor('en').dict || {}; return en?.base === base ? en : (en = { base, other: englishFor(base, 'GB'), mine: englishFor(base, phoneRegion()) }); };
const dictOf = (l) => (l === 'en' ? english().mine : tablesFor(l).dict || {});
const dictsOf = (l) => (l === 'en' ? [english().base, english().other] : [dictOf(l)]);

// 그 언어로 적힌 이름 → 앱의 이름(한국어 열쇠). 앱이 지은 이름이 아니면 null
const keyOf = (name, kind, l) => {
  if (l === 'ko') return KINDS[kind].includes(name) || (kind === 'timer' && STARRED.has(name)) || (kind === 'dday' && SUNEUNG.test(name)) ? name : null;
  const dicts = dictsOf(l);
  return KINDS[kind].find(k => (SPOKEN[k]?.[l] ? SPOKEN[k][l] === name : (!SPOKEN[k] || k === '영어') && dicts.some(d => d[k] === name)))
    || KINDS[kind].find(k => PAST[l]?.[k]?.includes(name)) || null; // 지금 말을 먼저 본다 — 옛 말이 다른 이름의 지금 말이 되었을 수 있다
};
// 그 언어에서 앱이 지어 온 이름 모두(테스트와 scripts/own-names.js가 쓴다) — [갈래, 열쇠, 이름]
export const madeIn = (l) => Object.entries(KINDS).flatMap(([kind, keys]) => keys.flatMap(k =>
  [...new Set(SPOKEN[k]?.[l] ? [SPOKEN[k][l]] : SPOKEN[k] && k !== '영어' ? [] : dictsOf(l).map(d => d[k]).filter(Boolean))].map(name => [kind, k, name])));
export const knows = (name, kind, l) => keyOf(name, kind, l);
const nameIn = (key, l) => {
  if (l === 'ko') return key;
  if (SUNEUNG.test(key)) return key.replace(SUNEUNG, (_, y) => 'Suneung' + (y || ''));
  return SPOKEN[key]?.[l] || dictOf(l)[key] || null;
};

const one = (item, field, kind, l, was) => { // was: 바로 전까지 쓰던 언어
  const name = item?.[field];
  if (typeof name !== 'string' || !name) return item;
  // 표시(own)는 앱이 바꿔 둔 이름 그대로일 때만 뜻이 있다. 손으로 고쳤으면 떼어 낸다 — 남겨 두면 나중에 같은 글자를 손으로 적었을 때 되살아난다
  if (item.own && item.own.as !== name) { const { own: _old, ...rest } = item; item = rest; }
  const own = item.own;
  // 언어가 그대로면 표시 없는 이름은 손대지 않는다 — 영어 화면에서 한글로 적은 「수학」「학원」이 켤 때마다 번역됐다.
  // 바꿀 때도 바로 전 언어의 이름인지만 본다 — 그 「수학」은 독일어로 바꿔도 손으로 지은 이름이다 (2026-12-29)
  const from = own ? own.l : was !== l && keyOf(name, kind, was) ? was : null;
  if (!from) return was !== l && keyOf(name, kind, l) ? { ...item, own: { l: was, n: name, as: name } } : item; // 규칙 5
  const first = own ? own.n : name, key = keyOf(first, kind, from);
  // 처음 언어로 돌아왔거나, 손으로 지은 이름(규칙 5)이 앱 이름과 겹치지 않는 언어로 왔다 — 표시가 더는 필요 없다
  if (from === l || (!key && first === name && !keyOf(name, kind, l))) { const { own: _drop, ...rest } = item; return { ...rest, [field]: first }; }
  const next = nameIn(key, l);
  return !next || next === name ? item : { ...item, [field]: next, own: { ...own, l: from, n: first, as: next } };
};

// 이미 있는 이름과 겹쳐서 못 바꾼 것(x → y)은 처음 이름을 표시로만 남긴다 — 겹치던 것을 지우면 다음에 켤 때 따라온다
const held = (x, y, field) => (!y.own || x.own ? x : { ...y, [field]: x[field], own: { ...y.own, as: x[field] } });

// 목록 — 하나도 안 바뀌면 같은 배열. alone이면 이미 있는 이름과 겹치게 바꾸지 않는다(손으로 만든 「Math」가 있으면 「수학」은 그대로)
const all = (list, f, alone) => {
  if (!Array.isArray(list)) return list;
  const used = alone && new Set(list.map(x => x?.[alone]));
  let touched = false;
  const out = list.map(x => {
    let y = f(x);
    if (used && y !== x && y[alone] !== x[alone] && used.has(y[alone])) y = held(x, y, alone);
    if (y === x) return x;
    touched = true; used?.add(y[alone]); return y;
  });
  return touched ? out : list;
};

// 타이머 이름을 새 언어로 (규칙 6). before · after: 이름을 바꾸기 전과 바꾼 뒤의 과목들
const timers = (l, was, before, after) => {
  const mine = f => before.find(s => s?.id && s.id === f.subjectId) || before.find(s => s?.name === f.label); // 이 타이머로 재던 과목
  const named = f => {
    const g = one(f, 'label', 'timer', l, was);
    return g !== f && g.label !== f.label && after.some(s => s?.name === g.label && s.id !== mine(f)?.id) ? held(f, g, 'label') : g;
  };
  const linked = f => {
    const g = named(f);
    if (g === f) return f;
    if (g.own) { const s = g.subjectId ? null : mine(f)?.id; return s ? { ...g, subjectId: s, own: { ...g.own, s: true } } : g; }
    // 처음 언어로 돌아왔다 — 이름으로도 그 과목이 찾아지면 이어 둔 번호를 떼어 처음 그대로 둔다. 과목 이름을 손으로 고쳤으면 남긴다
    if (!f.own?.s || after.some(s => s?.id === g.subjectId && s.name !== g.label)) return g;
    const { subjectId: _ours, ...rest } = g; return rest;
  };
  return { named, linked };
};

// 저장된 자료에서 앱이 지은 이름을 지금 언어로. 읽은 직후 한 번 부른다(useAppState의 처음 읽기 · 백업 되돌리기)
// 못 읽은 것이 있는 날은 l에 null을 넘긴다 — 이름에는 손대지 않고, 어느 언어로 지은 이름인지만 적는다(안 적으면 기본 설정의 지금 언어가 들어간다)
export const followNames = (d, l = currentLanguage()) => {
  const was = d.settings ? d.settings.nameLang || 'ko' : l; // 표시가 없는 옛 자료는 한국어다. 설정이 없으면 모르는 것이라 그대로 둔다
  if (!l) return was && was !== currentLanguage() ? { ...d, settings: { ...d.settings, nameLang: was } } : d;
  const out = { ...d };
  out.subjects = all(d.subjects, s => one(s, 'name', 'subject', l, was), 'name');
  out.ddays = all(d.ddays, x => one(x, 'label', 'dday', l, was));
  const { named, linked } = timers(l, was, Array.isArray(d.subjects) ? d.subjects : [], Array.isArray(out.subjects) ? out.subjects : []);
  out.countupFavs = all(d.countupFavs, linked, 'label');
  out.favs = all(d.favs, f => {
    const g = linked(f);
    const items = all(g?.seqItems, named); // 연속모드 항목에는 번호 칸이 없다
    return items === g?.seqItems ? g : { ...g, seqItems: items };
  });
  // 할 일과 오답노트에는 과목 이름의 사본이 있다(editSubject와 같은 자리)
  if (out.subjects !== d.subjects) {
    const now = new Map(out.subjects.filter((s, i) => s !== d.subjects[i]).map(s => [s.id, s.name]));
    const copy = x => (x?.subjectLabel && now.has(x.subjectId) && x.subjectLabel !== now.get(x.subjectId) ? { ...x, subjectLabel: now.get(x.subjectId) } : x);
    out.todos = all(d.todos, copy); out.reviewNotes = all(d.reviewNotes, copy);
  }
  if (d.settings && (d.settings.nameLang || 'ko') !== l) out.settings = { ...d.settings, nameLang: l }; // 다음에 바꿀 때 어느 언어로 지은 이름인지
  return out;
};

export const followWeek = (week, named, l = currentLanguage()) => {
  if (!l || !week || typeof week !== 'object') return week;
  const was = named || 'ko';
  let out = week;
  for (const day of ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']) for (const part of ['fixed', 'plans']) {
    const list = all(week[day]?.[part], b => {
      const c = one(b, 'label', 'block', l, was), from = one(c?.fromPlan, 'label', 'block', l, was); // 「이번 주만」 고친 계획이 기억하는 원래 이름도
      return from === c?.fromPlan ? c : { ...c, fromPlan: from };
    });
    if (list !== week[day]?.[part]) out = { ...out, [day]: { ...out[day], [part]: list } };
  }
  return out;
};

// 지난 기록의 이름 — 한글로 남은 앱의 말을 지금 언어로 읽는다. 모르는 말은 그대로
export const pastName = (label) => {
  if (I.ko || !label || !/[가-힣]/.test(label)) return label;
  return nameIn(label, currentLanguage()) || label;
};

// 번호 없이 이름만 든 기록의 과목 — 적힌 그대로 → 지금 언어로 읽은 이름 → 언어를 바꾸기 전의 처음 이름
export const subjectNamed = (subjects, label) => {
  if (!label || !Array.isArray(subjects)) return null;
  const at = n => subjects.find(s => s?.name === n);
  return at(label) || at(pastName(label)) || subjects.find(s => s?.own?.n === label && s.own.as === s.name) || null; // 손으로 다른 과목이 된 것은 빼고
};
