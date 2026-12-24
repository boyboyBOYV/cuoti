import SwiftUI
import UIKit
import PhotosUI
import UniformTypeIdentifiers

enum CaptureMode: String, CaseIterable, Identifiable {
    case scan = "拍图识题"
    case json = "JSON 导入"
    case manual = "手动录入"
    var id: String { rawValue }
}

struct CaptureFlowView: View {
    @Environment(AppState.self) private var state
    @Environment(\.dismiss) private var dismiss

    @State private var mode: CaptureMode = .scan
    @State private var showScanner = false
    @State private var showScannerUnsupportedAlert = false
    @State private var photoItems: [PhotosPickerItem] = []

    // Multi-image queue & cropping
    @State private var pendingRawImages: [UIImage] = []
    @State private var cropIndex: Int = 0
    @State private var croppedImages: [UIImage] = []
    @State private var isCropping = false

    // Recognition state
    @State private var isProcessing = false
    @State private var statusMessage = ""
    @State private var parsedBatch: [Question] = []

    // JSON import
    @State private var jsonInput = ""
    @State private var showFileImporter = false

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                Picker("录入方式", selection: $mode) {
                    ForEach(CaptureMode.allCases) { m in
                        Text(m.rawValue).tag(m)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, 16)
                .padding(.vertical, 10)

                switch mode {
                case .scan:
                    scanSection
                case .json:
                    jsonSection
                case .manual:
                    QuestionEditorView(question: nil)
                }
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("录入错题")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("关闭") { dismiss() }
                }
            }
            .fullScreenCover(isPresented: $showScanner) {
                DocumentScannerView(
                    onScanComplete: { images in
                        showScanner = false
                        enqueueImages(images)
                    },
                    onCancel: { showScanner = false }
                )
                .ignoresSafeArea()
            }
            .fullScreenCover(isPresented: $isCropping) {
                if cropIndex < pendingRawImages.count {
                    ImageCropView(
                        image: pendingRawImages[cropIndex],
                        title: "框选题目（\(cropIndex + 1)/\(pendingRawImages.count)）",
                        onDone: { cropped in
                            croppedImages.append(cropped)
                            advanceCrop()
                        },
                        onSkip: {
                            croppedImages.append(pendingRawImages[cropIndex])
                            advanceCrop()
                        }
                    )
                }
            }
            .onChange(of: photoItems) { _, items in
                guard !items.isEmpty else { return }
                Task {
                    var loaded: [UIImage] = []
                    for item in items {
                        if let data = try? await item.loadTransferable(type: Data.self),
                           let img = UIImage(data: data) {
                            loaded.append(img)
                        }
                    }
                    photoItems = []
                    if !loaded.isEmpty {
                        enqueueImages(loaded)
                    }
                }
            }
            .fileImporter(isPresented: $showFileImporter, allowedContentTypes: [.json, .plainText]) { result in
                if case .success(let url) = result {
                    let accessed = url.startAccessingSecurityScopedResource()
                    defer { if accessed { url.stopAccessingSecurityScopedResource() } }
                    if let text = try? String(contentsOf: url, encoding: .utf8) {
                        jsonInput = text
                        parseJSONText()
                    }
                }
            }
            .alert("当前设备不支持文档扫描", isPresented: $showScannerUnsupportedAlert) {
                Button("好", role: .cancel) {}
            } message: {
                Text("请使用「从相册选择」导入试卷截图或照片。")
            }
        }
    }

    private var scanSection: some View {
        ScrollView {
            VStack(spacing: 14) {
                // Entry buttons
                VStack(spacing: 10) {
                    Button {
                        if DocumentScannerView.isSupported {
                            showScanner = true
                        } else {
                            showScannerUnsupportedAlert = true
                        }
                    } label: {
                        HStack {
                            Image(systemName: "doc.viewfinder.fill").font(.title3)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("扫描纸质试卷（自动拉平）").font(.headline)
                                Text("系统文档相机自动裁边、透视矫正、去阴影").font(.caption).opacity(0.85)
                            }
                            Spacer()
                            Image(systemName: "chevron.right")
                        }
                        .padding(16)
                        .background(Color.accentColor, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .foregroundStyle(.white)
                    }

                    PhotosPicker(selection: $photoItems, maxSelectionCount: 6, matching: .images) {
                        HStack {
                            Image(systemName: "photo.on.rectangle.angled").font(.title3).foregroundStyle(Color.accentColor)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("从相册选择（最多 6 张）").font(.headline).foregroundStyle(.primary)
                                Text("支持跨页长题、资料分析一篇五题连选").font(.caption).foregroundStyle(.secondary)
                            }
                            Spacer()
                            Image(systemName: "chevron.right").foregroundStyle(.secondary)
                        }
                        .padding(16)
                        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }
                }

                // Ready cropped images
                if !croppedImages.isEmpty {
                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Text("已裁切 \(croppedImages.count) 张图片")
                                .font(.subheadline.weight(.semibold))
                            Spacer()
                            Button("清空") {
                                croppedImages.removeAll()
                                parsedBatch.removeAll()
                                statusMessage = ""
                            }
                            .font(.caption)
                            .foregroundStyle(.red)
                        }

                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 10) {
                                ForEach(Array(croppedImages.enumerated()), id: \.offset) { _, img in
                                    Image(uiImage: img)
                                        .resizable()
                                        .scaledToFill()
                                        .frame(width: 110, height: 140)
                                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                }
                            }
                        }

                        HStack(spacing: 10) {
                            Button {
                                Task { await runAIVision() }
                            } label: {
                                HStack {
                                    if isProcessing { ProgressView().tint(.white) }
                                    else { Image(systemName: "sparkles") }
                                    Text("AI 智能拆题")
                                }
                                .font(.subheadline.weight(.semibold))
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 12)
                                .background(Color.accentColor, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                                .foregroundStyle(.white)
                            }
                            .disabled(isProcessing)

                            Button {
                                Task { await runOfflineOCR() }
                            } label: {
                                Label("离线识字", systemImage: "text.viewfinder")
                                    .font(.subheadline.weight(.medium))
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 12)
                                    .background(Color.accentColor.opacity(0.14), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                            }
                            .disabled(isProcessing)
                        }
                    }
                    .padding(14)
                    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }

                if !statusMessage.isEmpty {
                    Text(statusMessage)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 4)
                }

                if !parsedBatch.isEmpty {
                    parsedPreviewList
                }
            }
            .padding(16)
        }
    }

    private var jsonSection: some View {
        ScrollView {
            VStack(spacing: 12) {
                HStack {
                    Button {
                        showFileImporter = true
                    } label: {
                        Label("选择 JSON 文件", systemImage: "folder")
                            .font(.subheadline.weight(.medium))
                            .padding(.horizontal, 14)
                            .padding(.vertical, 9)
                            .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                    }
                    Spacer()
                    Button("解析预览") {
                        parseJSONText()
                    }
                    .font(.subheadline.weight(.semibold))
                    .padding(.horizontal, 16)
                    .padding(.vertical, 9)
                    .background(Color.accentColor, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                    .foregroundStyle(.white)
                    .disabled(jsonInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }

                TextEditor(text: $jsonInput)
                    .font(.system(.caption, design: .monospaced))
                    .frame(minHeight: 160)
                    .padding(8)
                    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14, style: .continuous))

                Text("兼容：网页版错题本 JSON、quiz-practice 导出的错题 JSON、以及豆包等 AI 生成的中文键 JSON。")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)

                if !statusMessage.isEmpty {
                    Text(statusMessage)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }

                if !parsedBatch.isEmpty {
                    parsedPreviewList
                }
            }
            .padding(16)
        }
    }

    private var parsedPreviewList: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("解析结果（\(parsedBatch.count) 题）")
                    .font(.subheadline.weight(.semibold))
                Spacer()
                Button("全部入库") {
                    saveBatch()
                }
                .font(.subheadline.weight(.bold))
                .padding(.horizontal, 14)
                .padding(.vertical, 7)
                .background(Color.green, in: Capsule())
                .foregroundStyle(.white)
            }

            ForEach(Array(parsedBatch.enumerated()), id: \.offset) { idx, q in
                VStack(alignment: .leading, spacing: 5) {
                    HStack {
                        Text("\(idx + 1).").font(.caption.bold())
                        ModuleBadge(module: q.module)
                        if !q.correct_answer.isEmpty {
                            StatusPill(text: "答案 \(q.correct_answer)", color: .green)
                        }
                        Spacer()
                    }
                    Text(q.shortStem)
                        .font(.caption)
                        .lineLimit(3)
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
        }
    }

    private func enqueueImages(_ images: [UIImage]) {
        pendingRawImages = images
        cropIndex = 0
        croppedImages = []
        parsedBatch = []
        statusMessage = ""
        isCropping = true
    }

    private func advanceCrop() {
        if cropIndex + 1 < pendingRawImages.count {
            cropIndex += 1
        } else {
            isCropping = false
            pendingRawImages = []
        }
    }

    private func runAIVision() async {
        isProcessing = true
        statusMessage = "正在上传图片给 AI 拆题解析…"
        defer { isProcessing = false }
        do {
            let results = try await AIVisionService.analyzeImages(croppedImages, config: state.apiConfig)
            parsedBatch = results
            statusMessage = results.isEmpty ? "AI 未识别到题目，可试试「离线识字」兜底。" : "已识别 \(results.count) 题，确认无误后点击「全部入库」。"
            if !results.isEmpty { Haptics.success() }
        } catch {
            statusMessage = "AI 识题失败：\(error.localizedDescription)"
            state.showToast(error.localizedDescription, isError: true)
        }
    }

    private func runOfflineOCR() async {
        isProcessing = true
        statusMessage = "正在使用 Apple Vision 离线识别文字…"
        defer { isProcessing = false }
        do {
            let ocr = try await OfflineOCRService.recognizeText(in: croppedImages)
            let q = Question(
                id: "",
                created: state.today,
                module: "未分类",
                question_text: ocr.stem.isEmpty ? ocr.rawText : ocr.stem,
                options: ocr.options.isEmpty ? nil : ocr.options,
                correct_answer: "",
                next_review: DateHelper.addDays(state.today, by: 1)
            )
            parsedBatch = [q]
            statusMessage = "离线识字完成！入库后可在详情页编辑答案或用 AI 生成解析。"
            Haptics.success()
        } catch {
            statusMessage = "离线识字失败：\(error.localizedDescription)"
        }
    }

    private func parseJSONText() {
        do {
            let items = try LooseImporter.parseQuestions(from: jsonInput, today: state.today)
            parsedBatch = items
            statusMessage = items.isEmpty ? "未找到有效题目。" : "成功解析 \(items.count) 题，确认后点击「全部入库」。"
        } catch {
            statusMessage = error.localizedDescription
            parsedBatch = []
        }
    }

    private func saveBatch() {
        if !croppedImages.isEmpty {
            let baseKey = "img-\(DateHelper.compactDate(state.today))-\(UUID().uuidString.prefix(8))"
            var pageKeys: [String] = []
            var imageDatas: [String: Data] = [:]
            for (idx, img) in croppedImages.enumerated() {
                if let jpeg = LocalStore.compressToJPEG(img, maxSide: 1400, quality: 0.78) {
                    let key = "\(baseKey)-\(idx + 1)"
                    pageKeys.append(key)
                    imageDatas[key] = jpeg
                }
            }
            for (key, data) in imageDatas {
                state.store.saveImageData(data, forKey: key)
            }
            for var q in parsedBatch {
                q.page_keys = pageKeys
                q.page_key = pageKeys.first
                state.addQuestion(q)
            }
            state.showToast("已入库 \(parsedBatch.count) 题（附原图）")
        } else {
            let res = state.importQuestions(parsedBatch, skipDuplicates: true)
            state.showToast("已导入 \(res.added) 题" + (res.skipped > 0 ? "（跳过重复 \(res.skipped) 题）" : ""))
        }
        Haptics.success()
        dismiss()
    }
}
