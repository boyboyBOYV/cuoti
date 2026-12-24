import Foundation
import SwiftUI
import Observation
import UIKit

enum AppTab: String, CaseIterable, Identifiable {
    case today
    case bank
    case stats
    case settings

    var id: String { rawValue }

    var title: String {
        switch self {
        case .today: return "今日"
        case .bank: return "错题库"
        case .stats: return "统计"
        case .settings: return "设置"
        }
    }

    var systemImage: String {
        switch self {
        case .today: return "sun.max.fill"
        case .bank: return "books.vertical.fill"
        case .stats: return "chart.bar.xaxis"
        case .settings: return "gearshape.fill"
        }
    }
}

enum SyncStatus: Equatable {
    case off
    case connecting
    case live
    case error(String)

    var label: String {
        switch self {
        case .off: return "未开启"
        case .connecting: return "连接中…"
        case .live: return "已实时连接"
        case .error(let msg): return "异常：\(msg)"
        }
    }

    var color: Color {
        switch self {
        case .off: return .secondary
        case .connecting: return .orange
        case .live: return .green
        case .error: return .red
        }
    }
}

struct ReviewSessionItem: Identifiable {
    let id = UUID()
    let title: String
    let queue: [Question]
}

@MainActor
@Observable
final class AppState {
    // Data
    var questions: [Question] = []
    var lastSeq: Int = 0
    var today: String = DateHelper.todayString()

    // Navigation
    var selectedTab: AppTab = .today
    var activeReview: ReviewSessionItem?
    var showCaptureSheet: Bool = false
    var showNewQuestionSheet: Bool = false

    // Preferences
    var reviewEngine: ReviewEngineMode = .fsrs {
        didSet { UserDefaults.standard.set(reviewEngine.rawValue, forKey: "cuoti.engine") }
    }
    var paperTheme: PaperTheme = .white {
        didSet { UserDefaults.standard.set(paperTheme.rawValue, forKey: "cuoti.paper") }
    }
    var spaceCode: String = "" {
        didSet { UserDefaults.standard.set(spaceCode, forKey: "cuoti.space") }
    }
    var autoSync: Bool = true {
        didSet { UserDefaults.standard.set(autoSync, forKey: "cuoti.autosync") }
    }
    var apiBaseURL: String = CuotiConstants.defaultAPIBase {
        didSet { UserDefaults.standard.set(apiBaseURL, forKey: "cuoti.api.base") }
    }
    var apiModel: String = CuotiConstants.defaultAPIModel {
        didSet { UserDefaults.standard.set(apiModel, forKey: "cuoti.api.model") }
    }
    var apiKey: String = "" {
        didSet { KeychainHelper.save(apiKey) }
    }
    var reminderEnabled: Bool = false {
        didSet {
            UserDefaults.standard.set(reminderEnabled, forKey: "cuoti.reminder.enabled")
            updateReminderSchedule()
        }
    }
    var reminderHour: Int = 20 {
        didSet {
            UserDefaults.standard.set(reminderHour, forKey: "cuoti.reminder.hour")
            updateReminderSchedule()
        }
    }
    var reminderMinute: Int = 0 {
        didSet {
            UserDefaults.standard.set(reminderMinute, forKey: "cuoti.reminder.minute")
            updateReminderSchedule()
        }
    }

    // Sync runtime
    var syncStatus: SyncStatus = .off
    var lastSyncAt: Date?
    var lastSyncError: String = ""
    var isSyncing: Bool = false

    // Toast feedback
    var toastMessage: String?
    var toastIsError: Bool = false
    private var toastTask: Task<Void, Never>?
    private var pushTask: Task<Void, Never>?
    private var syncedSignatures: [String: Data] = [:]

    let store = LocalStore.shared
    let supabase = SupabaseService.shared

    var apiConfig: APIConfig {
        APIConfig(baseURL: apiBaseURL, model: apiModel, apiKey: apiKey)
    }

    init() {
        loadPreferences()
        loadFromDisk()
        snapshotSignatures()
        store.updateWidgetSnapshot(questions: questions, today: today)
        if !spaceCode.isEmpty {
            Task { await connectAndSync() }
        }
    }

