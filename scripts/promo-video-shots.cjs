/**
 * promo-video-shots.cjs — 열공메이트 홍보 영상에 쓸 화면을 가상 폰에서 찍는다 (2026-12-24).
 *
 *   node --no-warnings scripts/promo-video-shots.cjs                     학생용·공시생용 전부
 *   node --no-warnings scripts/promo-video-shots.cjs student run        학생용의 한 흐름만
 *   node --no-warnings scripts/promo-video-shots.cjs gongsi run,week --keep   끝나고 폰을 되돌리지 않는다(이어 찍을 때)
 *
 * 놓이는 곳: store/promo-video/raw/<student|gongsi>/g01.png … (공시생용은 p01.png …)
 *
 * 흐름과 나오는 화면 (학생용 이름. 공시생용은 g 대신 p)
 *   run    g01 집중 탭 → g02 ▶ 누름(모드 고르기) → g03 집중모드 잠금 화면(녹화+그림) → 시계를 끝으로 돌려 g05 결과(녹화)
 *          → g06 「완전 집중」(녹화, 앞 g06a·뒤 g06b) → g07 다 끝낸 집중 탭 → g08b 잔디(끝낸 뒤)
 *   grass  g08a 잔디(끝내기 전)
 *   week   g09 플래너 → 주간 (공시생용은 아침이 보이는 p09b도)
 *   away   g04 이탈하고 돌아온 화면 → g04b 문구를 따라 쓴 화면 (학생용만)
 *   ring   g10 일반모드 「기본」(녹화) → g10b 같은 타이머가 40% 지났을 때 → g11a 「시계」 → g11 전체 화면(녹화) (학생용만)
 *   top    p10 집중 탭 맨 위 (공시생용만)
 *
 * ★ 앱은 이미 깔려 있어야 한다. 이 스크립트는 앱을 바꾸지 않는다.
 * ★ 가상 폰 전용이다. 앱 자료를 지우고 시험 자료를 넣으므로 진짜 폰에서는 돌지 않게 막아 두었다. 시작할 때 떠 둔 자료를 끝나면 되돌린다.
 * ★ 화면 속 이름과 기록은 모두 지어낸 것이다. 같은 씨앗으로 만들어 언제 찍어도 같은 숫자가 나온다.
 * ★ 화면이 바뀌면 여기 적힌 자리(AT)를 다시 잰다 — 타이머가 도는 동안에는 화면의 글자를 읽을 수 없어 자리로 누른다.
 */
