// 언어에 따라 다른 주소. 영어 방침 페이지를 사이트에 올리면 EN_PRIVACY에 주소를 넣는다 —
// 그 전까지는 한국어 방침으로 간다(없는 페이지로 보내지 않는다).
import { I } from './runtime';

const KO_PRIVACY = 'https://lds77.github.io/suneung-timer-native/privacy-policy.html';
const EN_PRIVACY = null;
export const privacyUrl = () => (I.ko ? KO_PRIVACY : EN_PRIVACY || KO_PRIVACY);
