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

@main
struct ShotsApp: App {
    var body: some Scene { WindowGroup { Text("widgets").task { await shootAll() } } }
}

@MainActor
private func shootAll() async {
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
