// 번역 규칙 — i18n/babel-plugin.js가 읽는다.

// 화면 글이 아니라 저장되거나 서버로 가거나 견주는 값. 번역하면 옛 기록·다른 폰과 어긋난다.
const RAW = [
  // 스터디룸 서버에 올라가는 약속된 글자(다른 폰이 이 글자로 휴식인지 안다)
  { file: 'src/utils/studyRoomCore.js', texts: ['휴식 중',
    '시발', '씨발', '시바', '씨바', '시팔', '씨팔', 'ㅅㅂ', '병신', 'ㅂㅅ', '개새', '개색', '개세',
    '지랄', 'ㅈㄹ', '좆', '존나', 'ㅈㄴ', '썅', '씹', 'ㅆㅂ', '자지', '보지', '섹스', '창녀', '걸레', '느금'] },
  { file: 'src/utils/studyRoom.js', texts: ['휴식 중'] },
  { file: 'src/utils/previewFakeRoom.js', texts: ['휴식 중'] },
  // 옛 즐겨찾기 속 휴식 항목을 알아보는 이름과 색
  { file: 'src/utils/seqFav.js', texts: ['쉬는시간', '점심시간', '완전 휴식'] },
  // 한국어 화면에서만 쓰는 이름
  { file: 'src/components/LanguageSetting.js', texts: ['언어 (Language)'] },
  // 한국 시험의 기록 이름에서 과목이 아닌 토막을 가리는 말(「사회복지사」의 사회)
  { file: 'src/screens/stats/helpers.js', texts: ['외국어', '사회복지', '지역사회', '화학설비'] },
];

// 같은 한국어가 자리마다 다른 뜻인 곳. 열쇠가 「원문@@뜻」이 된다. (요일 배열은 플러그인이 스스로 @@wd를 붙인다)
// beside — 한 파일 안에서도 갈릴 때. 같은 객체에 이 값이 함께 있는 자리만({ id: 'countdown', l: '타임어택' })
const F = 'src/screens/';
const CONTEXT = [
  { text: '기본', files: [`${F}FocusScreen.js`], ctx: 'view' },              // 화면 크기(미니·기본·전체·시계). 다른 자리는 「기본값」
  { text: '전체', files: [`${F}FocusScreen.js`], ctx: 'view' },              // 화면 크기 「가득」. 다른 자리는 「모두」
  { text: '전체', files: [`${F}StatsScreen.js`], ctx: 'period' },            // 기간 「이번주 · 이번달 · 전체」
  { text: '시작', files: [`${F}StatsScreen.js`], ctx: 'time' },              // 시작 시각 칸. 다른 자리는 시작 단추
  { text: '완료', files: ['src/utils/reviewNotes.js', 'src/widgets/TodayPlanWidget.js', `${F}PlannerScreen.js`], ctx: 'state' }, // 끝난 상태. 다른 자리는 닫는 단추
  { text: '새벽', files: [`${F}stats/helpers.js`], ctx: 'zone' },            // 시간대(0~6시)
  { text: '오전', files: [`${F}stats/helpers.js`], ctx: 'zone' },            // 시간대(6~12시). 다른 자리는 AM
  { text: '오후', files: [`${F}stats/helpers.js`], ctx: 'zone' },
  { text: '저녁', files: [`${F}stats/helpers.js`], ctx: 'zone' },            // 시간대(18~24시). 다른 자리는 저녁밥
  { text: '보통', files: [`${F}StatsScreen.js`], ctx: 'rating' },            // 집중한 정도. 다른 자리는 할 일 중요도
  { text: '시간', files: [`${F}ScheduleEditorScreen.js`], ctx: 'range' },        // 고정 일정의 시작·끝 시각(프랑스어 Horaire). 다른 자리는 길이
  { text: '시간', files: [`${F}focus/ResultModal.js`], ctx: 'unit' },        // 단위 「시간」. 다른 자리는 이름 「시간」
  { text: '타임어택', files: [`${F}FocusScreen.js`], beside: 'countdown', ctx: 'count' }, // 커스텀 타이머의 카운트다운 칸. 다른 자리는 랩 스톱워치
  { text: '일시정지', files: [`${F}FocusScreen.js`], beside: '랩 기록', ctx: 'paused' }, // 랩 스톱워치가 멈춰 있다는 표시. 다른 자리는 멈추는 단추
  { text: '직접 입력', files: ['src/utils/manualSession.js'], ctx: 'mark' }, // 타이머 없이 넣은 기록에 붙는 표시. 다른 자리는 과목 이름을 쓰는 칸
  { text: '분', files: ['src/components/TimeField.js'], ctx: 'time' },       // 시각 [08] 시 [30] 분. 다른 자리는 길이(몇 분)
  { text: '시', files: ['src/components/TimeField.js'], ctx: 'time' },
  // 홈 화면의 두 칸 위젯은 폭이 152dp라 이름이 짧아야 한다 — 네덜란드어 「Vandaag gestudeerd」·이탈리아어 「Questa settimana」가 숫자에 밀려 잘렸다
  { text: '오늘 공부', files: ['src/widgets/StudyTimeWidget.js'], ctx: 'widget' },
  { text: '이번 주', files: ['src/widgets/StudyTimeWidget.js'], ctx: 'widget' },
  { text: '오늘 계획', files: ['src/widgets/TodayPlanWidget.js'], ctx: 'widget' },
  ...['월', '화', '수', '목', '금', '토', '일'].map(text => ({ text, files: [`${F}focus/TodoFormSheet.js`], ctx: 'wd' })),
  // 과목 하나를 고르는 칸의 이름(Subject). 탭 이름은 여럿(Subjects) — 통계 화면에는 둘 다 있어 탭 쪽을 먼저 뺀다
  { text: '과목', files: [`${F}StatsScreen.js`], beside: 'subject', ctx: null },
  { text: '과목', files: [`${F}StatsScreen.js`, `${F}focus/TodoFormSheet.js`, `${F}ReviewNotesScreen.js`], ctx: 'one' },
];

