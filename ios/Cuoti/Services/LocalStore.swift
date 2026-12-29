import Foundation
import UIKit
import WidgetKit

final class LocalStore {
    static let shared = LocalStore()

    private let fm = FileManager.default
    private let baseDir: URL
    private let imagesDir: URL
    private let indexURL: URL
    private let tombstonesURL: URL
    private let encoder: JSONEncoder = {
        let e = JSONEncoder()
        e.outputFormatting = [.sortedKeys]
        return e
    }()
    private let decoder = JSONDecoder()

    init() {
        let appSupport = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? fm.temporaryDirectory
        baseDir = appSupport.appendingPathComponent("Cuoti", isDirectory: true)
        imagesDir = baseDir.appendingPathComponent("images", isDirectory: true)
        indexURL = baseDir.appendingPathComponent("index.json")
        tombstonesURL = baseDir.appendingPathComponent("cloud-tombstones.json")
        try? fm.createDirectory(at: imagesDir, withIntermediateDirectories: true)
    }

    // MARK: - Index Persistence

    func loadIndex() -> QuestionIndex {
        guard let data = try? Data(contentsOf: indexURL),
              let idx = try? decoder.decode(QuestionIndex.self, from: data) else {
            return QuestionIndex()
        }
        return idx
    }

    func saveIndex(_ index: QuestionIndex) {
        try? fm.createDirectory(at: baseDir, withIntermediateDirectories: true)
        guard let data = try? encoder.encode(index) else { return }
        try? data.write(to: indexURL, options: .atomic)
    }

    // MARK: - Cloud Delete Tombstones

    func loadTombstones() -> [String: Int64] {
        guard let data = try? Data(contentsOf: tombstonesURL),
              let map = try? decoder.decode([String: Int64].self, from: data) else {
            return [:]
        }
        return map
    }

    func saveTombstones(_ map: [String: Int64]) {
        try? fm.createDirectory(at: baseDir, withIntermediateDirectories: true)
        guard let data = try? encoder.encode(map) else { return }
        try? data.write(to: tombstonesURL, options: .atomic)
    }

    // MARK: - Image Persistence

    private func imageURL(forKey key: String) -> URL {
        let safe = DateHelper.sanitizeKey(key)
        return imagesDir.appendingPathComponent("\(safe.isEmpty ? "img" : safe).jpg")
    }

    func hasImage(forKey key: String) -> Bool {
        fm.fileExists(atPath: imageURL(forKey: key).path)
    }

    func saveImageData(_ data: Data, forKey key: String) {
        try? fm.createDirectory(at: imagesDir, withIntermediateDirectories: true)
        try? data.write(to: imageURL(forKey: key), options: .atomic)
    }

    func loadImageData(forKey key: String) -> Data? {
        try? Data(contentsOf: imageURL(forKey: key))
    }

    func loadImage(forKey key: String) -> UIImage? {
        guard let data = loadImageData(forKey: key) else { return nil }
        return UIImage(data: data)
    }

    func deleteImage(forKey key: String) {
        try? fm.removeItem(at: imageURL(forKey: key))
    }

    static func compressToJPEG(_ image: UIImage, maxSide: CGFloat = 1400, quality: CGFloat = 0.78) -> Data? {
        let size = image.size
        guard size.width > 0, size.height > 0 else { return image.jpegData(compressionQuality: quality) }
        let ratio = min(1.0, maxSide / max(size.width, size.height))
        let target = CGSize(width: max(1, (size.width * ratio).rounded()), height: max(1, (size.height * ratio).rounded()))

        let format = UIGraphicsImageRendererFormat()
        format.scale = 1.0
        format.opaque = true
        let renderer = UIGraphicsImageRenderer(size: target, format: format)
        let rendered = renderer.image { ctx in
            UIColor.white.setFill()
            ctx.fill(CGRect(origin: .zero, size: target))
            image.draw(in: CGRect(origin: .zero, size: target))
        }
        return rendered.jpegData(compressionQuality: quality)
    }

