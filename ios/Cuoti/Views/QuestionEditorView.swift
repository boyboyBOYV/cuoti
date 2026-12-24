import SwiftUI

struct QuestionEditorView: View {
    @Environment(AppState.self) private var state
    @Environment(\.dismiss) private var dismiss

    let existing: Question?

    @State private var module: String
    @State private var questionType: String
    @State private var material: String
    @State private var questionText: String
    @State private var optA: String
    @State private var optB: String
    @State private var optC: String
    @State private var optD: String
    @State private var correctAnswer: String
    @State private var userAnswer: String
    @State private var explanation: String
    @State private var method: String
    @State private var speedNote: String
    @State private var errorReason: String
    @State private var errorChain: String
    @State private var errorChainNote: String
    @State private var fix: String
    @State private var tagsText: String
    @State private var isCallingAI = false

    init(question: Question?) {
        self.existing = question
        _module = State(initialValue: question?.module ?? CuotiConstants.modules[1])
        _questionType = State(initialValue: question?.question_type ?? "")
        _material = State(initialValue: question?.material ?? "")
        _questionText = State(initialValue: question?.question_text ?? "")
        _optA = State(initialValue: question?.options?["A"] ?? "")
        _optB = State(initialValue: question?.options?["B"] ?? "")
        _optC = State(initialValue: question?.options?["C"] ?? "")
        _optD = State(initialValue: question?.options?["D"] ?? "")
        _correctAnswer = State(initialValue: question?.correct_answer ?? "A")
        _userAnswer = State(initialValue: question?.user_answer ?? "")
        _explanation = State(initialValue: question?.explanation ?? "")
        _method = State(initialValue: question?.method ?? "")
        _speedNote = State(initialValue: question?.speed_note ?? "")
        _errorReason = State(initialValue: question?.error_reason ?? "未说明")
        _errorChain = State(initialValue: question?.error_chain ?? "")
        _errorChainNote = State(initialValue: question?.error_chain_note ?? "")
        _fix = State(initialValue: question?.fix ?? "")
        _tagsText = State(initialValue: (question?.tags ?? []).joined(separator: ", "))
    }

