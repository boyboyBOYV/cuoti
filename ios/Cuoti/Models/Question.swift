import Foundation

/// 任意 JSON 值，用于无损透传网页版或未来新增的未知字段
enum JSONValue: Codable, Equatable, Hashable {
    case string(String)
    case int(Int64)
    case double(Double)
    case bool(Bool)
    case array([JSONValue])
    case object([String: JSONValue])
    case null

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() {
            self = .null
        } else if let b = try? c.decode(Bool.self) {
            self = .bool(b)
        } else if let i = try? c.decode(Int64.self) {
            self = .int(i)
        } else if let d = try? c.decode(Double.self) {
            self = .double(d)
        } else if let s = try? c.decode(String.self) {
            self = .string(s)
        } else if let arr = try? c.decode([JSONValue].self) {
            self = .array(arr)
        } else if let obj = try? c.decode([String: JSONValue].self) {
            self = .object(obj)
        } else {
            self = .null
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .string(let s): try c.encode(s)
        case .int(let i): try c.encode(i)
        case .double(let d): try c.encode(d)
        case .bool(let b): try c.encode(b)
        case .array(let a): try c.encode(a)
        case .object(let o): try c.encode(o)
        case .null: try c.encodeNil()
        }
    }

    var stringified: String? {
        switch self {
        case .string(let s): return s
        case .int(let i): return String(i)
        case .double(let d): return d.rounded() == d ? String(Int64(d)) : String(d)
        case .bool(let b): return b ? "true" : "false"
        case .null: return nil
        case .array, .object: return nil
        }
    }
}

private struct AnyCodingKey: CodingKey {
    var stringValue: String
    var intValue: Int?
    init?(stringValue: String) { self.stringValue = stringValue; self.intValue = nil }
    init?(intValue: Int) { self.stringValue = String(intValue); self.intValue = intValue }
}

struct FSRSState: Codable, Equatable, Hashable {
    var s: Double
    var d: Double
    var last: String?

    init(s: Double, d: Double, last: String? = nil) {
        self.s = s
        self.d = d
        self.last = last
    }

    enum CodingKeys: String, CodingKey {
        case s, d, last
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        s = (try? c.decode(Double.self, forKey: .s)) ?? Double((try? c.decode(Int.self, forKey: .s)) ?? 0)
        d = (try? c.decode(Double.self, forKey: .d)) ?? Double((try? c.decode(Int.self, forKey: .d)) ?? 0)
        last = try? c.decodeIfPresent(String.self, forKey: .last)
    }
}

struct ReviewHistoryEntry: Codable, Equatable, Hashable {
    var date: String
    var result: String
    var rating: Int?
    var next_review: String?
    var engine: String?
    var elapsed_sec: Int?

    init(date: String, result: String, rating: Int? = nil, next_review: String? = nil, engine: String? = nil, elapsed_sec: Int? = nil) {
        self.date = date
        self.result = result
        self.rating = rating
        self.next_review = next_review
        self.engine = engine
        self.elapsed_sec = elapsed_sec
    }

    enum CodingKeys: String, CodingKey {
        case date, result, rating, next_review, engine, elapsed_sec
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        date = (try? c.decode(String.self, forKey: .date)) ?? DateHelper.todayString()
        result = (try? c.decode(String.self, forKey: .result)) ?? "correct"
        rating = try? c.decodeIfPresent(Int.self, forKey: .rating)
        next_review = try? c.decodeIfPresent(String.self, forKey: .next_review)
        engine = try? c.decodeIfPresent(String.self, forKey: .engine)
        elapsed_sec = try? c.decodeIfPresent(Int.self, forKey: .elapsed_sec)
    }
}

struct Question: Codable, Identifiable, Equatable, Hashable {
    var id: String
    var created: String
    var module: String
    var question_no: String
    var question_type: String
    var material: String
    var set_id: String?
    var set_title: String
    var set_index: Int
    var page_key: String?
    var page_keys: [String]
    var tags: [String]
    var question_text: String
    var options: [String: String]?
    var user_answer: String?
    var correct_answer: String
    var explanation: String
    var method: String
    var error_reason: String
    var error_chain: String
    var error_chain_note: String
    var fix: String
    var speed_note: String
    var status: String
    var next_review: String
    var interval_index: Int
    var review_count: Int
    var consecutive_correct: Int
    var review_history: [ReviewHistoryEntry]
    var fsrs: FSRSState?
    var imgs: [String: String]?
    var u: Int64?
    var deleted: Bool?
    var extraFields: [String: JSONValue]

