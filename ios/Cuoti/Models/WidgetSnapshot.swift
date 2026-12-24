import Foundation

struct UrgentQuestionItem: Codable, Identifiable, Equatable, Hashable {
    let id: String
    let module: String
    let stem: String
    let nextReview: String
}

struct WidgetSnapshot: Codable, Equatable {
    let updatedAt: Date
    let today: String
    let dueCount: Int
    let totalCount: Int
    let masteredCount: Int
    let streakDays: Int
    let urgentItems: [UrgentQuestionItem]

    static let appGroupID = "group.com.boyboyboyv.cuoti"
    static let filename = "widget-snapshot.json"

    static let placeholder = WidgetSnapshot(
        updatedAt: Date(),
        today: "2026-12-24",
        dueCount: 6,
        totalCount: 42,
        masteredCount: 18,
        streakDays: 5,
        urgentItems: [
            UrgentQuestionItem(id: "demo-1", module: "资料分析", stem: "2025年全国一般公共预算收入同比增长率约为多少？", nextReview: "2026-12-24"),
            UrgentQuestionItem(id: "demo-2", module: "言语理解", stem: "这段文字意在强调基层治理数字化转型的关键在于…", nextReview: "2026-12-24"),
            UrgentQuestionItem(id: "demo-3", module: "判断推理", stem: "如果上述断定为真，则下列哪项必然为真？", nextReview: "2026-12-24")
        ]
    )

    static let empty = WidgetSnapshot(
        updatedAt: Date(),
        today: "",
        dueCount: 0,
        totalCount: 0,
        masteredCount: 0,
        streakDays: 0,
        urgentItems: []
    )

    static func loadFromSharedContainer() -> WidgetSnapshot? {
        guard let containerURL = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupID) else {
            return nil
        }
        let fileURL = containerURL.appendingPathComponent(filename)
        guard let data = try? Data(contentsOf: fileURL) else {
            return nil
        }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return try? decoder.decode(WidgetSnapshot.self, from: data)
    }

    func saveToSharedContainer() {
        guard let containerURL = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.appGroupID) else {
            return
        }
        let fileURL = containerURL.appendingPathComponent(Self.filename)
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        if let data = try? encoder.encode(self) {
            try? data.write(to: fileURL, options: .atomic)
        }
    }

    var masteredRatio: Double {
        guard totalCount > 0 else { return 0 }
        return Double(masteredCount) / Double(totalCount)
    }
}