    @discardableResult
    func gcOrphanImages(validQuestions: [Question]) -> Int {
        var keep = Set<String>()
        for q in validQuestions {
            for k in q.effectivePageKeys {
                keep.insert(DateHelper.sanitizeKey(k) + ".jpg")
            }
            if let imgs = q.imgs {
                for k in imgs.keys {
                    keep.insert(DateHelper.sanitizeKey(k) + ".jpg")
                }
            }
        }
        guard let files = try? fm.contentsOfDirectory(at: imagesDir, includingPropertiesForKeys: nil) else {
            return 0
        }
        var removed = 0
        for file in files {
            if !keep.contains(file.lastPathComponent) {
                if (try? fm.removeItem(at: file)) != nil {
                    removed += 1
                }
            }
        }
        return removed
    }

    func clearAllLocalData() {
        try? fm.removeItem(at: indexURL)
        try? fm.removeItem(at: tombstonesURL)
        try? fm.removeItem(at: imagesDir)
        try? fm.createDirectory(at: imagesDir, withIntermediateDirectories: true)
    }

    // MARK: - ID Generation (Web parity: yyyyMMdd-DD-TT)

    static func generateNextId(existing: [Question], lastSeq: inout Int, today: String) -> String {
        let datePart = DateHelper.compactDate(today)
        var maxDaily = 0
        var countToday = 0
        for q in existing {
            let parts = q.id.split(separator: "-")
            if parts.count == 3, parts[0] == datePart, let d = Int(parts[1]) {
                maxDaily = max(maxDaily, d)
            }
            if q.created == today || q.id.hasPrefix(datePart + "-") {
                countToday += 1
            }
        }
        let daySeq = max(maxDaily, countToday) + 1
        lastSeq = max(lastSeq, existing.maxSeq) + 1
        return String(format: "%@-%02d-%02d", datePart, daySeq, lastSeq)
    }

    // MARK: - Widget Snapshot

    func updateWidgetSnapshot(questions: [Question], today: String) {
        let due = questions
            .filter { $0.isDue(today: today) }
            .sorted { $0.next_review < $1.next_review }
        let masteredCount = questions.filter(\.isMastered).count
        let streak = Self.computeStreakDays(questions: questions, today: today)
        let urgent = due.prefix(3).map {
            UrgentQuestionItem(id: $0.id, module: $0.module, stem: $0.shortStem, nextReview: $0.next_review)
        }
        let snapshot = WidgetSnapshot(
            updatedAt: Date(),
            today: today,
            dueCount: due.count,
            totalCount: questions.count,
            masteredCount: masteredCount,
            streakDays: streak,
            urgentItems: urgent
        )
        snapshot.saveToSharedContainer()
        WidgetCenter.shared.reloadAllTimelines()
    }

    static func computeStreakDays(questions: [Question], today: String) -> Int {
        var reviewDates = Set<String>()
        for q in questions {
            for h in q.review_history {
                if !h.date.isEmpty { reviewDates.insert(String(h.date.prefix(10))) }
            }
        }
        var streak = 0
        var cursor = today
        if !reviewDates.contains(cursor) {
            cursor = DateHelper.addDays(today, by: -1)
        }
        while reviewDates.contains(cursor) && streak < 365 {
            streak += 1
            cursor = DateHelper.addDays(cursor, by: -1)
        }
        return streak
    }

    // MARK: - JSON Backup Export

    func exportBackupJSON(questions: [Question], lastSeq: Int) -> URL? {
        let payload = QuestionIndex(meta: IndexMeta(version: 1, last_seq: max(lastSeq, questions.maxSeq)), questions: questions)
        let e = JSONEncoder()
        e.outputFormatting = [.prettyPrinted, .sortedKeys]
        guard let data = try? e.encode(payload) else { return nil }
        let filename = "cuoti-backup-\(DateHelper.todayString()).json"
        let url = fm.temporaryDirectory.appendingPathComponent(filename)
        try? data.write(to: url, options: .atomic)
        return url
    }
}

