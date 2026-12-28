// 언어에 따라 다른 주소. 영어 방침은 2026-12-28에 사이트에 올렸다 — 이 쪽의 이름을 바꾸거나 내리면 나간 앱의 링크가 끊긴다.
import { NOTICE_KEY, phoneTag } from './boot';
import { APP_NAME, isKoreanTag } from './languages';
import { I } from './runtime';

const KO_PRIVACY = 'https://lds77.github.io/suneung-timer-native/privacy-policy.html';
const EN_PRIVACY = 'https://lds77.github.io/suneung-timer-native/en/privacy.html';
export const privacyUrl = () => (I.ko ? KO_PRIVACY : EN_PRIVACY);

// 앱은 한국어인데 폰이 다른 언어인 사람 — 홈 화면과 폰 설정에는 해외 이름으로 적혀 있다(운영체제가 폰의 언어로 고른다).
// 「목록에서 열공메이트를 찾으세요」라고만 하면 그 이름이 없다. 한국어 폰과 다른 언어의 화면에서는 글이 그대로다
// 거꾸로 한국어 폰에서 다른 언어를 고른 사람의 홈 화면에는 「열공메이트」로 적혀 있다
export const withPhoneName = (text) => {
  const koreanPhone = isKoreanTag(phoneTag() || 'ko');
  if (I.ko) return koreanPhone ? text : text.replace(/열공메이트/g, `열공메이트(또는 ${APP_NAME})`);
  return koreanPhone ? text.split(APP_NAME).join(`열공메이트 (${APP_NAME})`) : text;
};

// 홈 화면의 이름이 바뀐 것을 한 번만 알린다. 폰의 말이 한국어가 아닌데 한국어로 쓰던 사람에게만(boot.js가 적어 둔다) —
// 앱 안은 그대로인데 이름만 낯설어져 「앱이 바뀌었나」 하게 된다. 그사이 앱의 말을 바꾼 사람에게는 말하지 않는다
// 표는 「알겠어요」를 누른 뒤에 지운다 — 먼저 지우면 다른 창과 겹쳐 못 본 사람에게 다시 말할 길이 없다. 켜 있는 동안에는 한 번만 띄운다
let shown = false;
export const showRenamedNotice = async (alert, storage = require('@react-native-async-storage/async-storage').default) => {
  try {
    if (shown || await storage.getItem(NOTICE_KEY) !== 'due') return false;
    const done = () => Promise.resolve(storage.removeItem(NOTICE_KEY)).catch(() => {});
    if (!I.ko) { await done(); return false; }
    shown = true;
    alert('홈 화면의 이름이 바뀌었어요', `이 폰의 언어가 한국어가 아니라서, 홈 화면과 알림에는 이제 "${APP_NAME}"라고 나와요.\n\n같은 앱이고 공부 기록도 그대로예요. 앱 안은 쓰시던 한국어 그대로 두었어요.\n\n다른 언어로 보려면 설정 > 언어에서 고르면 돼요. 폰의 언어를 한국어로 두면 이름도 다시 "열공메이트"로 보여요.`, [{ text: '알겠어요', onPress: done }]);
    return true;
  } catch { return false; }
};