    private func loadPreferences() {
        let ud = UserDefaults.standard
        if let rawEngine = ud.string(forKey: "cuoti.engine"), let e = ReviewEngineMode(rawValue: rawEngine) {
            reviewEngine = e
        }
        if let rawPaper = ud.string(forKey: "cuoti.paper"), let p = PaperTheme(rawValue: rawPaper) {
            paperTheme = p
        }
        spaceCode = ud.string(forKey: "cuoti.space") ?? ""
        if ud.object(forKey: "cuoti.autosync") != nil {
            autoSync = ud.bool(forKey: "cuoti.autosync")
        }
        apiBaseURL = ud.string(forKey: "cuoti.api.base") ?? CuotiConstants.defaultAPIBase
        var savedModel = ud.string(forKey: "cuoti.api.model") ?? CuotiConstants.defaultAPIModel
        if apiBaseURL.localizedCaseInsensitiveContains("deepseek.com") &&
            (savedModel == "deepseek-chat" || savedModel == "deepseek-reasoner") {
            savedModel = "deepseek-flash"
        }
        apiModel = savedModel
        apiKey = KeychainHelper.load()
        reminderEnabled = ud.bool(forKey: "cuoti.reminder.enabled")
        if ud.object(forKey: "cuoti.reminder.hour") != nil {
            reminderHour = ud.integer(forKey: "cuoti.reminder.hour")
        }
        reminderMinute = ud.integer(forKey: "cuoti.reminder.minute")
    }

    func loadFromDisk() {
        let idx = store.loadIndex()
        questions = idx.questions
        lastSeq = max(idx.meta.last_seq, questions.maxSeq)
    }

    func persist() {
        let idx = QuestionIndex(meta: IndexMeta(version: 1, last_seq: max(lastSeq, questions.maxSeq)), questions: questions)
        store.saveIndex(idx)
        store.updateWidgetSnapshot(questions: questions, today: today)
        updateReminderSchedule()
    }

    func refreshTodayIfNeeded() {
        let nowDay = DateHelper.todayString()
        if nowDay != today {
            today = nowDay
            store.updateWidgetSnapshot(questions: questions, today: today)
        }
    }

    // MARK: - Computed Metrics

    var dueQuestions: [Question] {
        questions
            .filter { $0.isDue(today: today) }
            .sorted { a, b in
                if a.next_review != b.next_review { return a.next_review < b.next_review }
                return a.id < b.id
            }
    }

    var masteredCount: Int {
        questions.filter(\.isMastered).count
    }

    var masteredRatio: Double {
        guard !questions.isEmpty else { return 0 }
        return Double(masteredCount) / Double(questions.count)
    }

    var streakDays: Int {
        LocalStore.computeStreakDays(questions: questions, today: today)
    }

    var totalReviewCount: Int {
        questions.reduce(0) { $0 + $1.review_count }
    }

    // MARK: - Toast

    func showToast(_ message: String, isError: Bool = false) {
        toastTask?.cancel()
        toastMessage = message
        toastIsError = isError
        toastTask = Task {
            try? await Task.sleep(nanoseconds: 2_600_000_000)
            if !Task.isCancelled {
                withAnimation(.easeOut(duration: 0.25)) {
                    toastMessage = nil
                }
            }
        }
    }

    // MARK: - CRUD

    @discardableResult
    func addQuestion(_ raw: Question, imageDatas: [String: Data] = [:]) -> Question {
        var q = raw
        if q.id.isEmpty || q.id.hasPrefix("tmp-") || questions.contains(where: { $0.id == q.id }) {
            q.id = LocalStore.generateNextId(existing: questions, lastSeq: &lastSeq, today: today)
        } else {
            lastSeq = max(lastSeq, [q].maxSeq)
        }
        if q.created.isEmpty { q.created = today }
        if q.next_review.isEmpty { q.next_review = DateHelper.addDays(today, by: 1) }
        q.u = Int64(Date().timeIntervalSince1970 * 1000)

        for (key, data) in imageDatas {
            store.saveImageData(data, forKey: key)
        }

        questions.append(q)
        persist()
        scheduleAutoSync()
        return q
    }

    func updateQuestion(_ updated: Question) {
        guard let idx = questions.firstIndex(where: { $0.id == updated.id }) else { return }
        var q = updated
        q.u = Int64(Date().timeIntervalSince1970 * 1000)
        questions[idx] = q
        persist()
        scheduleAutoSync()
    }

