import SwiftUI
import UniformTypeIdentifiers

struct SettingsView: View {
    @Environment(AppState.self) private var state
    @State private var selectedPresetID = "deepseek"
    @State private var availableModels: [String] = []
    @State private var isFetchingModels = false
    @State private var showClearConfirm = false
    @State private var showFileImporter = false
    @State private var shareItem: ShareURLItem?

    private var reminderTimeBinding: Binding<Date> {
        Binding(
            get: {
                var comps = Calendar.current.dateComponents([.year, .month, .day], from: Date())
                comps.hour = state.reminderHour
                comps.minute = state.reminderMinute
                return Calendar.current.date(from: comps) ?? Date()
            },
            set: { newDate in
                let comps = Calendar.current.dateComponents([.hour, .minute], from: newDate)
                state.reminderHour = comps.hour ?? 20
                state.reminderMinute = comps.minute ?? 0
            }
        )
    }

    var body: some View {
        @Bindable var s = state
        Form {
            Section {
                HStack {
                    Text("空间码")
                    Spacer()
                    TextField("与网页版保持一致", text: $s.spaceCode)
                        .multilineTextAlignment(.trailing)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                }

                Button {
                    state.spaceCode = SupabaseService.generateSpaceCode()
                    Haptics.light()
                } label: {
                    Label("生成 16 位随机空间码", systemImage: "key.fill")
                }

                Toggle("自动双向同步", isOn: $s.autoSync)

                HStack {
                    Label("同步状态", systemImage: "icloud")
                    Spacer()
                    HStack(spacing: 6) {
                        Circle().fill(state.syncStatus.color).frame(width: 8, height: 8)
                        Text(state.syncStatus.label)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }

                if let last = state.lastSyncAt {
                    HStack {
                        Text("上次同步")
                        Spacer()
                        Text(last.formatted(date: .abbreviated, time: .shortened))
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }

                Button {
                    Task {
                        await state.connectAndSync()
                        if case .live = state.syncStatus {
                            state.showToast("已完成云端双向同步")
                        } else if case .error(let msg) = state.syncStatus {
                            state.showToast(msg, isError: true)
                        }
                    }
                } label: {
                    HStack {
                        Label("立即双向同步", systemImage: "arrow.triangle.2.circlepath")
                        Spacer()
                        if state.isSyncing { ProgressView() }
                    }
                }
                .disabled(state.spaceCode.trimmingCharacters(in: .whitespaces).isEmpty || state.isSyncing)

                if !state.spaceCode.isEmpty {
                    Button(role: .destructive) {
                        state.disconnectCloud()
                    } label: {
                        Label("断开实时连接", systemImage: "icloud.slash")
                    }
                }
            } header: {
                Text("云端同步（Supabase · 与网页版互通）")
            } footer: {
                Text("填入与网页版相同的空间码即可实时互通 cuoti_questions 与原图。")
            }

            Section {
                Picker("复习算法", selection: $s.reviewEngine) {
                    ForEach(ReviewEngineMode.allCases) { m in
                        Text(m.title).tag(m)
                    }
                }
                Text(state.reviewEngine.subtitle)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            } header: {
                Text("间隔复习引擎")
            }

            Section {
                Picker("默认草稿纸底色", selection: $s.paperTheme) {
                    ForEach(PaperTheme.allCases) { theme in
                        Text(theme.title).tag(theme)
                    }
                }
                .pickerStyle(.segmented)
            } header: {
                Text("手写草稿纸（阅后即焚）")
            } footer: {
                Text("二刷切换下一题或关闭时自动彻底清空，不占用存储空间也不同步到云端。")
            }

            Section {
                Picker("服务商预设", selection: $selectedPresetID) {
                    ForEach(CuotiConstants.apiPresets) { p in
                        Text(p.name).tag(p.id)
                    }
                }
                .onChange(of: selectedPresetID) { _, newID in
                    if let p = CuotiConstants.apiPresets.first(where: { $0.id == newID }), !p.baseURL.isEmpty {
                        state.apiBaseURL = p.baseURL
                        state.apiModel = p.defaultModel
                    }
                }

                TextField("Base URL", text: $s.apiBaseURL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.URL)

                TextField("模型名称", text: $s.apiModel)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()

                SecureField("API Key（存系统 Keychain）", text: $s.apiKey)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()

                Button {
                    Task { await loadModels() }
                } label: {
                    HStack {
                        Label("拉取可用模型列表", systemImage: "list.bullet.rectangle")
                        Spacer()
                        if isFetchingModels { ProgressView() }
                    }
                }
                .disabled(isFetchingModels)

                if !availableModels.isEmpty {
                    Menu("选择已拉取模型（\(availableModels.count)）") {
                        ForEach(availableModels, id: \.self) { m in
                            Button(m) { state.apiModel = m }
                        }
                    }
                }
            } header: {
                Text("AI 视觉识题配置")
            } footer: {
                Text("未填 Key 时，拍照仍可用 Apple Vision 离线识字兜底；API Key 使用 iOS 系统钥匙串加密保存。")
            }

            Section {
                Toggle("开启每日复习提醒", isOn: Binding(
                    get: { state.reminderEnabled },
                    set: { enable in
                        if enable {
                            Task {
                                let granted = await NotificationService.requestAuthorization()
                                state.reminderEnabled = granted
                                if !granted {
                                    state.showToast("请在系统设置中开启通知权限", isError: true)
                                }
                            }
                        } else {
                            state.reminderEnabled = false
                        }
                    }
                ))
                if state.reminderEnabled {
                    DatePicker("提醒时间", selection: reminderTimeBinding, displayedComponents: .hourAndMinute)
                }
            } header: {
                Text("每日提醒")
            }

            Section("数据与存储") {
                Button {
                    if let url = state.store.exportBackupJSON(questions: state.questions, lastSeq: state.lastSeq) {
                        shareItem = ShareURLItem(url: url)
                    }
                } label: {
                    Label("导出全部错题 JSON 备份", systemImage: "square.and.arrow.up")
                }

                Button {
                    if let url = PDFExporter.generatePDF(
                        questions: state.questions,
                        options: PDFExporter.Options(title: "错题本全量汇总"),
                        imageProvider: { state.store.loadImage(forKey: $0) }
                    ) {
                        shareItem = ShareURLItem(url: url)
                    }
                } label: {
                    Label("导出全部错题 PDF", systemImage: "doc.richtext")
                }
                .disabled(state.questions.isEmpty)

                Button {
                    showFileImporter = true
                } label: {
                    Label("导入 JSON 备份", systemImage: "square.and.arrow.down")
                }

                Button {
                    state.cleanupOrphanImages()
                } label: {
                    Label("清理孤儿图片缓存", systemImage: "trash.slash")
                }

                Button(role: .destructive) {
                    showClearConfirm = true
                } label: {
                    Label("仅清空本机数据（不影响云端）", systemImage: "exclamationmark.triangle")
                }
            }

            Section("关于") {
                HStack {
                    Text("版本")
                    Spacer()
                    Text("v2.0.0（SwiftUI 原生精品版）")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                HStack {
                    Text("与网页版关系")
                    Spacer()
                    Text("实时双向互通")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
        }
        .navigationTitle("设置")
        .sheet(item: $shareItem) { item in
            ActivityShareSheet(items: [item.url])
        }
        .fileImporter(isPresented: $showFileImporter, allowedContentTypes: [.json, .plainText]) { result in
            if case .success(let url) = result {
                let accessed = url.startAccessingSecurityScopedResource()
                defer { if accessed { url.stopAccessingSecurityScopedResource() } }
                if let text = try? String(contentsOf: url, encoding: .utf8),
                   let parsed = try? LooseImporter.parseQuestions(from: text, today: state.today) {
                    let r = state.importQuestions(parsed, skipDuplicates: true)
                    state.showToast("已导入 \(r.added) 题" + (r.skipped > 0 ? "（跳过重复 \(r.skipped)）" : ""))
                } else {
                    state.showToast("JSON 解析失败，请检查文件格式", isError: true)
                }
            }
        }
        .confirmationDialog("确定清空本机全部错题吗？", isPresented: $showClearConfirm, titleVisibility: .visible) {
            Button("仅清空本机（不影响云端）", role: .destructive) {
                state.clearLocalOnly()
            }
            Button("取消", role: .cancel) {}
        }
    }

    private func loadModels() async {
        isFetchingModels = true
        defer { isFetchingModels = false }
        do {
            let list = try await AIVisionService.fetchModels(config: state.apiConfig)
            availableModels = list
            state.showToast("已拉取 \(list.count) 个模型")
        } catch {
            state.showToast(error.localizedDescription, isError: true)
        }
    }
}
