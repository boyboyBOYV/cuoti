import SwiftUI

struct QuestionDetailView: View {
    @Environment(AppState.self) private var state
    @Environment(\.dismiss) private var dismiss
    let questionID: String

    @State private var showEditor = false
    @State private var showDeleteConfirm = false
    @State private var shareItem: ShareURLItem?

    private var question: Question? {
        state.questions.first { $0.id == questionID }
    }

    var body: some View {
        Group {
            if let q = question {
                detailScroll(q)
            } else {
                ContentUnavailableView("题目已被删除", systemImage: "trash")
            }
        }
        .navigationTitle("错题详情")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let q = question {
                ToolbarItemGroup(placement: .primaryAction) {
                    Button {
                        showEditor = true
                    } label: {
                        Text("编辑")
                    }
                    Menu {
                        Button {
                            state.startSingleReview(q)
                        } label: {
                            Label("立即二刷这道题", systemImage: "play.fill")
                        }
                        Button {
                            if let url = PDFExporter.generatePDF(
                                questions: [q],
                                options: PDFExporter.Options(title: q.module),
                                imageProvider: { state.store.loadImage(forKey: $0) }
                            ) {
                                shareItem = ShareURLItem(url: url)
                            }
                        } label: {
                            Label("导出为 PDF", systemImage: "doc.richtext")
                        }
                        Divider()
                        Button(role: .destructive) {
                            showDeleteConfirm = true
                        } label: {
                            Label("删除这道题", systemImage: "trash")
                        }
                    } label: {
                        Image(systemName: "ellipsis.circle")
                    }
                }
            }
        }
        .sheet(isPresented: $showEditor) {
            if let q = question {
                NavigationStack {
                    QuestionEditorView(question: q)
                        .environment(state)
                }
            }
        }
        .sheet(item: $shareItem) { item in
            ActivityShareSheet(items: [item.url])
        }
        .confirmationDialog("确定删除这道错题吗？", isPresented: $showDeleteConfirm, titleVisibility: .visible) {
            Button("删除", role: .destructive) {
                state.deleteQuestions(ids: [questionID])
                dismiss()
            }
            Button("取消", role: .cancel) {}
        }
    }

    private func detailScroll(_ q: Question) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                // Header card
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        ModuleBadge(module: q.module)
                        if !q.question_type.isEmpty && q.question_type != "未分类" {
                            Text(q.question_type).font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        StatusPill(text: q.status, color: q.isMastered ? .green : .orange)
                    }
                    HStack(spacing: 12) {
                        Text("录入：\(q.created)")
                        Text("下次复习：\(q.next_review)")
                        Text("已刷 \(q.review_count) 次")
                    }
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    if !q.tags.isEmpty {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 6) {
                                ForEach(q.tags, id: \.self) { t in
                                    Text("#\(t)")
                                        .font(.caption2)
                                        .padding(.horizontal, 8)
                                        .padding(.vertical, 3)
                                        .background(Color(.tertiarySystemFill), in: Capsule())
                                        .foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                }
                .padding(16)
                .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))

                // Original images
                QuestionImageStrip(question: q, store: state.store)

                // Shared material
                if !q.material.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        Label("共用材料", systemImage: "doc.text")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.secondary)
                        Text(q.material)
                            .font(.subheadline)
                            .textSelection(.enabled)
                    }
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }

                // Stem + Options
                VStack(alignment: .leading, spacing: 12) {
                    Text(q.question_text.isEmpty ? "（见上方原图）" : q.question_text)
                        .font(.body)
                        .textSelection(.enabled)

                    if let opts = q.options, !q.sortedOptionKeys.isEmpty {
                        VStack(spacing: 8) {
                            ForEach(q.sortedOptionKeys, id: \.self) { key in
                                let isCorrect = key.uppercased() == q.correct_answer.uppercased()
                                let isMine = key.uppercased() == (q.user_answer ?? "").uppercased()
                                HStack(alignment: .top, spacing: 10) {
                                    Text(key)
                                        .font(.subheadline.weight(.bold))
                                        .frame(width: 24, height: 24)
                                        .background(
                                            isCorrect ? Color.green.opacity(0.2) : (isMine ? Color.red.opacity(0.18) : Color(.tertiarySystemFill)),
                                            in: Circle()
                                        )
                                        .foregroundStyle(isCorrect ? .green : (isMine ? .red : .primary))
                                    Text(opts[key] ?? "")
                                        .font(.subheadline)
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                    if isCorrect {
                                        Image(systemName: "checkmark.circle.fill").foregroundStyle(.green)
                                    } else if isMine {
                                        Image(systemName: "xmark.circle.fill").foregroundStyle(.red)
                                    }
                                }
                                .padding(10)
                                .background(
                                    isCorrect ? Color.green.opacity(0.08) : (isMine ? Color.red.opacity(0.07) : Color(.tertiarySystemGroupedBackground)),
                                    in: RoundedRectangle(cornerRadius: 10, style: .continuous)
                                )
                            }
                        }
                    }

                    HStack(spacing: 16) {
                        Label("正确答案：\(q.correct_answer.isEmpty ? "未填" : q.correct_answer)", systemImage: "checkmark.circle.fill")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.green)
                        if let ua = q.user_answer, !ua.isEmpty {
                            Label("我的作答：\(ua)", systemImage: "xmark.circle")
                                .font(.subheadline)
                                .foregroundStyle(ua == q.correct_answer ? .green : .red)
                        }
                    }
                    .padding(.top, 4)
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))

                // Error diagnosis & Fix card
                VStack(alignment: .leading, spacing: 10) {
                    Label("错因与修正动作", systemImage: "stethoscope")
                        .font(.subheadline.weight(.semibold))
                    HStack(spacing: 8) {
                        StatusPill(text: q.error_reason, color: CuotiConstants.reasonColor(q.error_reason))
                        if !q.error_chain.isEmpty {
                            StatusPill(text: "环节：\(q.error_chain)", color: .accentColor)
                        }
                        if !q.speed_note.isEmpty {
                            StatusPill(text: q.speed_note, color: .teal)
                        }
                    }
                    if !q.error_chain_note.isEmpty {
                        Text("断点：\(q.error_chain_note)")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    if !q.fix.isEmpty {
                        HStack(alignment: .top, spacing: 8) {
                            Image(systemName: "arrow.right.circle.fill").foregroundStyle(Color.accentColor)
                            Text("下次固定动作：\(q.fix)")
                                .font(.subheadline.weight(.medium))
                        }
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.accentColor.opacity(0.08), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                    }
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))

                // Explanation
                if !q.explanation.isEmpty || !q.method.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Label("解析", systemImage: "text.book.closed.fill")
                                .font(.subheadline.weight(.semibold))
                            Spacer()
                            if !q.method.isEmpty {
                                StatusPill(text: q.method, color: .indigo)
                            }
                        }
                        StructuredExplanationView(text: q.explanation, isTuTui: q.isTuTui)
                    }
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                } else if q.isTuTui {
                    Label("图推题按约定「只存不讲」，点击下方立即二刷可打开空白草稿纸练眼力。", systemImage: "info.circle")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, 4)
                }

                // Review History
                if !q.review_history.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Label("复习记录（\(q.review_history.count)）", systemImage: "clock.arrow.circlepath")
                            .font(.subheadline.weight(.semibold))
                        ForEach(Array(q.review_history.reversed().enumerated()), id: \.offset) { _, h in
                            HStack {
                                Circle()
                                    .fill(h.result == "correct" ? Color.green : Color.red)
                                    .frame(width: 8, height: 8)
                                Text(h.date).font(.caption.monospacedDigit())
                                Text(h.result == "correct" ? "答对" : "答错")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(h.result == "correct" ? .green : .red)
                                if let engine = h.engine {
                                    Text(engine.uppercased()).font(.caption2).foregroundStyle(.secondary)
                                }
                                if let sec = h.elapsed_sec, sec > 0 {
                                    Text(Self.formatElapsed(sec))
                                        .font(.caption2.monospacedDigit())
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                if let nr = h.next_review {
                                    Text("→ \(nr)").font(.caption2.monospacedDigit()).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }

                Button {
                    state.startSingleReview(q)
                } label: {
                    Label("立即二刷这道题", systemImage: "play.fill")
                        .font(.headline)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .background(Color.accentColor, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .foregroundStyle(.white)
                }
                .padding(.top, 4)
            }
            .padding(16)
        }
        .background(Color(.systemGroupedBackground))
    }

    private static func formatElapsed(_ sec: Int) -> String {
        if sec >= 60 {
            let m = sec / 60
            let s = sec % 60
            return String(format: "%d分%02d秒", m, s)
        }
        return "\(sec)s"
    }
}
