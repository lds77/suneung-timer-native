package expo.modules.soundkeep

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/** 집중 사운드를 트는 동안의 포그라운드 서비스 — 알림 하나를 띄우고 있을 뿐, 소리는 내지 않는다 */
class SoundKeepService : Service() {
  companion object {
    const val PLAY = "expo.modules.soundkeep.PLAY"
    const val HOLD = "expo.modules.soundkeep.HOLD"
    const val STOP = "expo.modules.soundkeep.STOP"
    val TEXTS = listOf("title", "text", "stop", "channel")
    const val CHANNEL_ID = "focus-sound"
    const val NOTIF_ID = 41101 // 41100은 흐르는 시간 알림(TimerNotif)
    const val WAIT_MS = 2 * 60 * 1000L
    const val CALL_MS = 3 * 60 * 60 * 1000L
  }

  private val handler = Handler(Looper.getMainLooper())
  private var heldAt = 0L
  // 끼어든 지 2분이 지났다. 통화 중이면 더 기다린다. 통화도 아니면 다른 앱(동영상·음악)이 소리를 넘겨받은 것이라 돌아오지 않는다 — 끝낸다.
  // 소리도 함께 끝낸다 — 서비스만 끝내면 expo-audio가 뒤에서 다시 틀 때 서비스를 못 켜서, 안드로이드 17에서 「재생 중」인데 아무 소리도
  // 안 나는 앱이 된다. 통화가 끝난 뒤에도 「통화 중」으로 남는 폰이 있어 세 시간까지만 기다린다
  private val look = object : Runnable {
    override fun run() {
      val calling = (getSystemService(Context.AUDIO_SERVICE) as AudioManager).mode != AudioManager.MODE_NORMAL
      if (calling && SystemClock.elapsedRealtime() - heldAt < CALL_MS) { handler.postDelayed(this, WAIT_MS); return }
      SoundKeepModule.askStop()
      quit()
    }
  }

  // ★이어폰을 빼거나 블루투스가 끊기면 멈춘다★ — 안 그러면 듣던 소리가 그대로 스피커로 나온다(도서관에서). 아이폰은 expo-audio가 멈춘다
  private val unplugged = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      if (intent?.action != AudioManager.ACTION_AUDIO_BECOMING_NOISY) return
      SoundKeepModule.askStop()
      quit()
    }
  }
  private var listening = false

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    handler.removeCallbacks(look)
    val action = intent?.action
    // 소리를 내는 것은 자바스크립트다 — 앱이 죽어 새로 켜진 자리에 앞 앱의 명령만 다시 온 것이면 알림만 남는다
    if ((action == PLAY || action == HOLD) && SoundKeepModule.alive()) {
      try {
        front(intent)
        listen()
        if (action == HOLD) { heldAt = SystemClock.elapsedRealtime(); handler.postDelayed(look, WAIT_MS) }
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
    // 알림을 누르면 expo-notifications의 화면이 따로 떴다 사라진다 — 그런 자리가 지워진 것이면 앱은 그대로 둔다
    val gone = rootIntent?.component
    val main = packageManager.getLaunchIntentForPackage(packageName)?.component
    if (gone != null && main != null && gone != main) return
    quit()
    Process.killProcess(Process.myPid())
  }

  override fun onDestroy() {
    handler.removeCallbacks(look)
    if (listening) try { unregisterReceiver(unplugged) } catch (_: Throwable) {}
    listening = false
    super.onDestroy()
  }

  private fun listen() {
    if (listening) return
    ContextCompat.registerReceiver(this, unplugged, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_NOT_EXPORTED)
    listening = true
  }

  private fun quit() {
    handler.removeCallbacks(look)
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
