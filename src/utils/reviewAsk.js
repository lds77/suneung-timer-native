// 스토어 리뷰 요청 정책 + 실행 (순수 판정 로직은 shouldAskReview — 테스트 대상)
// 정책: 누적 완료 세션 20회부터(2주차 정착 사용자 — 수락률 고려), 조건 만족 시 모두에게 동일하게 요청 (보상 없음).
//
// ★아이폰은 애플이 주는 창만 쓴다★ (2026-12-26). 심사 지침 5.6.1이 앱이 직접 만든 별점 창을 허용하지 않는다.
//   1.0.47까지는 두 폰 모두 아래의 안내창이었다. 애플의 창은 앱을 떠나지 않고 별을 누를 수 있어 답하기도 쉽다.
//   창이 실제로 떴는지는 iOS가 알려 주지 않으므로, 부른 것을 「한 번 물었다」로 센다. 한 번 부르면 120일 쉬고 모두 세 번까지.
// 안드로이드: 안내창 → 스토어 페이지. '나중에'는 30일 뒤 재요청, 3회 미루면 더 묻지 않음. 남기기 선택 시 종료.
// 설정 → 도움말의 「리뷰 남기기」는 사용자가 스스로 누르는 길이라 두 폰 모두 스토어 페이지를 바로 연다.
import { Platform, Linking, Alert } from 'react-native';

export const REVIEW_MIN_SESSIONS = 20;
export const REVIEW_LATER_COOLDOWN_MS = 30 * 86400000;
export const REVIEW_IOS_COOLDOWN_MS = 120 * 86400000;
export const REVIEW_MAX_LATER = 3;

const IOS_REVIEW_URL = 'https://apps.apple.com/app/id6759892516?action=write-review';
const AOS_REVIEW_URL = 'market://details?id=com.yeolgong.timer&showAllReviews=true';
const AOS_WEB_URL = 'https://play.google.com/store/apps/details?id=com.yeolgong.timer';

let askReview = null;
if (Platform.OS === 'ios') {
  try { askReview = require('../../modules/ask-review').default; } catch { askReview = null; }
}

export const shouldAskReview = (sessionCount, settings = {}, now = Date.now(), cooldownMs = REVIEW_LATER_COOLDOWN_MS) => {
  if (sessionCount < REVIEW_MIN_SESSIONS) return false;
  if (settings.reviewAskDone) return false;
  if ((settings.reviewAskLaterCount || 0) >= REVIEW_MAX_LATER) return false;
  if (settings.reviewAskLaterAt && now - settings.reviewAskLaterAt < cooldownMs) return false;
  return true;
};

// 스토어 리뷰 페이지 직접 열기 — 안드로이드의 인앱 리뷰 API(Play In-App Review)는 패널을 못 띄워도
// 성공으로 조용히 끝나는 구조라(사이드로드/쿼터 등) 신뢰할 수 없어 URL을 연다
export const openStoreReview = async () => {
  const url = Platform.OS === 'ios' ? IOS_REVIEW_URL : AOS_REVIEW_URL;
  try {
    await Linking.openURL(url);
  } catch {
    if (Platform.OS === 'android') { try { await Linking.openURL(AOS_WEB_URL); } catch {} }
  }
};

// 결과 모달이 닫힌 뒤 호출 — 조건 판정 + 프롬프트 + 설정 기록까지 담당
export const maybeAskReview = (sessionCount, settings, updateSettings) => {
  const asked = () => ({ reviewAskLaterAt: Date.now(), reviewAskLaterCount: (settings?.reviewAskLaterCount || 0) + 1 });
  if (Platform.OS === 'ios') {
    // 옛 빌드(모듈 없음)에서는 묻지 않는다 — 안내창으로 돌아가면 다시 지침에 어긋난다
    if (!askReview || !shouldAskReview(sessionCount, settings, Date.now(), REVIEW_IOS_COOLDOWN_MS)) return;
    updateSettings(asked());
    askReview.ask().catch(() => {});
    return;
  }
  if (!shouldAskReview(sessionCount, settings)) return;
  Alert.alert(
    '열공메이트가 도움이 되고 있나요?',
    '별점과 한 줄 리뷰가 다음 업데이트를 만드는 큰 힘이 돼요. 잠깐 시간 내주실 수 있나요?',
    [
      { text: '나중에', style: 'cancel', onPress: () => updateSettings(asked()) },
      {
        text: '리뷰 남기기',
        onPress: () => { updateSettings({ reviewAskDone: true }); openStoreReview(); },
      },
    ],
  );
};
