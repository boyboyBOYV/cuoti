import SwiftUI
import Charts

struct StatsView: View {
    @Environment(AppState.self) private var state

    private struct DayCount: Identifiable {
        let id: String
        let label: String
        let count: Int
    }

    private struct ModuleWeakness: Identifiable {
        let id: String
        let module: String
        let total: Int
        let unmastered: Int
        var ratio: Double { total > 0 ? Double(unmastered) / Double(total) : 0 }
    }

    private var trendData: [DayCount] {
        var counts: [String: Int] = [:]
        for q in state.questions {
            for h in q.review_history {
                let d = String(h.date.prefix(10))
                counts[d, default: 0] += 1
            }
        }
        return (-6...0).map { offset in
            let day = DateHelper.addDays(state.today, by: offset)
            return DayCount(id: day, label: DateHelper.shortLabel(day), count: counts[day, default: 0])
        }
    }

    private var forecastData: [DayCount] {
        var counts: [String: Int] = [:]
        for q in state.questions where !q.isMastered {
            let d = q.next_review <= state.today ? state.today : q.next_review
            counts[d, default: 0] += 1
        }
        return (0...13).map { offset in
            let day = DateHelper.addDays(state.today, by: offset)
            return DayCount(id: day, label: DateHelper.shortLabel(day), count: counts[day, default: 0])
        }
    }

    private var moduleStats: [ModuleWeakness] {
        let grouped = Dictionary(grouping: state.questions) { $0.module }
        return grouped.map { mod, list in
            ModuleWeakness(id: mod, module: mod, total: list.count, unmastered: list.filter { !$0.isMastered }.count)
        }.sorted { a, b in
            if a.unmastered != b.unmastered { return a.unmastered > b.unmastered }
            return a.total > b.total
        }
    }

    private var topReasons: [(reason: String, count: Int)] {
        var counts: [String: Int] = [:]
        for q in state.questions {
            let r = q.error_reason.isEmpty ? "未说明" : q.error_reason
            counts[r, default: 0] += 1
        }
        return counts.map { ($0.key, $0.value) }
            .sorted { $0.1 > $1.1 }
            .prefix(3)
            .map { $0 }
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                kpiGrid

                chartCard(title: "最近 7 天二刷量") {
                    Chart(trendData) { item in
                        BarMark(
                            x: .value("日期", item.label),
                            y: .value("题数", item.count)
                        )
                        .foregroundStyle(Color.accentColor.gradient)
                        .cornerRadius(6)
                    }
                    .frame(height: 170)
                }

                chartCard(title: "未来 14 天待复习负荷") {
                    Chart(forecastData) { item in
                        AreaMark(
                            x: .value("日期", item.label),
                            y: .value("到期", item.count)
                        )
                        .foregroundStyle(Color.orange.opacity(0.22))
                        LineMark(
                            x: .value("日期", item.label),
                            y: .value("到期", item.count)
                        )
                        .foregroundStyle(Color.orange)
                        .interpolationMethod(.catmullRom)
                    }
                    .frame(height: 170)
                }

                if !moduleStats.isEmpty {
                    chartCard(title: "模块薄弱度排行（按待攻克题数）") {
                        VStack(spacing: 10) {
                            ForEach(moduleStats) { item in
                                VStack(spacing: 4) {
                                    HStack {
                                        ModuleBadge(module: item.module)
                                        Spacer()
                                        Text("待攻克 \(item.unmastered) / 共 \(item.total)")
                                            .font(.caption.monospacedDigit())
                                            .foregroundStyle(.secondary)
                                    }
                                    GeometryReader { geo in
                                        ZStack(alignment: .leading) {
                                            Capsule().fill(Color(.tertiarySystemFill))
                                            Capsule()
                                                .fill(CuotiConstants.moduleColor(item.module))
                                                .frame(width: max(6, geo.size.width * CGFloat(item.ratio)))
                                        }
                                    }
                                    .frame(height: 8)
                                }
                            }
                        }
                    }
                }

                if !topReasons.isEmpty {
                    chartCard(title: "高频错因 Top 3") {
                        VStack(spacing: 10) {
                            ForEach(Array(topReasons.enumerated()), id: \.offset) { idx, item in
                                HStack {
                                    Text("#\(idx + 1)")
                                        .font(.caption.bold())
                                        .foregroundStyle(.secondary)
                                        .frame(width: 24)
                                    StatusPill(text: item.reason, color: CuotiConstants.reasonColor(item.reason))
                                    Spacer()
                                    Text("\(item.count) 题")
                                        .font(.subheadline.weight(.semibold).monospacedDigit())
                                }
                            }
                        }
                    }
                }
            }
            .padding(16)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("统计诊断")
    }

    private var kpiGrid: some View {
        let columns = [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)]
        return LazyVGrid(columns: columns, spacing: 12) {
            kpiTile(title: "总错题", value: "\(state.questions.count)", color: .primary)
            kpiTile(title: "今日到期", value: "\(state.dueQuestions.count)", color: state.dueQuestions.isEmpty ? .green : .orange)
            kpiTile(title: "已掌握率", value: "\(Int((state.masteredRatio * 100).rounded()))%", color: .green)
            kpiTile(title: "累计二刷", value: "\(state.totalReviewCount)", color: .accentColor)
        }
    }

    private func kpiTile(title: String, value: String, color: Color) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.caption).foregroundStyle(.secondary)
            Text(value)
                .font(.system(size: 28, weight: .bold, design: .rounded))
                .foregroundStyle(color)
                .monospacedDigit()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private func chartCard<Content: View>(title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(title).font(.subheadline.weight(.semibold))
            content()
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
}