    init(
        id: String,
        created: String = DateHelper.todayString(),
        module: String = "未分类",
        question_no: String = "",
        question_type: String = "未分类",
        material: String = "",
        set_id: String? = nil,
        set_title: String = "",
        set_index: Int = 0,
        page_key: String? = nil,
        page_keys: [String] = [],
        tags: [String] = [],
        question_text: String = "",
        options: [String: String]? = nil,
        user_answer: String? = nil,
        correct_answer: String = "",
        explanation: String = "",
        method: String = "",
        error_reason: String = "未说明",
        error_chain: String = "",
        error_chain_note: String = "",
        fix: String = "",
        speed_note: String = "",
        status: String = "待二刷",
        next_review: String = DateHelper.addDays(DateHelper.todayString(), by: 1),
        interval_index: Int = 0,
        review_count: Int = 0,
        consecutive_correct: Int = 0,
        review_history: [ReviewHistoryEntry] = [],
        fsrs: FSRSState? = nil,
        imgs: [String: String]? = nil,
        u: Int64? = nil,
        deleted: Bool? = nil,
        extraFields: [String: JSONValue] = [:]
    ) {
        self.id = id
        self.created = created
        self.module = module
        self.question_no = question_no
        self.question_type = question_type
        self.material = material
        self.set_id = set_id
        self.set_title = set_title
        self.set_index = set_index
        self.page_key = page_key
        self.page_keys = page_keys
        self.tags = tags
        self.question_text = question_text
        self.options = options
        self.user_answer = user_answer
        self.correct_answer = correct_answer
        self.explanation = explanation
        self.method = method
        self.error_reason = error_reason
        self.error_chain = error_chain
        self.error_chain_note = error_chain_note
        self.fix = fix
        self.speed_note = speed_note
        self.status = status
        self.next_review = next_review
        self.interval_index = interval_index
        self.review_count = review_count
        self.consecutive_correct = consecutive_correct
        self.review_history = review_history
        self.fsrs = fsrs
        self.imgs = imgs
        self.u = u
        self.deleted = deleted
        self.extraFields = extraFields
    }

    private static let knownKeys: Set<String> = [
        "id", "created", "module", "question_no", "question_type", "material",
        "set_id", "set_title", "set_index", "page_key", "page_keys", "tags",
        "question_text", "options", "user_answer", "correct_answer",
        "explanation", "method", "error_reason", "error_chain", "error_chain_note",
        "fix", "speed_note", "status", "next_review", "interval_index",
        "review_count", "consecutive_correct", "review_history",
        "fsrs", "imgs", "u", "deleted"
    ]

    enum CodingKeys: String, CodingKey {
        case id, created, module, question_no, question_type, material
        case set_id, set_title, set_index, page_key, page_keys, tags
        case question_text, options, user_answer, correct_answer
        case explanation, method, error_reason, error_chain, error_chain_note
        case fix, speed_note, status, next_review, interval_index
        case review_count, consecutive_correct, review_history
        case fsrs, imgs, u, deleted
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let today = DateHelper.todayString()

        func decodeString(_ key: CodingKeys, fallback: String = "") -> String {
            if let s = try? c.decode(String.self, forKey: key) { return s }
            if let n = try? c.decode(Int.self, forKey: key) { return String(n) }
            if let d = try? c.decode(Double.self, forKey: key) { return String(Int(d)) }
            return fallback
        }

        func decodeOptionalString(_ key: CodingKeys) -> String? {
            if let s = try? c.decodeIfPresent(String.self, forKey: key) {
                let trimmed = s.trimmingCharacters(in: .whitespacesAndNewlines)
                return trimmed.isEmpty ? nil : trimmed
            }
            if let n = try? c.decodeIfPresent(Int.self, forKey: key) { return String(n) }
            return nil
        }

        func decodeInt(_ key: CodingKeys, fallback: Int = 0) -> Int {
            if let i = try? c.decode(Int.self, forKey: key) { return i }
            if let d = try? c.decode(Double.self, forKey: key) { return Int(d) }
            if let s = try? c.decode(String.self, forKey: key), let i = Int(s) { return i }
            return fallback
        }

