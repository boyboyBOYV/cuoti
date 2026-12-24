import SwiftUI
import UIKit

enum CuotiConstants {
    static let modules: [String] = ["政治理论", "言语理解", "数量关系", "判断推理", "图推", "资料分析", "常识判断"]
    static let reasons: [String] = ["知识点不会", "粗心", "时间不够", "概念混淆", "未说明"]
    static let chains: [String] = ["定位", "关系", "词义", "计算", "策略"]
    static let speedNotes: [String] = ["", "可快速定位", "不宜粗估，需直除或精算", "数据不足，待核验"]
    static let optionKeys: [String] = ["A", "B", "C", "D", "E", "F", "G", "H"]
    static let classicIntervals: [Int] = [1, 3, 7, 14, 30]

    static let appGroupID = "group.com.boyboyboyv.cuoti"
    static let widgetSnapshotFilename = "widget-snapshot.json"
    static let keychainService = "com.boyboyboyv.cuoti.apikey"

    static let supabaseURL = "https://aqvcjdhyowpycmmlxfqd.supabase.co"
    static let supabaseAnonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFxdmNqZGh5b3dweWNtbWx4ZnFkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwNjY3ODQsImV4cCI6MjExMjY0Mjc4NH0.9zUWEMPOw9S9vgIJQ8EA6duXrYGvAsWXfPUiOU6Cxzk"
    static let supabaseTable = "cuoti_questions"
    static let supabaseBucket = "cuoti-img"

    static let defaultAPIBase = "https://api.deepseek.com/v1"
    static let defaultAPIModel = "deepseek-flash"

    struct APIPreset: Identifiable, Hashable {
        let id: String
        let name: String
        let baseURL: String
        let defaultModel: String
    }

    static let apiPresets: [APIPreset] = [
        APIPreset(id: "deepseek", name: "DeepSeek", baseURL: "https://api.deepseek.com/v1", defaultModel: "deepseek-flash"),
        APIPreset(id: "volcengine", name: "火山方舟 · 豆包", baseURL: "https://ark.cn-beijing.volces.com/api/v3", defaultModel: "ep-你的接入点ID"),
        APIPreset(id: "custom", name: "自定义 OpenAI 兼容", baseURL: "", defaultModel: "")
    ]

    static func moduleColor(_ module: String) -> Color {
        switch module {
        case "政治理论": return Color(red: 0.80, green: 0.22, blue: 0.25)
        case "言语理解": return Color(red: 0.00, green: 0.48, blue: 1.00)
        case "数量关系": return Color(red: 0.95, green: 0.56, blue: 0.05)
        case "判断推理": return Color(red: 0.35, green: 0.34, blue: 0.84)
        case "图推":     return Color(red: 0.69, green: 0.32, blue: 0.87)
        case "资料分析": return Color(red: 0.07, green: 0.65, blue: 0.56)
        case "常识判断": return Color(red: 0.20, green: 0.72, blue: 0.35)
        default:         return .secondary
        }
    }

    static func reasonColor(_ reason: String) -> Color {
        switch reason {
        case "知识点不会": return .red
        case "概念混淆":   return .purple
        case "时间不够":   return .orange
        case "粗心":       return .blue
        default:           return .secondary
        }
    }
}

enum ReviewEngineMode: String, CaseIterable, Identifiable, Codable {
    case fsrs
    case classic

    var id: String { rawValue }

    var title: String {
        switch self {
        case .fsrs: return "FSRS-4.5 自适应"
        case .classic: return "经典 D+1/3/7/14/30"
        }
    }

    var subtitle: String {
        switch self {
        case .fsrs: return "四档反馈动态计算遗忘曲线，减少无效重复复习"
        case .classic: return "固定阶梯间隔（1 → 3 → 7 → 14 → 30 天）"
        }
    }
}

enum PaperTheme: String, CaseIterable, Identifiable, Codable {
    case white
    case beige

    var id: String { rawValue }

    var title: String {
        switch self {
        case .white: return "白纸"
        case .beige: return "米黄护眼"
        }
    }

    var color: Color {
        switch self {
        case .white: return .white
        case .beige: return Color(red: 0.984, green: 0.969, blue: 0.933) // #FBF7EE
        }
    }

    var uiColor: UIColor {
        switch self {
        case .white: return .white
        case .beige: return UIColor(red: 0.984, green: 0.969, blue: 0.933, alpha: 1.0)
        }
    }
}

enum DateHelper {
    private static let ymdFormatter: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone.current
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    static func todayString(now: Date = Date()) -> String {
        ymdFormatter.string(from: now)
    }

    static func compactDate(_ dateStr: String) -> String {
        let clean = dateStr.replacingOccurrences(of: "-", with: "")
        return clean.count == 8 ? clean : todayString().replacingOccurrences(of: "-", with: "")
    }

    static func parse(_ dateStr: String) -> Date? {
        ymdFormatter.date(from: String(dateStr.prefix(10)))
    }

    static func addDays(_ dateStr: String, by days: Int) -> String {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone.current
        let base = parse(dateStr) ?? cal.startOfDay(for: Date())
        let shifted = cal.date(byAdding: .day, value: days, to: base) ?? base
        return ymdFormatter.string(from: shifted)
    }

    static func diffDays(from fromStr: String, to toStr: String) -> Int {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone.current
        guard let a = parse(fromStr), let b = parse(toStr) else { return 0 }
        let startA = cal.startOfDay(for: a)
        let startB = cal.startOfDay(for: b)
        let comps = cal.dateComponents([.day], from: startA, to: startB)
        return max(0, comps.day ?? 0)
    }

    static func shortLabel(_ dateStr: String) -> String {
        let parts = dateStr.split(separator: "-")
        guard parts.count == 3 else { return dateStr }
        return "\(parts[1])/\(parts[2])"
    }

    static func sanitizeKey(_ raw: String) -> String {
        let allowed = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.-")
        let filtered = raw.unicodeScalars.filter { allowed.contains($0) }
        return String(String.UnicodeScalarView(filtered)).prefix(80).description
    }

    static func slug(_ raw: String) -> String {
        let forbidden = CharacterSet(charactersIn: "\\/:*?\"<>|\r\n\t")
        let filtered = raw.unicodeScalars.filter { !forbidden.contains($0) }
        return String(String.UnicodeScalarView(filtered)).trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