// MARK: - Loose Importer (cuoti + quiz-practice + Doubao JSON)

enum LooseImporter {
    static let aliases: [String: [String]] = [
        "question_text": ["question_text", "questionText", "question", "stem", "text", "题干", "题目", "题目内容", "题目文本", "题目原文", "原题"],
        "question_type": ["question_type", "questionType", "type", "题型", "小题型", "考点"],
        "question_no": ["question_no", "questionNo", "number", "no", "题号", "序号"],
        "material": ["material", "materials", "passage", "shared_material", "材料", "共用材料", "资料", "材料原文"],
        "set_id": ["set_id", "setId", "group_id", "groupId", "题组", "题组编号", "套题编号", "材料组"],
        "set_title": ["set_title", "setTitle", "group_title", "groupTitle", "题组名", "题组标题", "套题名"],
        "set_index": ["set_index", "setIndex", "group_index", "groupIndex", "题组内序号", "小题序号"],
        "page_key": ["page_key", "pageKey", "page", "页面图", "页面"],
        "page_keys": ["page_keys", "pageKeys", "pages", "页面图列表", "页面列表"],
        "module": ["module", "section", "category", "模块", "板块", "科目", "大类", "所属模块"],
        "correct_answer": ["correct_answer", "correctAnswer", "correct", "answer", "right_answer", "rightAnswer", "正确答案", "答案", "正确选项", "正解"],
        "user_answer": ["user_answer", "userAnswer", "my_answer", "myAnswer", "mine", "我的答案", "我的选项", "作答", "错选", "我选", "错选答案"],
        "explanation": ["explanation", "analysis", "explain", "commentary", "解析", "答案解析", "详解", "分析", "讲解"],
        "method": ["method", "approach", "technique", "方法", "解法", "技巧", "解题方法"],
        "tags": ["tags", "tag", "knowledge", "points", "知识点", "标签", "考点标签"],
        "error_reason": ["error_reason", "errorReason", "reason", "cause", "错因", "错误原因", "错因归类"],
        "error_chain": ["error_chain", "errorChain", "chain", "stage", "环节", "错误环节", "断点环节"],
        "error_chain_note": ["error_chain_note", "errorChainNote", "chain_note", "chainNote", "note", "环节说明", "断点说明", "断点", "卡点"],
        "fix": ["fix", "action", "next_action", "nextAction", "固定动作", "下次动作", "下次同类题的固定动作", "修正策略", "对策"],
        "speed_note": ["speed_note", "speedNote", "speed", "速算判定", "速算"],
        "status": ["status", "状态", "二刷状态"],
        "next_review": ["next_review", "nextReview", "下次复盘", "下次复习"],
        "options": ["options", "option", "choices", "options_text", "选项", "备用选项"],
        "id": ["id", "编号"]
    ]

    enum ImportError: LocalizedError {
        case empty
        case invalidJSON
        var errorDescription: String? {
            switch self {
            case .empty: return "导入内容是空的"
            case .invalidJSON: return "未能解析为有效的 JSON 格式"
            }
        }
    }

    static func parseQuestions(from rawText: String, today: String = DateHelper.todayString()) throws -> [Question] {
        var cleaned = rawText
            .replacingOccurrences(of: "\u{FEFF}", with: "")
            .replacingOccurrences(of: "\r\n", with: "\n")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleaned.isEmpty else { throw ImportError.empty }

        // Strip markdown code fence if present
        if let regex = try? NSRegularExpression(pattern: "```[a-zA-Z]*\\s*\\n?([\\s\\S]*?)```"),
           let match = regex.firstMatch(in: cleaned, range: NSRange(cleaned.startIndex..., in: cleaned)),
           let range = Range(match.range(at: 1), in: cleaned) {
            cleaned = String(cleaned[range]).trimmingCharacters(in: .whitespacesAndNewlines)
        }

        // Slice to outermost JSON bracket
        if let start = cleaned.firstIndex(where: { $0 == "{" || $0 == "[" }),
           let end = cleaned.lastIndex(where: { $0 == "}" || $0 == "]" }),
           end > start {
            cleaned = String(cleaned[start...end])
        }

        guard let data = cleaned.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) else {
            throw ImportError.invalidJSON
        }

