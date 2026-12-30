package expo.modules.modalescape

import android.view.View
import android.view.ViewGroup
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

  override fun definition() = ModuleDefinition {
    Name("ModalEscape")
    OnActivityEntersForeground { appContext.currentActivity?.window?.decorView?.let { it.post { watch(it) } } }
  }

  // 창이 열리면 바로 밑의 화면(또는 창)이 초점을 잃는다 — 그때 새로 열린 창을 찾아 챙긴다. 창 위에 뜨는 창도 같은 방법으로
  private fun watch(root: View) {
    if (watched.add(root)) root.viewTreeObserver.addOnWindowFocusChangeListener { root.post { check(root) } }
    check(root)
  }

  private fun check(view: View) {
    if (view is ReactModalHostView) {
      val dialog = view.dialog ?: return
      if (dialog.isShowing) {
        dialog.setCancelable(false)
        dialog.window?.decorView?.let { watch(it) }
      } else {
        // 앱에 초점이 없을 때 열려 미리 못 챙긴 창(화면을 나눠 쓰는 중에 뜬 결과 창)이 사라졌다 — 앱에도 닫으라고 알린다
        view.onRequestCloseListener?.onRequestClose(dialog)
      }
      return // 창의 속은 그 창의 화면에서 본다
    }
    if (view is ViewGroup) for (i in 0 until view.childCount) view.getChildAt(i)?.let { check(it) }
  }
}
