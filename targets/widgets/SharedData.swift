import Foundation
import SwiftUI
import WidgetKit

// App Group (app.config.js APP_GROUP과 일치)
let APP_GROUP = "group.com.yeolgong.timer"
// ExtensionStorage.set('widgetData', JSON.stringify(...)) 로 저장되는 키
let WIDGET_DATA_KEY = "widgetData"

// MARK: - 색상 유틸

extension Color {
    // "#RRGGBB" → Color (파싱 실패 시 앱 기본 핑크)
    init(hexString: String) {
        let cleaned = hexString.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var value: UInt64 = 0
        Scanner(string: cleaned).scanHexInt64(&value)
        if cleaned.count == 6 {
            let r = Double((value >> 16) & 0xFF) / 255.0
            let g = Double((value >> 8) & 0xFF) / 255.0
            let b = Double(value & 0xFF) / 255.0
            self.init(.sRGB, red: r, green: g, blue: b, opacity: 1)
        } else {
            self.init(.sRGB, red: 1.0, green: 0.42, blue: 0.62, opacity: 1) // #FF6B9D
        }
    }
}

// MARK: - 포맷 유틸 (JS format.js formatShort / ddayLabel과 동일 규칙)

func formatShort(_ totalSec: Int) -> String {
    let sec = max(0, totalSec)
    let h = sec / 3600
    let m = (sec % 3600) / 60
    let unit = L10n.hourMinute // 한국어는 늘 h·m
    if h > 0 && m > 0 { return "\(h)\(unit.hour) \(m)\(unit.minute)" }
    if h > 0 { return "\(h)\(unit.hour)" }
    return "\(m)\(unit.only)"
}

// 시험까지 남은 날. 한국어는 D-24, 다른 언어는 그 나라 말로(24 days · Today · 3 days ago) — 표의 글은 src/i18n/runtime.js의 I.dday와 같아야 한다
func ddayLabel(_ n: Int) -> String {
    if n == 0 { return L("D-DAY") }
    return n > 0 ? L("D-{0}", n) : L("D+{0}", -n)
}

// 그 글을 줄일 수 있는 만큼 — 숫자 끝이 「…」로 잘리면 다른 날수로 읽힌다. 한국어는 늘 짧아 그대로 둔다
func ddayScale(_ korean: CGFloat) -> CGFloat {
    return L10n.language == "ko" ? korean : 0.35
}

// 백분율 — src/i18n/runtime.js의 I.pct와 같아야 한다 (튀르키예어 %75 · 프랑스어·독일어 75 %)
func pctLabel(_ n: Int) -> String {
    if L10n.language == "tr" { return "%\(n)" }
    return ["fr", "de"].contains(L10n.language) ? "\(n)\u{00A0}%" : "\(n)%"
}

// 잠금화면 원형 등 아주 좁은 자리용: "3h" / "45m" (1시간 이상이면 분 생략)
func formatTiny(_ totalSec: Int) -> String {
    let sec = max(0, totalSec)
    let h = sec / 3600
    let unit = L10n.hourMinute
    if h > 0 { return "\(h)\(unit.hour)" }
    return "\((sec % 3600) / 60)\(unit.only)"
}

// MARK: - 날짜 유틸 (JS widgetData.js todayStr / daysUntil과 동일 규칙, 로컬 기준)

// 앱(JS)이 쓰는 날짜는 언제나 서기다. 정하지 않으면 폰의 달력을 따라가서, 불교력을 쓰는 태국 폰은
// 2026년을 2569년으로 적는다 → 오늘 기록이 늘 0이 되고 D-Day가 어긋난다 (2026-12-24)
private func dayFormatter() -> DateFormatter {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.calendar = Calendar(identifier: .gregorian)
    f.timeZone = TimeZone.current
    f.dateFormat = "yyyy-MM-dd"
    return f
}

func localDateStr(_ date: Date = Date()) -> String {
    return dayFormatter().string(from: date)
}

// "YYYY-MM-DD" → 오늘 자정 기준 남은 일수. 파싱 실패 시 nil.
// 오늘(폰의 시간대)과 시험 날짜를 둘 다 UTC 자정으로 읽어 뺀다 — 0시에 서머타임이 시작되는 나라(칠레·이집트 등)는
// 그날의 0시가 없어서, 폰의 시간대로 읽으면 실패하거나 하루 적게 나온다. 한국에서는 결과가 전과 같다 (2026-12-24)
func daysUntil(_ dateStr: String, _ now: Date = Date()) -> Int? {
    guard !dateStr.isEmpty else { return nil }
    let f = dayFormatter()
    let todayStr = f.string(from: now)
    f.timeZone = TimeZone(secondsFromGMT: 0)
    guard let target = f.date(from: dateStr), let today = f.date(from: todayStr) else { return nil }
    return Int((target.timeIntervalSince(today) / 86400).rounded())
}

