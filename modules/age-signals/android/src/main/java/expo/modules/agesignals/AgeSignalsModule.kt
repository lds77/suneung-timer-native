package expo.modules.agesignals

import com.google.android.play.agesignals.AgeSignalsAccessRequest
import com.google.android.play.agesignals.AgeSignalsException
import com.google.android.play.agesignals.AgeSignalsManager
import com.google.android.play.agesignals.AgeSignalsManagerFactory
import com.google.android.play.agesignals.AgeSignalsRequest
import com.google.android.play.agesignals.ApplicableAgeFeaturesRequest
import com.google.android.play.agesignals.model.AgeSignalsStatus
import com.google.android.play.agesignals.model.ApplicableAgeFeature
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * 구글 Play 나이 신호 (2026-12-25).
 *
 * ★ 의무 지역이 아닌 곳에서 requestAgeSignalsAccess를 부르면 Play가 「나이 공유」 창을 띄운다(그 사람의 설정이
 *   「공유 전 확인」일 때). 그래서 appliesAsync로 **의무 지역인지 먼저 묻고**, 참일 때만 requestAsync를 부른다.
 *   의무 지역에서는 창이 뜨지 않는다. (developer.android.com/google/play/age-signals/request-age-signals)
 * ★ Play에서 받은 앱에서만 답이 온다. 직접 설치한 미리보기에서는 -9(APP_NOT_OWNED)로 실패하는 것이 정상이다.
 */
class AgeSignalsModule : Module() {
  private fun manager(): AgeSignalsManager {
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    return AgeSignalsManagerFactory.create(context.applicationContext)
  }

  override fun definition() = ModuleDefinition {
    Name("AgeSignals")

    /** 나이 신호를 받아야 하는 지역의 사용자인가. 창을 띄우지 않는다. */
    AsyncFunction("appliesAsync") { promise: Promise ->
      manager().getApplicableAgeFeatures(ApplicableAgeFeaturesRequest.builder().build())
        .addOnSuccessListener { promise.resolve(it.features().contains(ApplicableAgeFeature.MANDATORY_SHARING)) }
        .addOnFailureListener { promise.reject(coded(it)) }
        .addOnCanceledListener { promise.reject(cancelled()) }
    }

    /** 나이대를 요청한다. gates는 아이폰에서만 쓴다(구글은 0-12, 13-15, 16-17, 18+로 준다). */
    AsyncFunction("requestAsync") { _: List<Int>, promise: Promise ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      val manager = manager()
      manager.requestAgeSignalsAccess(AgeSignalsAccessRequest.builder().setActivity(activity).build())
        .addOnSuccessListener { access ->
          val status = statusName(access.ageSignalsStatus())
          if (status != SHARED) {
            promise.resolve(mapOf("status" to status, "lower" to null, "upper" to null))
          } else {
            manager.checkAgeSignals(AgeSignalsRequest.builder().build())
              .addOnSuccessListener { promise.resolve(mapOf("status" to status, "lower" to it.ageLower(), "upper" to it.ageUpper())) }
              .addOnFailureListener { promise.reject(coded(it)) }
              .addOnCanceledListener { promise.reject(cancelled()) }
          }
        }
        .addOnFailureListener { promise.reject(coded(it)) }
        .addOnCanceledListener { promise.reject(cancelled()) }
    }
  }

  private fun statusName(value: Int?): String? = when (value) {
    AgeSignalsStatus.SHARED -> SHARED
    AgeSignalsStatus.NOT_SHARED -> "NOT_SHARED"
    AgeSignalsStatus.VERIFICATION_REQUIRED -> "VERIFICATION_REQUIRED"
    else -> null
  }

  private fun coded(error: Exception): CodedException {
    val code = (error as? AgeSignalsException)?.errorCode
    return CodedException(if (code != null) "AGE_SIGNALS_$code" else "AGE_SIGNALS", error.message, error)
  }

  private fun cancelled() = CodedException("AGE_SIGNALS_CANCELLED", "cancelled", null)

  private companion object {
    const val SHARED = "SHARED"
  }
}
