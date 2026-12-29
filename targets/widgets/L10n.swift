import Foundation
import SwiftUI

// 위젯 글의 번역 (2026-12-24, 해외 출시 준비)
//
// 코드에는 지금처럼 한국어를 쓰고 L("한국어 원문")으로 감싼다. 한국어에서는 원문이 그대로 나온다(표를 찾지 않는다).
// 값은 {0}, {1}로 적는다: L("{0}일 연속", d.streak)
// 원문을 고치면 아래 표의 열쇠도 같이 고칠 것 — 표에 없으면 다른 나라에서도 한국어가 나온다.
//
// 표(시작·끝 표시 사이)는 스크립트가 만든다. 앱이 보내 주는 글(과목 이름, 라이브 액티비티)은 이미 번역돼 있어 거치지 않는다.
enum L10n {
    // 앱이 App Group에 적어 두는 화면 언어 (src/widgets/updateStudyWidget.js와 같은 이름)
    private static let languageKey = "uiLang"

    // 지금 쓸 언어 — 앱 화면과 같은 언어여야 한다. 번역이 없는 언어면 영어.
    static var language: String {
        let id = chosenLanguage()
        return id == "ko" || tables[id] != nil ? id : "en"
    }

    private static func chosenLanguage() -> String {
        let shared = UserDefaults(suiteName: APP_GROUP)
        if let saved = shared?.string(forKey: languageKey), !saved.isEmpty { return saved }
        // 언어는 없는데 위젯 자료가 있다 = 번역이 들어가기 전부터 쓰던 사람. 그 사람의 앱은 한국어로 남는다(src/i18n/boot.js)
        if shared?.string(forKey: WIDGET_DATA_KEY) != nil { return "ko" }
        // 앱을 켜기 전에 위젯부터 놓은 사람 — 앱과 같은 규칙으로, 번역이 있는 첫 언어(src/i18n/boot.js phoneTag)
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

    // 원문 → 그 언어의 글(값을 넣기 전). 없으면 영어, 영어도 없으면 원문
    static func text(_ ko: String, _ language: String) -> String {
        if language == "ko" { return ko }
        return tables[language]?[ko] ?? enWords[ko] ?? ko
    }

    // 짧은 길이 「2h 5m」의 h·m 자리 — 앱과 같은 글자를 쓴다(src/i18n/languages.js의 hm). 한국어와 표에 없는 언어는 h·m
    // only는 분만 있을 때의 글자다(프랑스어 「1 h 10」 · 「50min」). 따로 없으면 minute과 같다
    static var hourMinute: (hour: String, minute: String, only: String) {
        guard let unit = units[language], unit.count >= 2 else { return (hour: "h", minute: "m", only: "m") }
        return (hour: unit[0], minute: unit[1], only: unit.count > 2 ? unit[2] : unit[1])
    }

    // {0}은 값, {0|day|days}는 수에 맞는 말로 바꾼다
    static func fill(_ text: String, _ args: [Any], _ language: String) -> String {
        var out = ""
        var rest = Substring(text)
        while let open = rest.firstIndex(of: "{"), let close = rest[open...].firstIndex(of: "}") {
            out.append(contentsOf: rest[..<open])
            let spec = String(rest[rest.index(after: open)..<close]).components(separatedBy: "|")
            rest = rest[rest.index(after: close)...]
            guard let i = Int(spec[0]), i >= 0, i < args.count else { continue }
            if spec.count == 1 {
                out.append("\(args[i])")
            } else {
                let last = spec.count - 2
                let form = (args[i] as? Int).map { pluralIndex($0, language) } ?? last
                out.append(spec[1 + min(form, last)])
            }
        }
        out.append(contentsOf: rest)
        return out
    }

    // 수에 따라 바뀌는 말의 차례 (src/i18n/plural.js와 같은 규칙, 0 이상의 정수만)
    private static func pluralIndex(_ n: Int, _ language: String) -> Int {
        let a = n % 10
        let b = n % 100
        let few = a >= 2 && a <= 4 && !(b >= 12 && b <= 14)
        switch language {
        case "fr", "pt-BR", "hi":
            return n <= 1 ? 0 : 1
        case "ru":
            if a == 1 && b != 11 { return 0 }
            return few ? 1 : 2
        case "pl":
            if n == 1 { return 0 }
            return few ? 1 : 2
        case "ar":
            if n <= 2 { return max(0, n) }
            if b >= 3 && b <= 10 { return 3 }
            return b >= 11 ? 4 : 5
        default:
            return n == 1 ? 0 : 1
        }
    }

    // ▼ 번역 표 시작 — 스크립트가 만든다
    private static let enWords: [String: String] = [
        "오늘 공부시간": "Study time today",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "Shows today’s study time and goal progress",
        "시험 D-Day": "Exam countdown",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "Shows days left until your exams, soonest first",
        "D-{0}": "{0} {0|day|days}",
        "D-DAY": "Today",
        "D+{0}": "{0} {0|day|days} ago",
        "과목 바로 시작": "Quick start",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "Tap a favorite subject to start its timer",
        "오늘 계획": "Today’s plan",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "See today’s plan and tap to start",
        "오늘 할 일": "Today’s to-dos",
        "오늘 할 일과 완료 현황을 보여줘요.": "Shows today’s to-dos and progress",
        "오늘 공부 {0}": "Today {0}",
        "오늘 공부": "Study today",
        "등록된 시험이 없어요": "No exams added",
        "오늘 할 일을\n추가해보세요": "Add a to-do\nfor today",
        "오늘 할 일 완료!": "All done today!",
        "다음 할 일": "Next up",
        "+{0}개 더": "+{0} more",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "Add a subject to start it from here",
        "이번 주 공부량": "Studied this week",
        "플래너에서 오늘 계획을\n세워보세요": "Make today’s plan\nin the Planner",
        "오늘 계획 완료!": "Plan complete!",
        "완료": "Done",
        "{0}/{1}분": "{0}/{1} min",
        "{0}분": "{0} min",
        "목표 {0}%": "{0}% of goal",
        "{0}일 연속": "{0}-day streak",
        "이번 주": "This week",
        "누적": "Total",
        "하루 평균": "Daily average",
        "연속": "Streak",
        "{0}일째": "{0} {0|day|days}",
    ]
    private static let jaWords: [String: String] = [
        "오늘 공부시간": "今日の勉強時間",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "今日勉強した時間と目標達成率を表示します",
        "시험 D-Day": "試験までの日数",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "試験まであと何日かを、近い順に表示します",
        "D-{0}": "あと{0}日",
        "D-DAY": "当日",
        "D+{0}": "{0}日経過",
        "과목 바로 시작": "科目をすぐ開始",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "お気に入りの科目をタップして、すぐにタイマーを始められます",
        "오늘 계획": "今日の計画",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "プランナーの今日の計画を確認し、タップしてすぐに始められます",
        "오늘 할 일": "今日のやること",
        "오늘 할 일과 완료 현황을 보여줘요.": "今日のやることと進み具合を表示します",
        "오늘 공부 {0}": "今日の勉強 {0}",
        "오늘 공부": "今日の勉強",
        "등록된 시험이 없어요": "試験が未登録です",
        "오늘 할 일을\n추가해보세요": "今日のやることを\n追加しましょう",
        "오늘 할 일 완료!": "今日のやること\n完了！",
        "다음 할 일": "次のやること",
        "+{0}개 더": "+あと{0}件",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "科目を追加すると、ここからすぐ始められます",
        "이번 주 공부량": "今週の勉強時間",
        "플래너에서 오늘 계획을\n세워보세요": "プランナーで\n今日の計画を\n立てましょう",
        "오늘 계획 완료!": "今日の計画\n完了！",
        "완료": "完了",
        "{0}/{1}분": "{0}/{1}分",
        "{0}분": "{0}分",
        "목표 {0}%": "{0}%達成",
        "{0}일 연속": "{0}日連続",
        "이번 주": "今週",
        "누적": "累計",
        "하루 평균": "1日平均",
        "연속": "連続",
        "{0}일째": "{0}日目",
    ]
    private static let zhHantWords: [String: String] = [
        "오늘 공부시간": "今日讀書時間",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "顯示今天的讀書時間和目標達成率",
        "시험 D-Day": "考試倒數",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "顯示離考試還有幾天，越近的排越前面",
        "D-{0}": "剩 {0} 天",
        "D-DAY": "今天",
        "D+{0}": "已過 {0} 天",
        "과목 바로 시작": "快速開始",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "點一下最愛的科目，馬上開始計時",
        "오늘 계획": "今日計畫",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "查看計畫表的今日計畫，點一下就能開始",
        "오늘 할 일": "今日待辦",
        "오늘 할 일과 완료 현황을 보여줘요.": "顯示今日待辦和完成進度",
        "오늘 공부 {0}": "今天 {0}",
        "오늘 공부": "今日讀書",
        "등록된 시험이 없어요": "還沒有加入考試",
        "오늘 할 일을\n추가해보세요": "新增今天的\n待辦吧",
        "오늘 할 일 완료!": "今日待辦\n完成！",
        "다음 할 일": "下一項待辦",
        "+{0}개 더": "+{0} 項",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "新增科目後，就能從這裡直接開始",
        "이번 주 공부량": "本週讀書時間",
        "플래너에서 오늘 계획을\n세워보세요": "到計畫表安排\n今天的計畫吧",
        "오늘 계획 완료!": "今日計畫\n完成！",
        "완료": "完成",
        "{0}/{1}분": "{0}/{1} 分鐘",
        "{0}분": "{0} 分鐘",
        "목표 {0}%": "完成 {0}%",
        "{0}일 연속": "連續 {0} 天",
        "이번 주": "本週",
        "누적": "累計",
        "하루 평균": "每日平均",
        "연속": "連續",
        "{0}일째": "{0} 天",
    ]
    private static let thWords: [String: String] = [
        "오늘 공부시간": "เวลาอ่านวันนี้",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "ดูเวลาอ่านวันนี้และความคืบหน้าของเป้าหมาย",
        "시험 D-Day": "นับถอยหลังวันสอบ",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "นับถอยหลังวันสอบ เรียงจากวันที่ใกล้ที่สุด",
        "D-{0}": "อีก {0} วัน",
        "D-DAY": "วันนี้",
        "D+{0}": "ผ่านไป {0} วัน",
        "과목 바로 시작": "เริ่มวิชาทันที",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "แตะวิชาโปรดแล้วเริ่มจับเวลาได้เลย",
        "오늘 계획": "แผนวันนี้",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "ดูแผนวันนี้ในแพลนเนอร์ แล้วแตะเพื่อเริ่มได้เลย",
        "오늘 할 일": "สิ่งที่ต้องทำวันนี้",
        "오늘 할 일과 완료 현황을 보여줘요.": "ดูสิ่งที่ต้องทำวันนี้และความคืบหน้า",
        "오늘 공부 {0}": "วันนี้อ่าน {0}",
        "오늘 공부": "วันนี้อ่านไป",
        "등록된 시험이 없어요": "ยังไม่มีวันสอบ",
        "오늘 할 일을\n추가해보세요": "เพิ่มสิ่งที่ต้องทำ\nวันนี้กัน",
        "오늘 할 일 완료!": "วันนี้เสร็จครบแล้ว!",
        "다음 할 일": "รายการถัดไป",
        "+{0}개 더": "+อีก {0}",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "เพิ่มวิชาแล้วเริ่มจับเวลาจากตรงนี้ได้เลย",
        "이번 주 공부량": "เวลาอ่านสัปดาห์นี้",
        "플래너에서 오늘 계획을\n세워보세요": "มาวางแผนวันนี้\nในแพลนเนอร์กัน",
        "오늘 계획 완료!": "ทำครบตามแผนแล้ว!",
        "완료": "เสร็จ",
        "{0}/{1}분": "{0}/{1} นาที",
        "{0}분": "{0} นาที",
        "목표 {0}%": "{0}% ของเป้า",
        "{0}일 연속": "ต่อเนื่อง {0} วัน",
        "이번 주": "สัปดาห์นี้",
        "누적": "รวม",
        "하루 평균": "เฉลี่ยต่อวัน",
        "연속": "ต่อเนื่อง",
        "{0}일째": "{0} วัน",
    ]
    private static let viWords: [String: String] = [
        "오늘 공부시간": "Thời gian học hôm nay",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "Hiện thời gian đã học hôm nay và tiến độ mục tiêu",
        "시험 D-Day": "Đếm ngược kỳ thi",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "Hiện số ngày còn lại đến các kỳ thi, gần nhất lên trước",
        "D-{0}": "Còn {0} ngày",
        "D-DAY": "Hôm nay",
        "D+{0}": "Qua {0} ngày",
        "과목 바로 시작": "Bắt đầu nhanh",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "Chạm vào môn yêu thích để chạy đồng hồ ngay",
        "오늘 계획": "Kế hoạch",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "Xem kế hoạch hôm nay và chạm để bắt đầu ngay",
        "오늘 할 일": "Việc hôm nay",
        "오늘 할 일과 완료 현황을 보여줘요.": "Hiện việc cần làm hôm nay và tiến độ",
        "오늘 공부 {0}": "Hôm nay {0}",
        "오늘 공부": "Học hôm nay",
        "등록된 시험이 없어요": "Chưa có kỳ thi nào",
        "오늘 할 일을\n추가해보세요": "Thêm việc\ncho hôm nay nhé",
        "오늘 할 일 완료!": "Xong hết việc hôm nay!",
        "다음 할 일": "Việc tiếp theo",
        "+{0}개 더": "+{0} việc nữa",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "Thêm môn học để bắt đầu ngay từ đây",
        "이번 주 공부량": "Học tuần này",
        "플래너에서 오늘 계획을\n세워보세요": "Lên kế hoạch hôm nay\ntrong tab Kế hoạch nhé",
        "오늘 계획 완료!": "Đã xong\nkế hoạch!",
        "완료": "Xong",
        "{0}/{1}분": "{0}/{1}p",
        "{0}분": "{0}p",
        "목표 {0}%": "Đạt {0}%",
        "{0}일 연속": "Chuỗi {0} ngày",
        "이번 주": "Tuần này",
        "누적": "Tổng",
        "하루 평균": "TB mỗi ngày",
        "연속": "Chuỗi",
        "{0}일째": "{0} ngày",
    ]
    private static let idWords: [String: String] = [
        "오늘 공부시간": "Waktu belajar hari ini",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "Menampilkan waktu belajar dan progres target hari ini",
        "시험 D-Day": "Hitung mundur ujian",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "Menampilkan sisa hari menuju ujian, mulai dari yang terdekat",
        "D-{0}": "H-{0}",
        "D-DAY": "Hari H",
        "D+{0}": "H+{0}",
        "과목 바로 시작": "Mulai cepat",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "Ketuk mapel favorit untuk langsung memulai timernya",
        "오늘 계획": "Rencana",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "Lihat rencana hari ini dan ketuk untuk mulai",
        "오늘 할 일": "To-do hari ini",
        "오늘 할 일과 완료 현황을 보여줘요.": "Menampilkan to-do hari ini dan progresnya",
        "오늘 공부 {0}": "Hari ini {0}",
        "오늘 공부": "Belajar hari ini",
        "등록된 시험이 없어요": "Belum ada ujian",
        "오늘 할 일을\n추가해보세요": "Tambahkan to-do\nhari ini",
        "오늘 할 일 완료!": "To-do hari ini beres!",
        "다음 할 일": "Berikutnya",
        "+{0}개 더": "+{0} lagi",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "Tambahkan mapel untuk memulainya dari sini",
        "이번 주 공부량": "Belajar minggu ini",
        "플래너에서 오늘 계획을\n세워보세요": "Buat rencana hari ini\ndi Planner",
        "오늘 계획 완료!": "Rencana selesai!",
        "완료": "Selesai",
        "{0}/{1}분": "{0}/{1} mnt",
        "{0}분": "{0} mnt",
        "목표 {0}%": "{0}% tercapai",
        "{0}일 연속": "Streak {0} hari",
        "이번 주": "Minggu ini",
        "누적": "Total",
        "하루 평균": "Rata-rata harian",
        "연속": "Streak",
        "{0}일째": "{0} hari",
    ]
    private static let trWords: [String: String] = [
        "오늘 공부시간": "Bugünkü çalışma süresi",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "Bugünkü çalışma süreni ve hedef ilerlemeni gösterir",
        "시험 D-Day": "Sınav geri sayımı",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "Sınavlarına kaç gün kaldığını en yakından başlayarak gösterir",
        "D-{0}": "{0} gün",
        "D-DAY": "Bugün",
        "D+{0}": "{0} gün önce",
        "과목 바로 시작": "Hızlı başlat",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "Favori dersine dokun, sayacını başlat",
        "오늘 계획": "Bugünün planı",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "Bugünün planını gör, dokunup başlat",
        "오늘 할 일": "Bugün yapılacaklar",
        "오늘 할 일과 완료 현황을 보여줘요.": "Bugünün görevlerini ve ilerlemeni gösterir",
        "오늘 공부 {0}": "Bugün {0}",
        "오늘 공부": "Bugünkü çalışma",
        "등록된 시험이 없어요": "Henüz sınav yok",
        "오늘 할 일을\n추가해보세요": "Bugün için\ngörev ekle",
        "오늘 할 일 완료!": "Bugünlük hepsi tamam!",
        "다음 할 일": "Sıradaki",
        "+{0}개 더": "+{0} tane daha",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "Buradan başlatmak için bir ders ekle",
        "이번 주 공부량": "Bu haftaki çalışma",
        "플래너에서 오늘 계획을\n세워보세요": "Planlayıcı’da\nbugünün planını yap",
        "오늘 계획 완료!": "Plan tamam!",
        "완료": "Bitti",
        "{0}/{1}분": "{0}/{1} dk",
        "{0}분": "{0} dk",
        "목표 {0}%": "%{0} tamam",
        "{0}일 연속": "{0} günlük seri",
        "이번 주": "Bu hafta",
        "누적": "Toplam",
        "하루 평균": "Günlük ort.",
        "연속": "Seri",
        "{0}일째": "{0} gün",
    ]
    private static let esWords: [String: String] = [
        "오늘 공부시간": "Estudio de hoy",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "Muestra tu tiempo de estudio de hoy y el avance de tu meta",
        "시험 D-Day": "Días para el examen",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "Muestra los días que faltan para tus exámenes, primero el más cercano",
        "D-{0}": "{0} {0|día|días}",
        "D-DAY": "Hoy",
        "D+{0}": "Hace {0} {0|día|días}",
        "과목 바로 시작": "Inicio rápido",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "Toca una materia favorita para empezar su temporizador",
        "오늘 계획": "Plan de hoy",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "Mira el plan de hoy de tu agenda y toca para empezar",
        "오늘 할 일": "Tareas de hoy",
        "오늘 할 일과 완료 현황을 보여줘요.": "Muestra las tareas de hoy y cuántas llevas hechas",
        "오늘 공부 {0}": "Hoy {0}",
        "오늘 공부": "Estudio de hoy",
        "등록된 시험이 없어요": "No hay exámenes añadidos",
        "오늘 할 일을\n추가해보세요": "Añade una tarea\npara hoy",
        "오늘 할 일 완료!": "¡Tareas de hoy hechas!",
        "다음 할 일": "Siguiente",
        "+{0}개 더": "+{0} más",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "Añade una materia para empezarla desde aquí",
        "이번 주 공부량": "Estudio de la semana",
        "플래너에서 오늘 계획을\n세워보세요": "Haz el plan de hoy\nen la Agenda",
        "오늘 계획 완료!": "¡Plan cumplido!",
        "완료": "Hecho",
        "{0}/{1}분": "{0}/{1} min",
        "{0}분": "{0} min",
        "목표 {0}%": "Meta al {0}%",
        "{0}일 연속": "Racha: {0} {0|día|días}",
        "이번 주": "Esta semana",
        "누적": "Total",
        "하루 평균": "Promedio diario",
        "연속": "Racha",
        "{0}일째": "{0} {0|día|días}",
    ]
    private static let ptWords: [String: String] = [
        "오늘 공부시간": "Estudo de hoje",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "Mostra o tempo de estudo de hoje e o progresso da meta",
        "시험 D-Day": "Dias até ao exame",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "Mostra quantos dias faltam para os exames, do mais próximo ao mais distante",
        "D-{0}": "{0} {0|dia|dias}",
        "D-DAY": "Hoje",
        "D+{0}": "Há {0} {0|dia|dias}",
        "과목 바로 시작": "Início rápido",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "Toque numa disciplina favorita para iniciar o timer",
        "오늘 계획": "Plano de hoje",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "Veja o plano de hoje e toque para começar",
        "오늘 할 일": "Tarefas de hoje",
        "오늘 할 일과 완료 현황을 보여줘요.": "Mostra as tarefas de hoje e o progresso",
        "오늘 공부 {0}": "Hoje {0}",
        "오늘 공부": "Estudo de hoje",
        "등록된 시험이 없어요": "Nenhum exame adicionado",
        "오늘 할 일을\n추가해보세요": "Adicione uma\ntarefa para hoje",
        "오늘 할 일 완료!": "Tudo feito por hoje!",
        "다음 할 일": "A seguir",
        "+{0}개 더": "Mais {0}",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "Adicione uma disciplina para começar aqui",
        "이번 주 공부량": "Estudo da semana",
        "플래너에서 오늘 계획을\n세워보세요": "Crie o plano\nde hoje no Planner",
        "오늘 계획 완료!": "Plano concluído!",
        "완료": "Feito",
        "{0}/{1}분": "{0}/{1} min",
        "{0}분": "{0} min",
        "목표 {0}%": "{0}% da meta",
        "{0}일 연속": "{0} {0|dia seguido|dias seguidos}",
        "이번 주": "Esta semana",
        "누적": "Total",
        "하루 평균": "Média diária",
        "연속": "Sequência",
        "{0}일째": "{0} {0|dia|dias}",
    ]
    private static let ptBRWords: [String: String] = [
        "오늘 공부시간": "Estudo de hoje",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "Mostra o tempo de estudo de hoje e o progresso da meta",
        "시험 D-Day": "Dias até a prova",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "Mostra quantos dias faltam para suas provas, da mais próxima à mais distante",
        "D-{0}": "{0} {0|dia|dias}",
        "D-DAY": "Hoje",
        "D+{0}": "Há {0} {0|dia|dias}",
        "과목 바로 시작": "Início rápido",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "Toque em uma matéria favorita para iniciar o timer",
        "오늘 계획": "Plano de hoje",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "Veja o plano de hoje e toque para começar",
        "오늘 할 일": "Tarefas de hoje",
        "오늘 할 일과 완료 현황을 보여줘요.": "Mostra as tarefas de hoje e o progresso",
        "오늘 공부 {0}": "Hoje {0}",
        "오늘 공부": "Estudo de hoje",
        "등록된 시험이 없어요": "Nenhuma prova adicionada",
        "오늘 할 일을\n추가해보세요": "Adicione uma\ntarefa para hoje",
        "오늘 할 일 완료!": "Tudo feito por hoje!",
        "다음 할 일": "A seguir",
        "+{0}개 더": "Mais {0}",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "Adicione uma matéria para começar por aqui",
        "이번 주 공부량": "Estudo da semana",
        "플래너에서 오늘 계획을\n세워보세요": "Monte o plano\nde hoje no Planner",
        "오늘 계획 완료!": "Plano concluído!",
        "완료": "Feito",
        "{0}/{1}분": "{0}/{1} min",
        "{0}분": "{0} min",
        "목표 {0}%": "{0}% da meta",
        "{0}일 연속": "{0} {0|dia seguido|dias seguidos}",
        "이번 주": "Esta semana",
        "누적": "Total",
        "하루 평균": "Média diária",
        "연속": "Sequência",
        "{0}일째": "{0} {0|dia|dias}",
    ]
    private static let deWords: [String: String] = [
        "오늘 공부시간": "Lernzeit heute",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "Zeigt deine Lernzeit heute und den Fortschritt zum Tagesziel",
        "시험 D-Day": "Prüfungs-Countdown",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "Zeigt, wie viele Tage es noch bis zu deinen Prüfungen sind, die nächste zuerst",
        "D-{0}": "{0} {0|Tag|Tage}",
        "D-DAY": "Heute",
        "D+{0}": "Vor {0} {0|Tag|Tagen}",
        "과목 바로 시작": "Schnellstart",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "Tippe auf ein Lieblingsfach und starte den Timer",
        "오늘 계획": "Tagesplan",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "Sieh dir deinen Tagesplan an und starte mit einem Fingertipp",
        "오늘 할 일": "To-dos für heute",
        "오늘 할 일과 완료 현황을 보여줘요.": "Zeigt deine To-dos für heute und deinen Fortschritt",
        "오늘 공부 {0}": "Heute {0}",
        "오늘 공부": "Heute gelernt",
        "등록된 시험이 없어요": "Noch keine Prüfungen",
        "오늘 할 일을\n추가해보세요": "Füge ein To-do\nfür heute hinzu",
        "오늘 할 일 완료!": "Alles geschafft!",
        "다음 할 일": "Als Nächstes",
        "+{0}개 더": "+{0} weitere",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "Füge ein Fach hinzu, um es von hier zu starten",
        "이번 주 공부량": "Diese Woche gelernt",
        "플래너에서 오늘 계획을\n세워보세요": "Mach im Planer\ndeinen Tagesplan",
        "오늘 계획 완료!": "Plan geschafft!",
        "완료": "Fertig",
        "{0}/{1}분": "{0}/{1} min",
        "{0}분": "{0} min",
        "목표 {0}%": "{0} % vom Ziel",
        "{0}일 연속": "{0} {0|Tag|Tage} in Folge",
        "이번 주": "Diese Woche",
        "누적": "Gesamt",
        "하루 평균": "Ø pro Tag",
        "연속": "Serie",
        "{0}일째": "{0} {0|Tag|Tage}",
    ]
    private static let frWords: [String: String] = [
        "오늘 공부시간": "Temps d’étude du jour",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "Affiche ton temps d’étude du jour et ta progression vers l’objectif",
        "시험 D-Day": "Compte à rebours",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "Affiche les jours restants avant tes examens, du plus proche au plus lointain",
        "D-{0}": "J-{0}",
        "D-DAY": "Jour J",
        "D+{0}": "J+{0}",
        "과목 바로 시작": "Démarrage rapide",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "Touche une matière favorite pour lancer son minuteur",
        "오늘 계획": "Programme du jour",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "Consulte ton programme du jour et touche pour démarrer",
        "오늘 할 일": "Tâches du jour",
        "오늘 할 일과 완료 현황을 보여줘요.": "Affiche tes tâches du jour et ta progression",
        "오늘 공부 {0}": "Aujourd’hui {0}",
        "오늘 공부": "Étude du jour",
        "등록된 시험이 없어요": "Aucun examen ajouté",
        "오늘 할 일을\n추가해보세요": "Ajoute une tâche\npour aujourd’hui",
        "오늘 할 일 완료!": "Tout est fait !",
        "다음 할 일": "À suivre",
        "+{0}개 더": "+{0} de plus",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "Ajoute une matière pour la lancer d’ici",
        "이번 주 공부량": "Étudié cette semaine",
        "플래너에서 오늘 계획을\n세워보세요": "Prépare ton programme\ndu jour dans Planning",
        "오늘 계획 완료!": "Programme terminé !",
        "완료": "Terminé",
        "{0}/{1}분": "{0}/{1} min",
        "{0}분": "{0} min",
        "목표 {0}%": "Objectif à {0} %",
        "{0}일 연속": "Série : {0} j",
        "이번 주": "Cette semaine",
        "누적": "Total",
        "하루 평균": "Moyenne/jour",
        "연속": "Série",
        "{0}일째": "{0} {0|jour|jours}",
    ]
    private static let itWords: [String: String] = [
        "오늘 공부시간": "Studio di oggi",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "Mostra il tempo di studio di oggi e i progressi verso l’obiettivo",
        "시험 D-Day": "Giorni all’esame",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "Mostra quanti giorni mancano ai tuoi esami, dal più vicino",
        "D-{0}": "{0} {0|giorno|giorni}",
        "D-DAY": "Oggi",
        "D+{0}": "{0} {0|giorno|giorni} fa",
        "과목 바로 시작": "Avvio rapido",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "Tocca una materia preferita per avviare il suo timer",
        "오늘 계획": "Piano di oggi",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "Guarda il piano di oggi e tocca per iniziare",
        "오늘 할 일": "Attività di oggi",
        "오늘 할 일과 완료 현황을 보여줘요.": "Mostra le attività di oggi e a che punto sei",
        "오늘 공부 {0}": "Oggi {0}",
        "오늘 공부": "Studio di oggi",
        "등록된 시험이 없어요": "Nessun esame aggiunto",
        "오늘 할 일을\n추가해보세요": "Aggiungi un’attività\nper oggi",
        "오늘 할 일 완료!": "Tutto fatto per oggi!",
        "다음 할 일": "Prossima attività",
        "+{0}개 더": "+{0} in più",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "Aggiungi una materia per avviarla da qui",
        "이번 주 공부량": "Studio della settimana",
        "플래너에서 오늘 계획을\n세워보세요": "Crea il piano di oggi\nnel Planner",
        "오늘 계획 완료!": "Piano completato!",
        "완료": "Fatto",
        "{0}/{1}분": "{0}/{1} min",
        "{0}분": "{0} min",
        "목표 {0}%": "{0}% raggiunto",
        "{0}일 연속": "{0} {0|giorno|giorni} di fila",
        "이번 주": "Questa settimana",
        "누적": "Totale",
        "하루 평균": "Media al giorno",
        "연속": "Serie",
        "{0}일째": "{0} {0|giorno|giorni}",
    ]
    private static let ruWords: [String: String] = [
        "오늘 공부시간": "Учёба сегодня",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "Показывает время учёбы за сегодня и прогресс к цели",
        "시험 D-Day": "Дни до экзамена",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "Показывает, сколько дней осталось до экзаменов, сначала ближайшие",
        "D-{0}": "{0} {0|день|дня|дней}",
        "D-DAY": "Сегодня",
        "D+{0}": "{0} {0|день|дня|дней} назад",
        "과목 바로 시작": "Быстрый старт",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "Нажми на предмет из избранного, и таймер запустится",
        "오늘 계획": "План на сегодня",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "Смотри план на сегодня и начинай занятие одним касанием",
        "오늘 할 일": "Задачи на сегодня",
        "오늘 할 일과 완료 현황을 보여줘요.": "Показывает задачи на сегодня и сколько уже сделано",
        "오늘 공부 {0}": "Сегодня {0}",
        "오늘 공부": "Учёба сегодня",
        "등록된 시험이 없어요": "Экзаменов пока нет",
        "오늘 할 일을\n추가해보세요": "Добавь задачу\nна сегодня",
        "오늘 할 일 완료!": "На сегодня всё!",
        "다음 할 일": "Дальше",
        "+{0}개 더": "+ ещё {0}",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "Добавь предмет, чтобы запускать его отсюда",
        "이번 주 공부량": "Учёба за неделю",
        "플래너에서 오늘 계획을\n세워보세요": "Составь план на сегодня\nна вкладке «План»",
        "오늘 계획 완료!": "План выполнен!",
        "완료": "Готово",
        "{0}/{1}분": "{0}/{1} мин",
        "{0}분": "{0} мин",
        "목표 {0}%": "{0}% цели",
        "{0}일 연속": "{0} {0|день|дня|дней} подряд",
        "이번 주": "Эта неделя",
        "누적": "Всего",
        "하루 평균": "В день",
        "연속": "Серия",
        "{0}일째": "{0} {0|день|дня|дней}",
    ]
    private static let plWords: [String: String] = [
        "오늘 공부시간": "Czas nauki dziś",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "Pokazuje dzisiejszy czas nauki i postęp do celu",
        "시험 D-Day": "Dni do egzaminu",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "Pokazuje dni do egzaminów, od najbliższego",
        "D-{0}": "Za {0} {0|dzień|dni|dni}",
        "D-DAY": "Dziś",
        "D+{0}": "{0} {0|dzień|dni|dni} temu",
        "과목 바로 시작": "Szybki start",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "Dotknij ulubionego przedmiotu, żeby uruchomić jego timer",
        "오늘 계획": "Plan na dziś",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "Zobacz plan na dziś i dotknij, żeby zacząć",
        "오늘 할 일": "Zadania na dziś",
        "오늘 할 일과 완료 현황을 보여줘요.": "Pokazuje zadania na dziś i postęp",
        "오늘 공부 {0}": "Dziś {0}",
        "오늘 공부": "Nauka dziś",
        "등록된 시험이 없어요": "Brak egzaminów",
        "오늘 할 일을\n추가해보세요": "Dodaj zadanie\nna dziś",
        "오늘 할 일 완료!": "Wszystko zrobione!",
        "다음 할 일": "Następne",
        "+{0}개 더": "+{0} więcej",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "Dodaj przedmiot, a zaczniesz naukę prosto stąd",
        "이번 주 공부량": "Nauka w tym tygodniu",
        "플래너에서 오늘 계획을\n세워보세요": "Ułóż plan na dziś\nw Planerze",
        "오늘 계획 완료!": "Plan wykonany!",
        "완료": "Zrobione",
        "{0}/{1}분": "{0}/{1} min",
        "{0}분": "{0} min",
        "목표 {0}%": "{0}% celu",
        "{0}일 연속": "Seria: {0} {0|dzień|dni|dni}",
        "이번 주": "Ten tydzień",
        "누적": "Razem",
        "하루 평균": "Średnio dziennie",
        "연속": "Seria",
        "{0}일째": "{0} {0|dzień|dni|dni}",
    ]
    private static let nlWords: [String: String] = [
        "오늘 공부시간": "Vandaag gestudeerd",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "Toont je studietijd van vandaag en hoe ver je bent met je doel",
        "시험 D-Day": "Aftellen tot examen",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "Toont hoeveel dagen je nog hebt tot je examens, het eerste bovenaan",
        "D-{0}": "{0} {0|dag|dagen}",
        "D-DAY": "Vandaag",
        "D+{0}": "{0} {0|dag|dagen} geleden",
        "과목 바로 시작": "Snel starten",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "Tik op een favoriet vak om de timer te starten",
        "오늘 계획": "Dagplanning",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "Bekijk je planning van vandaag en tik om te starten",
        "오늘 할 일": "Taken vandaag",
        "오늘 할 일과 완료 현황을 보여줘요.": "Toont je taken van vandaag en hoe ver je bent",
        "오늘 공부 {0}": "Vandaag {0}",
        "오늘 공부": "Vandaag gestudeerd",
        "등록된 시험이 없어요": "Nog geen examens",
        "오늘 할 일을\n추가해보세요": "Voeg een taak toe\nvoor vandaag",
        "오늘 할 일 완료!": "Alle taken klaar!",
        "다음 할 일": "Hierna",
        "+{0}개 더": "+{0} meer",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "Voeg een vak toe om het hier te starten",
        "이번 주 공부량": "Deze week gestudeerd",
        "플래너에서 오늘 계획을\n세워보세요": "Maak je dagplanning\nin de Planner",
        "오늘 계획 완료!": "Planning gehaald!",
        "완료": "Klaar",
        "{0}/{1}분": "{0}/{1} min",
        "{0}분": "{0} min",
        "목표 {0}%": "{0}% gehaald",
        "{0}일 연속": "{0} {0|dag|dagen} op rij",
        "이번 주": "Deze week",
        "누적": "Totaal",
        "하루 평균": "Gem. per dag",
        "연속": "Streak",
        "{0}일째": "{0} {0|dag|dagen}",
    ]
    private static let zhHansWords: [String: String] = [
        "오늘 공부시간": "今日学习时间",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "显示今天的学习时间和目标完成率",
        "시험 D-Day": "考试倒数",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "显示离考试还有几天，越近的排得越前",
        "D-{0}": "剩 {0} 天",
        "D-DAY": "今天",
        "D+{0}": "已过 {0} 天",
        "과목 바로 시작": "快速开始",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "点一下收藏的科目，马上开始计时",
        "오늘 계획": "今日计划",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "查看计划表里的今日计划，点一下就能开始",
        "오늘 할 일": "今日待办",
        "오늘 할 일과 완료 현황을 보여줘요.": "显示今日待办和完成进度",
        "오늘 공부 {0}": "今天 {0}",
        "오늘 공부": "今日学习",
        "등록된 시험이 없어요": "还没有添加考试",
        "오늘 할 일을\n추가해보세요": "添加今天的\n待办吧",
        "오늘 할 일 완료!": "今日待办\n完成！",
        "다음 할 일": "下一项待办",
        "+{0}개 더": "+{0} 项",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "添加科目后，就能从这里直接开始",
        "이번 주 공부량": "本周学习",
        "플래너에서 오늘 계획을\n세워보세요": "到计划表安排\n今天的计划吧",
        "오늘 계획 완료!": "今日计划\n完成！",
        "완료": "完成",
        "{0}/{1}분": "{0}/{1} 分钟",
        "{0}분": "{0} 分钟",
        "목표 {0}%": "完成 {0}%",
        "{0}일 연속": "连续 {0} 天",
        "이번 주": "本周",
        "누적": "累计",
        "하루 평균": "每日平均",
        "연속": "连续",
        "{0}일째": "{0} 天",
    ]
    private static let msWords: [String: String] = [
        "오늘 공부시간": "Masa belajar hari ini",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "Tunjukkan masa belajar hari ini dan kemajuan sasaran",
        "시험 D-Day": "Kira detik peperiksaan",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "Tunjukkan baki hari sebelum peperiksaan, yang terdekat dahulu",
        "D-{0}": "Lagi {0} hari",
        "D-DAY": "Hari ini",
        "D+{0}": "{0} hari lalu",
        "과목 바로 시작": "Mula pantas",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "Ketik subjek kegemaran untuk mulakan pemasanya",
        "오늘 계획": "Pelan hari ini",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "Lihat pelan hari ini dan ketik untuk mula",
        "오늘 할 일": "Tugasan hari ini",
        "오늘 할 일과 완료 현황을 보여줘요.": "Tunjukkan tugasan hari ini dan kemajuannya",
        "오늘 공부 {0}": "Hari ini {0}",
        "오늘 공부": "Belajar hari ini",
        "등록된 시험이 없어요": "Belum ada peperiksaan",
        "오늘 할 일을\n추가해보세요": "Tambah tugasan\nuntuk hari ini",
        "오늘 할 일 완료!": "Tugasan hari ini siap!",
        "다음 할 일": "Seterusnya",
        "+{0}개 더": "+{0} lagi",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "Tambah subjek untuk mulakannya dari sini",
        "이번 주 공부량": "Belajar minggu ini",
        "플래너에서 오늘 계획을\n세워보세요": "Buat pelan hari ini\ndi Planner",
        "오늘 계획 완료!": "Pelan siap!",
        "완료": "Siap",
        "{0}/{1}분": "{0}/{1} min",
        "{0}분": "{0} min",
        "목표 {0}%": "{0}% tercapai",
        "{0}일 연속": "Streak {0} hari",
        "이번 주": "Minggu ini",
        "누적": "Jumlah",
        "하루 평균": "Purata harian",
        "연속": "Streak",
        "{0}일째": "{0} hari",
    ]
    private static let hiWords: [String: String] = [
        "오늘 공부시간": "आज की पढ़ाई का समय",
        "오늘 공부한 시간과 목표 달성률을 보여줘요.": "आज की पढ़ाई का समय और टारगेट की प्रोग्रेस दिखाता है",
        "시험 D-Day": "परीक्षा काउंटडाउन",
        "시험까지 남은 날을 임박한 순으로 보여줘요.": "परीक्षा तक बाकी दिन दिखाता है, सबसे नज़दीकी पहले",
        "D-{0}": "{0} दिन बाकी",
        "D-DAY": "आज",
        "D+{0}": "{0} दिन पहले",
        "과목 바로 시작": "क्विक स्टार्ट",
        "즐겨찾는 과목을 눌러 바로 타이머를 시작해요.": "फ़ेवरेट विषय पर टैप करें और टाइमर तुरंत शुरू करें",
        "오늘 계획": "आज का प्लान",
        "플래너의 오늘 계획과 달성률을 보여주고, 눌러서 바로 시작해요.": "प्लानर का आज का प्लान देखें और टैप करके शुरू करें",
        "오늘 할 일": "आज के टू-डू",
        "오늘 할 일과 완료 현황을 보여줘요.": "आज के टू-डू और उनकी प्रोग्रेस दिखाता है",
        "오늘 공부 {0}": "आज {0}",
        "오늘 공부": "आज की पढ़ाई",
        "등록된 시험이 없어요": "कोई परीक्षा नहीं जोड़ी गई",
        "오늘 할 일을\n추가해보세요": "आज के लिए\nटू-डू जोड़ें",
        "오늘 할 일 완료!": "आज के टू-डू पूरे!",
        "다음 할 일": "अगला टू-डू",
        "+{0}개 더": "+{0} और",
        "과목을 추가하면 여기서 바로 시작할 수 있어요": "यहाँ से शुरू करने के लिए कोई विषय जोड़ें",
        "이번 주 공부량": "इस हफ़्ते की पढ़ाई",
        "플래너에서 오늘 계획을\n세워보세요": "प्लानर में आज का\nप्लान बनाएँ",
        "오늘 계획 완료!": "प्लान पूरा!",
        "완료": "पूरा",
        "{0}/{1}분": "{0}/{1} मिनट",
        "{0}분": "{0} मिनट",
        "목표 {0}%": "{0}% पूरा",
        "{0}일 연속": "{0} दिन की स्ट्रीक",
        "이번 주": "इस हफ़्ते",
        "누적": "कुल",
        "하루 평균": "रोज़ का औसत",
        "연속": "स्ट्रीक",
        "{0}일째": "{0} दिन",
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
    private static let units: [String: [String]] = [
        "vi": ["h", "p"],
        "id": ["j", "m"],
        "tr": ["sa", "dk"],
        "es": ["h", "min"],
        "pt": ["h", "min"],
        "pt-BR": ["h", "min"],
        "de": ["h", "min"],
        "fr": [" h", "", "min"],
        "it": ["h", "min"],
        "ru": ["ч", "м"],
        "pl": ["h", "min"],
        "nl": ["u", "min"],
        "ms": ["j", "m"],
        "hi": [" घं", " मि"],
    ]
    // ▲ 번역 표 끝
}

// 위젯에서 쓰는 짧은 이름
func L(_ ko: String, _ args: Any...) -> String {
    let language = L10n.language
    return L10n.fill(L10n.text(ko, language), args, language)
}

// 값 자리에 글자가 아니라 흐르는 시계(Text)를 넣을 때 — {0}의 앞과 뒤를 나눠 준다
func LSplit(_ ko: String) -> (before: String, after: String) {
    let text = L10n.text(ko, L10n.language)
    guard let hole = text.range(of: "{0}") else { return (before: text + " ", after: "") }
    return (before: String(text[..<hole.lowerBound]), after: String(text[hole.upperBound...]))
}

extension View {
    // 다른 언어는 글이 길어 한 줄을 넘기 쉽다 — 한 줄로 두고 조금 줄인다. 한국어는 아무것도 바꾸지 않는다
    @ViewBuilder
    func fitTranslated() -> some View {
        if L10n.language == "ko" {
            self
        } else {
            self.lineLimit(1).minimumScaleFactor(0.7)
        }
    }
}
