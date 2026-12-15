// 수능 D-Day 프리셋 날짜 (2026-12-15)
// 예전엔 '수능 2027'(2027-11-18)을 온보딩·플래너 두 곳에 박아 두고 해마다 손으로 바꿨다.
// 그 수능이 지나면 새 사용자에게 지난 날짜(D+N)가 프리셋으로 떴다(2026-11-24 주석). 이제 오늘 기준으로 다음 수능을 고른다.
//
// ★해마다 교육부가 다음 수능 날짜를 발표하면 OFFICIAL_SUNEUNG_DATES에 한 줄 더할 것★
// 표에 없는 해는 「11월 13~19일 사이의 목요일」로 어림한다 — 2018~2028년 수능(2020년 12월 3일 코로나 연기 제외)이
// 모두 이 칸에 들어간다(11/15, 11/14, 11/18, 11/17, 11/16, 11/14, 11/13, 11/19, 11/18, 11/16). 어림값은 발표와 다를 수 있다.
// (처음엔 12~18일로 적었는데 2026년 수능이 11/19라 빠졌다 — 2026-12-15 자체 감사에서 고침)
// 사용자가 이미 저장한 D-Day는 건드리지 않는다 — 이 함수는 새로 고르는 프리셋 버튼에만 쓰인다.

export const OFFICIAL_SUNEUNG_DATES = {
  2026: '2026-11-19', // 2027학년도 수능 — 교육부 발표 2026-11-19(목)
  2027: '2027-11-18', // 2028학년도 수능 — 교육부 발표 2027-11-18(목)
  2028: '2028-11-16', // 2029학년도 수능 — 교육부 발표(2026-08-18 보도) 2028-11-16(목)
};

const pad = n => String(n).padStart(2, '0');

// 11월 13~19일 사이의 목요일 (7일 칸이라 꼭 하나)
export const estimateSuneungDate = (year) => {
  for (let d = 13; d <= 19; d++) {
    if (new Date(year, 10, d).getDay() === 4) return `${year}-11-${pad(d)}`;
  }
  return null; // 도달 불가
};

// todayStr: 'YYYY-MM-DD' (getToday()). 시험 당일까지는 그해 수능, 다음 날부터 다음 해 수능
export const nextSuneung = (todayStr) => {
  const y0 = parseInt(String(todayStr).slice(0, 4), 10);
  for (let y = y0; y <= y0 + 1; y++) {
    const official = OFFICIAL_SUNEUNG_DATES[y];
    const date = official || estimateSuneungDate(y);
    if (date >= todayStr) return { year: y, date, label: `수능 ${y}`, estimated: !official };
  }
  const y = y0 + 1;
  return { year: y, date: estimateSuneungDate(y), label: `수능 ${y}`, estimated: true };
};
