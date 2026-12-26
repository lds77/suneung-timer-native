// 영어 번역은 한 벌이지만 날짜의 순서와 몇 낱말은 나라마다 다르다 (2026-12-27, 영어 화면을 읽다가)
//   미국·캐나다·필리핀과 달을 먼저 적는 동아시아: Dec 23 · Math · Favorites
//   나머지(영국·인도·호주·싱가포르·나이지리아 …): 23 Dec · Maths · Favourites
// 번역표는 앞의 것으로 적어 두고, 폰의 지역이 뒤쪽이면 앱을 켤 때 한 번 바꾼다. 지역을 모르면 그대로 둔다
const MONTH_FIRST = new Set('US CA PH PR GU VI AS MP UM MH FM PW LR KR JP TW'.split(' '));
const WORDS = [
  [/\{0:mon\} \{1\}/g, '{1} {0:mon}'],
  [/\bMath\b/g, 'Maths'], [/avorite/g, 'avourite'], [/\b([Cc])olor/g, '$1olour'], [/\b([Mm])emoriz/g, '$1emoris'],
  [/\blicenses\b/g, 'licences'], [/\bvacation\b/g, 'holiday'],
];
const ANY = /\{0:mon\} \{1\}|\bMath\b|avorite|\b[Cc]olor|\b[Mm]emoriz|\blicenses\b|\bvacation\b/;

export const englishFor = (table, region) => {
  if (!table || !region || MONTH_FIRST.has(region)) return table;
  const out = { ...table };
  for (const k in out) if (ANY.test(out[k])) out[k] = WORDS.reduce((s, [from, to]) => s.replace(from, to), out[k]);
  return out;
};
