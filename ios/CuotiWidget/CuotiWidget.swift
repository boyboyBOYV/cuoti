import WidgetKit
import SwiftUI
import UIKit

struct CuotiEntry: TimelineEntry {
    let date: Date
    let snapshot: WidgetSnapshot
}

struct CuotiTimelineProvider: TimelineProvider {
    func placeholder(in context: Context) -> CuotiEntry {
        CuotiEntry(date: Date(), snapshot: WidgetSnapshot.placeholder)
    }

    func getSnapshot(in context: Context, completion: @escaping (CuotiEntry) -> Void) {
        let snap = context.isPreview ? WidgetSnapshot.placeholder : (WidgetSnapshot.loadFromSharedContainer() ?? WidgetSnapshot.empty)
        completion(CuotiEntry(date: Date(), snapshot: snap))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<CuotiEntry>) -> Void) {
        let snap = WidgetSnapshot.loadFromSharedContainer() ?? WidgetSnapshot.empty
        let entry = CuotiEntry(date: Date(), snapshot: snap)
        let nextUpdate = Calendar.current.date(byAdding: .minute, value: 30, to: Date()) ?? Date().addingTimeInterval(1800)
        completion(Timeline(entries: [entry], policy: .after(nextUpdate)))
    }
}

struct CuotiWidgetEntryView: View {
    var entry: CuotiTimelineProvider.Entry
    @Environment(\.widgetFamily) private var family

    private var snap: WidgetSnapshot { entry.snapshot }

    var body: some View {
        Group {
            switch family {
            case .systemMedium:
                mediumView
            default:
                smallView
            }
        }
        .widgetURL(URL(string: "cuoti://review"))
        .containerBackground(Color(.systemBackground), for: .widget)
    }

    private var smallView: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Image(systemName: "checkmark.seal.fill")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(snap.dueCount == 0 ? .green : .blue)
                Text("错题本")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                Spacer()
            }

            Spacer()

            HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text("\(snap.dueCount)")
                    .font(.system(size: 40, weight: .bold, design: .rounded))
                    .foregroundStyle(snap.dueCount == 0 ? .green : .primary)
                    .monospacedDigit()
                Text("题")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
            }

            Text(snap.dueCount == 0 ? "今日已清零" : "今日待二刷")
                .font(.caption.weight(.medium))
                .foregroundStyle(.secondary)

            HStack(spacing: 6) {
                ProgressView(value: snap.masteredRatio)
                    .tint(snap.dueCount == 0 ? .green : .blue)
                Text("\(Int((snap.masteredRatio * 100).rounded()))%")
                    .font(.caption2.monospacedDigit())
                    .foregroundStyle(.secondary)
            }
        }
        .padding(2)
    }

    private var mediumView: some View {
        HStack(spacing: 14) {
            // Left summary column
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 4) {
                    Image(systemName: "checkmark.seal.fill")
                        .font(.caption)
                        .foregroundStyle(snap.dueCount == 0 ? .green : .blue)
                    Text("错题本")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                }

                Spacer()

                Text("\(snap.dueCount)")
                    .font(.system(size: 38, weight: .bold, design: .rounded))
                    .foregroundStyle(snap.dueCount == 0 ? .green : .primary)
                    .monospacedDigit()

                Text(snap.dueCount == 0 ? "今日已清零" : "今日待二刷")
                    .font(.caption2.weight(.medium))
                    .foregroundStyle(.secondary)

                if snap.streakDays > 0 {
                    Label("连续 \(snap.streakDays) 天", systemImage: "flame.fill")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(.orange)
                } else {
                    Text("已掌握 \(snap.masteredCount)/\(snap.totalCount)")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }
            .frame(width: 102, alignment: .leading)

            Divider()

            // Right urgent preview column
            VStack(alignment: .leading, spacing: 7) {
                if snap.urgentItems.isEmpty {
                    Spacer()
                    HStack(spacing: 6) {
                        Image(systemName: "sparkles").foregroundStyle(.green)
                        Text(snap.totalCount == 0 ? "打开 App 开始录入错题" : "今天到期任务已完成")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                } else {
                    ForEach(snap.urgentItems.prefix(3)) { item in
                        VStack(alignment: .leading, spacing: 1.5) {
                            Text(item.module)
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(moduleColor(item.module))
                            Text(item.stem)
                                .font(.caption2)
                                .foregroundStyle(.primary)
                                .lineLimit(1)
                        }
                    }
                    Spacer(minLength: 0)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(2)
    }

    private func moduleColor(_ module: String) -> Color {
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
}

@main
struct CuotiWidget: Widget {
    let kind: String = "CuotiWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: CuotiTimelineProvider()) { entry in
            CuotiWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("错题本 · 今日复习")
        .description("随时查看今日到期错题数与最急待刷题，轻点直达二刷。")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
