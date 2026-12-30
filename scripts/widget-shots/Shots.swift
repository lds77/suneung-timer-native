// 아이폰 위젯을 언어마다 그려 그림으로 남긴다 — 모의 아이폰 전용, 스토어 앱에는 들어가지 않는다 (2026-12-26)
// 위젯은 스크립트로 홈 화면에 놓을 수 없어, targets/widgets의 화면을 그대로 가져와 같은 크기의 칸에 그린다.
// 크기는 4.7인치 아이폰(가장 작은 칸)이다. run.sh가 위젯 크기를 읽는 자리(widgetFamily)만 shotFamily로 바꿔 넣는다.
import SwiftUI
import UIKit
import WidgetKit

private struct ShotFamilyKey: EnvironmentKey { static let defaultValue: WidgetFamily = .systemSmall }
extension EnvironmentValues {
    var shotFamily: WidgetFamily { get { self[ShotFamilyKey.self] } set { self[ShotFamilyKey.self] = newValue } }
}

private let languages = ["ko", "en", "de", "fr", "es", "it", "pt", "pt-BR", "nl", "pl", "tr", "ru", "vi", "id", "ms", "th", "hi", "ja", "zh-Hant", "zh-Hans"]

private let small = CGSize(width: 148, height: 148), medium = CGSize(width: 321, height: 148), large = CGSize(width: 321, height: 324)

/// 위젯 한 칸 — iOS 17이 알아서 넣는 안쪽 여백(16)과 둥근 모서리까지
private struct Tile<Content: View>: View {
    let family: WidgetFamily, size: CGSize, bg: Color
    @ViewBuilder let content: Content
    var body: some View {
        content.environment(\.shotFamily, family)
            .padding(16).frame(width: size.width, height: size.height)
            .background(bg).clipShape(RoundedRectangle(cornerRadius: 20))
    }
}

/// 잠금 화면 칸 — 여백이 없고 바탕이 비친다
private struct Lock<Content: View>: View {
    let family: WidgetFamily
    @ViewBuilder let content: Content
    var body: some View {
        content.environment(\.shotFamily, family)
            .frame(width: family == .accessoryCircular ? 58 : 157, height: family == .accessoryCircular ? 58 : 58)
            .background(Color(white: 0.25)).environment(\.colorScheme, .dark).foregroundColor(.white)
            .clipShape(RoundedRectangle(cornerRadius: family == .accessoryCircular ? 29 : 8))
    }
}

private func sample() -> WidgetData {
    var d = WidgetData()
    d.totalSec = 3 * 3600 + 25 * 60; d.goalSec = 6 * 3600; d.goalPct = 57; d.streak = 128
    d.weekTotalSec = 21 * 3600 + 40 * 60; d.weekAvgSec = 4 * 3600 + 20 * 60
    let c = ["#4A90D9", "#E74C3C", "#27AE60", "#F5A623", "#9B59B6", "#16A085"].map { Color(hexString: $0) }
    let names = ["Mathematics", "English", "Biology", "History", "Physics", "Chemistry"]
    d.subjects = (0..<4).map { SubjectStat(name: names[$0], color: c[$0], sec: 4800 - $0 * 1100) }
    d.launcher = (0..<6).map { LauncherItem(id: "s\($0)", name: names[$0], color: c[$0], weekSec: $0 == 5 ? 0 : 36000 - $0 * 5400) }
    d.ddays = [DDayItem(label: "TOEFL", n: 24, isPrimary: true), DDayItem(label: "SAT", n: 0, isPrimary: false), DDayItem(label: "Midterm", n: -3, isPrimary: false), DDayItem(label: "Finals", n: 128, isPrimary: false)]
    d.plans = [PlanItem(id: "a", label: "Mathematics", color: c[0], targetMin: 90, doneSec: 5400, done: true), PlanItem(id: "b", label: "English", color: c[1], targetMin: 60, doneSec: 1500, done: false),
               PlanItem(id: "c", label: "Biology", color: c[2], targetMin: 45, doneSec: 0, done: false), PlanItem(id: "d", label: "History", color: c[3], targetMin: 30, doneSec: 0, done: false)]
    d.planPct = 51
    d.todos = [TodoItem(id: "1", text: "Workbook p.42-47", done: false, color: c[0]), TodoItem(id: "2", text: "Review vocabulary", done: false, color: c[1]), TodoItem(id: "3", text: "Essay draft", done: false, color: nil),
               TodoItem(id: "4", text: "Lab report", done: false, color: c[2]), TodoItem(id: "5", text: "Reading ch. 3", done: true, color: c[3])]
    d.todoDone = 1; d.todoTotal = 9
    return d
}

