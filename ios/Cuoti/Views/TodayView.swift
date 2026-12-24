import SwiftUI

struct TodayView: View {
    @Environment(AppState.self) private var state
    @State private var shareItem: ShareURLItem?

    private var due: [Question] { state.dueQuestions }

    private var groupedDue: [(module: String, items: [Question])] {
        let dict = Dictionary(grouping: due) { $0.module }
        return dict.keys.sorted { a, b in
            let ia = CuotiConstants.modules.firstIndex(of: a) ?? 99
            let ib = CuotiConstants.modules.firstIndex(of: b) ?? 99
            return ia != ib ? ia < ib : a < b
        }.map { (module: $0, items: dict[$0] ?? []) }
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                heroCard

                if !due.isEmpty {
                    quickActionsRow
                    ForEach(groupedDue, id: \.module) { group in
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                ModuleBadge(module: group.module)
                                Text("\(group.items.count) 题到期")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                Spacer()
                            }
                            .padding(.horizontal, 4)

                            VStack(spacing: 0) {
                                ForEach(Array(group.items.enumerated()), id: \.element.id) { idx, q in
                                    NavigationLink {
                                        QuestionDetailView(questionID: q.id)
                                    } label: {
                                        QuestionRowCard(question: q, today: state.today)
                                            .padding(.horizontal, 14)
                                            .padding(.vertical, 12)
                                    }
                                    .buttonStyle(.plain)
                                    if idx < group.items.count - 1 {
                                        Divider().padding(.leading, 14)
                                    }
                                }
                            }
                            .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                        }
                    }
                } else {
                    emptyCelebrationCard
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("今日复习")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button {
                    state.showCaptureSheet = true
                } label: {
                    Label("录题", systemImage: "plus.circle.fill")
                }
            }
            ToolbarItem(placement: .topBarLeading) {
                syncBadgeButton
            }
        }
        .refreshable {
            if !state.spaceCode.isEmpty {
                await state.connectAndSync()
            } else {
                state.refreshTodayIfNeeded()
            }
        }
        .sheet(item: $shareItem) { item in
            ActivityShareSheet(items: [item.url])
        }
    }

    private var syncBadgeButton: some View {
        Button {
            if state.spaceCode.isEmpty {
                state.selectedTab = .settings
            } else {
                Task { await state.connectAndSync() }
            }
        } label: {
            HStack(spacing: 5) {
                if state.isSyncing {
                    ProgressView().scaleEffect(0.7)
                } else {
                    Circle().fill(state.syncStatus.color).frame(width: 7, height: 7)
                }
                Text(state.spaceCode.isEmpty ? "未连云" : (state.isSyncing ? "同步中" : "已同步"))
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var heroCard: some View {
        VStack(spacing: 16) {
            HStack(alignment: .center, spacing: 16) {
                VStack(alignment: .leading, spacing: 6) {
                    Text(state.today)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text("\(due.count)")
                            .font(.system(size: 46, weight: .bold, design: .rounded))
                            .foregroundStyle(due.isEmpty ? Color.green : Color.primary)
                        Text(due.isEmpty ? "今日已清零" : "题待二刷")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.secondary)
                    }
                    HStack(spacing: 10) {
                        Label("已掌握 \(state.masteredCount)/\(state.questions.count)", systemImage: "checkmark.seal.fill")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        if state.streakDays > 0 {
                            Label("连续 \(state.streakDays) 天", systemImage: "flame.fill")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.orange)
                        }
                    }
                }
                Spacer()
                ZStack {
                    CircularProgressRing(progress: state.masteredRatio, color: due.isEmpty ? .green : .accentColor, lineWidth: 8)
                        .frame(width: 68, height: 68)
                    Text("\(Int((state.masteredRatio * 100).rounded()))%")
                        .font(.subheadline.weight(.bold))
                        .monospacedDigit()
                }
            }

            if !due.isEmpty {
                Button {
                    Haptics.medium()
                    state.startTodayReview()
                } label: {
                    HStack {
                        Image(systemName: "play.fill")
                        Text("开始今日二刷（\(state.reviewEngine == .fsrs ? "FSRS-4.5" : "经典模式")）")
                            .fontWeight(.semibold)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 13)
                    .background(Color.accentColor, in: RoundedRectangle(cornerRadius: 13, style: .continuous))
                    .foregroundStyle(.white)
                }
            }
        }
        .padding(18)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }

    private var quickActionsRow: some View {
        HStack(spacing: 12) {
            Button {
                state.showCaptureSheet = true
            } label: {
                Label("拍试卷录题", systemImage: "camera.viewfinder")
                    .font(.subheadline.weight(.medium))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 11)
                    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 13, style: .continuous))
            }
            .foregroundStyle(.primary)

            Button {
                if let url = PDFExporter.generatePDF(
                    questions: due,
                    options: PDFExporter.Options(title: "今日到期错题-\(state.today)", includeExplanation: true, includeImages: true),
                    imageProvider: { state.store.loadImage(forKey: $0) }
                ) {
                    shareItem = ShareURLItem(url: url)
                }
            } label: {
                Label("导出今日 PDF", systemImage: "doc.richtext")
                    .font(.subheadline.weight(.medium))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 11)
                    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 13, style: .continuous))
            }
            .foregroundStyle(.primary)
        }
    }

    private var emptyCelebrationCard: some View {
        VStack(spacing: 12) {
            Image(systemName: state.questions.isEmpty ? "tray" : "sparkles")
                .font(.system(size: 40))
                .foregroundStyle(state.questions.isEmpty ? Color.secondary : Color.green)
            Text(state.questions.isEmpty ? "还没有录入错题" : "今天的复习任务全部完成！")
                .font(.headline)
            Text(state.questions.isEmpty
                 ? "点击下方按钮拍照扫描试卷，或导入网页版 JSON / 连接同一个空间码同步。"
                 : "保持节奏，可以去「错题库」抽查薄弱模块，或录几道新错题。")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            HStack(spacing: 12) {
                Button {
                    state.showCaptureSheet = true
                } label: {
                    Label("去录题", systemImage: "camera.fill")
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 18)
                        .padding(.vertical, 10)
                        .background(Color.accentColor, in: Capsule())
                        .foregroundStyle(.white)
                }
                if state.spaceCode.isEmpty {
                    Button {
                        state.selectedTab = .settings
                    } label: {
                        Label("连云同步", systemImage: "icloud")
                            .font(.subheadline.weight(.medium))
                            .padding(.horizontal, 16)
                            .padding(.vertical, 10)
                            .background(Color.accentColor.opacity(0.12), in: Capsule())
                    }
                }
            }
            .padding(.top, 4)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 34)
        .padding(.horizontal, 20)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
}

