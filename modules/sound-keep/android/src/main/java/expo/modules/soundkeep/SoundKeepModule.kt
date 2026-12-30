package expo.modules.soundkeep

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference

// 집중 사운드를 트는 동안만 도는 서비스를 켜고 끈다. 소리 자체는 expo-audio가 낸다.
// ★서비스가 없으면 앱을 벗어난 뒤의 소리를 잃는다★ — 16까지는 다른 앱으로 간 지 1분 남짓 뒤에 앱이 통째로 얼고, 17은 화면이 안 보이는
//   앱의 소리를 끈다(targetSdk와 상관없이). 1.0.47까지 그랬다 (2026-12-30 확인).
// expo-audio의 잠금화면 조작(setActiveForLockScreen)을 쓰지 않는 까닭: 앱을 밀어서 닫아도 그 서비스가 남아 소리가 계속 나고,
//   잠금화면에 큰 음악 카드가 떠서 흐르는 시간 알림을 밀어낸다.
class SoundKeepModule : Module() {
  companion object {
    private var current: WeakReference<SoundKeepModule>? = null
    fun alive() = current?.get() != null

    /** 알림의 「멈추기」를 눌렀거나, 끼어든 채 오래 지났다 — 소리는 자바스크립트가 멈춘다 */
    fun askStop() {
      try { current?.get()?.sendEvent("onStop") } catch (_: Throwable) {}
    }
  }

  // Record(@Field)가 아니라 Map으로 받는다 — R8을 켠 판에서 Record 변환이 실패했다(TimerNotifModule의 설명)
  private fun send(action: String, o: Map<String, Any?>): Boolean {
    val ctx = appContext.reactContext ?: return false
    return try {
      val intent = Intent(ctx, SoundKeepService::class.java).setAction(action)
      for (k in SoundKeepService.TEXTS) (o[k] as? String)?.let { intent.putExtra(k, it) }
      // startForegroundService가 아니라 startService — 앱이 보일 때만 부르므로 이것으로 되고, 「제때 알림을 안 띄웠다」고 앱이 죽는 일이 없다.
      // 안 보일 때 부르면 안드로이드가 예외로 막는다 → false. 앱으로 돌아올 때 다시 부른다(useAppState)
      ctx.startService(intent) != null
    } catch (_: Throwable) {
      false
    }
  }

  private fun stop(): Boolean {
    val ctx = appContext.reactContext ?: return false
    return try { ctx.stopService(Intent(ctx, SoundKeepService::class.java)) } catch (_: Throwable) { false }
  }

  override fun definition() = ModuleDefinition {
    Name("SoundKeep")
    Events("onStop")

    OnCreate { current = WeakReference(this@SoundKeepModule) }
    OnDestroy {
      if (current?.get() === this@SoundKeepModule) current = null
      stop()
    }

    // 소리를 트는 중 — { title, text, stop, channel }
    Function("play") { o: Map<String, Any?> -> return@Function send(SoundKeepService.PLAY, o) }
    // 전화 같은 것이 끼어들어 잠깐 멈춤 — 끝나면 이어 틀어야 하니 서비스를 잃지 않는다. 통화도 아닌데 안 돌아오면 스스로 끝낸다
    Function("hold") { o: Map<String, Any?> -> return@Function send(SoundKeepService.HOLD, o) }
    Function("stop") { return@Function stop() }
  }
}
