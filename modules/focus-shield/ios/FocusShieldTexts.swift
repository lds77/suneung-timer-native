import Foundation

// 앱 선택 화면에 우리가 쓰는 글의 번역 (2026-12-24). 화면의 나머지는 Apple이 그린다.
// 위젯의 targets/widgets/L10n.swift와 같은 방식이지만, 모듈은 따로 묶이므로 파일을 같이 쓸 수 없어 여기 따로 둔다.
// 한국어에서는 원문이 그대로 나온다. 표(시작·끝 표시 사이)는 스크립트가 만든다.
enum FocusShieldTexts {
  static func text(_ ko: String) -> String {
    let id = language()
    if id == "ko" { return ko }
    return tables[id]?[ko] ?? enWords[ko] ?? ko
  }

  // 앱이 App Group에 적어 두는 화면 언어(src/widgets/updateStudyWidget.js)를 먼저 본다. 없으면 폰의 첫 언어
  private static func language() -> String {
    let shared = UserDefaults(suiteName: "group.com.yeolgong.timer")
    if let saved = shared?.string(forKey: "uiLang"), !saved.isEmpty { return saved }
    if shared?.string(forKey: "widgetData") != nil { return "ko" } // 번역이 들어가기 전부터 쓰던 사람
    // 앱과 같은 규칙 — 번역이 있는 첫 언어(src/i18n/boot.js phoneTag). 하나도 없으면 첫 언어(표에 없으니 영어가 된다)
    let ids = Locale.preferredLanguages.map(match)
    return ids.first { $0 == "ko" || $0 == "en" || tables[$0] != nil } ?? ids.first ?? "ko"
  }

  // 폰의 언어 표시 → 우리 언어 (src/i18n/languages.js matchLanguage와 같은 규칙)
  private static func match(_ tag: String) -> String {
    let parts = tag.lowercased().components(separatedBy: CharacterSet(charactersIn: "-_"))
    let base = parts[0]
    if base.isEmpty { return "ko" } // 모르면 지금처럼 한국어
    if base == "zh" || base == "yue" {
      if parts.contains("hant") { return "zh-Hant" }
      if parts.contains("hans") { return "zh-Hans" }
      let traditional = base == "yue" || parts.contains("tw") || parts.contains("hk") || parts.contains("mo")
      return traditional ? "zh-Hant" : "zh-Hans"
    }
    if base == "pt" { return parts.contains("br") ? "pt-BR" : "pt" }
    return base == "in" ? "id" : base
  }

