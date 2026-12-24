import DeclaredAgeRange
import ExpoModulesCore

/// JS로 돌려주는 답. 사전([String: Any?]) 대신 Record를 쓴다 — 빈 값(nil)이 그대로 null로 간다.
struct AgeSignalAnswer: Record {
  @Field var status: String?
  @Field var lower: Int?
  @Field var upper: Int?

  init() {}
  init(status: String?, lower: Int? = nil, upper: Int? = nil) {
    self.status = status
    self.lower = lower
    self.upper = upper
  }
}

/// 애플 나이대 신호 (2026-12-25). Declared Age Range.
///
/// ★ 법으로 정한 지역의 계정인지 먼저 묻고(appliesAsync), 참일 때만 나이대를 요청한다(requestAsync).
///   그 밖의 나라에서 요청하면 「나이대를 공유할까요」 창이 뜬다.
/// ★ `com.apple.developer.declared-age-range` 권한이 앱 서명에 있어야 한다 (app.config.js의 entitlements).
public class AgeSignalsModule: Module, @unchecked Sendable {
  public func definition() -> ModuleDefinition {
    Name("AgeSignals")

    // iOS 26.2보다 낮으면 알 길이 없다 → nil. 애플은 그런 폰의 계정에는 새 요건이 닿지 않는다고 적는다.
    AsyncFunction("appliesAsync") { () -> Bool? in
      if #available(iOS 26.4, *) {
        return try await AgeRangeService.shared.requiredRegulatoryFeatures.contains(.declaredAgeRangeRequired)
      }
      if #available(iOS 26.2, *) {
        return try await AgeRangeService.shared.isEligibleForAgeFeatures
      }
      return nil
    }

    AsyncFunction("requestAsync") { (gates: [Int]) -> AgeSignalAnswer in
      guard #available(iOS 26.0, *), let first = gates.first else {
        return AgeSignalAnswer()
      }
      let controller: UIViewController? = await MainActor.run { [appContext] in
        appContext?.utilities?.currentViewController()
      }
      guard let controller else {
        throw Exception(name: "AgeSignalsNoViewController", description: "no view controller")
      }
      let response = try await AgeRangeService.shared.requestAgeRange(
        ageGates: first, gates.count > 1 ? gates[1] : nil, gates.count > 2 ? gates[2] : nil, in: controller
      )
      switch response {
      case .sharing(let range):
        return AgeSignalAnswer(status: "SHARED", lower: range.lowerBound, upper: range.upperBound)
      case .declinedSharing:
        return AgeSignalAnswer(status: "NOT_SHARED")
      @unknown default:
        return AgeSignalAnswer()
      }
    }
  }
}
