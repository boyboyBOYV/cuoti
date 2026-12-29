import SwiftUI

struct ReviewSessionView: View {
    @Environment(AppState.self) private var state
    @Environment(\.dismiss) private var dismiss
    @Environment(\.horizontalSizeClass) private var hSizeClass

    let session: ReviewSessionItem

    @State private var index: Int = 0
    @State private var selectedOption: String?
    @State private var eliminatedOptions = Set<String>()
    @State private var revealed: Bool = false
    @State private var showScratchpad: Bool = false
    @State private var canvasResetToken = UUID()
    @State private var showExitConfirm = false
    @State private var completedCount = 0
    @State private var correctCount = 0
    @State private var finished = false
    @State private var questionStartedAt: Date = Date()
    @State private var elapsedSeconds: Int = 0

    private var currentQuestion: Question? {
        guard index >= 0, index < session.queue.count else { return nil }
        return session.queue[index]
    }

    private var isPadWide: Bool {
        hSizeClass == .regular
    }

    var body: some View {
        @Bindable var bindableState = state
        NavigationStack {
            Group {
                if finished {
                    summaryView
                } else if let q = currentQuestion {
                    GeometryReader { geo in
                        let splitSideBySide = isPadWide && geo.size.width >= 760
                        ZStack {
                            if splitSideBySide {
                                HStack(spacing: 0) {
                                    questionScroll(q)
                                        .frame(width: showScratchpad ? geo.size.width * 0.52 : geo.size.width)
                                    if showScratchpad {
                                        Divider()
                                        PencilCanvasContainer(
                                            paperTheme: $bindableState.paperTheme,
                                            clearTrigger: canvasResetToken,
                                            transparentBackground: false
                                        )
                                        .frame(width: geo.size.width * 0.48)
                                        .transition(.move(edge: .trailing))
                                    }
                                }
                            } else {
                                ZStack {
                                    questionScroll(q)
                                    if showScratchpad {
                                        PencilCanvasContainer(
                                            paperTheme: $bindableState.paperTheme,
                                            clearTrigger: canvasResetToken,
                                            transparentBackground: false
                                        )
                                        .padding(10)
                                        .transition(.opacity)
                                    }
                                }
                            }
                        }
                    }
                    .safeAreaInset(edge: .bottom) {
                        bottomActionBar(for: q)
                    }
                }
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle(finished ? "本次复盘总结" : "\(index + 1) / \(session.queue.count)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("退出") {
                        if !finished && completedCount < session.queue.count && (selectedOption != nil || revealed || completedCount > 0) {
                            showExitConfirm = true
                        } else {
                            clearEphemeralCanvas()
                            dismiss()
                        }
                    }
                }
                if !finished {
                    ToolbarItem(placement: .primaryAction) {
                        Button {
                            withAnimation(.spring(response: 0.28, dampingFraction: 0.85)) {
                                showScratchpad.toggle()
                            }
                            Haptics.light()
                        } label: {
                            Label(
                                showScratchpad ? "收起草稿" : "草稿纸",
                                systemImage: showScratchpad ? "pencil.slash" : "pencil.and.scribble"
                            )
                        }
                        .keyboardShortcut("k", modifiers: .command)
                    }
                }
            }
            .onAppear {
                if isPadWide { showScratchpad = true }
                questionStartedAt = Date()
                elapsedSeconds = 0
            }
            .onDisappear {
                clearEphemeralCanvas()
            }
            .confirmationDialog("二刷还未完成，确定退出吗？", isPresented: $showExitConfirm, titleVisibility: .visible) {
                Button("退出（已刷进度会自动保存）", role: .destructive) {
                    clearEphemeralCanvas()
                    dismiss()
                }
                Button("继续二刷", role: .cancel) {}
            }
        }
    }

    private func questionScroll(_ q: Question) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    ModuleBadge(module: q.module)
                    if !q.question_type.isEmpty && q.question_type != "未分类" {
                        Text(q.question_type).font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer()
                    if revealed {
                        if elapsedSeconds > 0 {
                            Label(Self.formatElapsed(elapsedSeconds), systemImage: "timer")
                                .font(.caption2.monospacedDigit())
                                .foregroundStyle(.secondary)
                        }
                    } else {
                        TimelineView(.periodic(from: questionStartedAt, by: 1.0)) { ctx in
                            let secs = max(0, Int(ctx.date.timeIntervalSince(questionStartedAt)))
                            Label(Self.formatElapsed(secs), systemImage: "timer")
                                .font(.caption2.monospacedDigit())
                                .foregroundStyle(.secondary)
                        }
                    }
                    if q.review_count > 0 {
                        Text("历史已刷 \(q.review_count) 次").font(.caption2).foregroundStyle(.secondary)
                    }
                }

                QuestionImageStrip(question: q, store: state.store)

                if !q.material.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("共用材料").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                        Text(q.material).font(.subheadline).lineSpacing(4)
                    }
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                }

                Text(q.question_text.isEmpty ? "（见上方原图）" : q.question_text)
                    .font(.body.weight(.medium))
                    .lineSpacing(5)
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))

                if let opts = q.options, !q.sortedOptionKeys.isEmpty {
                    VStack(spacing: 10) {
                        ForEach(q.sortedOptionKeys, id: \.self) { key in
                            optionButton(key: key, text: opts[key] ?? "", question: q)
                        }
                    }
                    Text("提示：长按选项可划掉排除")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, 4)
                }

                if revealed {
                    revealedAnswerCard(q)
                        .transition(.opacity.combined(with: .move(edge: .bottom)))
                }
            }
            .padding(16)
            .padding(.bottom, 16)
        }
    }

    private func optionButton(key: String, text: String, question q: Question) -> some View {
        let isEliminated = eliminatedOptions.contains(key)
        let isSelected = selectedOption == key
        let isCorrect = key.uppercased() == q.correct_answer.uppercased()

        let bgColor: Color = {
            if revealed {
                if isCorrect { return Color.green.opacity(0.14) }
                if isSelected && !isCorrect { return Color.red.opacity(0.14) }
                return Color(.secondarySystemGroupedBackground)
            }
            return isSelected ? Color.accentColor.opacity(0.14) : Color(.secondarySystemGroupedBackground)
        }()

        let borderColor: Color = {
            if revealed {
                if isCorrect { return .green }
                if isSelected && !isCorrect { return .red }
                return Color.primary.opacity(0.08)
            }
            return isSelected ? .accentColor : Color.primary.opacity(0.08)
        }()

        return Button {
            guard !revealed else { return }
            if eliminatedOptions.contains(key) {
                eliminatedOptions.remove(key)
            } else {
                selectedOption = key
                Haptics.selection()
            }
        } label: {
            HStack(alignment: .top, spacing: 12) {
                Text(key)
                    .font(.subheadline.weight(.bold))
                    .frame(width: 28, height: 28)
                    .background(
                        revealed && isCorrect ? Color.green : (isSelected ? Color.accentColor : Color(.tertiarySystemFill)),
                        in: Circle()
                    )
                    .foregroundStyle((revealed && isCorrect) || isSelected ? .white : .primary)

                Text(text)
                    .font(.subheadline)
                    .strikethrough(isEliminated, color: .secondary)
                    .foregroundStyle(isEliminated ? .secondary : .primary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .multilineTextAlignment(.leading)

                if revealed && isCorrect {
                    Image(systemName: "checkmark.circle.fill").foregroundStyle(.green)
                } else if revealed && isSelected && !isCorrect {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(.red)
                }
            }
            .padding(14)
            .background(bgColor, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(borderColor, lineWidth: isSelected || (revealed && isCorrect) ? 1.6 : 0.6))
            .opacity(isEliminated && !revealed ? 0.5 : 1.0)
        }
        .buttonStyle(.plain)
        .simultaneousGesture(
            LongPressGesture(minimumDuration: 0.45).onEnded { _ in
                guard !revealed else { return }
                if eliminatedOptions.contains(key) {
                    eliminatedOptions.remove(key)
                } else {
                    eliminatedOptions.insert(key)
                    if selectedOption == key { selectedOption = nil }
                }
                Haptics.warning()
            }
        )
    }

    private func revealedAnswerCard(_ q: Question) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Label("正确答案：\(q.correct_answer.isEmpty ? "未填" : q.correct_answer)", systemImage: "checkmark.seal.fill")
                    .font(.headline)
                    .foregroundStyle(.green)
                Spacer()
                if let sel = selectedOption {
                    StatusPill(text: sel == q.correct_answer ? "这次答对" : "这次答错", color: sel == q.correct_answer ? .green : .red)
                }
            }
            if !q.fix.isEmpty {
                Text("上次固定动作：\(q.fix)")
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(Color.accentColor)
            }
            if !q.explanation.isEmpty || q.isTuTui {
                Divider()
                StructuredExplanationView(text: q.explanation, isTuTui: q.isTuTui)
            }
        }
        .padding(16)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private func bottomActionBar(for q: Question) -> some View {
        VStack(spacing: 8) {
            Divider()
            if !revealed {
                Button {
                    if !revealed {
                        elapsedSeconds = max(1, Int(Date().timeIntervalSince(questionStartedAt).rounded()))
                    }
                    withAnimation(.spring(response: 0.28)) {
                        revealed = true
                        if showScratchpad && !isPadWide { showScratchpad = false }
                    }
                    Haptics.light()
                } label: {
                    Text(selectedOption == nil ? "查看答案与解析" : "确认作答并查看解析")
                        .font(.headline)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 13)
                        .background(Color.accentColor, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .foregroundStyle(.white)
                }
                .keyboardShortcut(.space, modifiers: [])
            } else if state.reviewEngine == .fsrs {
                HStack(spacing: 8) {
                    ForEach(FSRSRating.allCases) { rating in
                        let preview = FSRSEngine.compute(question: q, rating: rating, today: state.today)
                        let color: Color = {
                            switch rating {
                            case .again: return .red
                            case .hard:  return .orange
                            case .good:  return .accentColor
                            case .easy:  return .green
                            }
                        }()
                        Button {
                            recordFSRS(q: q, rating: rating)
                        } label: {
                            VStack(spacing: 2) {
                                Text(rating.label)
                                    .font(.subheadline.weight(.bold))
                                Text("+\(preview.intervalDays)天")
                                    .font(.caption2.monospacedDigit())
                                    .opacity(0.9)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 11)
                            .background(color, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .foregroundStyle(.white)
                        }
                    }
                }
            } else {
                HStack(spacing: 12) {
                    let wrongDays = FSRSEngine.previewClassicDays(for: q, correct: false)
                    let rightDays = FSRSEngine.previewClassicDays(for: q, correct: true)
                    Button {
                        recordClassic(q: q, correct: false)
                    } label: {
                        VStack(spacing: 2) {
                            Text("还是错了").font(.subheadline.weight(.bold))
                            Text("+\(wrongDays)天重刷").font(.caption2)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 11)
                        .background(Color.red, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .foregroundStyle(.white)
                    }
                    Button {
                        recordClassic(q: q, correct: true)
                    } label: {
                        VStack(spacing: 2) {
                            Text("做对了").font(.subheadline.weight(.bold))
                            Text("+\(rightDays)天巩固").font(.caption2)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 11)
                        .background(Color.green, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .foregroundStyle(.white)
                    }
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.bottom, 10)
        .background(.ultraThinMaterial)
    }

    private func recordFSRS(q: Question, rating: FSRSRating) {
        let sec = elapsedSeconds > 0 ? elapsedSeconds : max(1, Int(Date().timeIntervalSince(questionStartedAt).rounded()))
        state.applyReviewResult(questionID: q.id, fsrsRating: rating, elapsedSec: sec)
        completedCount += 1
        if rating != .again { correctCount += 1 }
        if rating == .again { Haptics.warning() } else { Haptics.success() }
        advance()
    }

    private func recordClassic(q: Question, correct: Bool) {
        let sec = elapsedSeconds > 0 ? elapsedSeconds : max(1, Int(Date().timeIntervalSince(questionStartedAt).rounded()))
        state.applyReviewResult(questionID: q.id, classicCorrect: correct, elapsedSec: sec)
        completedCount += 1
        if correct { correctCount += 1; Haptics.success() } else { Haptics.warning() }
        advance()
    }

    private func advance() {
        // Ephemeral 3B: strictly wipe scratchpad on every question transition
        clearEphemeralCanvas()
        selectedOption = nil
        eliminatedOptions.removeAll()
        revealed = false
        questionStartedAt = Date()
        elapsedSeconds = 0
        if index + 1 < session.queue.count {
            withAnimation(.easeInOut(duration: 0.2)) {
                index += 1
            }
        } else {
            withAnimation(.spring(response: 0.35)) {
                finished = true
            }
        }
    }

    private static func formatElapsed(_ sec: Int) -> String {
        if sec >= 60 {
            let m = sec / 60
            let s = sec % 60
            return String(format: "%d:%02d", m, s)
        }
        return "\(sec)s"
    }

    private func clearEphemeralCanvas() {
        canvasResetToken = UUID()
    }

    private var summaryView: some View {
        VStack(spacing: 20) {
            Spacer()
            Image(systemName: "checkmark.seal.fill")
                .font(.system(size: 64))
                .foregroundStyle(.green)
            Text("完成本次 \(completedCount) 题二刷！")
                .font(.title2.bold())
            let acc = completedCount > 0 ? Int((Double(correctCount) / Double(completedCount) * 100).rounded()) : 0
            HStack(spacing: 24) {
                VStack {
                    Text("\(correctCount)").font(.title.bold()).foregroundStyle(.green)
                    Text("答对 / 掌握").font(.caption).foregroundStyle(.secondary)
                }
                VStack {
                    Text("\(completedCount - correctCount)").font(.title.bold()).foregroundStyle(.red)
                    Text("需再巩固").font(.caption).foregroundStyle(.secondary)
                }
                VStack {
                    Text("\(acc)%").font(.title.bold()).foregroundStyle(Color.accentColor)
                    Text("正确率").font(.caption).foregroundStyle(.secondary)
                }
            }
            .padding(20)
            .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 18, style: .continuous))

            Text("本次手写草稿已自动清空，复习进度已同步保存。")
                .font(.caption)
                .foregroundStyle(.secondary)
            Spacer()
            Button {
                dismiss()
            } label: {
                Text("返回")
                    .font(.headline)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(Color.accentColor, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .foregroundStyle(.white)
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 20)
        }
    }
}