  // ▼ 번역 표 시작 — 스크립트가 만든다
    private static let enWords: [String: String] = [
        "취소": "Cancel",
        "완료": "Done",
        "허용할 앱 선택": "Choose allowed apps",
        "차단할 앱 선택": "Choose apps to block",
    ]
    private static let jaWords: [String: String] = [
        "취소": "キャンセル",
        "완료": "完了",
        "허용할 앱 선택": "許可するアプリを選択",
        "차단할 앱 선택": "ブロックするアプリを選択",
    ]
    private static let zhHantWords: [String: String] = [
        "취소": "取消",
        "완료": "完成",
        "허용할 앱 선택": "選擇允許的 App",
        "차단할 앱 선택": "選擇要封鎖的 App",
    ]
    private static let thWords: [String: String] = [
        "취소": "ยกเลิก",
        "완료": "เสร็จ",
        "허용할 앱 선택": "เลือกแอปที่อนุญาต",
        "차단할 앱 선택": "เลือกแอปที่จะบล็อก",
    ]
    private static let viWords: [String: String] = [
        "취소": "Hủy",
        "완료": "Xong",
        "허용할 앱 선택": "Chọn app được phép",
        "차단할 앱 선택": "Chọn app cần chặn",
    ]
    private static let idWords: [String: String] = [
        "취소": "Batal",
        "완료": "Selesai",
        "허용할 앱 선택": "Aplikasi yang diizinkan",
        "차단할 앱 선택": "Aplikasi yang diblokir",
    ]
    private static let trWords: [String: String] = [
        "취소": "İptal",
        "완료": "Bitti",
        "허용할 앱 선택": "İzinli uygulamaları seç",
        "차단할 앱 선택": "Engellenecekleri seç",
    ]
    private static let esWords: [String: String] = [
        "취소": "Cancelar",
        "완료": "Listo",
        "허용할 앱 선택": "Elegir apps permitidas",
        "차단할 앱 선택": "Elegir apps para bloquear",
    ]
    private static let ptWords: [String: String] = [
        "취소": "Cancelar",
        "완료": "Concluído",
        "허용할 앱 선택": "Escolher apps permitidas",
        "차단할 앱 선택": "Escolher apps a bloquear",
    ]
    private static let ptBRWords: [String: String] = [
        "취소": "Cancelar",
        "완료": "Concluído",
        "허용할 앱 선택": "Escolher apps permitidos",
        "차단할 앱 선택": "Escolher apps para bloquear",
    ]
    private static let deWords: [String: String] = [
        "취소": "Abbrechen",
        "완료": "Fertig",
        "허용할 앱 선택": "Erlaubte Apps wählen",
        "차단할 앱 선택": "Gesperrte Apps wählen",
    ]
    private static let frWords: [String: String] = [
        "취소": "Annuler",
        "완료": "Terminé",
        "허용할 앱 선택": "Choisir les apps autorisées",
        "차단할 앱 선택": "Choisir les apps à bloquer",
    ]
    private static let itWords: [String: String] = [
        "취소": "Annulla",
        "완료": "Fine",
        "허용할 앱 선택": "Scegli le app consentite",
        "차단할 앱 선택": "Scegli le app da bloccare",
    ]
    private static let ruWords: [String: String] = [
        "취소": "Отмена",
        "완료": "Готово",
        "허용할 앱 선택": "Разрешённые приложения",
        "차단할 앱 선택": "Что блокировать",
    ]
    private static let plWords: [String: String] = [
        "취소": "Anuluj",
        "완료": "Gotowe",
        "허용할 앱 선택": "Dozwolone aplikacje",
        "차단할 앱 선택": "Aplikacje do zablokowania",
    ]
    private static let nlWords: [String: String] = [
        "취소": "Annuleren",
        "완료": "Klaar",
        "허용할 앱 선택": "Kies toegestane apps",
        "차단할 앱 선택": "Kies apps om te blokkeren",
    ]
    private static let zhHansWords: [String: String] = [
        "취소": "取消",
        "완료": "完成",
        "허용할 앱 선택": "选择允许的应用",
        "차단할 앱 선택": "选择要屏蔽的应用",
    ]
    private static let msWords: [String: String] = [
        "취소": "Batal",
        "완료": "Selesai",
        "허용할 앱 선택": "Pilih app yang dibenarkan",
        "차단할 앱 선택": "Pilih app untuk disekat",
    ]
    private static let hiWords: [String: String] = [
        "취소": "रद्द करें",
        "완료": "हो गया",
        "허용할 앱 선택": "अनुमति वाले ऐप चुनें",
        "차단할 앱 선택": "ब्लॉक करने के लिए ऐप चुनें",
    ]
    private static let tables: [String: [String: String]] = [
        "en": enWords,
        "ja": jaWords,
        "zh-Hant": zhHantWords,
        "th": thWords,
        "vi": viWords,
        "id": idWords,
        "tr": trWords,
        "es": esWords,
        "pt": ptWords,
        "pt-BR": ptBRWords,
        "de": deWords,
        "fr": frWords,
        "it": itWords,
        "ru": ruWords,
        "pl": plWords,
        "nl": nlWords,
        "zh-Hans": zhHansWords,
        "ms": msWords,
        "hi": hiWords,
    ]
  // ▲ 번역 표 끝
}
