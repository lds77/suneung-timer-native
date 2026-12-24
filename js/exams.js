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
    { id: 'suneung', name: '수능·진학' },
    { id: 'gong', name: '공무원' },
    { id: 'cert', name: '자격증' },
    { id: 'safe', name: '경찰·소방' },
    { id: 'health', name: '보건·복지' },
    { id: 'teach', name: '교원 임용' },
    { id: 'pro', name: '전문직' }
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
      id: 'teacher', group: 'teach', page: 'imyong.html',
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
    },
    {
      id: 'semusa', group: 'pro', page: 'semusa.html',
      name: '세무사', short: '세무사', say: '1차 80분씩, 2차 90분씩',
      find: '재정학 세법학개론 회계학개론 상법 민법 행정소송법 회계학1부 세법학1부 큐넷',
      basis: '2025년도 제62회 세무사 시행계획(공고 제2025-012호)과 2026년 1차 시험시간', checked: '2026-12-24',
      modes: [
        { id: 'one', type: 'pick', name: '골라서', note: '잴 교시를 골라 주세요.',
          subjects: [{ name: '1차 1교시', min: 80, q: 80, on: true }, { name: '1차 2교시', min: 80, q: 80 }, { name: '2차 회계학 1부', min: 90, q: 4 }, { name: '2차 회계학 2부', min: 90, q: 4 }, { name: '2차 세법학 1부', min: 90, q: 4 }, { name: '2차 세법학 2부', min: 90, q: 4 }] },
        { id: 'p1split', type: 'split', name: '1교시 나눠서', total: 80, spare: '마킹과 확인', note: '재정학과 세법학개론에 몇 분씩 쓸지 정하고 이어서 재요.',
          parts: [{ name: '재정학', min: 30, q: 40 }, { name: '세법학개론', min: 45, q: 40 }] },
        { id: 'first', type: 'run', name: '1차 전체', note: '쉬는 시간 30분까지 실제와 같게 이어서 재요.',
          steps: [{ name: '1교시', min: 80, q: 80 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '2교시', min: 80, q: 80 }] },
        { id: 'second', type: 'run', name: '2차 전체', note: '네 교시를 점심과 쉬는 시간까지 실제와 같게 이어서 재요.',
          steps: [{ name: '회계학 1부', min: 90, q: 4 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '회계학 2부', min: 90, q: 4 }, { name: '점심시간', min: 60, rest: true }, { name: '세법학 1부', min: 90, q: 4 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '세법학 2부', min: 90, q: 4 }] }
      ],
      app: '앱에서는 1차 과목과 2차 과목에 쓴 시간이 따로 쌓이고, 한 주 계획도 세울 수 있어요.'
    },
    {
      id: 'cpa', group: 'pro', page: 'cpa.html',
      name: '공인회계사', short: '회계사', say: '1차 100·120·90분, 2차 이틀',
      find: 'CPA 씨피에이 경영학 경제원론 기업법 세법개론 회계학 재무관리 회계감사 원가관리회계 재무회계',
      basis: '2026년도 제61회 공인회계사시험 시행계획(금융위원회 공고 제2025-834호)', checked: '2026-12-24',
      modes: [
        { id: 'one', type: 'pick', name: '1차 골라서', note: '잴 교시를 골라 주세요.',
          subjects: [{ name: '경영학·경제원론', min: 100, q: 64, on: true }, { name: '기업법·세법개론', min: 120, q: 80 }, { name: '회계학', min: 90, q: 50 }] },
        { id: 'first', type: 'run', name: '1차 하루', note: '세 교시를 점심과 쉬는 시간까지 이어서 재요.',
          steps: [{ name: '1교시', min: 100, q: 64 }, { name: '점심시간', min: 120, rest: true }, { name: '2교시', min: 120, q: 80 }, { name: '쉬는 시간', min: 50, rest: true }, { name: '3교시', min: 90, q: 50 }] },
        { id: 'second1', type: 'run', name: '2차 첫날', note: '세법, 재무관리, 회계감사를 120분씩 이어서 재요.',
          steps: [{ name: '세법', min: 120 }, { name: '점심시간', min: 90, rest: true }, { name: '재무관리', min: 120 }, { name: '쉬는 시간', min: 40, rest: true }, { name: '회계감사', min: 120 }] },
        { id: 'second2', type: 'run', name: '2차 둘째 날', note: '원가관리회계, 재무회계 Ⅰ은 120분, 재무회계 Ⅱ는 60분이에요.',
          steps: [{ name: '원가관리회계', min: 120 }, { name: '점심시간', min: 90, rest: true }, { name: '재무회계 Ⅰ', min: 120 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '재무회계 Ⅱ', min: 60 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 얼마나 집중했는지 점수로 보여 줘요.'
    },
    {
      id: 'nomusa', group: 'pro', page: 'nomusa.html',
      name: '공인노무사', short: '노무사', say: '1차 80분과 120분, 2차 이틀',
      find: '노동법 민법 사회보험법 경제학원론 경영학개론 인사노무관리론 행정쟁송법 경영조직론 노동경제학',
      basis: '2026년도 제35회 공인노무사 시행계획(공고 제2026-023호)', checked: '2026-12-24',
      modes: [
        { id: 'one', type: 'pick', name: '골라서', note: '잴 교시를 골라 주세요.',
          subjects: [{ name: '1차 1교시', min: 80, q: 80, on: true }, { name: '1차 2교시', min: 120, q: 120 }, { name: '2차 노동법 한 교시', min: 75 }, { name: '2차 인사노무관리론', min: 100, q: 3 }, { name: '2차 행정쟁송법', min: 100, q: 3 }, { name: '2차 선택과목', min: 100, q: 3 }] },
        { id: 'first', type: 'run', name: '1차 전체', note: '쉬는 시간 30분까지 실제와 같게 이어서 재요.',
          steps: [{ name: '1교시', min: 80, q: 80 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '2교시', min: 120, q: 120 }] },
        { id: 'second1', type: 'run', name: '2차 첫날', note: '노동법 두 교시와 인사노무관리론을 이어서 재요.',
          steps: [{ name: '노동법 1교시', min: 75 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '노동법 2교시', min: 75 }, { name: '점심시간', min: 80, rest: true }, { name: '인사노무관리론', min: 100, q: 3 }] },
        { id: 'second2', type: 'run', name: '2차 둘째 날', note: '행정쟁송법과 선택과목을 이어서 재요.',
          steps: [{ name: '행정쟁송법', min: 100, q: 3 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '선택과목', min: 100, q: 3 }] }
      ],
      app: '앱에서는 1차 과목과 2차 과목에 쓴 시간이 따로 쌓이고, 한 주 계획도 세울 수 있어요.'
    },
    {
      id: 'beopmusa', group: 'pro', page: 'beopmusa.html',
      name: '법무사', short: '법무사', say: '1차 120분 두 교시, 2차 120분씩',
      find: '헌법 상법 민법 가족관계등록법 민사집행법 상업등기법 비송사건절차법 부동산등기법 공탁법',
      basis: '2023년 제29회 법무사 1차 시험시간 공고(법원행정처)와 2026년 제32회 과목·배점', checked: '2026-12-24',
      modes: [
        { id: 'one', type: 'pick', name: '골라서', note: '교시마다 120분이에요. 잴 교시를 골라 주세요.',
          subjects: [{ name: '1차 1교시', min: 120, on: true }, { name: '1차 2교시', min: 120 }, { name: '2차 민법', min: 120 }, { name: '2차 형법·형소법', min: 120 }, { name: '2차 민소법·서류', min: 120 }, { name: '2차 등기법·신청서', min: 120 }] },
        { id: 'p1split', type: 'split', name: '1교시 나눠서', total: 120, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '헌법', min: 22 }, { name: '상법', min: 34 }, { name: '민법', min: 46 }, { name: '가족관계등록법', min: 11 }] },
        { id: 'p2split', type: 'split', name: '2교시 나눠서', total: 120, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '민사집행법', min: 40 }, { name: '상업등기법·비송법', min: 17 }, { name: '부동산등기법', min: 34 }, { name: '공탁법', min: 22 }] },
        { id: 'first', type: 'run', name: '1차 하루', note: '오전 120분, 오후 120분. 사이 2시간 30분도 실제와 같아요.',
          steps: [{ name: '1교시', min: 120 }, { name: '점심시간', min: 150, rest: true }, { name: '2교시', min: 120 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 틀린 문제는 오답노트에 모아 둘 수 있어요.'
    },
    {
      id: 'gampyeong', group: 'pro', page: 'gampyeongsa.html',
      name: '감정평가사', short: '감정평가사', say: '1차 120분과 80분, 2차 100분씩',
      find: '감평사 민법 경제학원론 부동산학원론 감정평가관계법규 회계학 감정평가실무 이론 보상법규',
      basis: '2025년도 제36회 감정평가사 시행계획(공고 제2025-003호), 2026년 1차와 문항 수 같음', checked: '2026-12-24',
      modes: [
        { id: 'one', type: 'pick', name: '골라서', note: '잴 교시를 골라 주세요.',
          subjects: [{ name: '1차 1교시', min: 120, q: 120, on: true }, { name: '1차 2교시', min: 80, q: 80 }, { name: '2차 감정평가실무', min: 100, q: 4 }, { name: '2차 감정평가이론', min: 100, q: 4 }, { name: '2차 보상법규', min: 100, q: 4 }] },
        { id: 'p1split', type: 'split', name: '1교시 나눠서', total: 120, spare: '마킹과 확인', note: '세 과목에 몇 분씩 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '민법', min: 34, q: 40 }, { name: '경제학원론', min: 45, q: 40 }, { name: '부동산학원론', min: 34, q: 40 }] },
        { id: 'first', type: 'run', name: '1차 전체', note: '쉬는 시간 30분까지 실제와 같게 이어서 재요.',
          steps: [{ name: '1교시', min: 120, q: 120 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '2교시', min: 80, q: 80 }] },
        { id: 'second', type: 'run', name: '2차 전체', note: '실무, 이론, 법규를 점심과 쉬는 시간까지 이어서 재요.',
          steps: [{ name: '감정평가실무', min: 100, q: 4 }, { name: '점심시간', min: 80, rest: true }, { name: '감정평가이론', min: 100, q: 4 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '보상법규', min: 100, q: 4 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 얼마나 집중했는지 점수로 보여 줘요.'
    },
    {
      id: 'haengjeongsa', group: 'pro', page: 'haengjeongsa.html',
      name: '행정사', short: '행정사', say: '1차 75분, 2차 100분 두 교시',
      find: '일반행정사 민법 행정법 행정학개론 행정절차론 사무관리론 행정사실무법 해사 외국어번역',
      basis: '2026년도 제14회 행정사 시행계획(공고 제2026-026호)', checked: '2026-12-24',
      modes: [
        { id: 'first', type: 'run', name: '1차', note: '세 과목 75문항을 75분에 이어서 풀어요.', steps: [{ name: '행정사 1차', min: 75, q: 75 }] },
        { id: 'firstsplit', type: 'split', name: '1차 나눠서', total: 75, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '민법(총칙)', min: 23, q: 25 }, { name: '행정법', min: 23, q: 25 }, { name: '행정학개론', min: 23, q: 25 }] },
        { id: 'second', type: 'run', name: '2차', note: '일반행정사 기준이에요. 쉬는 시간 30분까지 이어서 재요.',
          steps: [{ name: '2차 1교시', min: 100, q: 8 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '2차 2교시', min: 100, q: 8 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'bar', group: 'pro', page: 'byeonhosa.html',
      name: '변호사시험', short: '변호사시험', say: '선택형 70분, 사례형·기록형 120분부터',
      find: '변시 로스쿨 공법 형사법 민사법 선택형 사례형 기록형 모의시험',
      basis: '2027년 제16회 변호사시험 시간표(법무부 공고를 전한 보도)', checked: '2026-12-24',
      modes: [
        { id: 'choice', type: 'pick', name: '선택형', note: '잴 과목을 골라 주세요.',
          subjects: [{ name: '공법', min: 70, q: 40, on: true }, { name: '형사법', min: 70, q: 40 }, { name: '민사법', min: 120, q: 70 }] },
        { id: 'essay', type: 'pick', name: '사례·기록', note: '잴 시험을 골라 주세요.',
          subjects: [{ name: '공법 사례형', min: 120, on: true }, { name: '공법 기록형', min: 120 }, { name: '형사법 사례형', min: 120 }, { name: '형사법 기록형', min: 120 }, { name: '민사법 사례형', min: 210 }, { name: '민사법 기록형', min: 180 }, { name: '선택과목 사례형', min: 120 }] },
        { id: 'day1', type: 'run', name: '공법 하루', note: '첫날 시간표예요. 형사법을 보는 둘째 날도 시간이 같아요.',
          steps: [{ name: '선택형', min: 70, q: 40 }, { name: '점심시간', min: 140, rest: true }, { name: '사례형', min: 120 }, { name: '쉬는 시간', min: 90, rest: true }, { name: '기록형', min: 120 }] },
        { id: 'day4', type: 'run', name: '민사법 하루', note: '선택형과 기록형을 보는 날의 시간표예요.',
          steps: [{ name: '선택형', min: 120, q: 70 }, { name: '점심시간', min: 150, rest: true }, { name: '기록형', min: 180 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'byeonrisa', group: 'pro', page: 'byeonrisa.html',
      name: '변리사', short: '변리사', say: '1차 70·70·60분, 2차 120분씩',
      find: '산업재산권법 민법개론 자연과학개론 특허법 상표법 민사소송법',
      basis: '2025년도 제62회 변리사 시행계획(공고 제2024-184호), 2027년 시험 안내와 같음', checked: '2026-12-24',
      modes: [
        { id: 'one', type: 'pick', name: '골라서', note: '잴 교시를 골라 주세요.',
          subjects: [{ name: '산업재산권법', min: 70, q: 40, on: true }, { name: '민법개론', min: 70, q: 40 }, { name: '자연과학개론', min: 60, q: 40 }, { name: '2차 특허법', min: 120, q: 4 }, { name: '2차 상표법', min: 120, q: 4 }, { name: '2차 민사소송법', min: 120, q: 4 }, { name: '2차 선택과목', min: 120, q: 4 }] },
        { id: 'first', type: 'run', name: '1차 하루', note: '세 교시를 점심과 쉬는 시간까지 이어서 재요.',
          steps: [{ name: '산업재산권법', min: 70, q: 40 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '민법개론', min: 70, q: 40 }, { name: '점심시간', min: 80, rest: true }, { name: '자연과학개론', min: 60, q: 40 }] },
        { id: 'second', type: 'run', name: '2차 하루', note: '첫날과 둘째 날 모두 120분 두 교시예요.',
          steps: [{ name: '오전 과목', min: 120, q: 4 }, { name: '점심시간', min: 120, rest: true }, { name: '오후 과목', min: 120, q: 4 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 얼마나 집중했는지 점수로 보여 줘요.'
    },
    {
      id: 'gwansesa', group: 'pro', page: 'gwansesa.html',
      name: '관세사', short: '관세사', say: '1차 80분씩, 2차 80분 네 교시',
      find: '관세법개론 무역영어 내국소비세법 회계학 관세율표 상품학 관세평가 무역실무',
      basis: '2022년도 제39회 관세사 시행계획(공고 제2021-177호), 2026·2027년 시험 안내와 같음', checked: '2026-12-24',
      modes: [
        { id: 'one', type: 'pick', name: '골라서', note: '모든 교시가 80분이에요. 잴 교시를 골라 주세요.',
          subjects: [{ name: '1차 1교시', min: 80, q: 80, on: true }, { name: '1차 2교시', min: 80, q: 80 }, { name: '2차 관세법', min: 80, q: 4 }, { name: '2차 관세율표', min: 80, q: 4 }, { name: '2차 관세평가', min: 80, q: 4 }, { name: '2차 무역실무', min: 80, q: 4 }] },
        { id: 'p2split', type: 'split', name: '2교시 나눠서', total: 80, spare: '마킹과 확인', note: '내국소비세법과 회계학에 몇 분씩 쓸지 정하고 이어서 재요.',
          parts: [{ name: '내국소비세법', min: 30, q: 40 }, { name: '회계학', min: 45, q: 40 }] },
        { id: 'first', type: 'run', name: '1차 전체', note: '쉬는 시간 30분까지 이어서 재요.',
          steps: [{ name: '1교시', min: 80, q: 80 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '2교시', min: 80, q: 80 }] },
        { id: 'second', type: 'run', name: '2차 전체', note: '네 교시를 점심과 쉬는 시간까지 이어서 재요.',
          steps: [{ name: '관세법', min: 80, q: 4 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '관세율표 및 상품학', min: 80, q: 4 }, { name: '점심시간', min: 80, rest: true }, { name: '관세평가', min: 80, q: 4 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '무역실무', min: 80, q: 4 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 한 주 계획도 세울 수 있어요.'
    },
    {
      id: 'comhwal', group: 'cert', page: 'comhwal.html',
      name: '컴퓨터활용능력', short: '컴활', say: '1급 필기 60분, 실기 90분, 2급 40분',
      find: '컴활 1급 2급 필기 실기 엑셀 액세스 스프레드시트 데이터베이스 대한상공회의소 상시시험',
      basis: '컴퓨터활용능력 시험 안내(대한상공회의소), 2026년 확인', checked: '2026-12-24',
      modes: [
        { id: 'real', type: 'pick', name: '실기', note: '잴 과목을 골라 주세요. 둘을 고르면 앞 과목이 끝난 뒤 눌러서 이어 가요.',
          subjects: [{ name: '1급 스프레드시트', min: 45, on: true }, { name: '1급 데이터베이스', min: 45, on: true }, { name: '2급 스프레드시트', min: 40 }] },
        { id: 'w1', type: 'run', name: '1급 필기', note: '세 과목 60문항을 60분에 풀어요.',
          steps: [{ name: '컴활 1급 필기', min: 60, q: 60 }] },
        { id: 'w2', type: 'run', name: '2급 필기', note: '두 과목 40문항을 40분에 풀어요.',
          steps: [{ name: '컴활 2급 필기', min: 40, q: 40 }] }
      ],
      app: '앱의 오답노트에 틀린 문제를 모아 두면 다시 볼 때마다 표시할 수 있어요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'jeongcheo', group: 'cert', page: 'jeongbocheorigisa.html',
      name: '정보처리기사', short: '정보처리기사', say: '2027년부터 필기 120분, 실기 150분',
      find: '정처기 정보처리 필기 실기 소프트웨어 데이터베이스 프로그래밍 큐넷 기사',
      basis: '정보처리기사 출제기준(2027년 1월 1일부터, 한국산업인력공단)', checked: '2026-12-24',
      modes: [
        { id: 'written', type: 'run', name: '필기', note: '2027년부터 네 과목 80문항을 120분에 풀어요.',
          steps: [{ name: '정보처리기사 필기', min: 120, q: 80 }] },
        { id: 'split', type: 'split', name: '필기 나눠서', total: 120, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '소프트웨어 개발', min: 30, q: 20 }, { name: '데이터베이스 구축', min: 24, q: 20 }, { name: '프로그래밍 언어 활용', min: 36, q: 20 }, { name: '정보시스템 구축관리', min: 22, q: 20 }] },
        { id: 'real', type: 'run', name: '실기', note: '필답형을 150분 동안 써요.',
          steps: [{ name: '정보처리기사 실기', min: 150 }] }
      ],
      app: '앱의 오답노트에 틀린 문제를 모아 두면 다시 볼 때마다 표시할 수 있어요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'elec', group: 'cert', page: 'jeongigisa.html',
      name: '전기기사', short: '전기기사', say: '필기 150분, 실기 150분',
      find: '전기자기학 전력공학 전기기기 회로이론 제어공학 전기설비기술기준 KEC 큐넷 기사',
      basis: '전기기사 출제기준(2027년 1월 1일부터, 한국산업인력공단)', checked: '2026-12-24',
      modes: [
        { id: 'written', type: 'run', name: '필기', note: '다섯 과목 100문항을 150분에 풀어요.',
          steps: [{ name: '전기기사 필기', min: 150, q: 100 }] },
        { id: 'split', type: 'split', name: '필기 나눠서', total: 150, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '전기자기학', min: 32, q: 20 }, { name: '전력공학', min: 26, q: 20 }, { name: '전기기기', min: 28, q: 20 }, { name: '회로이론·제어공학', min: 36, q: 20 }, { name: '전기설비기술기준', min: 18, q: 20 }] },
        { id: 'real', type: 'run', name: '실기', note: '필답형을 150분 동안 써요.',
          steps: [{ name: '전기기사 실기', min: 150 }] }
      ],
      app: '앱의 오답노트에 틀린 문제를 모아 두면 다시 볼 때마다 표시할 수 있어요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'safety', group: 'cert', page: 'saneopanjeon.html',
      name: '산업안전기사', short: '산업안전기사', say: '2027년부터 필기 150분, 필답형 90분',
      find: '산안기 안전기사 인간공학 위험성평가 기계 전기 화학 건설안전 큐넷 기사',
      basis: '2027~2029년 산업안전기사 출제기준, 필기 100문항 2시간 30분(한국산업인력공단 큐넷)', checked: '2026-12-25',
      modes: [
        { id: 'written', type: 'run', name: '필기', note: '2027년부터 다섯 과목 100문항을 150분에 풀어요.',
          steps: [{ name: '산업안전기사 필기', min: 150, q: 100 }] },
        { id: 'split', type: 'split', name: '필기 나눠서', total: 150, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '산업재해 예방·안전보건교육', min: 26, q: 20 }, { name: '인간공학·위험성 평가', min: 30, q: 20 }, { name: '기계·기구 및 설비', min: 28, q: 20 }, { name: '전기 및 화학설비', min: 30, q: 20 }, { name: '건설공사', min: 26, q: 20 }] },
        { id: 'real', type: 'run', name: '실기 필답형', note: '작업형을 뺀 필답형 90분이에요.',
          steps: [{ name: '산업안전기사 필답형', min: 90 }] }
      ],
      app: '앱의 오답노트에 틀린 문제를 모아 두면 다시 볼 때마다 표시할 수 있어요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'sqld', group: 'cert', page: 'sqld.html',
      name: 'SQL 개발자(SQLD)', short: 'SQLD', say: '50문항, 90분',
      find: '에스큐엘디 SQL개발자 데이터 모델링 데이터자격검정',
      basis: 'SQLD 시험 안내(한국데이터산업진흥원) 2026~2027년', checked: '2026-12-24',
      modes: [
        { id: 'whole', type: 'run', name: '통으로', note: '두 과목 50문항을 90분에 풀어요.',
          steps: [{ name: 'SQLD', min: 90, q: 50 }] },
        { id: 'split', type: 'split', name: '과목별로 나눠서', total: 90, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '데이터 모델링의 이해', min: 14, q: 10 }, { name: 'SQL 기본 및 활용', min: 70, q: 40 }] }
      ],
      app: '앱의 오답노트에 틀린 문제를 모아 두면 다시 볼 때마다 표시할 수 있어요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'adsp', group: 'cert', page: 'adsp.html',
      name: '데이터분석 준전문가(ADsP)', short: 'ADsP', say: '50문항, 90분',
      find: '에이디에스피 데이터분석준전문가 통계 데이터자격검정',
      basis: 'ADsP 시험 안내(한국데이터산업진흥원) 2026~2027년', checked: '2026-12-24',
      modes: [
        { id: 'whole', type: 'run', name: '통으로', note: '세 과목 50문항을 90분에 풀어요.',
          steps: [{ name: 'ADsP', min: 90, q: 50 }] },
        { id: 'split', type: 'split', name: '과목별로 나눠서', total: 90, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '데이터 이해', min: 12, q: 10 }, { name: '데이터분석 기획', min: 14, q: 10 }, { name: '데이터분석', min: 57, q: 30 }] }
      ],
      app: '앱의 오답노트에 틀린 문제를 모아 두면 다시 볼 때마다 표시할 수 있어요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'jeonsan', group: 'cert', page: 'jeonsan.html',
      name: '전산세무·전산회계', short: '전산세무회계', say: '전산세무 90분, 전산회계 60분',
      find: '전산세무 1급 2급 전산회계 1급 2급 케이렙 KcLep 한국세무사회 이론 실무',
      basis: '전산세무·전산회계 시험 안내(한국세무사회), 2026년 확인', checked: '2026-12-24',
      modes: [
        { id: 'tax', type: 'run', name: '전산세무', note: '1급과 2급 모두 이론과 실무를 90분에 함께 풀어요.',
          steps: [{ name: '전산세무', min: 90 }] },
        { id: 'taxsplit', type: 'split', name: '세무 나눠서', total: 90, spare: '마킹과 확인', note: '이론과 실무에 몇 분씩 쓸지 정하고 이어서 재요.',
          parts: [{ name: '이론', min: 15 }, { name: '실무', min: 68 }] },
        { id: 'acc', type: 'run', name: '전산회계', note: '1급과 2급 모두 이론과 실무를 60분에 함께 풀어요.',
          steps: [{ name: '전산회계', min: 60 }] },
        { id: 'accsplit', type: 'split', name: '회계 나눠서', total: 60, spare: '마킹과 확인', note: '이론과 실무에 몇 분씩 쓸지 정하고 이어서 재요.',
          parts: [{ name: '이론', min: 12 }, { name: '실무', min: 43 }] }
      ],
      app: '앱의 오답노트에 틀린 문제를 모아 두면 다시 볼 때마다 표시할 수 있어요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'housing', group: 'cert', page: 'jutaekgwanrisa.html',
      name: '주택관리사(보)', short: '주택관리사', say: '1차 100분과 50분, 2차 100분',
      find: '주택관리사보 회계원리 공동주택시설개론 민법 주택관리관계법규 공동주택관리실무 큐넷',
      basis: '2026년 제29회 주택관리사보 시험(한국산업인력공단)', checked: '2026-12-24',
      modes: [
        { id: 'first', type: 'run', name: '1차', note: '1교시가 끝나면 쉬는 시간 30분 뒤에 2교시가 저절로 시작돼요.',
          steps: [{ name: '1차 1교시', min: 100, q: 80 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '1차 2교시', min: 50, q: 40 }] },
        { id: 'p1split', type: 'split', name: '1교시 나눠서', total: 100, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '회계원리', min: 52, q: 40 }, { name: '공동주택시설개론', min: 42, q: 40 }] },
        { id: 'second', type: 'run', name: '2차', note: '두 과목 80문항을 100분에 이어서 풀어요.',
          steps: [{ name: '주택관리사 2차', min: 100, q: 80 }] },
        { id: 'p2split', type: 'split', name: '2차 나눠서', total: 100, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '주택관리관계법규', min: 47, q: 40 }, { name: '공동주택관리실무', min: 47, q: 40 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 한 주 계획도 세울 수 있어요.'
    },
    {
      id: 'logistics', group: 'cert', page: 'mulryu.html',
      name: '물류관리사', short: '물류관리사', say: '1교시 120분, 2교시 80분',
      find: '물류관리론 화물운송론 국제물류론 보관하역론 물류관련법규 큐넷',
      basis: '2026년 제30회 물류관리사 시험(한국산업인력공단)', checked: '2026-12-24',
      modes: [
        { id: 'day', type: 'run', name: '전체', note: '쉬는 시간 30분까지 실제와 같게 이어서 재요.',
          steps: [{ name: '1교시', min: 120, q: 120 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '2교시', min: 80, q: 80 }] },
        { id: 'p1split', type: 'split', name: '1교시 나눠서', total: 120, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '물류관리론', min: 36, q: 40 }, { name: '화물운송론', min: 42, q: 40 }, { name: '국제물류론', min: 36, q: 40 }] },
        { id: 'p2split', type: 'split', name: '2교시 나눠서', total: 80, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '보관하역론', min: 36, q: 40 }, { name: '물류관련법규', min: 38, q: 40 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 한 주 계획도 세울 수 있어요.'
    },
    {
      id: 'geomjeong', group: 'suneung', page: 'geomjeong.html',
      name: '검정고시', short: '검정고시', say: '고졸·중졸 40분과 30분, 초졸 40분',
      find: '고졸 중졸 초졸 고검 중검 국어 수학 영어 사회 과학 한국사 도덕 선택과목',
      basis: '검정고시 시간표 안내(부산광역시교육청), 2026년 확인', checked: '2026-12-24',
      modes: [
        { id: 'one', type: 'pick', name: '과목 고르기', note: '고졸 기준이에요. 잴 과목을 골라 주세요.',
          subjects: [{ name: '국어', min: 40, q: 25, on: true }, { name: '수학', min: 40, q: 20 }, { name: '영어', min: 40, q: 25 }, { name: '사회', min: 30, q: 25 }, { name: '과학', min: 30, q: 25 }, { name: '한국사', min: 30, q: 25 }, { name: '선택과목', min: 30, q: 25 }] },
        { id: 'high', type: 'run', name: '고졸 하루', note: '일곱 과목을 점심과 쉬는 시간까지 이어서 재요.',
          steps: [{ name: '국어', min: 40, q: 25 }, { name: '쉬는 시간', min: 20, rest: true }, { name: '수학', min: 40, q: 20 }, { name: '쉬는 시간', min: 20, rest: true }, { name: '영어', min: 40, q: 25 }, { name: '쉬는 시간', min: 20, rest: true }, { name: '사회', min: 30, q: 25 }, { name: '점심시간', min: 70, rest: true }, { name: '과학', min: 30, q: 25 }, { name: '쉬는 시간', min: 20, rest: true }, { name: '한국사', min: 30, q: 25 }, { name: '쉬는 시간', min: 20, rest: true }, { name: '선택과목', min: 30, q: 25 }] },
        { id: 'mid', type: 'run', name: '중졸 하루', note: '여섯 과목을 점심과 쉬는 시간까지 이어서 재요.',
          steps: [{ name: '국어', min: 40, q: 25 }, { name: '쉬는 시간', min: 20, rest: true }, { name: '수학', min: 40, q: 20 }, { name: '쉬는 시간', min: 20, rest: true }, { name: '영어', min: 40, q: 25 }, { name: '쉬는 시간', min: 20, rest: true }, { name: '사회', min: 30, q: 25 }, { name: '점심시간', min: 70, rest: true }, { name: '과학', min: 30, q: 25 }, { name: '쉬는 시간', min: 20, rest: true }, { name: '선택과목', min: 30, q: 25 }] },
        { id: 'elem', type: 'run', name: '초졸 하루', note: '한 교시에 두 과목씩, 세 교시를 이어서 재요.',
          steps: [{ name: '국어·사회', min: 40, q: 40 }, { name: '쉬는 시간', min: 20, rest: true }, { name: '수학·과학', min: 40, q: 40 }, { name: '쉬는 시간', min: 20, rest: true }, { name: '선택 두 과목', min: 40, q: 40 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 틀린 문제는 오답노트에 모아 둘 수 있어요.'
    },
    {
      id: 'leet', group: 'suneung', page: 'leet.html',
      name: '법학적성시험(LEET)', short: '리트', say: '언어이해 70분, 추리논증 125분, 논술 110분',
      find: '리트 로스쿨 법학전문대학원 언어이해 추리논증 논술',
      basis: '2027학년도 법학적성시험 시행계획을 전한 보도와 시간표', checked: '2026-12-24',
      modes: [
        { id: 'one', type: 'pick', name: '골라서', note: '잴 영역을 골라 주세요.',
          subjects: [{ name: '언어이해', min: 70, q: 30, on: true }, { name: '추리논증', min: 125, q: 40 }, { name: '논술', min: 110, q: 2 }] },
        { id: 'lang', type: 'split', name: '언어이해 나눠서', total: 70, spare: '마킹과 확인', note: '여섯 문항씩 끊어서 13분마다 알려 줘요. 분은 바꿀 수 있어요.',
          parts: [{ name: '1~6번', min: 13, q: 6 }, { name: '7~12번', min: 13, q: 6 }, { name: '13~18번', min: 13, q: 6 }, { name: '19~24번', min: 13, q: 6 }, { name: '25~30번', min: 13, q: 6 }] },
        { id: 'day', type: 'run', name: '하루 전체', note: '세 교시를 점심과 쉬는 시간까지 이어서 재요.',
          steps: [{ name: '언어이해', min: 70, q: 30 }, { name: '쉬는 시간', min: 35, rest: true }, { name: '추리논증', min: 125, q: 40 }, { name: '점심시간', min: 70, rest: true }, { name: '논술', min: 110, q: 2 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 얼마나 집중했는지 점수로 보여 줘요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'postal', group: 'gong', page: 'gyeri.html',
      name: '우정 9급(계리직)', short: '계리직', say: '네 과목 80문항, 80분',
      find: '우체국 우정사업본부 우정9급 우편일반 예금일반 보험일반 컴퓨터일반 기초영어',
      basis: '2026년도 우정 9급(계리) 시행계획(우정인재개발원 공고 제2025-49호)', checked: '2026-12-24',
      modes: [
        { id: 'whole', type: 'run', name: '통으로', note: '네 과목을 한 번에 풀어요.',
          steps: [{ name: '계리직 필기', min: 80, q: 80 }] },
        { id: 'split', type: 'split', name: '과목별로 나눠서', total: 80, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '우편일반', min: 17, q: 20 }, { name: '예금일반', min: 18, q: 20 }, { name: '보험일반', min: 18, q: 20 }, { name: '컴퓨터일반', min: 22, q: 20 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 얼마나 집중했는지 점수로 보여 줘요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'elementary', group: 'teach', page: 'chodeung-imyong.html',
      name: '초등·유치원 교원 임용', short: '초등 임용', say: '교직논술 60분, 교육과정 A·B 70분씩',
      find: '초등임용 유치원임용 유아임용 임용고시 교직논술 교육과정A 교육과정B 교대',
      basis: '2027학년도 초등·유치원 임용 1차 시험을 전한 보도', checked: '2026-12-24',
      modes: [
        { id: 'one', type: 'pick', name: '골라서', note: '잴 교시를 골라 주세요.',
          subjects: [{ name: '교직논술', min: 60, q: 1 }, { name: '교육과정 A', min: 70, on: true }, { name: '교육과정 B', min: 70 }] },
        { id: 'day', type: 'run', name: '하루 전체', note: '오후 1시 40분에 끝나는 하루를, 쉬는 시간을 40분씩으로 잡아 이어서 재요.',
          steps: [{ name: '교직논술', min: 60, q: 1 }, { name: '쉬는 시간', min: 40, rest: true }, { name: '교육과정 A', min: 70 }, { name: '쉬는 시간', min: 40, rest: true }, { name: '교육과정 B', min: 70 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 한 주 계획도 세울 수 있어요.'
    },
    {
      id: 'care', group: 'health', page: 'yoyangbohosa.html',
      name: '요양보호사', short: '요양보호사', say: '필기와 실기 80문항, 90분',
      find: '요양보호론 실기 국시원 CBT 컴퓨터시험',
      basis: '2026년도 요양보호사 자격시험 안내(한국보건의료인국가시험원)', checked: '2026-12-24',
      modes: [
        { id: 'whole', type: 'run', name: '통으로', note: '필기 35문항과 실기 45문항을 90분에 이어서 풀어요.',
          steps: [{ name: '요양보호사', min: 90, q: 80 }] },
        { id: 'split', type: 'split', name: '나눠서', total: 90, spare: '마킹과 확인', note: '필기와 실기에 몇 분씩 쓸지 정하고 이어서 재요.',
          parts: [{ name: '필기(요양보호론)', min: 36, q: 35 }, { name: '실기', min: 48, q: 45 }] }
      ],
      app: '앱의 오답노트에 틀린 문제를 모아 두면 다시 볼 때마다 표시할 수 있어요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'nurseaide', group: 'health', page: 'ganhojomusa.html',
      name: '간호조무사', short: '간호조무사', say: '105문항, 105분',
      find: '기초간호학 보건간호학 공중보건학 실기 국시원 CBT 컴퓨터시험',
      basis: '2025년부터 바뀐 간호조무사 국가시험 문제 수와 시간표(한국보건의료인국가시험원)', checked: '2026-12-24',
      modes: [
        { id: 'whole', type: 'run', name: '통으로', note: '네 과목 105문항을 105분에 이어서 풀어요.',
          steps: [{ name: '간호조무사', min: 105, q: 105 }] },
        { id: 'split', type: 'split', name: '과목별로 나눠서', total: 105, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '기초간호학 개요', min: 33, q: 35 }, { name: '보건간호학 개요', min: 14, q: 15 }, { name: '공중보건학 개론', min: 19, q: 20 }, { name: '실기', min: 34, q: 35 }] }
      ],
      app: '앱의 오답노트에 틀린 문제를 모아 두면 다시 볼 때마다 표시할 수 있어요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'nurse', group: 'health', page: 'ganhosa.html',
      name: '간호사 국가시험', short: '간호사', say: '세 교시 95분, 95분, 80분',
      find: '간호 국시 국가고시 간국 성인간호학 모성 아동 지역사회 정신 관리 기본 법규',
      basis: '간호사 국가시험 시간표(한국보건의료인국가시험원), 2026년 확인', checked: '2026-12-24',
      modes: [
        { id: 'one', type: 'pick', name: '골라서', note: '잴 교시를 골라 주세요.',
          subjects: [{ name: '1교시', min: 95, q: 105, on: true }, { name: '2교시', min: 95, q: 105 }, { name: '3교시', min: 80, q: 85 }] },
        { id: 'p1split', type: 'split', name: '1교시 나눠서', total: 95, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '성인간호학', min: 60, q: 70 }, { name: '모성간호학', min: 30, q: 35 }] },
        { id: 'day', type: 'run', name: '하루 전체', note: '세 교시를 점심과 쉬는 시간까지 이어서 재요.',
          steps: [{ name: '1교시', min: 95, q: 105 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '2교시', min: 95, q: 105 }, { name: '점심시간', min: 70, rest: true }, { name: '3교시', min: 80, q: 85 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 얼마나 집중했는지 점수로 보여 줘요. 시험 날 D-Day도 넣을 수 있어요.'
    },
    {
      id: 'social', group: 'health', page: 'sahoebokjisa.html',
      name: '사회복지사 1급', short: '사회복지사 1급', say: '50분, 75분, 75분',
      find: '사복 1급 사회복지기초 사회복지실천 사회복지정책과 제도 큐넷',
      basis: '2026·2027년 사회복지사 1급 시험시간 안내(한국산업인력공단 시행)', checked: '2026-12-24',
      modes: [
        { id: 'one', type: 'pick', name: '골라서', note: '잴 교시를 골라 주세요.',
          subjects: [{ name: '1교시 기초', min: 50, q: 50 }, { name: '2교시 실천', min: 75, q: 75, on: true }, { name: '3교시 정책과 제도', min: 75, q: 75 }] },
        { id: 'p2split', type: 'split', name: '2교시 나눠서', total: 75, spare: '마킹과 확인', note: '과목마다 몇 분을 쓸지 정하고, 푸는 순서대로 이어서 재요.',
          parts: [{ name: '사회복지실천론', min: 22, q: 25 }, { name: '사회복지실천기술론', min: 23, q: 25 }, { name: '지역사회복지론', min: 23, q: 25 }] },
        { id: 'day', type: 'run', name: '하루 전체', note: '세 교시를 쉬는 시간 30분까지 이어서 재요.',
          steps: [{ name: '1교시', min: 50, q: 50 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '2교시', min: 75, q: 75 }, { name: '쉬는 시간', min: 30, rest: true }, { name: '3교시', min: 75, q: 75 }] }
      ],
      app: '앱에서는 과목마다 공부한 시간이 쌓이고, 얼마나 집중했는지 점수로 보여 줘요. 시험 날 D-Day도 넣을 수 있어요.'
    }
  ];

  var api = { GROUPS: GROUPS, EXAMS: EXAMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.YG_EXAMS = api;
})(typeof window !== 'undefined' ? window : this);