const { execFileSync, spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const words = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const flag = (name) => process.argv.includes(`--${name}`);
const KINDS = (words[0] || 'student,gongsi').split(',');
const FLOWS = { student: 'run,grass,week,away,ring', gongsi: 'run,grass,week,top' };
const OUT = path.join(ROOT, 'store/promo-video/raw');
const ADB = process.env.ADB || 'F:/android-sdk/platform-tools/adb.exe';
const APP = process.env.APP || 'com.yeolgong.timer.preview';
const FFMPEG = process.env.FFMPEG || path.join(process.env.LOCALAPPDATA || '', 'Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-8.1.1-full_build/bin/ffmpeg.exe');

/* ── 시험 자료 ─────────────────────────────────────────────────────────── */
const pad = (x) => String(x).padStart(2, '0');
const ds = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (iso) => Date.parse(`${iso}+09:00`);
const DAY = 86400000;
const KEY = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const minutes = (a, b) => { const m = (t) => +t.slice(0, 2) * 60 + +t.slice(3); return m(b) - m(a); };
const tierOf = (d) => (d >= 100 ? 'SS' : d >= 93 ? 'S+' : d >= 86 ? 'S' : d >= 76 ? 'A' : d >= 66 ? 'B' : 'C');

const SLEEP = ['취침', '23:30', '06:30', 'sleep', 'moon-outline', '#636E72'];
const SLEEP_WEEKEND = ['취침', '23:30', '07:30', 'sleep', 'moon-outline', '#636E72'];
const SCHOOL = ['학교', '08:00', '16:30', 'school', 'school-outline', '#95A5A6'];
const meal = (name, a, b) => [name, a, b, 'meal', 'nutrition-outline', '#FDCB6E'];

const STUDENT = {
  prefix: 'g', now: '2026-12-23T21:05:00', schoolLevel: 'high', dailyGoalMin: 300, streak: 13,
  subjects: [['국어', '#E8575A', 'book-outline'], ['수학', '#4A90D9', 'calculator-outline'], ['영어', '#5CB85C', 'globe-outline'], ['과학', '#F5A623', 'flask-outline'], ['사회', '#9B6FC3', 'earth-outline'], ['한국사', '#E17055', 'library-outline']],
  favorite: '수학', left: '국어',
  week: (() => {
    const wd = [SLEEP, SCHOOL, meal('저녁 식사', '18:00', '18:30')], we = [SLEEP_WEEKEND, meal('점심 식사', '12:30', '13:10'), meal('저녁 식사', '18:00', '18:40')];
    return {
      mon: [wd, [['수학', '17:00', '17:50'], ['영어', '18:40', '19:30'], ['국어', '20:00', '20:50'], ['과학', '21:20', '22:10']]],
      tue: [wd, [['국어', '17:00', '17:50'], ['수학', '18:40', '19:50'], ['사회', '20:10', '21:00'], ['영어', '21:20', '22:10']]],
      wed: [wd, [['수학', '17:00', '17:50'], ['영어', '18:40', '19:30'], ['과학', '20:00', '20:50'], ['국어', '21:20', '22:10']]],
      thu: [wd, [['영어', '17:00', '17:50'], ['수학', '18:40', '19:50'], ['국어', '20:10', '21:00'], ['한국사', '21:20', '22:00']]],
      fri: [wd, [['과학', '17:00', '17:50'], ['수학', '18:40', '19:50'], ['영어', '20:10', '21:00']]],
      sat: [we, [['수학', '09:00', '10:30'], ['국어', '10:50', '12:00'], ['영어', '13:30', '14:40'], ['과학', '15:00', '16:20'], ['사회', '19:00', '20:10']]],
      sun: [we, [['국어', '09:00', '10:20'], ['수학', '10:40', '12:10'], ['과학', '13:30', '14:40'], ['영어', '15:00', '16:10'], ['한국사', '19:00', '19:50']]],
    };
  })(),
  memo: ['삼각함수 그래프 이동 정리', '비문학 지문 네 개, 과학 지문이 약함', '관계대명사 다시 보기', '등가속도 그래프 넓이 = 변위', '시간 안에 다 풀었다', '계산 실수 줄이기', '연표 순서 외우기'],
  // 메모는 그 과목에 맞는 것만 — 「관계대명사 다시 보기 · 사회」가 스토어 그림에 나올 뻔했다 (2026-12-28)
  memoOf: { 국어: ['비문학 지문 네 개, 과학 지문이 약함', '시간 안에 다 풀었다'], 수학: ['삼각함수 그래프 이동 정리', '계산 실수 줄이기', '시간 안에 다 풀었다'], 영어: ['관계대명사 다시 보기', '시간 안에 다 풀었다'], 과학: ['등가속도 그래프 넓이 = 변위', '계산 실수 줄이기'], 사회: ['시간 안에 다 풀었다'], 한국사: ['연표 순서 외우기'] },
  star: ['수학', 92, '삼각함수 그래프 이동 정리'],
  extraToday: [['06:50', 30, '영어', 81], ['12:40', 20, '국어', 79]],
  evening: ['수학', '영어', '국어'], weekend: ['수학', '과학', '국어'],
  // 학교를 마친 뒤의 하루: 가을 초반에는 빈 날이 있고 최근 12일은 하루도 안 빠진다
  rest: (ago) => (ago > 70 ? 0.26 : 0.1), skip: (ago) => (ago <= 13 ? 0.14 : ago > 70 ? 0.45 : 0.28),
  ddays: [['수능', '2027-11-18', '#2C5F9E'], ['기말고사', '2026-12-28', '#00B894']],
  todos: [
    ['비문학 지문 3개 풀기', '국어', { due: true }], ['삼각함수 20문제', '수학', { memo: '틀린 문제는 오답노트로' }], ['단어 50개 외우기', '영어', { done: '19:32' }], ['등가속도 그래프 정리', '과학', { done: '20:52' }], ['가방 챙기기', null],
    ['수행평가 초안 쓰기', '사회', { scope: 'week' }], ['모의고사 오답 다시 보기', '수학', { scope: 'week' }], ['책 반납하기', null, { scope: 'week' }],
    ['기출 3개년 풀기', '수학', { scope: 'exam', dday: 0 }], ['국어 개념 1회독', '국어', { scope: 'exam', dday: 0, done: '20:10' }], ['영어 듣기 매일 10분', '영어', { scope: 'exam', dday: 0 }],
    ['수학 개념 한 바퀴', '수학', { scope: 'exam', dday: 0 }], ['과학 오답 모으기', '과학', { scope: 'exam', dday: 0 }], // 기말고사에 달면 D-7 안에서 주황 띠가 뜬다
    ['영어 단어 30개', '영어', { template: [1, 2, 3, 4, 5] }],
  ],
  notes: [['이차함수 판별식', '중근 조건을 빠뜨렸다. D = 0일 때 접한다.', '수학', '이차함수', 1, 0], ['삼각함수 주기', '계수의 절댓값으로 나눈다.', '수학', '삼각함수', 4, 1], ['관계대명사 that과 what', '선행사가 있으면 that.', '영어', '문법', 2, 0], ['등가속도 그래프', '속도-시간 그래프의 넓이가 변위.', '과학', '역학', 3, 0]],
};

const GONGSI = {
  prefix: 'p', now: '2026-12-23T20:15:00', schoolLevel: 'exam_prep', dailyGoalMin: 480, streak: 16,
  subjects: [['국어', '#E8575A', 'book-outline'], ['영어', '#5CB85C', 'globe-outline'], ['행정법', '#9B6FC3', 'document-text-outline'], ['행정학', '#4A90D9', 'layers-outline']],
  favorite: '행정법', left: '행정법',
  week: (() => {
    const wd = [SLEEP, meal('점심 식사', '12:30', '13:30'), meal('저녁 식사', '18:00', '19:00')], we = [SLEEP_WEEKEND, meal('점심 식사', '12:30', '13:30'), meal('저녁 식사', '18:00', '19:00')];
    return {
      mon: [wd, [['국어', '09:00', '10:40'], ['영어', '10:50', '12:30'], ['행정법', '13:40', '15:20'], ['행정학', '15:40', '17:20'], ['영어', '19:10', '20:20'], ['행정법', '20:30', '22:00']]],
      tue: [wd, [['영어', '09:00', '10:40'], ['행정학', '10:50', '12:30'], ['국어', '13:40', '15:20'], ['행정법', '15:40', '17:20'], ['행정학', '19:10', '20:50'], ['국어', '21:00', '22:00']]],
      wed: [wd, [['영어', '09:00', '10:40'], ['국어', '10:50', '12:30'], ['행정학', '14:00', '15:40'], ['행정법', '20:20', '22:00']]],
      thu: [wd, [['행정법', '09:00', '10:40'], ['국어', '10:50', '12:30'], ['영어', '13:40', '15:20'], ['행정학', '15:40', '17:20'], ['국어', '19:10', '20:20'], ['영어', '20:30', '22:00']]],
      fri: [wd, [['행정학', '09:00', '10:40'], ['영어', '10:50', '12:30'], ['국어', '13:40', '15:20'], ['행정법', '15:40', '17:20'], ['행정학', '19:10', '20:20'], ['행정법', '20:30', '22:00']]],
      sat: [we, [['국어', '09:00', '10:40'], ['행정법', '10:50', '12:30'], ['행정학', '13:40', '15:20'], ['영어', '15:40', '17:20'], ['행정법', '19:20', '21:00']]],
      sun: [we, [['영어', '09:30', '11:10'], ['행정학', '13:40', '15:20'], ['국어', '15:40', '17:20'], ['행정법', '20:20', '22:00']]],
    };
  })(),
  memo: ['판례 사건 이름과 결론 묶기', '비문학 지문 시간 줄이기', '파생어 묶어서 외우기', '이론 비교표 만들기', '시간 안에 다 풀었다', '헷갈린 보기 다시 읽기', '띄어쓰기 규정 다시 보기'],
  memoOf: { 국어: ['비문학 지문 시간 줄이기', '띄어쓰기 규정 다시 보기'], 영어: ['파생어 묶어서 외우기', '시간 안에 다 풀었다'], 행정법: ['판례 사건 이름과 결론 묶기', '헷갈린 보기 다시 읽기'], 행정학: ['이론 비교표 만들기', '헷갈린 보기 다시 읽기'] },
  star: ['행정학', 92, '이론 비교표 만들기'],
  extraToday: [['07:40', 30, '영어', 83], ['16:10', 30, '행정법', 80]],
  evening: ['행정법', '영어', '행정학'], weekend: ['행정법', '국어', '행정학'],
  rest: (ago) => (ago > 70 ? 0.16 : 0.07), skip: (ago, roll) => (ago <= 6 ? 0.2 : [0.15, 0.4, 0.62, 0.8][Math.floor(roll * 4)]),
  ddays: [['국가직 9급', '2027-03-27', '#2C5F9E']],
  todos: [
    ['행정법 기출 40문제', '행정법', { due: true }], ['행정학 요약노트 정리', '행정학'], ['단어 100개 외우기', '영어', { done: '08:12' }], ['문법 복습 한 단원', '국어', { done: '12:28' }], ['독서실 자리 연장하기', null],
    ['모의고사 오답 다시 보기', '행정법', { scope: 'week' }], ['독해 하루 다섯 지문', '영어', { scope: 'week' }], ['증명사진 찍기', null, { scope: 'week' }],
    ['기출 3회독', '행정법', { scope: 'exam', dday: 0 }], ['개념 2회독', '국어', { scope: 'exam', dday: 0, done: '12:20' }], ['암기노트 완성하기', '행정학', { scope: 'exam', dday: 0 }],
    ['단어 50개 복습', '영어', { template: [1, 2, 3, 4, 5, 6] }],
  ],
  notes: [['취소와 철회 구별', '처음부터 잘못이면 취소, 나중 사정이면 철회.', '행정법', '행정행위', 1, 0], ['가정법 도치', 'if를 빼면 were, had, should가 앞으로 나온다.', '영어', '문법', 3, 1], ['띄어쓰기 — 의존 명사', '앞말과 띄어 쓴다.', '국어', '규정', 2, 0], ['예산의 종류', '본예산, 수정예산, 추가경정예산의 순서.', '행정학', '재무행정', 4, 0]],
};
const DATA = { student: STUDENT, gongsi: GONGSI };

/** 앱이 저장하는 모양 그대로 만든다. 학생용의 날마다 공부량은 2026-12-23 사이트 그림과 같다(같은 씨앗·같은 순서) */
function build(K) {
  let seed = 20261223;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  let n = 0; const id = (p) => `${p}${1797000000000 + (++n)}_s${n}`;
  const NOW = new Date(at(K.now)), TODAY = ds(NOW), nowMs = NOW.getTime();
  const subjects = K.subjects.map(([name, color], i) => ({ id: `subj_1797991593414_${i}`, totalElapsedSec: 0, isFavorite: name === K.favorite, createdAt: '2026-08-31T02:06:33.414Z', name, color }));
  const S = Object.fromEntries(subjects.map((s) => [s.name, s]));
  const icon = Object.fromEntries(K.subjects.map(([name, , ic]) => [name, ic]));
  const W = { enabled: true };
  for (const day of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']) {
    const [fixed, plans] = K.week[day];
    W[day] = {
      fixed: fixed.map(([label, start, end, type, ic, color]) => ({ label, start, end, type, icon: ic, color, id: id('f_') })),
      plans: plans.map(([label, start, end], order) => ({ label, icon: icon[label], color: S[label].color, targetMin: minutes(start, end), id: id('p_'), order, subjectId: S[label].id, start, end })),
    };
  }
  const sessions = [];
  const add = (day, hm, min, name, o = {}) => {
    const t = new Date(day); t.setHours(+hm.slice(0, 2), +hm.slice(3), Math.floor(rnd() * 50), 0);
    const durationSec = min * 60 + Math.floor(rnd() * 40);
    if (t.getTime() + durationSec * 1000 > nowMs) return;
    const on = o.on ?? rnd() < 0.55; const pauses = rnd() < 0.3 ? 1 : 0;
    const den = o.den ?? Math.min(99, Math.max(60, Math.round((on ? 84 : 74) + (min >= 50 ? 5 : 0) - pauses * 3 + rnd() * 10 - 4)));
    const s = S[name]; s.totalElapsedSec += durationSec;
    sessions.push({
      id: id('sess_'), date: ds(day), subjectId: s.id, label: name, startedAt: t.getTime(), endedAt: t.getTime() + durationSec * 1000, durationSec,
      mode: 'countdown', focusDensity: den, tier: tierOf(den), pausedCount: pauses, exitCount: 0, focusMode: on ? 'screen_on' : 'screen_off', verified: on,
      selfRating: null, memo: o.memo ?? (rnd() < 0.1 ? pick(K.memoOf?.[name] ?? K.memo) : ''), planId: o.planId || null, todoId: null, schoolLevel: K.schoolLevel,
      ultraFocusLevel: on ? (rnd() < 0.35 ? 'exam' : 'focus') : null, timerType: 'countdown', completionRatio: 1, pomoSets: 0, dedupeKey: null,
    });
  };
  const start = new Date('2026-09-01T00:00:00'), end = new Date(`${TODAY}T00:00:00`);
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const day = new Date(d); const ago = Math.round((end - day) / DAY); const { plans } = W[KEY[day.getDay()]];
    if (ago > 12 && (ago === 13 || rnd() < K.rest(ago))) continue; // 쉰 날
    const skip = K.skip(ago, K === GONGSI ? rnd() : 0);
    for (const p of plans) {
      if (ago === 0 ? false : rnd() < skip) continue;
      const cut = rnd() < 0.3 ? Math.round(p.targetMin * 0.75) : p.targetMin;
      add(day, p.start, ago === 0 ? p.targetMin : cut, p.label, { planId: ago <= 13 ? p.id : null, ...(ago === 0 && p.label === K.star[0] ? { on: true, den: K.star[1], memo: K.star[2] } : {}) });
    }
    if (ago > 0 && rnd() < 0.4 && day.getDay() % 6 !== 0) add(day, '22:20', 40, pick(K.evening));
    if (ago > 0 && day.getDay() % 6 === 0 && rnd() < 0.6) add(day, '20:30', 70, pick(K.weekend));
    if (ago === 0) K.extraToday.forEach(([hm, min, name, den], i) => add(day, hm, min, name, { den, ...(i ? { on: false } : {}) }));
  }
  const ddays = K.ddays.map(([label, date, color]) => ({ id: id('dd_'), isPrimary: true, label, date, color }));
  const todos = K.todos.map(([text, subj, o = {}]) => ({
    id: id('todo_'), text, done: !!o.done, completedAt: o.done ? at(`${TODAY}T${o.done}:00`) : null, repeat: false, subjectId: subj ? S[subj].id : null, subjectLabel: subj, subjectColor: subj ? S[subj].color : null,
    subjectIcon: null, priority: 'normal', scope: o.scope || 'today', ddayId: o.dday == null ? null : ddays[o.dday].id, memo: o.memo || '', subtasks: [],
    isTemplate: !!o.template, repeatDays: o.template || null, templateId: null, createdDate: TODAY, dueDate: o.due ? TODAY : null,
  }));
  const reviewNotes = K.notes.map(([title, body, subj, chapter, ago, rc]) => ({ id: id('rn_'), subjectId: S[subj].id, subjectLabel: subj, subjectColor: S[subj].color, subjectIcon: null, chapter, title, body, color: null, sourceTodoId: null, reviewCount: rc, lastReviewedAt: rc ? nowMs - DAY : null, mastered: false, attachments: [], createdAt: nowMs - ago * DAY, updatedAt: nowMs - ago * DAY }));
  const settings = {
    widgetOfferSeen: true, mainCharacter: 'toru', accentColor: 'navy', darkMode: false, stylePreset: 'minimal', fontScale: 'medium', fontFamily: 'default', schoolLevel: K.schoolLevel, dailyGoalMin: K.dailyGoalMin,
    motto: '오늘 할 일은 오늘 끝내기', nickname: '', streak: K.streak, lastStudyDate: TODAY, lastTodoResetDate: TODAY, onboardingDone: true, ultraFocusLevel: 'focus', soundVolume: 0,
    // 처음 한 번 뜨는 안내와 물음은 이미 본 것으로 둔다
    guideMode: true, guideLock: true, guideDensity: true, guideHeatmap: true, widgetGuideSeen: true, iosWidgetGuideSeen: true, exactAlarmGuideShown: true, subjectGoalGuideShown: true, plannerGuideSeen: true, loungeEntryHidden: true, modeAskIntro: true, todoOrderMigrated: true,
    notifEnabled: false, dailyReminderEnabled: false, streakReminderEnabled: false, plannerNotifEnabled: false, lastBackupNudgeAt: nowMs + 30 * DAY, lastBackupAt: nowMs,
  };
  const todoLog = todos.filter((t) => t.done).map((t) => ({ id: t.id, date: TODAY, text: t.text, subjectLabel: t.subjectLabel, subjectColor: t.subjectColor, scope: t.scope }));
  const countupFavs = K.subjects.slice(0, 4).map(([label, color, ic], i) => ({ id: `cf_${i}`, label, icon: ic, color }));
  const sum = (f) => sessions.filter(f).reduce((a, s) => a + s.durationSec, 0);
  const today = sum((s) => s.date === TODAY);
  return { now: nowMs, rows: { settings, subjects, sessions, weeklySchedule: W, ddays, todos, reviewNotes, todoLog, todoMissed: [], countupFavs }, line: `기록 ${sessions.length}개 · 오늘 ${Math.floor(today / 3600)}시간 ${Math.floor((today % 3600) / 60)}분 · 모두 ${Math.round(sum(() => true) / 3600)}시간` };
}

