// 연속모드 ↔ 즐겨찾기 변환 (순수).
// 저장할 때 휴식 표시를 버리면, 즐겨찾기로 다시 실행한 휴식이 공부로 기록된다. 저장과 실행은 여기를 지난다.

// 앱이 만드는 휴식 항목의 이름과 색. 표시가 빠진 채 저장돼 있는 옛 즐겨찾기를 알아본다.
const APP_REST_ITEMS = [['쉬는시간', '#27AE60'], ['점심시간', '#27AE60'], ['완전 휴식', '#B2BEC3']];

// 언어를 바꾸며 앱이 옮긴 이름이면 처음 이름으로 견준다(i18n/ownNames의 own) — 「Full rest」로 보여도 휴식이다
const firstLabel = (it) => (it?.own && it.own.as === it.label ? it.own.n : it?.label);

export const isRestItem = (it) =>
  !!it?.isBreak || APP_REST_ITEMS.some(([label, color]) => firstLabel(it) === label && it?.color === color);

// 실행 중인 연속모드 타이머 → 즐겨찾기에 담을 칸
export const seqFavFields = (t) => ({
  seqItems: (t.seqItems || []).map(it => ({
    label: it.label, color: it.color, min: Math.round(it.totalSec / 60), isBreak: isRestItem(it),
  })),
  // 0은 「사이 휴식 없음」이라는 값이다 — 비었을 때만 5분
  seqBreak: Math.round((t.seqBreakSec ?? 300) / 60),
});

// 즐겨찾기 → startSequence에 넘길 항목과 사이 휴식
export const seqStartFromFav = (fav) => {
  // 표시가 빠진 앱 휴식 항목이 있으면 예전 ★ 저장에서 온 것이다. 그 저장은 사이 휴식 0도 5로 바꿨고,
  // 앱이 휴식 항목을 넣는 연속모드(학습법·수능 시간표·직접 만들기)는 모두 사이 휴식이 0이다.
  const savedByOldStar = fav.seqItems.some(it => it.isBreak === undefined && isRestItem(it));
  return {
    items: fav.seqItems.map(it => ({
      label: it.label, color: it.color, totalSec: it.min * 60, type: 'countdown', isBreak: isRestItem(it),
    })),
    breakSec: savedByOldStar ? 0 : (fav.seqBreak ?? 5) * 60,
  };
};
