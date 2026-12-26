package expo.modules.timernotif

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.SystemClock
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// 실행 중 타이머의 상시(ongoing) 알림 — iOS Live Activity의 안드로이드 대응물.
// 상단바/알림창/잠금화면에 chronometer로 흐르는 시간을 표시한다.
// OS가 초를 직접 그리므로(setUsesChronometer) 앱이 백그라운드/도즈 상태여도 정확하고 배터리 소모가 없다.
// 벽시계 앵커(when) 기반이라 앱 프로세스가 죽어도 표시 시간은 계속 정확하다 (불변식 1과 같은 원리).
class TimerNotifModule : Module() {
  companion object {
    // 채널의 등급은 만든 뒤에 앱이 올릴 수 없어서 새 이름으로 바꿨다 (2026-12-26, ensureChannel의 설명)
    const val CHANNEL_ID = "timer-ongoing-2"
    const val OLD_CHANNEL_ID = "timer-ongoing"
    const val NOTIF_ID = 41100
  }

  // ★Record(@Field)가 아니라 Map으로 받는다 (2026-11-23). 이 로컬 모듈의 Record는 Expo가 Kotlin 리플렉션으로
  //   채우는데, R8을 켠 판에서 그 변환이 NullPointerException으로 실패해 상단바 타이머가 조용히 사라졌다
  //   (미리보기 실기기 진단: 「The 1st argument cannot be cast to ShowOptions … NullPointerException」).
  //   키 이름으로 직접 꺼내면 리플렉션이 없어 R8과 무관하다. 키는 src/utils/ongoingNotif.js buildOptions와 같다.
  class ShowOptions(m: Map<String, Any?>) {
    val title: String = m["title"] as? String ?: ""
    val subtitle: String = m["subtitle"] as? String ?: ""
    // 'up' = whenMs부터 카운트업 / 'down' = whenMs까지 카운트다운 / 'none' = 정적(일시정지)
    val mode: String = m["mode"] as? String ?: "none"
    val whenMs: Double = (m["whenMs"] as? Number)?.toDouble() ?: 0.0
    // 0보다 크면 해당 ms 후 OS가 알림을 자동 제거 — 앱이 죽어도 좀비 알림이 남지 않게 하는 상한
    val timeoutMs: Double = (m["timeoutMs"] as? Number)?.toDouble() ?: 0.0
    val color: String? = m["color"] as? String
  }

  /** 이 알림을 올릴 채널의 id. 없으면 만든다 */
  private fun ensureChannel(ctx: Context): String {
    if (Build.VERSION.SDK_INT < 26) return CHANNEL_ID
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val name = TimerNotifTexts.get(ctx, "집중 진행 상황")
    // 이름이 같은 채널이 이미 있으면 건드리지 않는다(한국어 폰은 늘 여기서 끝난다). 언어가 바뀌었으면
    // 같은 id로 다시 만든다 — 안드로이드는 이름과 설명만 바꾸고, 사용자가 고른 소리·중요도는 그대로 둔다
    val now = nm.getNotificationChannel(CHANNEL_ID)
    if (now != null && now.name?.toString() == name) return CHANNEL_ID
    // 1.0.47까지의 채널은 「무음」 등급(IMPORTANCE_LOW)이었다. 폰의 잠금화면 설정이 「소리 나는 알림만 보이기」면
    // 무음 등급은 숨으므로, 앱의 스위치가 모두 켜져 있는데도 잠금화면에 타이머가 없었다 (2026-11-04 Z폴드8 문의).
    // 이제는 「알림」 등급(IMPORTANCE_DEFAULT)이고 소리와 진동만 없다. 화면 위로 튀어나오지도 않는다(그것은 HIGH부터).
    // ★옛 채널에서 사용자가 고른 것은 지킨다★ — 끄거나 최소화해 둔 사람의 알림이 업데이트로 되살아나면 안 되고,
    //   잠금화면에서 숨기거나(SECRET) 내용을 가린(PRIVATE) 사람은 옛 채널을 그대로 쓴다. 새 채널에 그 값을 옮겨 적는
    //   것으로는 안 된다 — 잠금화면 표시는 사용자와 시스템만 정할 수 있어, 앱이 적은 값을 안드로이드가 버린다(12/26 확인).
    //   옮겨 간 사람의 옛 채널은 설정에 이름이 둘로 보이지 않게 지운다
    val old = nm.getNotificationChannel(OLD_CHANNEL_ID)
    val hidden = now == null && (old?.lockscreenVisibility == Notification.VISIBILITY_SECRET || old?.lockscreenVisibility == Notification.VISIBILITY_PRIVATE)
    val id = if (hidden) OLD_CHANNEL_ID else CHANNEL_ID
    val mine = if (hidden) old else now
    if (hidden && old?.name?.toString() == name) return id
    val importance = when {
      mine != null -> mine.importance
      old != null && old.importance < NotificationManager.IMPORTANCE_LOW -> old.importance
      else -> NotificationManager.IMPORTANCE_DEFAULT
    }
    val ch = NotificationChannel(id, name, importance)
    ch.description = TimerNotifTexts.get(ctx, "타이머 실행 중 알림창과 잠금화면에 흐르는 시간을 보여줘요")
    ch.setShowBadge(false)
    ch.setSound(null, null)
    ch.enableVibration(false)
    nm.createNotificationChannel(ch)
    if (!hidden && old != null) nm.deleteNotificationChannel(OLD_CHANNEL_ID)
    return id
  }