/* ── 가상 폰 ───────────────────────────────────────────────────────────── */
const env = { ...process.env, MSYS_NO_PATHCONV: '1' };
const adb = (...a) => execFileSync(ADB, a, { env, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] });
const sh = (cmd) => adb('shell', cmd);
const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const tap = (x, y, after = 700) => { sh(`input tap ${x} ${y}`); wait(after); };
const phoneNow = () => Number(sh('date +%s%3N'));
const setClock = (ms) => sh(`date @${Math.round(ms / 1000)} >/dev/null`);
const DIR = `/data/data/${APP}`;
const KEEP = '/data/local/tmp/yg-promo-keep.tar';
const WORK = '/data/local/tmp/promo';

function bar(hhmm) { // 상태 줄에는 시각·와이파이·배터리만. 통신사 표시를 숨기면 위성 신호 그림이 대신 떠서 그것도 끈다
  const demo = (rest) => `am broadcast -a com.android.systemui.demo -e command ${rest} >/dev/null`;
  sh([demo('enter'), demo(`clock -e hhmm ${hhmm}`), demo('notifications -e visible false'), demo('battery -e level 100 -e plugged false'), demo('network -e wifi show -e level 4 -e fully true'), demo('network -e mobile hide'), demo('network -e satellite show -e connection off -e level 0')].join('; '));
}
function setUp() {
  if (!/\b1\b|ranchu|goldfish/.test(sh('getprop ro.kernel.qemu; getprop ro.boot.qemu; getprop ro.hardware'))) throw Error('가상 폰이 아니다 — 앱 자료를 지우는 스크립트라 진짜 폰에서는 돌리지 않는다');
  adb('root'); wait(1200);
  sh(`am force-stop ${APP}; [ -f ${KEEP} ] || (cd ${DIR} && tar cpf ${KEEP} databases shared_prefs); mkdir -p ${WORK}`); // 지난번에 되돌리지 못했으면 그때 떠 둔 것이 진짜 자료다 — 덮지 않는다
  sh('settings put global auto_time 0; settings put system show_touches 0; settings put system pointer_location 0; settings put system accelerometer_rotation 0; settings put system user_rotation 0; settings put system font_scale 1.0; settings put global sysui_demo_allowed 1; settings put global hide_error_dialogs 1');
  sh('wm size 1080x2316; wm density 480; wm set-ignore-orientation-request false');
}
function tearDown() {
  sh(`am force-stop ${APP}; am broadcast -a com.android.systemui.demo -e command exit >/dev/null; cd ${DIR} && rm -rf databases shared_prefs && tar xpf ${KEEP} && rm -f ${KEEP}; rm -rf ${WORK}; date @${Math.floor(Date.now() / 1000)} >/dev/null; settings put global auto_time 1; settings delete global hide_error_dialogs`);
}
const launch = () => sh(`monkey -p ${APP} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`);
/** 시험 자료를 넣고 앱을 켠다 */
function open(kind) {
  const { now, rows, line } = build(DATA[kind]);
  const q = (v) => `'${JSON.stringify(v).replace(/'/g, "''")}'`;
  const sql = ['BEGIN;', 'CREATE TABLE IF NOT EXISTS catalystLocalStorage (key TEXT NOT NULL PRIMARY KEY, value TEXT NOT NULL);', 'DELETE FROM catalystLocalStorage;', ...Object.entries(rows).map(([k, v]) => `INSERT INTO catalystLocalStorage VALUES ('@yeolgong/${k}', ${q(v)});`), 'COMMIT;'].join('\n');
  const tmp = path.join(os.tmpdir(), `yg-promo-${process.pid}.sql`);
  fs.writeFileSync(tmp, sql); sh(`am force-stop ${APP}`); setClock(now); adb('push', tmp, `${WORK}/data.sql`); fs.unlinkSync(tmp);
  sh(`mkdir -p ${DIR}/databases; O=$(stat -c %u:%g ${DIR}); sqlite3 ${DIR}/databases/RKStorage < ${WORK}/data.sql; chown -R $O ${DIR}/databases; restorecon -R ${DIR}/databases; input keyevent 224; input keyevent 82`);
  const d = new Date(now); bar(`${pad(d.getHours())}${pad(d.getMinutes())}`);
  setClock(now); launch();
  for (let i = 0; i < 20; i += 1) { wait(900); if (nodes().some((x) => x.text === '오늘의 계획')) return { now, line }; }
  throw Error('집중 탭이 뜨지 않았다');
}
/** 화면의 글자와 자리. 타이머가 도는 화면에서는 못 읽는다 */
function nodes() {
  spawnSync(ADB, ['shell', `rm -f ${WORK}/ui.xml; uiautomator dump ${WORK}/ui.xml`], { env });
  const x = spawnSync(ADB, ['exec-out', 'cat', `${WORK}/ui.xml`], { env, encoding: 'utf8', maxBuffer: 1 << 26 }).stdout || '';
  return [...x.matchAll(/<node ([^>]*)>/g)].map((m) => {
    const g = (k) => (m[1].match(new RegExp(` ${k}="([^"]*)"`)) || [])[1] || '';
    const b = (g('bounds').match(/\d+/g) || []).map(Number);
    return { text: g('text'), desc: g('content-desc'), b, x: (b[0] + b[2]) >> 1, y: (b[1] + b[3]) >> 1 };
  });
}
const has = (n, label) => n.text === label || n.desc === label || n.desc.split(', ').includes(label);
function find(label, pick = (l) => l[0]) {
  for (let i = 0; i < 4; i += 1) { const hit = pick(nodes().filter((n) => has(n, label) && n.b[3] > n.b[1])); if (hit) return hit; wait(700); }
  throw Error(`못 찾음: ${label}`);
}
const press = (label, after = 900, pick) => { const n = find(label, pick); tap(n.x, n.y, after); };