// MARK: - JSON 값 추출 헬퍼 (스키마 드리프트에 강하도록 관대하게)

private func intVal(_ v: Any?) -> Int {
    if let i = v as? Int { return i }
    if let d = v as? Double { return Int(d) }
    if let n = v as? NSNumber { return n.intValue }
    return 0
}
private func strVal(_ v: Any?) -> String { (v as? String) ?? "" }
private func dblVal(_ v: Any?) -> Double {
    if let d = v as? Double { return d }
    if let n = v as? NSNumber { return n.doubleValue }
    return 0
}
private func boolVal(_ v: Any?) -> Bool {
    if let b = v as? Bool { return b }
    if let n = v as? NSNumber { return n.boolValue }
    return false
}

// MARK: - 데이터 모델 (JS getWidgetData() 반환 구조와 대응)

struct SubjectStat: Identifiable {
    let id = UUID()
    let name: String
    let color: Color
    let sec: Int
}

struct DDayItem: Identifiable {
    let id = UUID()
    let label: String
    let n: Int
    let isPrimary: Bool
}

struct LauncherItem: Identifiable {
    let id: String   // subjectId (딥링크용)
    let name: String
    let color: Color
    let weekSec: Int // 이번 주 공부시간 (0이면 흐리게 — 안드로이드와 동일)
}

struct PlanItem: Identifiable {
    let id: String    // planId (딥링크용)
    let label: String
    let color: Color? // 없으면 앱 액센트 사용
    let targetMin: Int
    let doneSec: Int
    let done: Bool    // 목표 80% 이상 (집중탭 계획 카드와 동일 기준)
}

struct TodoItem: Identifiable {
    let id: String
    let text: String
    let done: Bool
    let color: Color? // 과목 색 (없으면 표시 안 함)
}

// 오늘 것과 미리 적어 둔 앞날 것(next)이 같은 모양이라 같은 함수로 읽는다
private func planItems(_ v: Any?) -> [PlanItem] {
    let rows = v as? [[String: Any]] ?? []
    return rows.compactMap { (row: [String: Any]) -> PlanItem? in
        let pid = strVal(row["id"])
        if pid.isEmpty { return nil }
        let hex = strVal(row["color"])
        return PlanItem(id: pid,
                        label: strVal(row["label"]),
                        color: hex.isEmpty ? nil : Color(hexString: hex),
                        targetMin: intVal(row["targetMin"]),
                        doneSec: intVal(row["doneSec"]),
                        done: boolVal(row["done"]))
    }
}

private func todoItems(_ v: Any?) -> [TodoItem] {
    let rows = v as? [[String: Any]] ?? []
    return rows.compactMap { (row: [String: Any]) -> TodoItem? in
        let tid = strVal(row["id"])
        if tid.isEmpty { return nil }
        let hex = strVal(row["color"])
        return TodoItem(id: tid,
                        text: strVal(row["text"]),
                        done: boolVal(row["done"]),
                        color: hex.isEmpty ? nil : Color(hexString: hex))
    }
}

struct WidgetData {
    var totalSec: Int = 0
    var goalSec: Int = 0
    var goalPct: Int = 0
    var accent: Color = Color(hexString: "#FF6B9D")
    var darkMode: Bool = false
    var streak: Int = 0
    var subjects: [SubjectStat] = []
    var weekTotalSec: Int = 0
    var weekAvgSec: Int = 0
    var ddays: [DDayItem] = []
    var launcher: [LauncherItem] = []
    var plans: [PlanItem] = []
    var planPct: Int = -1 // 오늘 계획 달성률 0~100, -1이면 계획 없음
    var todos: [TodoItem] = []
    var todoDone: Int = 0
    var todoTotal: Int = 0
    // 실행 중 타이머 앵커 — 있으면 오늘공부 시간을 Text(style: .timer)로 실시간 카운팅
    var runningAnchor: Date? = nil
    // 현재 페이즈 종료 예정 시각 — 있으면 카운팅이 이 시각에 자동 정지 (Text(timerInterval:))
    // 잠금 중 앱이 스냅샷을 못 갱신해도 타이머 종료 후 계속 올라가지 않도록
    var runningEnd: Date? = nil

    // App Group UserDefaults에서 JSON 문자열을 읽어 파싱. 실패 시 빈 데이터.
    static func load(now: Date = Date()) -> WidgetData {
        return parse(UserDefaults(suiteName: APP_GROUP)?.string(forKey: WIDGET_DATA_KEY), now: now)
    }

