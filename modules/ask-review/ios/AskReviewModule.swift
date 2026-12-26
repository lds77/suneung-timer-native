import ExpoModulesCore
import StoreKit
import UIKit

// 애플이 주는 별점 창. 아이폰에서는 이것만 쓴다 — 심사 지침 5.6.1은 앱이 직접 만든 별점 창을 허용하지 않는다.
// 언제 부를지는 JS(src/utils/reviewAsk.js)가 정한다. 실제로 띄울지는 iOS가 정하고(한 해에 세 번까지) 결과는 알려 주지 않는다.
// ★TestFlight에서는 창이 아예 뜨지 않는다★ — 애플이 그렇게 정했다. 안 뜬다고 고장이 아니다.
public class AskReviewModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AskReview")

    // → 청했으면 true, 앞에 나와 있는 화면이 없으면 false
    AsyncFunction("ask") { @MainActor () async -> Bool in
      let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
      guard let scene = scenes.first(where: { $0.activationState == .foregroundActive }) else { return false }
      if #available(iOS 16.0, *) {
        AppStore.requestReview(in: scene)
      } else {
        SKStoreReviewController.requestReview(in: scene)
      }
      return true
    }
  }
}
