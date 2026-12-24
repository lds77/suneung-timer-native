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

  // 갈래와 시험은 한 해에 보는 사람이 많은 순서로 둔다
  var GROUPS = [
    { id: 'suneung', name: '수능·모의고사' },
    { id: 'gong', name: '공무원' },
    { id: 'cert', name: '자격·교원 임용' },
    { id: 'safe', name: '경찰·소방' }
  ];

  var EXAMS = [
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
    },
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
      id: 'hanneung', group: 'cert', page: 'hanneunggeom.html',
      name: '한국사능력검정시험', short: '한능검', say: '심화 80분, 기본 70분',
      find: '한국사 능력검정 1급 2급 3급 자격증 국사편찬위원회',
      basis: '한국사능력검정시험 응시요강과 2024년 운영 계획(국사편찬위원회)', checked: '2026-12-24',
      modes: [
        { id: 'deep', type: 'run', name: '심화', note: '1급에서 3급까지. 50문항을 80분에 풀어요.', steps: [{ name: '한능검 심화', min: 80, q: 50 }] },
        { id: 'basic', type: 'run', name: '기본', note: '4급에서 6급까지. 50문항을 70분에 풀어요.', steps: [{ name: '한능검 기본', min: 70, q: 50 }] }
      ],
      app: '앱의 오답노트에 틀린 문제를 모아 두면 다시 볼 때마다 표시할 수 있어요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'realtor', group: 'cert', page: 'gonginjunggaesa.html',
      name: '공인중개사', short: '공인중개사', say: '1차 100분, 2차 100분과 50분',
      find: '부동산 부동산학개론 민법 중개사법 공법 공시법 세법 자격증 큐넷',
      basis: '2026년 제37회 공인중개사 시험(한국산업인력공단)', checked: '2026-12-24',
      modes: [
        { id: 'first', type: 'run', name: '1차', note: '두 과목 80문항을 100분에 이어서 풀어요.', steps: [{ name: '공인중개사 1차', min: 100, q: 80 }] },
        { id: 'firstsplit', type: 'split', name: '1차 나눠서', total: 100, spare: '마킹과 확인', note: '두 과목에 몇 분씩 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '부동산학개론', min: 45, q: 40 }, { name: '민법', min: 50, q: 40 }] },
        { id: 'second', type: 'run', name: '2차', note: '1교시가 끝나면 쉬는 시간 50분 뒤에 2교시가 저절로 시작돼요.',
          steps: [{ name: '2차 1교시', min: 100, q: 80 }, { name: '쉬는 시간', min: 50, rest: true }, { name: '2차 2교시', min: 50, q: 40 }] },
        { id: 'day', type: 'run', name: '하루 전체', note: '1차부터 2차까지, 점심과 쉬는 시간도 실제와 같아요.',
          steps: [{ name: '1차', min: 100, q: 80 }, { name: '점심시간', min: 110, rest: true }, { name: '2차 1교시', min: 100, q: 80 }, { name: '쉬는 시간', min: 50, rest: true }, { name: '2차 2교시', min: 50, q: 40 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 틀린 문제는 오답노트에 모아 둘 수 있어요.'
    },
    {
      id: 'police', group: 'safe', page: 'police.html',
      name: '경찰(순경 공채)', short: '경찰', say: '세 과목 100문항, 100분',
      find: '순경 경찰공무원 경시생 헌법 형사법 경찰학',
      basis: '2026년 순경 공채 필기시험(경찰청)', checked: '2026-12-24',
      modes: [
        { id: 'whole', type: 'run', name: '통으로', note: '세 과목을 한 번에 풀어요. 과목 사이에 쉬는 시간이 없어요.', steps: [{ name: '순경 필기', min: 100, q: 100 }] },
        { id: 'split', type: 'split', name: '과목별로 나눠서', total: 100, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '헌법', min: 19, q: 20 }, { name: '형사법', min: 38, q: 40 }, { name: '경찰학', min: 38, q: 40 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 얼마나 집중했는지 점수로 보여 줘요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'teacher', group: 'cert', page: 'imyong.html',
      name: '중등 교원 임용', short: '임용', say: '교육학 60분, 전공 A·B 90분씩',
      find: '임용고시 임고 교사 교육학 논술 전공A 전공B 보건 영양 사서 상담 특수',
      basis: '2027학년도 중등교사 임용시험 공고(경기도교육청 공고 제2026-434호)', checked: '2026-12-24',
      modes: [
        { id: 'one', type: 'pick', name: '골라서', note: '잴 교시를 골라 주세요.',
          subjects: [{ name: '교육학', min: 60, q: 1 }, { name: '전공 A', min: 90, q: 12, on: true }, { name: '전공 B', min: 90, q: 11 }] },
        { id: 'day', type: 'run', name: '하루 전체', note: '세 교시를 쉬는 시간 40분까지 실제와 같게 이어서 재요.',
          steps: [{ name: '교육학', min: 60, q: 1 }, { name: '쉬는 시간', min: 40, rest: true }, { name: '전공 A', min: 90, q: 12 }, { name: '쉬는 시간', min: 40, rest: true }, { name: '전공 B', min: 90, q: 11 }] }
      ],
      app: '앱에서는 교육학과 전공에 쓴 시간이 따로 쌓이고, 한 주 계획도 세울 수 있어요.'
    },
    {
      id: 'gong7', group: 'gong', page: '7gup.html',
      name: '7급 공무원', short: '7급', say: '1차 PSAT 영역마다 60분, 2차 100분',
      find: '국가직 칠급 PSAT 피셋 기본 헌법 행정법 행정학 경제학 전문과목',
      basis: '2027년 PSAT 안내와 2026년 7급 2차 시험시간 안내(인사혁신처)', checked: '2026-12-24',
      modes: [
        { id: 'psat', type: 'pick', name: '1차 PSAT', note: '영역마다 25문항을 60분에 풀어요. 잴 영역을 골라 주세요.',
          subjects: [{ name: '언어논리', min: 60, q: 25, on: true }, { name: '상황판단', min: 60, q: 25 }, { name: '자료해석', min: 60, q: 25 }] },
        { id: 'second', type: 'run', name: '2차', note: '네 과목을 한 번에 풀어요. 과목 사이에 쉬는 시간이 없어요.', steps: [{ name: '7급 2차', min: 100, q: 100 }] },
        { id: 'secondsplit', type: 'split', name: '2차 나눠서', total: 100, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '과목 1', min: 24, q: 25 }, { name: '과목 2', min: 24, q: 25 }, { name: '과목 3', min: 24, q: 25 }, { name: '과목 4', min: 23, q: 25 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 얼마나 집중했는지 점수로 보여 줘요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'military', group: 'gong', page: 'gunmuwon.html',
      name: '군무원', short: '군무원', say: '9급 75분, 7급 100분',
      find: '일반군무원 육군 해군 공군 국방부 국어 행정법 행정학',
      basis: '2026년도 일반군무원 채용시험 공고(국방부 공고 제2026-142호)', checked: '2026-12-24',
      modes: [
        { id: 'g9', type: 'run', name: '9급', note: '세 과목 75문항을 한 번에 풀어요.', steps: [{ name: '군무원 9급', min: 75, q: 75 }] },
        { id: 'g9split', type: 'split', name: '9급 나눠서', total: 75, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '국어', min: 23, q: 25 }, { name: '전공과목 1', min: 23, q: 25 }, { name: '전공과목 2', min: 24, q: 25 }] },
        { id: 'g7', type: 'run', name: '7급', note: '네 과목 100문항을 한 번에 풀어요.', steps: [{ name: '군무원 7급', min: 100, q: 100 }] },
        { id: 'g7split', type: 'split', name: '7급 나눠서', total: 100, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '국어', min: 23, q: 25 }, { name: '전공과목 1', min: 24, q: 25 }, { name: '전공과목 2', min: 24, q: 25 }, { name: '전공과목 3', min: 24, q: 25 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 얼마나 집중했는지 점수로 보여 줘요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'fire', group: 'safe', page: 'fire.html',
      name: '소방공무원', short: '소방', say: '공채 75분, 경채 65분',
      find: '소방관 소방학개론 소방관계법규 행정법총론 구급 구조 응급처치학 공채 경채',
      basis: '2026년 소방공무원 채용시험 공고(소방청 공고 제2026-1호)', checked: '2026-12-24',
      modes: [
        { id: 'open', type: 'run', name: '공채', note: '세 과목 75문항을 한 번에 풀어요.', steps: [{ name: '소방 공채', min: 75, q: 75 }] },
        { id: 'opensplit', type: 'split', name: '공채 나눠서', total: 75, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '소방학개론', min: 23, q: 25 }, { name: '소방관계법규', min: 23, q: 25 }, { name: '행정법총론', min: 24, q: 25 }] },
        { id: 'career', type: 'run', name: '경채', note: '두 과목 65문항을 한 번에 풀어요.', steps: [{ name: '소방 경채', min: 65, q: 65 }] },
        { id: 'careersplit', type: 'split', name: '경채 나눠서', total: 65, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '소방학개론', min: 23, q: 25 }, { name: '분야 과목', min: 37, q: 40 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 얼마나 집중했는지 점수로 보여 줘요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'psat', group: 'gong', page: 'psat.html',
      name: 'PSAT', short: 'PSAT', say: '심화 영역마다 90분, 기본 60분',
      find: '피셋 피샛 공직적격성평가 5급 외교관 언어논리 자료해석 상황판단 헌법 심화 기본',
      basis: '2027년 공직적격성평가 안내(인사혁신처)', checked: '2026-12-24',
      modes: [
        { id: 'deep', type: 'pick', name: '심화', note: '영역마다 40문항 90분, 헌법은 25문항 25분이에요. 잴 영역을 골라 주세요.',
          subjects: [{ name: '헌법', min: 25, q: 25 }, { name: '언어논리', min: 90, q: 40, on: true }, { name: '자료해석', min: 90, q: 40 }, { name: '상황판단', min: 90, q: 40 }] },
        { id: 'basic', type: 'pick', name: '기본', note: '영역마다 25문항을 60분에 풀어요. 잴 영역을 골라 주세요.',
          subjects: [{ name: '언어논리', min: 60, q: 25, on: true }, { name: '상황판단', min: 60, q: 25 }, { name: '자료해석', min: 60, q: 25 }] }
      ],
      app: '앱에서는 영역마다 공부한 시간이 쌓이고, 틀린 문제는 오답노트에 모아 둘 수 있어요.'
    }
  ];

  var api = { GROUPS: GROUPS, EXAMS: EXAMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.YG_EXAMS = api;
})(typeof window !== 'undefined' ? window : this);