        let dicts = extractQuestionDicts(from: obj)
        var parsed: [Question] = []
        var seq = 0
        for d in dicts {
            if let q = normalize(dict: d, today: today, fallbackSeq: &seq) {
                parsed.append(q)
            }
        }
        return parsed
    }

    private static func extractQuestionDicts(from obj: Any) -> [[String: Any]] {
        if let arr = obj as? [[String: Any]] { return arr }
        if let arr = obj as? [Any] { return arr.compactMap { $0 as? [String: Any] } }
        guard let dict = obj as? [String: Any] else { return [] }

        // quiz-practice banks export: { banks: [{ name, questions: [...] }] }
        if let banks = dict["banks"] as? [[String: Any]] {
            var collected: [[String: Any]] = []
            for b in banks {
                if let qs = b["questions"] as? [[String: Any]] {
                    collected.append(contentsOf: qs)
                }
            }
            if !collected.isEmpty { return collected }
        }

        for key in ["questions", "items", "list", "records", "result", "错题", "错题本", "data"] {
            if let inner = dict[key] {
                let res = extractQuestionDicts(from: inner)
                if !res.isEmpty { return res }
            }
        }

        if hasQuestionFields(dict) { return [dict] }
        let nested = dict.values.compactMap { $0 as? [String: Any] }.filter { hasQuestionFields($0) }
        return nested
    }

    private static func hasQuestionFields(_ d: [String: Any]) -> Bool {
        pick(d, keys: aliases["question_text"] ?? []) != nil || pick(d, keys: aliases["correct_answer"] ?? []) != nil
    }

    private static func pick(_ d: [String: Any], keys: [String]) -> Any? {
        for k in keys {
            if let v = d[k], !(v is NSNull) {
                if let s = v as? String, s.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { continue }
                return v
            }
        }
        let lowered = Dictionary(uniqueKeysWithValues: d.map {
            ($0.key.lowercased().replacingOccurrences(of: "_", with: "").replacingOccurrences(of: "-", with: "").replacingOccurrences(of: " ", with: ""), $0.value)
        })
        for k in keys {
            let norm = k.lowercased().replacingOccurrences(of: "_", with: "").replacingOccurrences(of: "-", with: "").replacingOccurrences(of: " ", with: "")
            if let v = lowered[norm], !(v is NSNull) {
                if let s = v as? String, s.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { continue }
                return v
            }
        }
        return nil
    }

    private static func stringVal(_ any: Any?) -> String {
        guard let any = any else { return "" }
        if let s = any as? String { return s.replacingOccurrences(of: "\\n", with: "\n").trimmingCharacters(in: .whitespacesAndNewlines) }
        if let n = any as? NSNumber { return n.stringValue }
        return ""
    }

    private static func normAnswer(_ any: Any?) -> String {
        guard let any = any else { return "" }
        var raw = ""
        if let arr = any as? [Any], let first = arr.first {
            raw = stringVal(first)
        } else {
            raw = stringVal(any)
        }
        var s = raw.uppercased()
        for prefix in ["正确答案", "参考答案", "答案", "ANSWER", "答案选", "选"] {
            if s.hasPrefix(prefix) {
                s = String(s.dropFirst(prefix.count))
                break
            }
        }
        s = s.trimmingCharacters(in: CharacterSet(charactersIn: " :：。.，,、()（）【】[]"))
        if s.count == 1, let digit = Int(s), digit >= 1, digit <= 8 {
            return CuotiConstants.optionKeys[digit - 1]
        }
        if let first = s.first, CuotiConstants.optionKeys.contains(String(first)) {
            return String(first)
        }
        return String(s.prefix(4))
    }

    private static func normOptions(_ any: Any?) -> [String: String]? {
        guard let any = any else { return nil }
        if let arr = any as? [Any] {
            var out: [String: String] = [:]
            for (i, item) in arr.prefix(8).enumerated() {
                let fallbackKey = CuotiConstants.optionKeys[i]
                if let obj = item as? [String: Any] {
                    let keyRaw = stringVal(pick(obj, keys: ["key", "label", "option", "选项", "字母"])).uppercased()
                    let key = keyRaw.first.flatMap { CuotiConstants.optionKeys.contains(String($0)) ? String($0) : nil } ?? fallbackKey
                    out[key] = stringVal(pick(obj, keys: ["text", "value", "content", "内容", "选项内容"]))
                } else {
                    var line = stringVal(item)
                    if let regex = try? NSRegularExpression(pattern: "^\\s*[\\[(（]?[A-Ha-h][\\])）]?\\s*[.、．:：]\\s*") {
                        line = regex.stringByReplacingMatches(in: line, range: NSRange(line.startIndex..., in: line), withTemplate: "")
                    }
                    out[fallbackKey] = line.trimmingCharacters(in: .whitespacesAndNewlines)
                }
            }
            return out.isEmpty ? nil : out
        }
        if let dict = any as? [String: Any] {
            var out: [String: String] = [:]
            for (k, v) in dict {
                let upper = k.uppercased().filter { "ABCDEFGH".contains($0) }
                out[upper.isEmpty ? k : String(upper.prefix(1))] = stringVal(v)
            }
            return out.isEmpty ? nil : out
        }
        if let str = any as? String {
            var out: [String: String] = [:]
            for line in str.components(separatedBy: .newlines) {
                let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
                guard let regex = try? NSRegularExpression(pattern: "^[\\[(（]?([A-Ha-h])[\\])）]?\\s*[.、．:：)]?\\s*(.+)$"),
                      let m = regex.firstMatch(in: trimmed, range: NSRange(trimmed.startIndex..., in: trimmed)),
                      let kr = Range(m.range(at: 1), in: trimmed),
                      let vr = Range(m.range(at: 2), in: trimmed) else { continue }
                out[String(trimmed[kr]).uppercased()] = String(trimmed[vr]).trimmingCharacters(in: .whitespacesAndNewlines)
            }
            return out.count >= 2 ? out : nil
        }
        return nil
    }

    private static func normTags(_ any: Any?) -> [String] {
        guard let any = any else { return [] }
        if let arr = any as? [Any] {
            return arr.map { stringVal($0) }.filter { !$0.isEmpty }
        }
        let s = stringVal(any)
        let seps = CharacterSet(charactersIn: "、,，;；| \n")
        return s.components(separatedBy: seps).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }

    private static func normalize(dict d: [String: Any], today: String, fallbackSeq: inout Int) -> Question? {
        let stem = stringVal(pick(d, keys: aliases["question_text"] ?? []))
        let correct = normAnswer(pick(d, keys: aliases["correct_answer"] ?? []))
        guard !stem.isEmpty || !correct.isEmpty else { return nil }

        fallbackSeq += 1
        let rawId = stringVal(pick(d, keys: aliases["id"] ?? []))
        let cleanId = rawId.filter { $0.isLetter || $0.isNumber || $0 == "_" || $0 == "-" }
        let finalId = cleanId.isEmpty ? "tmp-\(fallbackSeq)-\(UUID().uuidString.prefix(6))" : String(cleanId.prefix(64))

        let moduleRaw = DateHelper.slug(stringVal(pick(d, keys: aliases["module"] ?? [])))
        let qTypeRaw = DateHelper.slug(stringVal(pick(d, keys: aliases["question_type"] ?? [])))
        let uaRaw = normAnswer(pick(d, keys: aliases["user_answer"] ?? []))
        let stRaw = stringVal(pick(d, keys: aliases["status"] ?? []))
        let nrRaw = stringVal(pick(d, keys: aliases["next_review"] ?? []))
        let validNR = nrRaw.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil ? nrRaw : DateHelper.addDays(today, by: 1)

        var q = Question(
            id: finalId,
            created: stringVal(d["created"]).isEmpty ? today : stringVal(d["created"]),
            module: moduleRaw.isEmpty ? "未分类" : moduleRaw,
            question_no: stringVal(pick(d, keys: aliases["question_no"] ?? [])),
            question_type: qTypeRaw.isEmpty ? "未分类" : qTypeRaw,
            material: stringVal(pick(d, keys: aliases["material"] ?? [])),
            set_id: {
                let s = stringVal(pick(d, keys: aliases["set_id"] ?? []))
                return s.isEmpty ? nil : s
            }(),
            set_title: stringVal(pick(d, keys: aliases["set_title"] ?? [])),
            set_index: (pick(d, keys: aliases["set_index"] ?? []) as? NSNumber)?.intValue ?? 0,
            page_key: {
                let s = DateHelper.sanitizeKey(stringVal(pick(d, keys: aliases["page_key"] ?? [])))
                return s.isEmpty ? nil : s
            }(),
            page_keys: {
                let raw = pick(d, keys: aliases["page_keys"] ?? [])
                if let arr = raw as? [Any] { return arr.map { DateHelper.sanitizeKey(stringVal($0)) }.filter { !$0.isEmpty } }
                return []
            }(),
            tags: normTags(pick(d, keys: aliases["tags"] ?? [])),
            question_text: stem,
            options: normOptions(pick(d, keys: aliases["options"] ?? [])),
            user_answer: uaRaw.isEmpty ? nil : uaRaw,
            correct_answer: correct,
            explanation: stringVal(pick(d, keys: aliases["explanation"] ?? [])),
            method: stringVal(pick(d, keys: aliases["method"] ?? [])),
            error_reason: {
                let s = stringVal(pick(d, keys: aliases["error_reason"] ?? []))
                return s.isEmpty ? "未说明" : s
            }(),
            error_chain: stringVal(pick(d, keys: aliases["error_chain"] ?? [])),
            error_chain_note: stringVal(pick(d, keys: aliases["error_chain_note"] ?? [])),
            fix: stringVal(pick(d, keys: aliases["fix"] ?? [])),
            speed_note: stringVal(pick(d, keys: aliases["speed_note"] ?? [])),
            status: (stRaw == "已掌握") ? "已掌握" : "待二刷",
            next_review: validNR,
            interval_index: (d["interval_index"] as? NSNumber)?.intValue ?? 0,
            review_count: (d["review_count"] as? NSNumber)?.intValue ?? 0,
            consecutive_correct: (d["consecutive_correct"] as? NSNumber)?.intValue ?? 0
        )

        if let fsrsData = d["fsrs"] as? [String: Any],
           let json = try? JSONSerialization.data(withJSONObject: fsrsData),
           let state = try? JSONDecoder().decode(FSRSState.self, from: json) {
            q.fsrs = state
        }
        if let histData = d["review_history"] as? [[String: Any]],
           let json = try? JSONSerialization.data(withJSONObject: histData),
           let hist = try? JSONDecoder().decode([ReviewHistoryEntry].self, from: json) {
            q.review_history = hist
        }
        if let imgsData = d["imgs"] as? [String: String] {
            q.imgs = imgsData
        }
        if let uNum = d["u"] as? NSNumber {
            q.u = uNum.int64Value
        }
        return q
    }
}