    func deleteQuestions(ids: Set<String>) {
        let removed = questions.filter { ids.contains($0.id) }
        guard !removed.isEmpty else { return }
        questions.removeAll { ids.contains($0.id) }
        persist()

        let gcCount = store.gcOrphanImages(validQuestions: questions)
        let activePaths = Set(questions.flatMap { ($0.imgs ?? [:]).values })
        let orphanRemotePaths = removed
            .flatMap { ($0.imgs ?? [:]).values }
            .filter { !activePaths.contains($0) }

        if !spaceCode.isEmpty {
            let space = spaceCode
            Task {
                for id in ids {
                    try? await supabase.deleteQuestion(id: id, space: space)
                }
                if !orphanRemotePaths.isEmpty {
                    await supabase.deleteRemoteImages(paths: orphanRemotePaths)
                }
            }
        }
        for id in ids { syncedSignatures.removeValue(forKey: id) }
        showToast(gcCount > 0 ? "已删除 \(removed.count) 题并清理 \(gcCount) 张缓存图" : "已删除 \(removed.count) 题")
    }

    func applyReviewResult(questionID: String, fsrsRating: FSRSRating? = nil, classicCorrect: Bool? = nil) {
        guard let idx = questions.firstIndex(where: { $0.id == questionID }) else { return }
        var q = questions[idx]
        if let rating = fsrsRating {
            FSRSEngine.applyFSRS(to: &q, rating: rating, today: today)
        } else if let correct = classicCorrect {
            FSRSEngine.applyClassic(to: &q, correct: correct, today: today)
        }
        questions[idx] = q
        persist()
        scheduleAutoSync()
    }

    @discardableResult
    func importQuestions(_ incoming: [Question], skipDuplicates: Bool = true) -> (added: Int, skipped: Int) {
        var existingStems = Set(questions.map { $0.question_text.trimmingCharacters(in: .whitespacesAndNewlines) })
        var added = 0
        var skipped = 0
        for var q in incoming {
            let stem = q.question_text.trimmingCharacters(in: .whitespacesAndNewlines)
            if skipDuplicates && !stem.isEmpty && existingStems.contains(stem) {
                skipped += 1
                continue
            }
            q.id = LocalStore.generateNextId(existing: questions, lastSeq: &lastSeq, today: today)
            q.created = q.created.isEmpty ? today : q.created
            q.u = Int64(Date().timeIntervalSince1970 * 1000)
            questions.append(q)
            if !stem.isEmpty { existingStems.insert(stem) }
            added += 1
        }
        if added > 0 {
            persist()
            scheduleAutoSync()
        }
        return (added, skipped)
    }

    func clearLocalOnly() {
        questions.removeAll()
        lastSeq = 0
        syncedSignatures.removeAll()
        store.clearAllLocalData()
        store.updateWidgetSnapshot(questions: [], today: today)
        showToast("已清空本机错题（云端数据未受影响）")
    }

    @discardableResult
    func cleanupOrphanImages() -> Int {
        let count = store.gcOrphanImages(validQuestions: questions)
        showToast(count > 0 ? "已清理 \(count) 张孤儿图片" : "没有需要清理的多余图片")
        return count
    }

    // MARK: - Review Launching

    func startTodayReview() {
        refreshTodayIfNeeded()
        let due = dueQuestions
        guard !due.isEmpty else {
            showToast("今日没有到期错题啦")
            return
        }
        activeReview = ReviewSessionItem(title: "今日到期二刷", queue: due)
    }

    func startSingleReview(_ q: Question) {
        activeReview = ReviewSessionItem(title: q.module, queue: [q])
    }

    func startBatchReview(_ list: [Question], title: String = "精选二刷") {
        guard !list.isEmpty else { return }
        activeReview = ReviewSessionItem(title: title, queue: list)
    }

    // MARK: - Deep Link

    func handleDeepLink(_ url: URL) {
        guard url.scheme?.lowercased() == "cuoti" else { return }
        let host = (url.host ?? "").lowercased()
        switch host {
        case "review":
            selectedTab = .today
            if !dueQuestions.isEmpty { startTodayReview() }
        case "add":
            showCaptureSheet = true
        case "bank":
            selectedTab = .bank
        case "stats":
            selectedTab = .stats
        default:
            selectedTab = .today
        }
    }

    // MARK: - Reminders