/// 한 언어의 모든 위젯 — 줄마다 나눠 적는다(한 식에 다 적으면 컴파일러가 형을 못 푼다)
private struct Board: View {
    let lang: String
    let full: DataEntry, none: DataEntry, done: DataEntry
    private let w = Color.white

    init(lang: String) {
        self.lang = lang
        full = DataEntry(date: Date(), data: sample())
        none = DataEntry(date: Date(), data: WidgetData())
        var d = sample()
        d.todos = d.todos.map { TodoItem(id: $0.id, text: $0.text, done: true, color: $0.color) }
        d.todoDone = 5; d.todoTotal = 5
        d.plans = d.plans.map { PlanItem(id: $0.id, label: $0.label, color: $0.color, targetMin: $0.targetMin, doneSec: $0.targetMin * 60, done: true) }
        d.planPct = 100; d.goalPct = 100; d.totalSec = d.goalSec
        done = DataEntry(date: Date(), data: d)
    }

    private var study: some View {
        HStack(spacing: 10) {
            Tile(family: .systemSmall, size: small, bg: w) { StudyTimeView(entry: full) }
            Tile(family: .systemSmall, size: small, bg: w) { StudyTimeView(entry: none) }
            Tile(family: .systemMedium, size: medium, bg: w) { StudyTimeView(entry: full) }
            Tile(family: .systemMedium, size: medium, bg: w) { StudyTimeView(entry: none) }
            locks
        }
    }
    private var locks: some View {
        HStack(spacing: 8) {
            VStack(spacing: 8) {
                Lock(family: .accessoryRectangular) { StudyTimeView(entry: full) }
                Lock(family: .accessoryRectangular) { DDayView(entry: full) }
            }
            VStack(spacing: 8) {
                Lock(family: .accessoryRectangular) { DDayView(entry: none) }
                HStack(spacing: 8) {
                    Lock(family: .accessoryCircular) { StudyTimeView(entry: full) }
                    Lock(family: .accessoryCircular) { DDayView(entry: full) }
                }
            }
        }
    }
    private var exams: some View {
        HStack(spacing: 10) {
            Tile(family: .systemSmall, size: small, bg: w) { DDayView(entry: full) }
            Tile(family: .systemSmall, size: small, bg: w) { DDayView(entry: none) }
            Tile(family: .systemMedium, size: medium, bg: w) { DDayView(entry: full) }
            Tile(family: .systemMedium, size: medium, bg: w) { SubjectView(entry: full) }
            Tile(family: .systemMedium, size: medium, bg: w) { SubjectView(entry: none) }
        }
    }
    private var plans: some View {
        HStack(spacing: 10) {
            Tile(family: .systemSmall, size: small, bg: w) { TodayPlanView(entry: full) }
            Tile(family: .systemSmall, size: small, bg: w) { TodayPlanView(entry: done) }
            Tile(family: .systemSmall, size: small, bg: w) { TodayPlanView(entry: none) }
            Tile(family: .systemMedium, size: medium, bg: w) { TodayPlanView(entry: full) }
            Tile(family: .systemMedium, size: medium, bg: w) { TodayPlanView(entry: none) }
        }
    }
    private var todos: some View {
        HStack(spacing: 10) {
            Tile(family: .systemSmall, size: small, bg: w) { TodayTodoView(entry: full) }
            Tile(family: .systemSmall, size: small, bg: w) { TodayTodoView(entry: done) }
            Tile(family: .systemSmall, size: small, bg: w) { TodayTodoView(entry: none) }
            Tile(family: .systemMedium, size: medium, bg: w) { TodayTodoView(entry: full) }
            Tile(family: .systemMedium, size: medium, bg: w) { TodayTodoView(entry: done) }
        }
    }
    private var larges: some View {
        HStack(alignment: .top, spacing: 10) {
            Tile(family: .systemLarge, size: large, bg: w) { DDayView(entry: full) }
            Tile(family: .systemLarge, size: large, bg: w) { SubjectView(entry: full) }
            Tile(family: .systemLarge, size: large, bg: w) { TodayPlanView(entry: full) }
            Tile(family: .systemLarge, size: large, bg: w) { TodayTodoView(entry: full) }
        }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(lang).font(.system(size: 20, weight: .bold)).foregroundColor(.black)
            study
            exams
            plans
            todos
            larges
        }
        .padding(16).background(Color(white: 0.85)).environment(\.colorScheme, .light)
        .environment(\.locale, Locale(identifier: lang))
    }
}

