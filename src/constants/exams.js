// 시험 타이머 — 앱 쪽 자료와 화면 글.
//
// 시험마다의 과목·분은 여기 적지 않는다. examTable.json은 웹 시험 타이머의 표(js/exams.js)에서 만든 사본이다 —
// 시험을 더하거나 시간을 고칠 때는 웹 표를 고친 뒤 `node scripts/exam-table-app.js`를 돌린다(손으로 고치지 않는다. 갈리면 테스트가 알린다).
// 웹 표에 없는 하루 시간표의 시작 시각과 과목 색은 examDay.json, 화면 글과 고르는 규칙은 이 파일에 둔다.
// ★과목 이름은 두 표를 맞추는 열쇠라 JSON에만 둔다★ — 번역할 때 이 파일의 글이 바뀌어도 짝이 어긋나지 않게
import DAY from './examDay.json';

// ── 하루 시간표 ──
// 시작 시각만 적는다. 과목의 분은 examTable.json에서 읽어 끝 시각과 쉬는 시간을 계산한다.
// 수능: 통합사회·통합과학이 40분씩으로 늘고(사이 15분) 제2외국어/한문이 30분으로 줄어든 새 시간표.
//   2025-01-20 교육부·평가원 발표에 실린 시각이다(연합뉴스·세무사신문·시사뉴스 보도로 확인).
//   ★해마다 봄에 평가원이 내는 시행 기본계획에서 시각이 바뀌면 examDay.json의 start를 고칠 것★
//   — 바뀌기 전까지는 timeNote가 그 사정을 알린다
// ★화면 문구에 학년도를 박지 말 것★ — '2025학년도'라고 적어 뒀다가 두 해가 지나도록 그대로 남아 있었다
//   (2026-08-01 발견). 근거 연도는 표의 basis와 timeNote에만 둔다.
export const EXAM_DAY = {
  suneung: {
    name: '실제 시간표',
    note: '실제 수능 시간표 · 쉬는시간 그대로 반영',
    timeNote: '시작 시각은 교육부가 2025년 1월에 발표한 시간표예요. 시험 해의 시행 계획에서 달라질 수 있어요.',
    slots: DAY.suneung,
  },
};

// 처음 열 때 펼칠 시험 (설정의 학교급 → 시험 id). 없는 학교급은 묶음만 열거나(FIRST_GROUP) 「직접 만들기」가 먼저다 —
// 초등·중등은 한 가지 시험으로 정할 수 없고, 학교 시험은 학교마다 시간이 다르다.
export const FIRST_EXAM = { high: 'suneung', nsuneung: 'suneung', exam_prep: 'gong9' };
// 대학생은 자격증 목록을 열어 두고 시험은 고르게 둔다
export const FIRST_GROUP = { university: 'cert' };

// 재는 방법의 이름이 이것뿐이면 시험 이름에 붙이지 않는다(「9급 공무원」). 나머지는 붙여야 1차와 2차가 갈린다(「공인중개사 2차」)
export const PLAIN_MODES = ['통으로', '과목별로 나눠서', '나눠서'];

// 과목 색. 수능 과목은 옛 수능 탭에서 쓰던 색을 잇는다(탐구 1·2 자리가 통합사회·통합과학). 다른 시험의 같은 과목도 이 색이다
export const EXAM_SUBJECT_COLORS = Object.fromEntries(Object.values(DAY).flat().map(s => [s.name, s.color]));

// 과목 고르기에서 과목 사이 쉬는 시간(분). 처음 값 20분은 옛 수능 탭의 「자유 선택」과 같다.
export const EXAM_GAPS = [0, 10, 20];
export const EXAM_GAP_DEFAULT = 20;

// ── 화면 글 ── (번역할 때 여기만 보면 되게 모아 둔다)
export const EXAM_TEXT = {
  tab: '시험 타이머',
  custom: '직접 만들기',

  // 이어 재기 안의 쉬는 칸 — 이름을 바꾸면 utils/seqFav의 APP_REST_ITEMS도 함께 볼 것
  rest: '쉬는시간',
  lunch: '점심시간',
  minutes: (n) => `${n}분`,
  hours: (h, m) => (m > 0 ? `${h}시간 ${m}분` : `${h}시간`),

  selectAll: '전체 선택',
  clearAll: '전체 해제',
  gapLabel: '과목 사이 쉬기',
  gapNone: '없음',
  questions: (n) => `${n}문항`,
  basis: (s) => `시간 근거: ${s}`,
  disclaimer: '연습용 타이머예요. 시험을 시행하는 기관과는 관계없어요.',

  reset: '처음 값으로',
  splitTotal: (used, total) => `${used}분 / ${total}분`,
  splitSpare: (name, n) => `남는 ${n}분은 「${name}」 시간으로 맨 뒤에 붙어요.`,
  splitFull: '시간을 모두 나눴어요.',
  splitOver: (n) => `시험 시간보다 ${n}분 많아요. 조금 줄여 주세요.`,

  picked: (n) => `${n}과목 선택`,
  sum: (study, rest, total) => (rest ? `시험 ${study} + 쉬는시간 ${rest} = 총 ${total}` : `총 ${study}`),
  simulation: (name) => `${name} 시뮬레이션`,
  daySuffix: '(실제 시간표)',
  start: (name) => `${name} 시작`,
  startPart: (name, n) => `${name} 시작 (${n}부)`,
  pickHint: '과목을 고르면\n여기서 시작해요',
  pickFirst: '과목을 선택하세요!',

  customTitle: '목록에 없는 시험도 만들어 재요',
  customBody: '과목 이름과 시간, 쉬는 시간을 넣고 바로 시작하거나 저장해 두세요.',
  customSeq: '과목 이어서 재기',
  customOne: '한 번에 재기',
  savedTitle: '저장해 둔 이어 재기',
  savedEmpty: '이름을 붙여 저장하면 여기와 「내 과목」 즐겨찾기에 나와요.',

  a11yStartOne: (name, n) => `${name} ${n}분만 재기`,
  a11yMoveUp: (name) => `${name} 한 칸 위로`,
};