    func updateReminderSchedule() {
        if reminderEnabled {
            NotificationService.scheduleDailyReminder(hour: reminderHour, minute: reminderMinute, dueCount: dueQuestions.count)
        } else {
            NotificationService.cancelDailyReminder()
        }
    }

    // MARK: - Supabase Sync

    private func snapshotSignatures() {
        let enc = JSONEncoder()
        enc.outputFormatting = [.sortedKeys]
        var map: [String: Data] = [:]
        for q in questions {
            if let d = try? enc.encode(q) { map[q.id] = d }
        }
        syncedSignatures = map
    }

    func scheduleAutoSync() {
        guard !spaceCode.isEmpty, autoSync else { return }
        pushTask?.cancel()
        pushTask = Task {
            try? await Task.sleep(nanoseconds: 900_000_000)
            guard !Task.isCancelled else { return }
            await pushLocalChanges()
        }
    }

    func connectAndSync() async {
        let trimmed = spaceCode.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            supabase.stopRealtime()
            syncStatus = .off
            return
        }
        guard !isSyncing else { return }
        isSyncing = true
        syncStatus = .connecting
        lastSyncError = ""
        defer { isSyncing = false }

        do {
            try await pullFromCloud(space: trimmed)
            await pushLocalChanges(space: trimmed)
            syncStatus = .live
            lastSyncAt = Date()
            supabase.startRealtime(space: trimmed) { [weak self] in
                Task { @MainActor in
                    try? await self?.pullFromCloud(space: trimmed)
                }
            }
        } catch {
            lastSyncError = error.localizedDescription
            syncStatus = .error(error.localizedDescription)
        }
    }

    func disconnectCloud() {
        supabase.stopRealtime()
        syncStatus = .off
        lastSyncError = ""
    }

    private func pullFromCloud(space: String) async throws {
        let rows = try await supabase.pullAll(space: space)
        var byId = Dictionary(uniqueKeysWithValues: questions.map { ($0.id, $0) })
        var changed = false

        for row in rows {
            let remote = row.payload
            let qid = remote.id.isEmpty ? row.qid : remote.id
            guard !qid.isEmpty else { continue }
            let ru = max(row.updated_at, remote.u ?? 0)

            if remote.deleted == true {
                if byId.removeValue(forKey: qid) != nil {
                    questions.removeAll { $0.id == qid }
                    changed = true
                }
                continue
            }

            if let local = byId[qid] {
                let lu = local.u ?? 0
                if ru > lu {
                    var merged = remote
                    merged.id = qid
                    merged.u = ru
                    if let idx = questions.firstIndex(where: { $0.id == qid }) {
                        questions[idx] = merged
                        byId[qid] = merged
                        await supabase.downloadMissingImages(for: merged, store: store)
                        changed = true
                    }
                }
            } else {
                var added = remote
                added.id = qid
                added.u = ru
                questions.append(added)
                byId[qid] = added
                await supabase.downloadMissingImages(for: added, store: store)
                changed = true
            }
        }

        if changed {
            lastSeq = max(lastSeq, questions.maxSeq)
            store.gcOrphanImages(validQuestions: questions)
            persist()
            snapshotSignatures()
        }
    }

    private func pushLocalChanges(space overrideSpace: String? = nil) async {
        let space = (overrideSpace ?? spaceCode).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !space.isEmpty else { return }

        let enc = JSONEncoder()
        enc.outputFormatting = [.sortedKeys]
        var changedIndices: [Int] = []
        for i in questions.indices {
            let q = questions[i]
            let data = try? enc.encode(q)
            if syncedSignatures[q.id] != data {
                changedIndices.append(i)
            }
        }
        guard !changedIndices.isEmpty else { return }

        var anySaved = false
        for i in changedIndices {
            guard i < questions.count else { continue }
            var copy = questions[i]
            do {
                try await supabase.upsertQuestion(&copy, space: space, store: store)
                questions[i] = copy
                if let d = try? enc.encode(copy) { syncedSignatures[copy.id] = d }
                anySaved = true
            } catch {
                lastSyncError = error.localizedDescription
                syncStatus = .error(error.localizedDescription)
            }
        }
        if anySaved {
            persist()
            lastSyncAt = Date()
            if case .error = syncStatus { } else { syncStatus = .live }
        }
    }
}