/* ── 찍기 ──────────────────────────────────────────────────────────────── */
let folder = OUT;
const snap = (name) => { fs.writeFileSync(path.join(folder, `${name}.png`), execFileSync(ADB, ['exec-out', 'screencap', '-p'], { env, maxBuffer: 1 << 27 })); console.log(`  ${name}.png`); };
/** 글자 칸에서 깜박이는 막대(커서)가 안 찍힌 그림이 나올 때까지 다시 찍는다 */
function snapStill(name) {
  for (let i = 0; i < 10; i += 1) {
    snap(name);
    const rgb = execFileSync(FFMPEG, ['-v', 'error', '-i', path.join(folder, `${name}.png`), '-vf', 'crop=700:160:190:1350', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 });
    let teal = 0; for (let p = 0; p < rgb.length; p += 3) if (rgb[p] < 40 && rgb[p + 1] > 110 && rgb[p + 1] < 170 && rgb[p + 2] > 90 && rgb[p + 2] < 160) teal += 1;
    if (teal < 40) return; wait(230);
  }
}
/** 밝기로 화면이 바뀐 때를 찾는다(초당 20장). crop을 주면 그 자리의 그림이 달라진 때를 돌려준다 */
function look(raw, crop) {
  const vf = crop ? `fps=20,crop=${crop},format=gray,tblend=all_mode=difference,signalstats` : 'fps=20,signalstats';
  const out = execFileSync(FFMPEG, ['-v', 'error', '-i', raw, '-map', '0:v:0', '-vf', `${vf},metadata=print:key=lavfi.signalstats.YAVG:file=-`, '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const t = [...out.matchAll(/pts_time:([\d.]+)/g)].map((x) => +x[1]), v = [...out.matchAll(/YAVG=([\d.]+)/g)].map((x) => +x[1]);
  return t.map((x, i) => [x, v[i]]);
}
const DIGITS = '520:130:280:1205'; // 잠금 화면의 남은 시간
/** 어두운 잠금 화면이 뜬 때, 걷힌 때, 그 사이에 숫자가 바뀐 때들 */
function lockTimes(raw) {
  const light = look(raw); const dark = (light.find(([, v]) => v < 70) || [0])[0];
  const lit = (light.find(([t, v]) => t > dark && v > 120) || [Infinity])[0];
  const ticks = look(raw, DIGITS).filter(([t, v]) => v > 1.2 && t > dark + 0.3 && t < lit - 0.3).map(([t]) => t).filter((t, i, a) => !i || t - a[i - 1] > 0.3);
  return { dark, lit, ticks };
}
/** 녹화. stop(이름, 앞에서 자를 초, 남길 초). 앞에서 자를 초는 숫자이거나, 녹화 파일을 보고 정하는 함수다. 폰은 화면이 바뀔 때만 장면을 남기므로 초당 60장으로 고르게 편다 */
function record() {
  sh(`rm -f ${WORK}/rec.mp4`);
  const p = spawn(ADB, ['shell', `screenrecord --bit-rate 20000000 --time-limit 120 ${WORK}/rec.mp4`], { env, stdio: 'ignore' });
  wait(1500);
  const from = Date.now() - 1100; // 녹화가 실제로 시작되기까지 0.4초쯤 걸린다
  return {
    since: () => (Date.now() - from) / 1000,
    stop(name, skip = 0, keep = 0) {
      sh('pkill -INT screenrecord; sleep 1.2'); p.kill();
      const raw = path.join(os.tmpdir(), `yg-promo-${process.pid}.mp4`), file = path.join(folder, `${name}.mp4`);
      adb('pull', `${WORK}/rec.mp4`, raw);
      if (flag('raw')) fs.copyFileSync(raw, path.join(folder, `${name}.raw.mp4`));
      const from0 = Math.max(0, typeof skip === 'function' ? skip(raw) : skip);
      execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', raw, '-map', '0:v:0', '-vf', `fps=60,trim=start=${from0.toFixed(2)}${keep ? `:duration=${keep}` : ''},setpts=PTS-STARTPTS`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '10', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', file]);
      fs.unlinkSync(raw); console.log(`  ${name}.mp4 (앞 ${from0.toFixed(2)}초 자름)`);
    },
  };
}

module.exports = { build, DATA, open, setUp, tearDown, nodes, find, press, tap, sh, adb, wait, bar, setClock, phoneNow, record, lockTimes, look, snap, snapStill, launch, setFolder: (f) => { folder = f; fs.mkdirSync(f, { recursive: true }); } };

if (require.main === module) {
  if (flag('dry')) { for (const k of KINDS) console.log(k, build(DATA[k]).line); return; }
  const t0 = Date.now(); const flows = require('./promo-video-flows.cjs');
  setUp();
  try {
    for (const kind of KINDS) {
      module.exports.setFolder(path.join(OUT, kind));
      for (const f of (words[1] || FLOWS[kind]).split(',')) { console.log(`${kind} ${f}`); flows[f](kind, module.exports, DATA[kind].prefix); }
    }
  } catch (e) { console.error(e.message); process.exitCode = 1; } finally { if (!flag('keep')) tearDown(); }
  console.log(`끝 · ${Math.round((Date.now() - t0) / 1000)}초`);
}
