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

    private static let spaceKeychainAccount = "supabase_space_code"

    // Preferences
    var reviewEngine: ReviewEngineMode = .fsrs {
        didSet { if !isLoadingPrefs { UserDefaults.standard.set(reviewEngine.rawValue, forKey: "cuoti.engine") } }
    }
    var paperTheme: PaperTheme = .white {
        didSet { if !isLoadingPrefs { UserDefaults.standard.set(paperTheme.rawValue, forKey: "cuoti.paper") } }
    }
    var spaceCode: String = "" {
        didSet {
            guard !isLoadingPrefs else { return }
            let trimmed = spaceCode.trimmingCharacters(in: .whitespacesAndNewlines)
            KeychainHelper.save(trimmed, account: Self.spaceKeychainAccount)
            UserDefaults.standard.removeObject(forKey: "cuoti.space")
            if trimmed != oldValue.trimmingCharacters(in: .whitespacesAndNewlines) {
                lastPullTs = 0
                UserDefaults.standard.set(Int64(0), forKey: "cuoti.cloud.lastPullTs")
            }
        }
    }
    var cloudEnabled: Bool = true {
        didSet { if !isLoadingPrefs { UserDefaults.standard.set(cloudEnabled, forKey: "cuoti.cloud.enabled") } }
    }
    var autoSync: Bool = true {
        didSet { if !isLoadingPrefs { UserDefaults.standard.set(autoSync, forKey: "cuoti.autosync") } }
    }
    var apiBaseURL: String = CuotiConstants.defaultAPIBase {
        didSet { if !isLoadingPrefs { UserDefaults.standard.set(apiBaseURL, forKey: "cuoti.api.base") } }
    }
    var apiModel: String = CuotiConstants.defaultAPIModel {
        didSet { if !isLoadingPrefs { UserDefaults.standard.set(apiModel, forKey: "cuoti.api.model") } }
    }
    var apiKey: String = "" {
        didSet { if !isLoadingPrefs { KeychainHelper.save(apiKey) } }
    }
    var reminderEnabled: Bool = false {
        didSet {
            guard !isLoadingPrefs else { return }
            UserDefaults.standard.set(reminderEnabled, forKey: "cuoti.reminder.enabled")
            updateReminderSchedule()
        }
    }
    var reminderHour: Int = 20 {
        didSet {
            guard !isLoadingPrefs else { return }
            UserDefaults.standard.set(reminderHour, forKey: "cuoti.reminder.hour")
            updateReminderSchedule()
        }
    }
    var reminderMinute: Int = 0 {
        didSet {
            guard !isLoadingPrefs else { return }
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
    private var isLoadingPrefs: Bool = false
    private var toastTask: Task<Void, Never>?
    private var pushTask: Task<Void, Never>?
    private var pullDebounceTask: Task<Void, Never>?
    private var lastPullTs: Int64 = 0
    private var syncedSignatures: [String: Data] = [:]
    private var pendingTombstones: [String: Int64] = [:]

    let store = LocalStore.shared
    let supabase = SupabaseService.shared

    var apiConfig: APIConfig {
        APIConfig(baseURL: apiBaseURL, model: apiModel, apiKey: apiKey)
    }

    init() {
        loadPreferences()
        loadFromDisk()
        pendingTombstones = store.loadTombstones()
        snapshotSignatures()
        store.updateWidgetSnapshot(questions: questions, today: today)
        if !spaceCode.isEmpty && cloudEnabled {
            Task { await connectAndSync(manual: false) }
        }
    }

    private func loadPreferences() {
        isLoadingPrefs = true
        defer { isLoadingPrefs = false }
        let ud = UserDefaults.standard
        if let rawEngine = ud.string(forKey: "cuoti.engine"), let e = ReviewEngineMode(rawValue: rawEngine) {
            reviewEngine = e
        }
        if let rawPaper = ud.string(forKey: "cuoti.paper"), let p = PaperTheme(rawValue: rawPaper) {
            paperTheme = p
        }
        var savedSpace = KeychainHelper.load(account: Self.spaceKeychainAccount).trimmingCharacters(in: .whitespacesAndNewlines)
        if savedSpace.isEmpty, let legacy = ud.string(forKey: "cuoti.space")?.trimmingCharacters(in: .whitespacesAndNewlines), !legacy.isEmpty {
            savedSpace = legacy
            KeychainHelper.save(legacy, account: Self.spaceKeychainAccount)
            ud.removeObject(forKey: "cuoti.space")
        }
        spaceCode = savedSpace
        if ud.object(forKey: "cuoti.cloud.enabled") != nil {
            cloudEnabled = ud.bool(forKey: "cuoti.cloud.enabled")
        }
        if ud.object(forKey: "cuoti.cloud.lastPullTs") != nil {
            lastPullTs = Int64(ud.integer(forKey: "cuoti.cloud.lastPullTs"))
        }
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

        if pendingTombstones.removeValue(forKey: q.id) != nil {
            store.saveTombstones(pendingTombstones)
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

        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
        for id in ids {
            syncedSignatures.removeValue(forKey: id)
            pendingTombstones[id] = nowMs
        }
        store.saveTombstones(pendingTombstones)

        let space = spaceCode.trimmingCharacters(in: .whitespacesAndNewlines)
        if !space.isEmpty && cloudEnabled {
            Task {
                await self.flushTombstones(space: space, orphanRemotePaths: orphanRemotePaths)
            }
        }
        showToast(gcCount > 0 ? "已删除 \(removed.count) 题并清理 \(gcCount) 张缓存图" : "已删除 \(removed.count) 题")
    }

    func applyReviewResult(questionID: String, fsrsRating: FSRSRating? = nil, classicCorrect: Bool? = nil, elapsedSec: Int? = nil) {
        guard let idx = questions.firstIndex(where: { $0.id == questionID }) else { return }
        var q = questions[idx]
        if let rating = fsrsRating {
            FSRSEngine.applyFSRS(to: &q, rating: rating, today: today, elapsedSec: elapsedSec)
        } else if let correct = classicCorrect {
            FSRSEngine.applyClassic(to: &q, correct: correct, today: today, elapsedSec: elapsedSec)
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
        disconnectCloud()
        questions.removeAll()
        lastSeq = 0
        lastPullTs = 0
        UserDefaults.standard.set(Int64(0), forKey: "cuoti.cloud.lastPullTs")
        syncedSignatures.removeAll()
        pendingTombstones.removeAll()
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
        guard !spaceCode.isEmpty, cloudEnabled, autoSync else { return }
        pushTask?.cancel()
        pushTask = Task {
            try? await Task.sleep(nanoseconds: 900_000_000)
            guard !Task.isCancelled else { return }
            await pushLocalChanges()
        }
    }

    func connectAndSync(manual: Bool = true) async {
        let trimmed = spaceCode.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            disconnectCloud()
            return
        }
        if !manual && !cloudEnabled {
            syncStatus = .off
            return
        }
        if manual && !cloudEnabled {
            cloudEnabled = true
        }
        guard !isSyncing else { return }
        isSyncing = true
        syncStatus = .connecting
        lastSyncError = ""
        defer { isSyncing = false }

        do {
            await flushTombstones(space: trimmed)
            try await pullFromCloud(space: trimmed, full: manual)
            await pushLocalChanges(space: trimmed)
            syncStatus = .live
            lastSyncAt = Date()
            supabase.startRealtime(space: trimmed) { [weak self] in
                Task { @MainActor in
                    guard let self = self, self.cloudEnabled else { return }
                    self.pullDebounceTask?.cancel()
                    self.pullDebounceTask = Task {
                        try? await Task.sleep(nanoseconds: 300_000_000)
                        guard !Task.isCancelled, self.cloudEnabled else { return }
                        try? await self.pullFromCloud(space: trimmed, full: false)
                    }
                }
            }
        } catch {
            lastSyncError = error.localizedDescription
            syncStatus = .error(error.localizedDescription)
        }
    }

    func disconnectCloud() {
        pushTask?.cancel()
        pushTask = nil
        pullDebounceTask?.cancel()
        pullDebounceTask = nil
        supabase.stopRealtime()
        cloudEnabled = false
        syncStatus = .off
        lastSyncError = ""
    }

    private func flushTombstones(space: String, orphanRemotePaths: [String] = []) async {
        guard !space.isEmpty else { return }
        let ids = Array(pendingTombstones.keys)
        var flushed = 0
        var dirty = false
        for id in ids {
            do {
                try await supabase.deleteQuestion(id: id, space: space)
                pendingTombstones.removeValue(forKey: id)
                dirty = true
                flushed += 1
            } catch {
                lastSyncError = error.localizedDescription
            }
        }
        if dirty {
            store.saveTombstones(pendingTombstones)
        }
        if !orphanRemotePaths.isEmpty {
            await supabase.deleteRemoteImages(paths: orphanRemotePaths)
        }
        if flushed > 0 {
            supabase.sendSyncSignal()
        }
    }

    private func pullFromCloud(space: String, full: Bool = false) async throws {
        let useFull = full || lastPullTs <= 0 || questions.isEmpty
        let sinceTs: Int64 = useFull ? 0 : lastPullTs
        let rows = try await supabase.pullAll(space: space, since: sinceTs)
        var maxTs = sinceTs
        var byId = Dictionary(uniqueKeysWithValues: questions.map { ($0.id, $0) })
        var changed = false
        var tombDirty = false

        for row in rows {
            let remote = row.payload
            let qid = remote.id.isEmpty ? row.qid : remote.id
            guard !qid.isEmpty else { continue }
            let ru = max(row.updated_at, remote.u ?? 0)
            if ru > maxTs { maxTs = ru }

            if let tombTs = pendingTombstones[qid], ru <= tombTs {
                continue
            }

            if remote.deleted == true {
                if pendingTombstones.removeValue(forKey: qid) != nil {
                    tombDirty = true
                }
                if byId.removeValue(forKey: qid) != nil {
                    questions.removeAll { $0.id == qid }
                    syncedSignatures.removeValue(forKey: qid)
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
                        await supabase.downloadMissingImages(for: merged, space: space, store: store)
                        changed = true
                    }
                }
            } else {
                var added = remote
                added.id = qid
                added.u = ru
                questions.append(added)
                byId[qid] = added
                await supabase.downloadMissingImages(for: added, space: space, store: store)
                changed = true
            }
        }

        if tombDirty {
            store.saveTombstones(pendingTombstones)
        }
        if maxTs > lastPullTs {
            lastPullTs = maxTs
            UserDefaults.standard.set(Int(min(maxTs, Int64(Int.max))), forKey: "cuoti.cloud.lastPullTs")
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
        guard !space.isEmpty, cloudEnabled else { return }

        await flushTombstones(space: space)

        let enc = JSONEncoder()
        enc.outputFormatting = [.sortedKeys]
        var changedSnapshots: [Question] = []
        for q in questions {
            let data = try? enc.encode(q)
            if syncedSignatures[q.id] != data {
                changedSnapshots.append(q)
            }
        }
        guard !changedSnapshots.isEmpty else { return }

        var anySaved = false
        for snapshot in changedSnapshots {
            guard cloudEnabled else { break }
            var copy = snapshot
            do {
                try await supabase.upsertQuestion(&copy, space: space, store: store)
                if let targetIdx = questions.firstIndex(where: { $0.id == copy.id }) {
                    var target = questions[targetIdx]
                    if let imgs = copy.imgs, !imgs.isEmpty {
                        target.imgs = imgs
                    }
                    if (target.u ?? 0) < (copy.u ?? 0) {
                        target.u = copy.u
                    }
                    questions[targetIdx] = target

                    // Only advance synced signature if local content wasn't edited mid-flight
                    var normalizedTarget = target
                    normalizedTarget.u = copy.u
                    normalizedTarget.imgs = copy.imgs
                    if (try? enc.encode(normalizedTarget)) == (try? enc.encode(copy)),
                       let finalSig = try? enc.encode(target) {
                        syncedSignatures[copy.id] = finalSig
                    }
                }
                anySaved = true
            } catch {
                lastSyncError = error.localizedDescription
                syncStatus = .error(error.localizedDescription)
            }
        }
        if anySaved {
            persist()
            supabase.sendSyncSignal()
            lastSyncAt = Date()
            if case .error = syncStatus { } else { syncStatus = .live }
        }
    }
}
