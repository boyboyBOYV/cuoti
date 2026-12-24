import SwiftUI

enum BankSortMode: String, CaseIterable, Identifiable {
    case dueFirst = "到期优先"
    case newest = "最新录入"
    case mostReviewed = "二刷最多"
    case byModule = "按模块"

    var id: String { rawValue }
}

struct BankListView: View {
    @Environment(AppState.self) private var state
    @State private var searchText = ""
    @State private var selectedModule = ""
    @State private var selectedReason = ""
    @State private var sortMode: BankSortMode = .dueFirst
    @State private var isEditing = false
    @State private var selectedIDs = Set<String>()
    @State private var showDeleteConfirm = false
    @State private var shareItem: ShareURLItem?

    private var filtered: [Question] {
        let qLower = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let list = state.questions.filter { q in
            if !selectedModule.isEmpty && q.module != selectedModule { return false }
            if !selectedReason.isEmpty && q.error_reason != selectedReason { return false }
            if !qLower.isEmpty {
                let hay = "\(q.question_text) \(q.material) \(q.module) \(q.question_type) \(q.error_reason) \(q.fix) \(q.tags.joined(separator: " "))".lowercased()
                if !hay.contains(qLower) { return false }
            }
            return true
        }
        return list.sorted { a, b in
            switch sortMode {
            case .dueFirst:
                let da = a.isDue(today: state.today) ? 0 : (a.isMastered ? 2 : 1)
                let db = b.isDue(today: state.today) ? 0 : (b.isMastered ? 2 : 1)
                if da != db { return da < db }
                if a.next_review != b.next_review { return a.next_review < b.next_review }
                return a.id > b.id
            case .newest:
                return a.id > b.id
            case .mostReviewed:
                return a.review_count != b.review_count ? a.review_count > b.review_count : a.id > b.id
            case .byModule:
                if a.module != b.module { return a.module < b.module }
                return a.id > b.id
            }
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            filterHeader

            if filtered.isEmpty {
                ContentUnavailableView(
                    state.questions.isEmpty ? "错题库还是空的" : "没有匹配的错题",
                    systemImage: state.questions.isEmpty ? "books.vertical" : "magnifyingglass",
                    description: Text(state.questions.isEmpty ? "点击右上角 + 录题开始积累。" : "试试清除搜索词或切换筛选模块。")
                )
            } else {
                List(selection: $selectedIDs) {
                    ForEach(filtered) { q in
                        NavigationLink {
                            QuestionDetailView(questionID: q.id)
                        } label: {
                            QuestionRowCard(question: q, today: state.today)
                        }
                        .tag(q.id)
                        .swipeActions(edge: .trailing, allowsFullSwipe: true) {
                            Button(role: .destructive) {
                                state.deleteQuestions(ids: [q.id])
                            } label: {
                                Label("删除", systemImage: "trash")
                            }
                        }
                        .swipeActions(edge: .leading, allowsFullSwipe: false) {
                            Button {
                                state.startSingleReview(q)
                            } label: {
                                Label("二刷", systemImage: "play.fill")
                            }
                            .tint(.accentColor)
                        }
                    }
                }
                .listStyle(.insetGrouped)
                .environment(\.editMode, .constant(isEditing ? .active : .inactive))
            }

            if isEditing && !selectedIDs.isEmpty {
                batchBar
            }
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("错题库（\(filtered.count)）")
        .searchable(text: $searchText, prompt: "搜题干、知识点、错因或固定动作")
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button(isEditing ? "完成" : "批量") {
                    withAnimation {
                        isEditing.toggle()
                        if !isEditing { selectedIDs.removeAll() }
                    }
                }
            }
            ToolbarItemGroup(placement: .primaryAction) {
                Menu {
                    Picker("排序", selection: $sortMode) {
                        ForEach(BankSortMode.allCases) { m in
                            Text(m.rawValue).tag(m)
                        }
                    }
                } label: {
                    Image(systemName: "arrow.up.arrow.down")
                }

                Button {
                    state.showCaptureSheet = true
                } label: {
                    Image(systemName: "plus")
                }
            }
        }
        .confirmationDialog("确定删除选中的 \(selectedIDs.count) 道错题吗？", isPresented: $showDeleteConfirm, titleVisibility: .visible) {
            Button("删除（同步至云端）", role: .destructive) {
                state.deleteQuestions(ids: selectedIDs)
                selectedIDs.removeAll()
                isEditing = false
            }
            Button("取消", role: .cancel) {}
        }
        .sheet(item: $shareItem) { item in
            ActivityShareSheet(items: [item.url])
        }
    }

    private var filterHeader: some View {
        VStack(spacing: 8) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    chip(label: "全部", active: selectedModule.isEmpty) { selectedModule = "" }
                    ForEach(CuotiConstants.modules, id: \.self) { m in
                        chip(label: m, active: selectedModule == m, tint: CuotiConstants.moduleColor(m)) {
                            selectedModule = (selectedModule == m) ? "" : m
                        }
                    }
                }
                .padding(.horizontal, 16)
            }

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(CuotiConstants.reasons, id: \.self) { r in
                        Button {
                            selectedReason = (selectedReason == r) ? "" : r
                            Haptics.selection()
                        } label: {
                            Text(r)
                                .font(.caption2.weight(.medium))
                                .padding(.horizontal, 9)
                                .padding(.vertical, 4)
                                .background(
                                    selectedReason == r
                                    ? CuotiConstants.reasonColor(r).opacity(0.2)
                                    : Color(.tertiarySystemFill),
                                    in: Capsule()
                                )
                                .foregroundStyle(selectedReason == r ? CuotiConstants.reasonColor(r) : .secondary)
                        }
                    }
                }
                .padding(.horizontal, 16)
            }
        }
        .padding(.vertical, 8)
        .background(Color(.systemGroupedBackground))
    }

    private func chip(label: String, active: Bool, tint: Color = .accentColor, action: @escaping () -> Void) -> some View {
        Button {
            action()
            Haptics.selection()
        } label: {
            Text(label)
                .font(.subheadline.weight(active ? .semibold : .regular))
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(active ? tint : Color(.secondarySystemGroupedBackground), in: Capsule())
                .foregroundStyle(active ? .white : .primary)
        }
    }

    private var batchBar: some View {
        HStack(spacing: 12) {
            Button {
                let list = state.questions.filter { selectedIDs.contains($0.id) }
                state.startBatchReview(list, title: "批量二刷（\(list.count)题）")
            } label: {
                Label("二刷", systemImage: "play.fill")
                    .font(.subheadline.weight(.semibold))
            }
            Spacer()
            Button {
                let list = state.questions.filter { selectedIDs.contains($0.id) }
                if let url = PDFExporter.generatePDF(
                    questions: list,
                    options: PDFExporter.Options(title: "精选错题打印卷"),
                    imageProvider: { state.store.loadImage(forKey: $0) }
                ) {
                    shareItem = ShareURLItem(url: url)
                }
            } label: {
                Label("导出 PDF", systemImage: "doc.richtext")
                    .font(.subheadline.weight(.medium))
            }
            Spacer()
            Button(role: .destructive) {
                showDeleteConfirm = true
            } label: {
                Label("删除 (\(selectedIDs.count))", systemImage: "trash")
                    .font(.subheadline.weight(.semibold))
            }
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 12)
        .background(.bar)
    }
}
