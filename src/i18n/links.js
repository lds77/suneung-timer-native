// 언어에 따라 다른 주소. 영어 방침 페이지를 사이트에 올리면 EN_PRIVACY에 주소를 넣는다 —
// 그 전까지는 한국어 방침으로 간다(없는 페이지로 보내지 않는다).
import { phoneTag } from './boot';
import { APP_NAME, isKoreanTag } from './languages';
import { I } from './runtime';

const KO_PRIVACY = 'https://lds77.github.io/suneung-timer-native/privacy-policy.html';
const EN_PRIVACY = null;
export const privacyUrl = () => (I.ko ? KO_PRIVACY : EN_PRIVACY || KO_PRIVACY);

// 앱은 한국어인데 폰이 다른 언어인 사람 — 홈 화면과 폰 설정에는 해외 이름으로 적혀 있다(운영체제가 폰의 언어로 고른다).
// 「목록에서 열공메이트를 찾으세요」라고만 하면 그 이름이 없다. 한국어 폰과 다른 언어의 화면에서는 글이 그대로다
export const withPhoneName = text => (I.ko && !isKoreanTag(phoneTag() || 'ko') ? text.replace(/열공메이트/g, `열공메이트(또는 ${APP_NAME})`) : text);