    // now를 받는 것은 「앱을 안 연 다음 날」을 확인하기 위해서다 (scripts/widget-shots의 checkMorning)
    static func parse(_ raw: String?, now: Date = Date()) -> WidgetData {
        var data = WidgetData()
        guard
            let jsonData = raw?.data(using: .utf8),
            var obj = (try? JSONSerialization.jsonObject(with: jsonData)) as? [String: Any]
        else { return data }
        // 끝나는 시각이 지난 타이머는 이미 끝난 공부다 — 앱이 잠들어 있어 새로 못 적었을 뿐이다.
        // 앱이 미리 적어 둔 「끝난 뒤의 값」으로 바꿔 읽고 「집중 중」을 거둔다 (widgetData.js의 after. 옛 자료에는 없다)
        if let after = obj["after"] as? [String: Any], Date(timeIntervalSince1970: dblVal(obj["runningEndMs"]) / 1000) <= now {
            obj.merge(after) { $1 }
            obj["runningAnchorMs"] = nil
        }
        // 앱이 미리 적어 둔 그날의 계획·할 일·연속 일수 (widgetData.js의 next). 이레 넘게 앱을 안 열었거나 옛 자료면 빈 것이다
        let next = obj["next"] as? [[String: Any]] ?? []
        func ahead(_ day: String) -> [String: Any] {
            return next.first(where: { strVal($0["day"]) == day }) ?? [:]
        }

        data.totalSec = intVal(obj["totalSec"])
        data.goalSec = intVal(obj["goalSec"])
        data.goalPct = intVal(obj["goalPct"])
        let accentHex = strVal(obj["accent"])
        if !accentHex.isEmpty { data.accent = Color(hexString: accentHex) }
        data.darkMode = boolVal(obj["darkMode"])
        data.streak = intVal(obj["streak"])
        data.weekTotalSec = intVal(obj["weekTotalSec"])
        data.weekAvgSec = intVal(obj["weekAvgSec"])

        if let arr = obj["subjects"] as? [[String: Any]] {
            data.subjects = arr.map {
                SubjectStat(name: strVal($0["name"]),
                            color: Color(hexString: strVal($0["color"])),
                            sec: intVal($0["sec"]))
            }
        }
        if let arr = obj["ddays"] as? [[String: Any]] {
            data.ddays = arr.map {
                // 목표일로 남은 일수를 매 렌더마다 재계산 → 앱을 안 열어도 자정에 D-Day 감소
                DDayItem(label: strVal($0["label"]),
                         n: daysUntil(strVal($0["date"]), now) ?? intVal($0["n"]),
                         isPrimary: boolVal($0["isPrimary"]))
            }
            // 시험이 지나면 다음 시험이 앞으로 온다 — 남은 날이 바뀌니 순서도 다시 정한다 (widgetData.js의 ddSorted와 같은 규칙)
            func rank(_ i: Int, _ d: DDayItem) -> (Int, Int, UInt, Int) {
                return (d.isPrimary ? 0 : 1, d.n >= 0 ? 0 : 1, d.n.magnitude, i)
            }
            data.ddays = data.ddays.enumerated()
                .sorted { rank($0.offset, $0.element) < rank($1.offset, $1.element) }
                .map { $0.element }
        }
        if let arr = obj["launcherSubjects"] as? [[String: Any]] {
            data.launcher = arr.compactMap {
                let sid = strVal($0["id"])
                if sid.isEmpty { return nil }
                return LauncherItem(id: sid,
                                    name: strVal($0["name"]),
                                    color: Color(hexString: strVal($0["color"])),
                                    weekSec: intVal($0["weekSec"]))
            }
        }
        data.plans = planItems(obj["plans"])
        if obj["planPct"] != nil { data.planPct = intVal(obj["planPct"]) }
        data.todos = todoItems(obj["todos"])
        data.todoDone = intVal(obj["todoDone"])
        data.todoTotal = intVal(obj["todoTotal"])

        let anchorMs = dblVal(obj["runningAnchorMs"])
        if anchorMs > 0 {
            let anchor = Date(timeIntervalSince1970: anchorMs / 1000)
            // 미래 앵커(시계 이상)는 무시
            if anchor <= now { data.runningAnchor = anchor }
        }
        let endMs = dblVal(obj["runningEndMs"])
        if endMs > 0, let anchor = data.runningAnchor {
            let end = Date(timeIntervalSince1970: endMs / 1000)
            if end > anchor { data.runningEnd = end }
        }

        // 자정 경과 보정: 스냅샷 기준일이 오늘이 아니면 '오늘' 통계는 0부터 다시
        // (앱이 꺼져 있으면 스냅샷이 갱신되지 않으므로 위젯 쪽에서 리셋)
        // 단, 타이머 실행 중(앵커 존재)에 자정을 넘긴 경우는 카운팅 유지 —
        // 그 세션은 종료 시 오늘 날짜로 기록되므로 계속 세는 쪽이 맞다.
        let snapshotDate = strVal(obj["date"])
        let dayOver = !snapshotDate.isEmpty && snapshotDate != localDateStr(now)
        if dayOver {
            // 오늘 계획은 요일이 바뀌면 목록 자체가 다르다 → 미리 적어 둔 그날 것으로. 없으면 비움 (앱 열면 갱신)
            let day = ahead(localDateStr(now))
            data.plans = planItems(day["plans"])
            data.planPct = day.isEmpty ? -1 : intVal(day["planPct"])
            // 하루를 쉬면 연속이 끊긴다. 옛 앱이 적은 자료면 전처럼 두고, 날짜가 뒤로 간 폰(시차가 있는 나라로 갔다)도 그대로 둔다
            if !next.isEmpty && (daysUntil(snapshotDate, now) ?? 0) < 0 {
                data.streak = intVal(day["streak"])
                data.weekAvgSec = intVal(day["weekAvgSec"])
            }
            if data.runningAnchor == nil {
                data.totalSec = 0
                data.goalPct = 0
                data.subjects = []
            }
        }
        // 할 일은 자정이 아니라 「할 일의 하루」(기본 새벽 4시)가 지나야 넘어간다 — 앱의 currentTodoDay와 같은 때.
        // 그 칸이 없는 옛 자료는 전처럼 자정
        var todoOver = dayOver
        var todoToday = now
        if let n = daysUntil(strVal(obj["todoDay"]), now) {
            let early = Calendar.current.component(.hour, from: now) < intVal(obj["todoHour"])
            todoOver = n < (early ? -1 : 0)
            todoToday = early ? (Calendar.current.date(byAdding: .day, value: -1, to: now) ?? now) : now
        }
        if todoOver {
            // 미리 적어 둔 그날 것 — 매일 할 일은 다시 비어 있고, 그 요일의 반복 할 일이 들어 있다.
            // 없으면 못 한 것만 남긴다: 어제 '완료'는 오늘 목록에서 사라지거나 미완료로 돌아간다 (앱의 일일 리셋 규칙과 정합)
            let day = ahead(localDateStr(todoToday))
            data.todos = day.isEmpty ? data.todos.filter { !$0.done } : todoItems(day["todos"])
            data.todoDone = intVal(day["todoDone"])
            data.todoTotal = day.isEmpty ? data.todos.count : intVal(day["todoTotal"])
        }
        // 새 주가 되면 주간 숫자도 0부터. 그 칸이 없는 옛 자료는 전처럼 그대로
        if let n = daysUntil(strVal(obj["nextWeek"]), now), n <= 0 {
            data.weekTotalSec = 0
            data.weekAvgSec = 0
            data.launcher = data.launcher.map { LauncherItem(id: $0.id, name: $0.name, color: $0.color, weekSec: 0) }
        }
        return data
    }

