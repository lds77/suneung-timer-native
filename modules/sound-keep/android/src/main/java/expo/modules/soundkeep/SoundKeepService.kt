package expo.modules.soundkeep

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Process
import androidx.core.app.NotificationCompat

/** 집중 사운드를 트는 동안의 포그라운드 서비스 — 알림 하나를 띄우고 있을 뿐, 소리는 내지 않는다 */
class SoundKeepService : Service() {
  companion object {
    const val PLAY = "expo.modules.soundkeep.PLAY"
    const val HOLD = "expo.modules.soundkeep.HOLD"
    const val STOP = "expo.modules.soundkeep.STOP"
    val TEXTS = listOf("title", "text", "stop", "channel")
    const val CHANNEL_ID = "focus-sound"
    const val NOTIF_ID = 41101 // 41100은 흐르는 시간 알림(TimerNotif)
    const val HOLD_MS = 10 * 60 * 1000L
  }

  private val handler = Handler(Looper.getMainLooper())
  private val giveUp = Runnable { quit() }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    handler.removeCallbacks(giveUp)
    val action = intent?.action
    if (action == PLAY || action == HOLD) {
      try {
        front(intent)
        if (action == HOLD) handler.postDelayed(giveUp, HOLD_MS)
      } catch (_: Throwable) {
        quit()
      }
    } else {
      if (action == STOP) SoundKeepModule.askStop()
      quit()
    }
    return START_NOT_STICKY // 앱이 죽으면 소리도 없다 — 서비스만 되살아나면 안 된다
  }

  /** 앱을 밀어서 닫았다. 서비스가 없던 때처럼 앱이 통째로 끝나야 한다 — 그냥 두면 닫은 앱에서 소리가 계속 난다 */
  override fun onTaskRemoved(rootIntent: Intent?) {
    quit()
    Process.killProcess(Process.myPid())
  }

  override fun onDestroy() {
    handler.removeCallbacks(giveUp)
    super.onDestroy()
  }

  private fun quit() {
    handler.removeCallbacks(giveUp)
    if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  private fun front(intent: Intent) {
    val stop = PendingIntent.getService(
      this, 1, Intent(this, SoundKeepService::class.java).setAction(STOP),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val builder = NotificationCompat.Builder(this, ensureChannel(intent.getStringExtra("channel") ?: "Sound"))
      .setSmallIcon(smallIcon())
      .setContentTitle(intent.getStringExtra("title") ?: "")
      .setContentText(intent.getStringExtra("text") ?: "")
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setShowWhen(false)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
      .setVisibility(NotificationCompat.VISIBILITY_SECRET) // 잠금화면은 흐르는 시간의 자리다
      .addAction(0, intent.getStringExtra("stop") ?: "", stop)
    packageManager.getLaunchIntentForPackage(packageName)?.let { launch ->
      launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      builder.setContentIntent(
        PendingIntent.getActivity(this, NOTIF_ID, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      )
    }
    if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIF_ID, builder.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    else startForeground(NOTIF_ID, builder.build())
  }

  private fun ensureChannel(name: String): String {
    if (Build.VERSION.SDK_INT >= 26) {
      val ch = NotificationChannel(CHANNEL_ID, name, NotificationManager.IMPORTANCE_LOW)
      ch.setShowBadge(false)
      ch.setSound(null, null)
      ch.enableVibration(false)
      // 이미 있는 채널이면 이름만 바뀐다(말을 바꿨을 때) — 사용자가 고른 등급은 그대로다
      (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(ch)
    }
    return CHANNEL_ID
  }

  // expo-notifications 플러그인이 만드는 흰색 실루엣. 없으면 앱 아이콘
  private fun smallIcon(): Int {
    val res = resources.getIdentifier("notification_icon", "drawable", packageName)
    return if (res != 0) res else applicationInfo.icon
  }
}
