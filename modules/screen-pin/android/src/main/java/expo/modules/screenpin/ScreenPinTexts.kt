package expo.modules.screenpin

import android.content.Context
import java.io.File

// 이탈 알림 채널의 이름 번역 (2026-12-24, 해외 출시 준비)
// 한국어에서는 원문이 그대로 나온다. 표(시작·끝 표시 사이)는 스크립트가 만든다.
// 번역이 없는 언어의 폰에서는 영어가 나온다.
internal object ScreenPinTexts {
  fun get(ctx: Context, ko: String): String {
    val lang = language(ctx)
    if (lang == "ko") return ko
    return TABLES[lang]?.get(ko) ?: TABLES["en"]?.get(ko) ?: ko
  }

  // 앱 화면과 같은 언어를 고른다 (src/i18n/boot.js와 같은 차례):
  // 앱이 적어 둔 언어(ui-language.txt) → 폰의 첫 언어. 한국어 폰에서도 설정에서 다른 언어를 고를 수 있다(12/27).
  // 파일을 보는 까닭: 다른 언어의 폰에서 전부터 쓰던 사람은 앱이 한국어로 남는다
  private fun language(ctx: Context): String {
    val phone = match(ctx.resources.configuration.locales.get(0)?.toLanguageTag() ?: "")
    val saved = try { File(ctx.filesDir, "ui-language.txt").readText().trim() } catch (_: Throwable) { "" }
    return if (saved == "ko" || TABLES.containsKey(saved)) saved else phone // 'auto'와 모르는 글은 폰의 언어
  }

  // 폰의 언어 표시 → 우리 언어 (src/i18n/languages.js matchLanguage와 같은 규칙)
  private fun match(tag: String): String {
    val parts = tag.lowercase().split("-", "_")
    val base = parts[0]
    if (base.isEmpty()) return "ko" // 모르면 지금처럼 한국어
    if (base == "zh" || base == "yue") {
      if (parts.contains("hant")) return "zh-Hant"
      if (parts.contains("hans")) return "zh-Hans"
      val traditional = base == "yue" || parts.contains("tw") || parts.contains("hk") || parts.contains("mo")
      return if (traditional) "zh-Hant" else "zh-Hans"
    }
    if (base == "pt") return if (parts.contains("br")) "pt-BR" else "pt"
    return if (base == "in") "id" else base
  }

  // ▼ 번역 표 시작 — 스크립트가 만든다
  private val TABLES: Map<String, Map<String, String>> = mapOf(
    "en" to mapOf("타이머 알림" to "Timer"),
    "ja" to mapOf("타이머 알림" to "タイマー通知"),
    "zh-Hant" to mapOf("타이머 알림" to "計時通知"),
    "th" to mapOf("타이머 알림" to "แจ้งเตือนตัวจับเวลา"),
    "vi" to mapOf("타이머 알림" to "Thông báo đồng hồ"),
    "id" to mapOf("타이머 알림" to "Timer"),
    "tr" to mapOf("타이머 알림" to "Sayaç"),
    "es" to mapOf("타이머 알림" to "Temporizador"),
    "pt" to mapOf("타이머 알림" to "Timer"),
    "pt-BR" to mapOf("타이머 알림" to "Timer"),
    "de" to mapOf("타이머 알림" to "Timer"),
    "fr" to mapOf("타이머 알림" to "Minuteur"),
    "it" to mapOf("타이머 알림" to "Timer"),
    "ru" to mapOf("타이머 알림" to "Таймер"),
    "pl" to mapOf("타이머 알림" to "Timer"),
    "nl" to mapOf("타이머 알림" to "Timer"),
    "zh-Hans" to mapOf("타이머 알림" to "计时通知"),
    "ms" to mapOf("타이머 알림" to "Pemasa"),
    "hi" to mapOf("타이머 알림" to "टाइमर"),
  )
  // ▲ 번역 표 끝
}
