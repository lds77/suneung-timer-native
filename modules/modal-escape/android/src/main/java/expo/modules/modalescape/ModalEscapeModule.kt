package expo.modules.modalescape

import android.app.Dialog
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import com.facebook.react.views.modal.ReactModalHostView
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Collections
import java.util.WeakHashMap

// 글자판의 ESC 키로 창(Modal)이 앱 모르게 사라지는 것을 막는다. 자바스크립트에서 부를 것은 없다 — 들어 있기만 하면 돈다.
// ★안드로이드의 창은 ESC를 「누르는」 순간 스스로 닫히는데, 리액트 네이티브는 「떼는」 순간만 가로챈다★(0.88까지 그대로).
//   그러면 앱은 창이 열린 줄 알고, 안 보이는 창이 밑 화면의 손길을 다 받아 화면이 안 눌린다
//   (2026-12-30 가상 폰: 오답노트에서 「새 오답」을 ESC로 닫으면 목록이 안 눌리고 「새 오답」도 다시 안 열렸다. 글자판 덮개를 쓰는 태블릿에서 생긴다).
// 스스로 닫히지 못하게 해 두면 ESC가 뒤로 가기와 같은 길(onRequestClose)로 간다.
class ModalEscapeModule : Module() {
  private val watched = Collections.newSetFromMap(WeakHashMap<View, Boolean>())
  private val main = Handler(Looper.getMainLooper())
  @Volatile private var gone = false
  private val focus = ViewTreeObserver.OnWindowFocusChangeListener { soon() }
  private val sweep = Runnable { if (!gone) appContext.currentActivity?.window?.decorView?.let { look(it) } }

  override fun definition() = ModuleDefinition {
    Name("ModalEscape")
    OnActivityEntersForeground { soon() }
    // 앱을 다시 불러오면(설정에서 말을 바꿨을 때) 화면은 그대로 있고 이 부품만 새로 생긴다. 걸어 둔 것을 떼지 않으면
    // 이미 끝난 부품이 불려, appContext를 찾다가 앱이 꺼진다
    OnDestroy {
      gone = true
      main.removeCallbacks(sweep)
      main.post {
        for (view in watched) view.viewTreeObserver.removeOnWindowFocusChangeListener(focus)
        watched.clear()
      }
    }
  }

  private fun soon() {
    if (gone) return
    main.removeCallbacks(sweep)
    main.post(sweep)
  }

  // 창이 열리면 바로 밑의 화면(또는 창)이 초점을 잃는다. 그때 앱 화면부터 ★모두★ 훑는다 — 초점을 잃은 창의 속만 보면,
  // 그 창 위에 떴지만 그 창의 속이 아닌 것(오답 편집기 위의 사진 확대)을 놓친다
  private fun look(root: View) {
    if (watched.add(root)) root.viewTreeObserver.addOnWindowFocusChangeListener(focus)
    scan(root)
  }

  private fun guard(dialog: Dialog) {
    dialog.setCancelable(false)
    dialog.window?.decorView?.let { look(it) } // 창 위에 뜨는 창
  }

  private fun scan(view: View) {
    if (view is ReactModalHostView) {
      val dialog = view.dialog ?: return
      if (dialog.isShowing) {
        guard(dialog)
      } else {
        // 미리 못 챙긴 창(앱에 초점이 없을 때 열린 것)이 이미 사라졌다. 앱은 열린 줄 아니까 창을 되살려 놓고 닫을지 묻는다 —
        // 묻기만 하면 「저장하지 않고 닫을까요?」처럼 바로 안 닫히는 창이 안 보이는 채로 남는다
        val listener = view.onRequestCloseListener ?: return
        val animation = view.animationType
        view.animationType = animation // 값은 그대로다. 적으면 창을 새로 만든다
        view.showOrUpdate()
        val again = view.dialog ?: return
        if (again.isShowing) guard(again)
        listener.onRequestClose(again)
      }
      return
    }
    if (view is ViewGroup) for (i in 0 until view.childCount) view.getChildAt(i)?.let { scan(it) }
  }
}