    var body: some View {
        Form {
            Section("基本信息") {
                Picker("模块", selection: $module) {
                    ForEach(CuotiConstants.modules, id: \.self) { Text($0).tag($0) }
                }
                TextField("题型（如：增长率 / 削弱论证）", text: $questionType)
                TextField("知识点标签（逗号分隔）", text: $tagsText)
            }

            Section("共用材料（可选）") {
                TextEditor(text: $material)
                    .frame(minHeight: 70)
            }

            Section("题干") {
                TextEditor(text: $questionText)
                    .frame(minHeight: 110)
            }

            Section("选项") {
                TextField("A 选项", text: $optA)
                TextField("B 选项", text: $optB)
                TextField("C 选项", text: $optC)
                TextField("D 选项", text: $optD)
            }

            Section("答案") {
                Picker("正确答案", selection: $correctAnswer) {
                    ForEach(["A", "B", "C", "D"], id: \.self) { Text($0).tag($0) }
                }
                .pickerStyle(.segmented)

                HStack {
                    Text("我的作答")
                    Spacer()
                    Picker("我的作答", selection: $userAnswer) {
                        Text("未填").tag("")
                        ForEach(["A", "B", "C", "D"], id: \.self) { Text($0).tag($0) }
                    }
                    .labelsHidden()
                    .pickerStyle(.segmented)
                    .frame(maxWidth: 230)
                }
            }

            Section("AI 辅助") {
                Button {
                    Task { await runAIExplain() }
                } label: {
                    HStack {
                        Label("AI 一键生成七段式解析", systemImage: "sparkles")
                        Spacer()
                        if isCallingAI { ProgressView() }
                    }
                }
                .disabled(isCallingAI || questionText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)

                Button {
                    Task { await runAIChainJudge() }
                } label: {
                    Label("AI 诊断错误环节", systemImage: "stethoscope")
                }
                .disabled(isCallingAI || questionText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }

            Section("错因与修正") {
                Picker("错因归类", selection: $errorReason) {
                    ForEach(CuotiConstants.reasons, id: \.self) { Text($0).tag($0) }
                }
                Picker("错误环节", selection: $errorChain) {
                    Text("未选").tag("")
                    ForEach(CuotiConstants.chains, id: \.self) { Text($0).tag($0) }
                }
                TextField("断点说明（一句话，20字内）", text: $errorChainNote)
                TextField("下次同类题的固定动作", text: $fix)
            }

            Section("解析与方法") {
                TextField("解题方法名", text: $method)
                Picker("速算判定", selection: $speedNote) {
                    Text("无").tag("")
                    ForEach(CuotiConstants.speedNotes.filter { !$0.isEmpty }, id: \.self) { Text($0).tag($0) }
                }
                TextEditor(text: $explanation)
                    .frame(minHeight: 140)
            }
        }
        .navigationTitle(existing == nil ? "新增错题" : "编辑错题")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("取消") { dismiss() }
            }
            ToolbarItem(placement: .confirmationAction) {
                Button("保存") { save() }
                    .fontWeight(.semibold)
                    .disabled(questionText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }
    }

    private func buildQuestion() -> Question {
        var opts: [String: String] = [:]
        if !optA.trimmingCharacters(in: .whitespaces).isEmpty { opts["A"] = optA.trimmingCharacters(in: .whitespaces) }
        if !optB.trimmingCharacters(in: .whitespaces).isEmpty { opts["B"] = optB.trimmingCharacters(in: .whitespaces) }
        if !optC.trimmingCharacters(in: .whitespaces).isEmpty { opts["C"] = optC.trimmingCharacters(in: .whitespaces) }
        if !optD.trimmingCharacters(in: .whitespaces).isEmpty { opts["D"] = optD.trimmingCharacters(in: .whitespaces) }

        let tags = tagsText
            .components(separatedBy: CharacterSet(charactersIn: ",，、;； "))
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }

        if var q = existing {
            q.module = module
            q.question_type = questionType.isEmpty ? "未分类" : questionType
            q.material = material
            q.question_text = questionText.trimmingCharacters(in: .whitespacesAndNewlines)
            q.options = opts.isEmpty ? nil : opts
            q.correct_answer = correctAnswer
            q.user_answer = userAnswer.isEmpty ? nil : userAnswer
            q.explanation = explanation
            q.method = method
            q.speed_note = speedNote
            q.error_reason = errorReason
            q.error_chain = errorChain
            q.error_chain_note = errorChainNote
            q.fix = fix
            q.tags = tags
            return q
        } else {
            return Question(
                id: "",
                created: state.today,
                module: module,
                question_type: questionType.isEmpty ? "未分类" : questionType,
                material: material,
                tags: tags,
                question_text: questionText.trimmingCharacters(in: .whitespacesAndNewlines),
                options: opts.isEmpty ? nil : opts,
                user_answer: userAnswer.isEmpty ? nil : userAnswer,
                correct_answer: correctAnswer,
                explanation: explanation,
                method: method,
                error_reason: errorReason,
                error_chain: errorChain,
                error_chain_note: errorChainNote,
                fix: fix,
                speed_note: speedNote,
                next_review: DateHelper.addDays(state.today, by: 1)
            )
        }
    }

    private func save() {
        let q = buildQuestion()
        if existing != nil {
            state.updateQuestion(q)
            state.showToast("已保存修改")
        } else {
            state.addQuestion(q)
            state.showToast("已录入新错题")
        }
        Haptics.success()
        dismiss()
    }

    private func runAIExplain() async {
        let draft = buildQuestion()
        if draft.isTuTui {
            state.showToast("图推题按约定「只存不讲」")
            return
        }
        isCallingAI = true
        defer { isCallingAI = false }
        do {
            let enriched = try await AIVisionService.explainQuestion(draft, config: state.apiConfig)
            explanation = enriched.explanation
            method = enriched.method
            speedNote = enriched.speed_note
            if !enriched.error_chain.isEmpty { errorChain = enriched.error_chain }
            if !enriched.error_chain_note.isEmpty { errorChainNote = enriched.error_chain_note }
            if !enriched.error_reason.isEmpty && enriched.error_reason != "未说明" { errorReason = enriched.error_reason }
            if !enriched.fix.isEmpty { fix = enriched.fix }
            if !enriched.tags.isEmpty { tagsText = enriched.tags.joined(separator: ", ") }
            state.showToast("已生成七段式讲解")
        } catch {
            state.showToast(error.localizedDescription, isError: true)
        }
    }

    private func runAIChainJudge() async {
        let draft = buildQuestion()
        isCallingAI = true
        defer { isCallingAI = false }
        do {
            let res = try await AIVisionService.judgeErrorChain(draft, config: state.apiConfig)
            if let c = res.error_chain, CuotiConstants.chains.contains(c) { errorChain = c }
            if let note = res.error_chain_note, !note.isEmpty { errorChainNote = note }
            if let r = res.error_reason, CuotiConstants.reasons.contains(r) { errorReason = r }
            if let f = res.fix, !f.isEmpty { fix = f }
            state.showToast("已诊断错误环节：\(errorChain)")
        } catch {
            state.showToast(error.localizedDescription, isError: true)
        }
    }
}