struct QuestionRowCard: View {
    let question: Question
    let today: String

    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack(spacing: 6) {
                ModuleBadge(module: question.module)
                if !question.question_type.isEmpty && question.question_type != "未分类" {
                    Text(question.question_type)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                Spacer()
                if question.isMastered {
                    StatusPill(text: "已掌握", color: .green)
                } else if question.next_review <= today {
                    StatusPill(text: "今日到期", color: .orange)
                } else {
                    Text(DateHelper.shortLabel(question.next_review))
                        .font(.caption2.monospacedDigit())
                        .foregroundStyle(.secondary)
                }
            }

            Text(question.shortStem)
                .font(.subheadline)
                .foregroundStyle(.primary)
                .lineLimit(2)
                .multilineTextAlignment(.leading)

            HStack(spacing: 8) {
                if !question.error_reason.isEmpty && question.error_reason != "未说明" {
                    StatusPill(text: question.error_reason, color: CuotiConstants.reasonColor(question.error_reason))
                }
                if !question.error_chain.isEmpty {
                    StatusPill(text: "断点:\(question.error_chain)", color: .secondary)
                }
                if question.review_count > 0 {
                    Text("已刷 \(question.review_count) 次")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                if !question.correct_answer.isEmpty {
                    Text("答案 \(question.correct_answer)")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(.secondary)
                }
            }
        }
    }
}
