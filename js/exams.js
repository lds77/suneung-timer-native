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
    }
  ];

  var api = { GROUPS: GROUPS, EXAMS: EXAMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.YG_EXAMS = api;
})(typeof window !== 'undefined' ? window : this);