        func decodeInt64Optional(_ key: CodingKeys) -> Int64? {
            if let i = try? c.decodeIfPresent(Int64.self, forKey: key) { return i }
            if let d = try? c.decodeIfPresent(Double.self, forKey: key) { return Int64(d) }
            if let s = try? c.decodeIfPresent(String.self, forKey: key), let i = Int64(s) { return i }
            return nil
        }

        id = decodeString(.id, fallback: UUID().uuidString)
        created = decodeString(.created, fallback: today)
        module = decodeString(.module, fallback: "未分类")
        if module.isEmpty { module = "未分类" }
        question_no = decodeString(.question_no)
        question_type = decodeString(.question_type, fallback: "未分类")
        if question_type.isEmpty { question_type = "未分类" }
        material = decodeString(.material)
        set_id = decodeOptionalString(.set_id)
        set_title = decodeString(.set_title)
        set_index = decodeInt(.set_index)
        page_key = decodeOptionalString(.page_key)
        page_keys = (try? c.decode([String].self, forKey: .page_keys))?.filter { !$0.isEmpty } ?? []
        tags = (try? c.decode([String].self, forKey: .tags))?.filter { !$0.isEmpty } ?? []
        question_text = decodeString(.question_text)
        options = Self.decodeOptions(from: c)
        user_answer = decodeOptionalString(.user_answer)
        correct_answer = decodeString(.correct_answer)
        explanation = decodeString(.explanation)
        method = decodeString(.method)
        let reasonRaw = decodeString(.error_reason, fallback: "未说明")
        error_reason = reasonRaw.isEmpty ? "未说明" : reasonRaw
        error_chain = decodeString(.error_chain)
        error_chain_note = decodeString(.error_chain_note)
        fix = decodeString(.fix)
        speed_note = decodeString(.speed_note)
        let st = decodeString(.status, fallback: "待二刷")
        status = (st == "已掌握") ? "已掌握" : "待二刷"
        let nr = decodeString(.next_review, fallback: DateHelper.addDays(today, by: 1))
        next_review = nr.isEmpty ? DateHelper.addDays(today, by: 1) : nr
        interval_index = decodeInt(.interval_index)
        review_count = decodeInt(.review_count)
        consecutive_correct = decodeInt(.consecutive_correct)
        review_history = (try? c.decode([ReviewHistoryEntry].self, forKey: .review_history)) ?? []
        fsrs = try? c.decodeIfPresent(FSRSState.self, forKey: .fsrs)
        imgs = try? c.decodeIfPresent([String: String].self, forKey: .imgs)
        u = decodeInt64Optional(.u)
        deleted = try? c.decodeIfPresent(Bool.self, forKey: .deleted)

        var extras: [String: JSONValue] = [:]
        if let raw = try? decoder.container(keyedBy: AnyCodingKey.self) {
            for key in raw.allKeys where !Self.knownKeys.contains(key.stringValue) {
                if let val = try? raw.decode(JSONValue.self, forKey: key) {
                    extras[key.stringValue] = val
                }
            }
        }
        extraFields = extras
    }