  // expo-notifications 플러그인이 생성하는 흰색 실루엣 아이콘 우선, 없으면 앱 아이콘 폴백
  private fun smallIconRes(ctx: Context): Int {
    val res = ctx.resources.getIdentifier("notification_icon", "drawable", ctx.packageName)
    return if (res != 0) res else ctx.applicationInfo.icon
  }

  // 커스텀 알림 뷰: 과목명(작게) + 진행 시간(크게 — 한눈에 들어오도록).
  // Chronometer base는 벽시계(when)가 아닌 elapsedRealtime 기준이라 변환해서 넣는다.
  // 카운트업이면 whenMs < now라 음수 오프셋이 돼 같은 식으로 처리된다.
  private fun chronoViews(ctx: Context, opts: ShowOptions, layout: Int, hasSub: Boolean): RemoteViews {
    val rv = RemoteViews(ctx.packageName, layout)
    rv.setTextViewText(R.id.timer_notif_title, opts.title)
    if (hasSub) rv.setTextViewText(R.id.timer_notif_sub, opts.subtitle)
    if (opts.mode == "down") rv.setChronometerCountDown(R.id.timer_notif_chrono, true)
    val base = SystemClock.elapsedRealtime() + (opts.whenMs.toLong() - System.currentTimeMillis())
    rv.setChronometer(R.id.timer_notif_chrono, base, null, true)
    return rv
  }

  override fun definition() = ModuleDefinition {
    Name("TimerNotif")

    // 설정 화면이 「이 알림이 꺼져 있다」를 가려낼 때 묻는다 (src/utils/ongoingNotif.js ongoingChannelId)
    Function("channelId") {
      return@Function CHANNEL_ID
    }

    AsyncFunction("show") { raw: Map<String, Any?>, promise: Promise ->
      val ctx = appContext.reactContext
      if (ctx == null) { promise.resolve(false); return@AsyncFunction }
      try {
        val opts = ShowOptions(raw)
        val builder = NotificationCompat.Builder(ctx, ensureChannel(ctx))
          .setSmallIcon(smallIconRes(ctx))
          .setContentTitle(opts.title)
          .setContentText(opts.subtitle)
          .setOngoing(true)
          .setOnlyAlertOnce(true)
          .setSilent(true)
          .setShowWhen(false)
          .setPriority(NotificationCompat.PRIORITY_LOW)
          .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
          .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)

        if (opts.mode == "up" || opts.mode == "down") {
          // 실행 중: 커스텀 뷰로 진행 시간을 크게 표시 (헤더의 작은 chronometer 대신).
          // DecoratedCustomViewStyle이 앱 아이콘/이름 헤더와 테마 배경을 유지해 준다
          builder.setStyle(NotificationCompat.DecoratedCustomViewStyle())
            .setCustomContentView(chronoViews(ctx, opts, R.layout.timer_notif_small, false))
            .setCustomBigContentView(chronoViews(ctx, opts, R.layout.timer_notif_big, true))
        }
        // 'none'(일시정지): 표준 템플릿 정적 텍스트만 — 경과 시간은 subtitle에 담겨 온다
        if (opts.timeoutMs > 0) builder.setTimeoutAfter(opts.timeoutMs.toLong())
        opts.color?.let { try { builder.setColor(Color.parseColor(it)) } catch (_: Throwable) {} }

        ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.let { launch ->
          launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          builder.setContentIntent(
            PendingIntent.getActivity(
              ctx, NOTIF_ID, launch,
              PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
          )
        }

        // POST_NOTIFICATIONS 미허용(안드 13+) 시 SecurityException → false 반환
        NotificationManagerCompat.from(ctx).notify(NOTIF_ID, builder.build())
        promise.resolve(true)
      } catch (t: Throwable) {
        // 2026-11-23: 이유를 버리지 않고 돌려준다(JS가 미리보기 패키지에서만 띄운다, 정식은 전처럼 삼킨다)
        promise.reject("ERR_TIMER_NOTIF", t.toString(), t)
      }
    }

    AsyncFunction("dismiss") { promise: Promise ->
      val ctx = appContext.reactContext
      if (ctx == null) { promise.resolve(false); return@AsyncFunction }
      try {
        NotificationManagerCompat.from(ctx).cancel(NOTIF_ID)
        promise.resolve(true)
      } catch (t: Throwable) {
        promise.resolve(false)
      }
    }
  }
}