/// 화면에 실제로 올려 찍는다 — ImageRenderer는 게이지·막대처럼 UIKit이 그리는 것을 빈칸으로 남긴다
@MainActor
private func shoot(_ lang: String) async -> Data? {
    let host = UIHostingController(rootView: Board(lang: lang))
    host.safeAreaRegions = []
    let size = host.sizeThatFits(in: CGSize(width: 4000, height: 4000))
    guard let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene else { return nil }
    let window = UIWindow(windowScene: scene)
    window.frame = CGRect(origin: .zero, size: size)
    window.rootViewController = host
    window.isHidden = false
    host.view.frame = window.bounds
    host.view.layoutIfNeeded()
    try? await Task.sleep(nanoseconds: 400_000_000)
    let format = UIGraphicsImageRendererFormat(); format.scale = 2
    let png = UIGraphicsImageRenderer(bounds: window.bounds, format: format).pngData { _ in host.view.drawHierarchy(in: window.bounds, afterScreenUpdates: true) }
    window.isHidden = true
    return png
}

/// 앱을 안 연 다음 날들 — 앱이 미리 적어 둔 그날의 값이 나오는지 (src/widgets/widgetData.js의 next)
private func checkMorning() {
    func at(_ day: Int, _ hour: Int) -> Date { Calendar(identifier: .gregorian).date(from: DateComponents(year: 2026, month: 12, day: day, hour: hour))! }
    func rows(_ name: String, _ done: Bool = false) -> [[String: Any]] { [["id": name, "label": name, "text": name, "targetMin": 60, "done": done]] }
    let next: [[String: Any]] = (3...9).map { (n: Int) -> [String: Any] in
        let streak: Int = n == 3 ? 13 : 0, average: Int = 10 - n
        let todos: [[String: Any]] = rows("t\(n)") + rows("u\(n)")
        return ["day": "2026-12-0\(n)", "streak": streak, "weekAvgSec": average, "plans": rows("p\(n)"), "planPct": 0, "todos": todos, "todoDone": 0, "todoTotal": 2]
    }
    let todos: [[String: Any]] = rows("t2") + rows("u2", true)
    let exams: [[String: Any]] = [["label": "A", "date": "2026-12-03", "n": 1], ["label": "B", "date": "2026-12-04", "n": 2], ["label": "C", "date": "2026-12-01", "n": -1]]
    var saved: [String: Any] = ["date": "2026-12-02", "todoDay": "2026-12-02", "todoHour": 4, "nextWeek": "2026-12-06", "weekTotalSec": 60, "weekAvgSec": 8, "totalSec": 60, "streak": 13,
                                "plans": rows("p2", true), "planPct": 100, "todos": todos, "todoDone": 1, "todoTotal": 2, "ddays": exams, "next": next]
    func seen(_ day: Int, _ hour: Int) -> String {
        let raw = String(data: try! JSONSerialization.data(withJSONObject: saved), encoding: .utf8)
        let d = WidgetData.parse(raw, now: at(day, hour))
        let plan = d.plans.map { $0.id }.joined(), todo = d.todos.map { $0.id }.joined(), exam = d.ddays.map { "\($0.label)\($0.n)" }.joined()
        return "\(plan) \(d.planPct) \(todo) \(d.todoDone)/\(d.todoTotal) 합\(d.totalSec) 주\(d.weekTotalSec)·\(d.weekAvgSec) 연속\(d.streak) \(exam)" + (d.runningAnchor == nil ? "" : " 집중 중")
    }
    // precondition은 -O로 만들면 까닭을 안 찍고 멈춘다
    func expect(_ got: String, _ want: String) { if got != want { print("아침 위젯이 다르다: \(got) ≠ \(want)"); exit(1) } }
    expect(seen(2, 21), "p2 100 t2u2 1/2 합60 주60·8 연속13 A1B2C-1")  // 그날 밤 그대로
    expect(seen(3, 1), "p3 0 t2u2 1/2 합0 주60·7 연속13 A0B1C-2")      // 새벽 1시 — 계획은 오늘, 할 일은 아직 어제
    expect(seen(3, 8), "p3 0 t3u3 0/2 합0 주60·7 연속13 A0B1C-2")
    expect(seen(4, 8), "p4 0 t4u4 0/2 합0 주60·6 연속0 B0A-1C-3")      // 지난 시험은 뒤로
    expect(seen(5, 2), "p5 0 t4u4 0/2 합0 주60·5 연속0 B-1A-2C-4")     // 이틀 뒤 새벽 — 할 일은 그 전날
    expect(seen(6, 8), "p6 0 t6u6 0/2 합0 주0·0 연속0 B-2A-3C-5")      // 새 주
    expect(seen(9, 23), "p9 0 t9u9 0/2 합0 주0·0 연속0 B-5A-6C-8")
    expect(seen(10, 8), " -1 t2 0/1 합0 주0·0 연속0 B-6A-7C-9")        // 이레가 지나면 있는 것만
    expect(seen(1, 20), " -1 t2u2 1/2 합0 주60·8 연속13 C0A2B3")       // 시차가 있는 나라로 가 날짜가 뒤로 갔다
    saved["next"] = nil
    expect(seen(3, 8), " -1 t2 0/1 합0 주60·8 연속13 A0B1C-2")         // 옛 앱이 적은 자료
    // 저녁 8시에 켠 한 시간짜리 타이머. 앱은 그 뒤로 잠들어 있었다 — 9시부터는 앱이 미리 적어 둔 「끝난 뒤의 값」이다
    saved["next"] = next
    saved["runningAnchorMs"] = (at(2, 20).timeIntervalSince1970 - 60) * 1000
    saved["runningEndMs"] = at(2, 21).timeIntervalSince1970 * 1000
    expect(seen(2, 22), "p2 100 t2u2 1/2 합60 주60·8 연속13 A1B2C-1 집중 중")  // 그 칸이 없는 옛 자료는 전처럼
    var then: [[String: Any]] = next
    then[0]["streak"] = 14
    then[0]["weekAvgSec"] = 732
    saved["after"] = ["totalSec": 3660, "weekTotalSec": 3660, "weekAvgSec": 915, "streak": 14, "next": then] as [String: Any]
    expect(seen(2, 20), "p2 100 t2u2 1/2 합60 주60·8 연속13 A1B2C-1 집중 중")
    expect(seen(2, 21), "p2 100 t2u2 1/2 합3660 주3660·915 연속14 A1B2C-1")
    expect(seen(3, 8), "p3 0 t3u3 0/2 합0 주3660·732 연속14 A0B1C-2")
    saved["after"] = [String: Any]()
    expect(seen(2, 21), "p2 100 t2u2 1/2 합60 주60·8 연속13 A1B2C-1")          // 기록되지 않을 짧은 타이머 — 「집중 중」만 거둔다
    print("아침 위젯 확인")
}

@main
struct ShotsApp: App {
    var body: some Scene { WindowGroup { Text("widgets").task { await shootAll() } } }
}

@MainActor
private func shootAll() async {
    checkMorning()
    let names = Bundle.main.object(forInfoDictionaryKey: "ShotLanguages") as? String ?? ""
    let wanted = names.isEmpty ? languages : names.components(separatedBy: " ")
    let out = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    for lang in wanted {
        UserDefaults(suiteName: APP_GROUP)?.set(lang, forKey: "uiLang")
        if let png = await shoot(lang) { try? png.write(to: out.appendingPathComponent("widgets-\(lang).png")); print("그림 \(lang) \(png.count)") } else { print("실패 \(lang)") }
    }
    print("끝")
    exit(0)
}
