// 시험 타이머의 시험 표 — 시험 시간은 모두 여기 한 곳에만 적는다.
//
// 시험을 더하거나 시간이 바뀌면 이 표를 고치고 `node scripts/exam-pages.js`를 돌린다(시험마다의 쪽을 다시 만든다).
// ★공고나 시행처 안내로 확인한 시간만 넣는다★ 확인한 곳은 basis에, 확인한 날은 checked에 적는다.
//
// 재는 방법(modes)은 세 가지면 대부분의 시험이 들어간다.
//   run   차례가 정해진 시험. steps를 위에서부터 이어서 잰다.
//         { name, min, q }        과목이나 교시. q는 문항 수(없어도 된다)
//         { name, min, rest }     쉬는 시간. 끝나면 저절로 다음으로 간다
//         wait: true              앞이 끝나도 저절로 시작하지 않고 단추를 기다린다
//         통으로 재는 시험은 steps가 하나면 된다.
//   split 모두 몇 분(total)인지만 정해진 시험을 과목별로 나눠 쓰는 연습. parts의 min은 처음 보이는 예시이고
//         재는 사람이 바꾼다. 남는 시간은 spare 이름으로 맨 뒤에 붙고, 일찍 넘어간 만큼도 거기에 더해진다.
//   pick  과목을 골라 보는 시험. on: true는 처음부터 골라 둔 과목.
//         joins에 적은 두 과목을 잇달아 고르면 사이에 그 시간이 들어가고, 나머지 사이에서는 단추를 기다린다.
(function (root) {
  'use strict';

  var GROUPS = [
    { id: 'suneung', name: '수능·모의고사' },
    { id: 'gong', name: '공무원' }
  ];

  var EXAMS = [
    {
      id: 'gong9', group: 'gong', page: '9gup.html',
      name: '9급 공무원', short: '9급', say: '네 과목 100문항, 110분',
      find: '국가직 지방직 구급 공시생 일반행정 세무 교정 국어 영어',
      basis: '2027년 국가직·지방직 9급 시험 안내(인사혁신처)', checked: '2026-12-24',
      modes: [
        { id: 'whole', type: 'run', name: '통으로', note: '네 과목을 한 번에 풀어요. 실제 시험처럼 과목 사이에 쉬는 시간이 없어요.',
          steps: [{ name: '9급 필기', min: 110, q: 100 }] },
        { id: 'split', type: 'split', name: '과목별로 나눠서', total: 110, spare: '마킹과 확인',
          note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '국어', min: 25, q: 25 }, { name: '영어', min: 27, q: 25 }, { name: '전문과목 1', min: 26, q: 25 }, { name: '전문과목 2', min: 27, q: 25 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 얼마나 집중했는지 점수로 보여 줘요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'suneung', group: 'suneung', page: 'suneung.html',
      name: '수능', short: '수능', say: '국어 80분부터 통합과학 40분까지 과목별로',
      find: '2028 모의고사 모평 학평 국어 수학 영어 한국사 통합사회 통합과학 탐구 제2외국어 한문 고3 고2 고1 N수',
      basis: '2028학년도 수능 시험 시간(교육부 2025년 1월 발표)', checked: '2026-12-24',
      modes: [
        { id: 'pick', type: 'pick', name: '과목 고르기', note: '잴 과목을 골라 주세요. 여러 개를 고르면 이어서 재요.',
          subjects: [
            { name: '국어', min: 80, q: 45 }, { name: '수학', min: 100, q: 30 }, { name: '영어', min: 70, q: 45 }, { name: '한국사', min: 30, q: 20 },
            { name: '통합사회', min: 40, q: 25, on: true }, { name: '통합과학', min: 40, q: 25, on: true }, { name: '제2외국어/한문', min: 30, q: 20 }
          ],
          joins: [{ after: '통합사회', before: '통합과학', name: '시험지 걷고 나눠 주는 시간', min: 15 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 얼마나 집중했는지 점수로 보여 줘요. 과목을 이어서 재는 연속모드도 있어요.'
    }
  ];

  var api = { GROUPS: GROUPS, EXAMS: EXAMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.YG_EXAMS = api;
})(typeof window !== 'undefined' ? window : this);