    private static func decodeOptions(from container: KeyedDecodingContainer<CodingKeys>) -> [String: String]? {
        if let dict = try? container.decodeIfPresent([String: String].self, forKey: .options) {
            return dict
        }
        if let valDict = try? container.decodeIfPresent([String: JSONValue].self, forKey: .options) {
            var out: [String: String] = [:]
            for (k, v) in valDict {
                if let s = v.stringified { out[k] = s }
            }
            return out.isEmpty ? nil : out
        }
        if let objArr = try? container.decodeIfPresent([[String: JSONValue]].self, forKey: .options) {
            var out: [String: String] = [:]
            for (idx, item) in objArr.enumerated() {
                let rawKey = item["key"]?.stringified ?? item["label"]?.stringified ?? (idx < CuotiConstants.optionKeys.count ? CuotiConstants.optionKeys[idx] : String(idx + 1))
                let rawVal = item["text"]?.stringified ?? item["value"]?.stringified ?? item["content"]?.stringified ?? ""
                let k = rawKey.trimmingCharacters(in: .whitespacesAndNewlines)
                if !k.isEmpty { out[k] = rawVal }
            }
            return out.isEmpty ? nil : out
        }
        if let strArr = try? container.decodeIfPresent([String].self, forKey: .options) {
            var out: [String: String] = [:]
            for (idx, text) in strArr.enumerated() where idx < CuotiConstants.optionKeys.count {
                out[CuotiConstants.optionKeys[idx]] = text
            }
            return out.isEmpty ? nil : out
        }
        return nil
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(created, forKey: .created)
        try c.encode(module, forKey: .module)
        try c.encode(question_no, forKey: .question_no)
        try c.encode(question_type, forKey: .question_type)
        try c.encode(material, forKey: .material)
        try c.encodeIfPresent(set_id, forKey: .set_id)
        try c.encode(set_title, forKey: .set_title)
        try c.encode(set_index, forKey: .set_index)
        try c.encodeIfPresent(page_key, forKey: .page_key)
        try c.encode(page_keys, forKey: .page_keys)
        try c.encode(tags, forKey: .tags)
        try c.encode(question_text, forKey: .question_text)
        try c.encodeIfPresent(options, forKey: .options)
        try c.encodeIfPresent(user_answer, forKey: .user_answer)
        try c.encode(correct_answer, forKey: .correct_answer)
        try c.encode(explanation, forKey: .explanation)
        try c.encode(method, forKey: .method)
        try c.encode(error_reason, forKey: .error_reason)
        try c.encode(error_chain, forKey: .error_chain)
        try c.encode(error_chain_note, forKey: .error_chain_note)
        try c.encode(fix, forKey: .fix)
        try c.encode(speed_note, forKey: .speed_note)
        try c.encode(status, forKey: .status)
        try c.encode(next_review, forKey: .next_review)
        try c.encode(interval_index, forKey: .interval_index)
        try c.encode(review_count, forKey: .review_count)
        try c.encode(consecutive_correct, forKey: .consecutive_correct)
        try c.encode(review_history, forKey: .review_history)
        try c.encodeIfPresent(fsrs, forKey: .fsrs)
        try c.encodeIfPresent(imgs, forKey: .imgs)
        try c.encodeIfPresent(u, forKey: .u)
        try c.encodeIfPresent(deleted, forKey: .deleted)

        if !extraFields.isEmpty {
            var raw = encoder.container(keyedBy: AnyCodingKey.self)
            for (k, v) in extraFields where !Self.knownKeys.contains(k) {
                if let key = AnyCodingKey(stringValue: k) {
                    try raw.encode(v, forKey: key)
                }
            }
        }
    }

    var isMastered: Bool {
        status == "已掌握"
    }

    func isDue(today: String) -> Bool {
        !isMastered && next_review <= today
    }

    var isTuTui: Bool {
        if module == "图推" { return true }
        if module == "资料分析" { return false }
        let joined = "\(module) \(question_type) \(question_text)".lowercased()
        let keywords = ["图推", "图形推理", "空间重构", "立体拼合", "截面图", "三视图", "展开图", "六面体"]
        return keywords.contains { joined.contains($0) }
    }

    var effectivePageKeys: [String] {
        if !page_keys.isEmpty { return page_keys }
        if let pk = page_key, !pk.isEmpty { return [pk] }
        return [id]
    }

    var sortedOptionKeys: [String] {
        guard let opts = options else { return [] }
        return opts.keys
            .filter { !(opts[$0]?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ?? true) }
            .sorted { a, b in
                let ia = CuotiConstants.optionKeys.firstIndex(of: a.uppercased()) ?? 99
                let ib = CuotiConstants.optionKeys.firstIndex(of: b.uppercased()) ?? 99
                return ia != ib ? ia < ib : a < b
            }
    }

    var displayNo: String {
        if !question_no.isEmpty { return "第\(question_no)题" }
        return id
    }

    var shortStem: String {
        let flat = question_text
            .replacingOccurrences(of: "\n", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return flat.isEmpty ? "（无题干文字，见原图）" : flat
    }
}

struct IndexMeta: Codable, Equatable {
    var version: Int
    var last_seq: Int

    init(version: Int = 1, last_seq: Int = 0) {
        self.version = version
        self.last_seq = last_seq
    }
}

struct QuestionIndex: Codable, Equatable {
    var meta: IndexMeta
    var questions: [Question]

    init(meta: IndexMeta = IndexMeta(), questions: [Question] = []) {
        self.meta = meta
        self.questions = questions
    }
}

extension Array where Element == Question {
    var maxSeq: Int {
        compactMap { q -> Int? in
            guard let part = q.id.split(separator: "-").last else { return nil }
            return Int(part)
        }.max() ?? 0
    }
}