    // 테마 색상 (darkMode는 앱 설정을 따름 — 안드로이드 위젯과 동일)
    var bg: Color { darkMode ? Color(hexString: "#1C1C1E") : Color.white }
    var textColor: Color { darkMode ? Color.white : Color(hexString: "#1A1A2E") }
    var subColor: Color { darkMode ? Color(hexString: "#9AA0A6") : Color(hexString: "#6B7280") }
}

// MARK: - 공용 Timeline Provider (3종 위젯이 동일 데이터 사용)

struct DataEntry: TimelineEntry {
    let date: Date
    let data: WidgetData
}

struct DataProvider: TimelineProvider {
    func placeholder(in context: Context) -> DataEntry {
        DataEntry(date: Date(), data: WidgetData())
    }
    func getSnapshot(in context: Context, completion: @escaping (DataEntry) -> Void) {
        completion(DataEntry(date: Date(), data: WidgetData.load()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<DataEntry>) -> Void) {
        let now = Date()
        var entries = [DataEntry(date: now, data: WidgetData.load(now: now))]
        // 타이머가 끝난 뒤의 모습도 넣어 둔다. 다음 갱신만 기다리면 끝나고도 한동안 「집중 중」으로 보인다
        if let end = entries[0].data.runningEnd, end > now {
            entries.append(DataEntry(date: end, data: WidgetData.load(now: end)))
        }
        // 앱이 데이터 변동 시 reloadWidget()으로 즉시 갱신하지만, 30분마다 보조 갱신.
        // 자정 직후엔 즉시 리로드해 '오늘' 리셋/D-Day 감소가 최대 30분 밀리지 않도록.
        let cal = Calendar.current
        let in30 = cal.date(byAdding: .minute, value: 30, to: Date()) ?? Date().addingTimeInterval(1800)
        var next = in30
        if let tomorrow = cal.date(byAdding: .day, value: 1, to: Date()) {
            let justPastMidnight = cal.startOfDay(for: tomorrow).addingTimeInterval(5)
            next = min(in30, justPastMidnight)
        }
        completion(Timeline(entries: entries, policy: .after(next)))
    }
}
