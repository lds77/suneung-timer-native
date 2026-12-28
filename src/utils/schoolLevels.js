// 새로 고를 수 있는 학교급 (2026-12-29)
// 스토어에 「13세 이상」으로 적으면서 초등학생을 고르게 하면 말이 어긋난다 → 처음 켤 때도, 설정에서도 중학생부터 고른다.
// 이미 초등으로 쓰는 사람은 그대로 쓴다. 학년이 오르면 저학년에서 고학년으로 옮겨야 하니 그 사람에게는 초등 둘이 다 보인다.
const isElementary = school => String(school || '').startsWith('elementary');
export const schoolAllowed = (school, current) => !isElementary(school) || isElementary(current);
