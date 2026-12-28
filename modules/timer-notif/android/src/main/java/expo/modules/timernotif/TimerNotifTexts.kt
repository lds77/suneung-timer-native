package expo.modules.timernotif

import android.content.Context
import java.io.File

// 상시 타이머 알림 채널의 이름과 설명 번역 (2026-12-24, 해외 출시 준비)
// 한국어에서는 원문이 그대로 나온다. 표(시작·끝 표시 사이)는 스크립트가 만든다.
// 번역이 없는 언어의 폰에서는 영어가 나온다.
internal object TimerNotifTexts {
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
    "en" to mapOf("집중 진행 상황" to "Focus progress", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "Shows the running time in the notification panel and on the lock screen"),
    "ja" to mapOf("집중 진행 상황" to "集中の進行状況", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "タイマーの実行中、通知パネルとロック画面に経過時間を表示します"),
    "zh-Hant" to mapOf("집중 진행 상황" to "專注進度", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "計時的時候，在通知面板和鎖定畫面顯示經過的時間"),
    "th" to mapOf("집중 진행 상황" to "ความคืบหน้าการโฟกัส", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "แสดงเวลาที่กำลังเดินในแถบแจ้งเตือนและหน้าจอล็อกระหว่างจับเวลา"),
    "vi" to mapOf("집중 진행 상황" to "Tiến trình tập trung", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "Hiện thời gian đang chạy trên bảng thông báo và màn hình khóa"),
    "id" to mapOf("집중 진행 상황" to "Progres fokus", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "Menampilkan waktu yang berjalan di panel notifikasi dan layar kunci saat timer aktif"),
    "tr" to mapOf("집중 진행 상황" to "Odak takibi", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "Geçen süreyi bildirim panelinde ve kilit ekranında gösterir"),
    "es" to mapOf("집중 진행 상황" to "Progreso de enfoque", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "Muestra el tiempo del temporizador en el panel de notificaciones y en la pantalla de bloqueo"),
    "pt" to mapOf("집중 진행 상황" to "Progresso do foco", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "Mostra o tempo a correr no painel de notificações e no ecrã de bloqueio"),
    "pt-BR" to mapOf("집중 진행 상황" to "Progresso do foco", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "Mostra o tempo correndo no painel de notificações e na tela de bloqueio"),
    "de" to mapOf("집중 진행 상황" to "Fokus-Fortschritt", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "Zeigt die laufende Zeit in der Benachrichtigungsleiste und auf dem Sperrbildschirm"),
    "fr" to mapOf("집중 진행 상황" to "Progression du focus", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "Affiche le temps qui s’écoule dans le panneau des notifications et sur l’écran de verrouillage quand un minuteur tourne"),
    "it" to mapOf("집중 진행 상황" to "Sessione in corso", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "Mostra il tempo che scorre nel pannello delle notifiche e sulla schermata di blocco mentre un timer è in corso"),
    "ru" to mapOf("집중 진행 상황" to "Ход сессии", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "Показывает время таймера в шторке уведомлений и на экране блокировки"),
    "pl" to mapOf("집중 진행 상황" to "Postęp skupienia", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "Pokazuje upływający czas w panelu powiadomień i na ekranie blokady"),
    "nl" to mapOf("집중 진행 상황" to "Focusvoortgang", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "Toont de lopende tijd in het meldingenpaneel en op het vergrendelscherm"),
    "zh-Hans" to mapOf("집중 진행 상황" to "专注进度", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "计时的时候，在通知栏和锁定屏幕上显示经过的时间"),
    "ms" to mapOf("집중 진행 상황" to "Kemajuan fokus", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "Paparkan pemasa yang sedang berjalan pada panel pemberitahuan dan skrin kunci"),
    "hi" to mapOf("집중 진행 상황" to "फ़ोकस की प्रोग्रेस", "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요" to "टाइमर चलते समय नोटिफ़िकेशन पैनल और लॉक स्क्रीन पर बीतता समय दिखाता है"),
  )
  // ▲ 번역 표 끝
}