// 다른 언어에서 버려도 되는 자리표시({n})가 든 열쇠 — 한국어 조사처럼 옮길 것이 없는 자리
const DROP_OK = [];

// 한국어 화면에만 나오는 파일 — 번역하지 않는다. 시험 타이머는 표에 한국의 시험만 있어 다른 말에서는 칸을 숨긴다(SubjectsScreen의 tabs)
const KO_ONLY = ['src/constants/exams.js', 'src/screens/subjects/ExamTimerTab.js', 'src/utils/examTimer.js'];

// 소스에는 없지만 i18n/runtime.js가 직접 찾는 글 — 번역표에 같이 있어야 한다
const EXTRA = [
  ...Array.from({ length: 12 }, (_, i) => ({ key: `${i + 1}월@@mon`, note: '{0:mon} — 날짜 속 달 이름(짧게)' })),
  { key: '{0}/{1}@@md', note: '짧은 날짜. {0}=달(1~12) {1}=날. 날-달 순서인 나라는 {1}/{0}' },
  { key: '오전@@clock', note: '12시간 시각의 AM' },
  { key: '오후@@clock', note: '12시간 시각의 PM' },
  { key: '{0} {1}시 {2}분@@clock', note: '12시간 시각. {0}=AM/PM {1}=시 {2}=두 자리 분' },
  { key: 'D-{0}@@dday', note: '시험까지 남은 날. 시험 이름 밑·위젯에 홀로 서므로 짧게(24 days)' },
  { key: 'D-Day@@dday', note: '시험 당일' },
  { key: 'D+{0}@@dday', note: '시험이 지난 날수' },
  { key: '일정 추가@@plan', note: '공부 계획을 새로 넣는 창의 제목. 달력 일정(event)이 아니라 계획(plan)' },
  { key: '일정 수정@@plan', note: '공부 계획을 고치는 창의 제목' },
  { key: '"{0}"@@quote', note: '쓴 사람의 한마디를 감싸는 따옴표만. 다른 글자는 넣지 않는다' },
  { key: 'D-Day@@list', note: '시험에 딸린 할 일 목록의 이름(칩). 한국어 화면은 D-Day' },
];

module.exports = { RAW, CONTEXT, DROP_OK, KO_ONLY, EXTRA };
