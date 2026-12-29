import Foundation

struct RemoteQuestionRow: Decodable {
    let qid: String
    let payload: Question
    let updated_at: Int64

    enum CodingKeys: String, CodingKey {
        case qid, payload, updated_at
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        qid = (try? c.decode(String.self, forKey: .qid)) ?? ""
        payload = try c.decode(Question.self, forKey: .payload)
        if let i = try? c.decode(Int64.self, forKey: .updated_at) {
            updated_at = i
        } else if let d = try? c.decode(Double.self, forKey: .updated_at) {
            updated_at = Int64(d)
        } else {
            updated_at = payload.u ?? 0
        }
    }
}

final class SupabaseService: @unchecked Sendable {
    static let shared = SupabaseService()

    private let baseURL = CuotiConstants.supabaseURL
    private let anonKey = CuotiConstants.supabaseAnonKey
    private let table = CuotiConstants.supabaseTable
    private let bucket = CuotiConstants.supabaseBucket
    private let session: URLSession

    private let wsLock = NSLock()
    private var wsTask: URLSessionWebSocketTask?
    private var heartbeatTask: Task<Void, Never>?
    private var receiveTask: Task<Void, Never>?
    private var reconnectTask: Task<Void, Never>?
    private var activeSpace: String?
    private var activeTopic: String?
    private var refCounter: Int = 1
    private var connGeneration: Int = 0
    private var isSubscribed: Bool = false
    private var pendingSignal: Bool = false
    private var manuallyStopped: Bool = false

    enum SyncError: LocalizedError {
        case missingSpace
        case badResponse(Int, String)
        case invalidURL

        var errorDescription: String? {
            switch self {
            case .missingSpace: return "请先填写空间码"
            case .badResponse(let code, let msg): return "云端错误（HTTP \(code)）：\(msg)"
            case .invalidURL: return "无效的云端地址"
            }
        }
    }

    init() {
        let cfg = URLSessionConfiguration.default
        cfg.timeoutIntervalForRequest = 30
        cfg.timeoutIntervalForResource = 60
        session = URLSession(configuration: cfg)
    }

    private func baseHeaders(space: String? = nil, contentType: String? = "application/json") -> [String: String] {
        var h: [String: String] = [
            "apikey": anonKey,
            "Authorization": "Bearer \(anonKey)"
        ]
        if let sp = space?.trimmingCharacters(in: .whitespacesAndNewlines), !sp.isEmpty {
            h["x-space-code"] = sp
        }
        if let ct = contentType { h["Content-Type"] = ct }
        return h
    }

    // MARK: - REST Queries

    func pullAll(space: String, since: Int64 = 0) async throws -> [RemoteQuestionRow] {
        let trimmed = space.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { throw SyncError.missingSpace }

        var all: [RemoteQuestionRow] = []
        var offset = 0
        let pageSize = 500
        let decoder = JSONDecoder()

        while true {
            var comps = URLComponents(string: "\(baseURL)/rest/v1/\(table)")
            var items: [URLQueryItem] = [
                URLQueryItem(name: "select", value: "qid,payload,updated_at"),
                URLQueryItem(name: "space", value: "eq.\(trimmed)"),
                URLQueryItem(name: "order", value: since > 0 ? "updated_at.asc,qid.asc" : "qid.asc"),
                URLQueryItem(name: "offset", value: "\(offset)"),
                URLQueryItem(name: "limit", value: "\(pageSize)")
            ]
            if since > 0 {
                items.append(URLQueryItem(name: "updated_at", value: "gt.\(since)"))
            }
            comps?.queryItems = items
            guard let url = comps?.url else { throw SyncError.invalidURL }
            var req = URLRequest(url: url)
            for (k, v) in baseHeaders(space: trimmed) { req.setValue(v, forHTTPHeaderField: k) }

            let (data, resp) = try await session.data(for: req)
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            guard (200..<300).contains(code) else {
                let text = String(data: data, encoding: .utf8)?.prefix(200) ?? ""
                throw SyncError.badResponse(code, String(text))
            }

            let rows = try decoder.decode([RemoteQuestionRow].self, from: data)
            all.append(contentsOf: rows)
            if rows.count < pageSize { break }
            offset += pageSize
        }
        return all
    }

    func fetchRemoteTimestamps(space: String) async throws -> [String: Int64] {
        let pageSize = 500
        var offset = 0
        var map: [String: Int64] = [:]
        struct RowMeta: Decodable { let qid: String; let updated_at: Int64 }
        let decoder = JSONDecoder()

        while true {
            var comps = URLComponents(string: "\(baseURL)/rest/v1/\(table)")
            comps?.queryItems = [
                URLQueryItem(name: "select", value: "qid,updated_at"),
                URLQueryItem(name: "space", value: "eq.\(space)"),
                URLQueryItem(name: "order", value: "qid.asc"),
                URLQueryItem(name: "offset", value: "\(offset)"),
                URLQueryItem(name: "limit", value: "\(pageSize)")
            ]
            guard let url = comps?.url else { throw SyncError.invalidURL }
            var req = URLRequest(url: url)
            for (k, v) in baseHeaders(space: space) { req.setValue(v, forHTTPHeaderField: k) }

            let (data, resp) = try await session.data(for: req)
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            guard (200..<300).contains(code) else {
                let text = String(data: data, encoding: .utf8)?.prefix(200) ?? ""
                throw SyncError.badResponse(code, String(text))
            }

            let rows = (try? decoder.decode([RowMeta].self, from: data)) ?? []
            for r in rows { map[r.qid] = r.updated_at }
            if rows.count < pageSize { break }
            offset += pageSize
        }
        return map
    }

    func uploadImageIfMissing(for q: inout Question, space: String, store: LocalStore) async throws {
        var imgs = q.imgs ?? [:]
        for key in q.effectivePageKeys {
            if let existing = imgs[key], !existing.isEmpty { continue }
            guard let rawData = store.loadImageData(forKey: key) else { continue }
            let path = "\(space)/\(DateHelper.sanitizeKey(key)).jpg"
            guard let url = URL(string: "\(baseURL)/storage/v1/object/\(bucket)/\(path)") else { continue }

            var req = URLRequest(url: url)
            req.httpMethod = "POST"
            for (k, v) in baseHeaders(space: space, contentType: "image/jpeg") { req.setValue(v, forHTTPHeaderField: k) }
            req.setValue("true", forHTTPHeaderField: "x-upsert")
            req.httpBody = rawData

            let (data, resp) = try await session.data(for: req)
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            if (200..<300).contains(code) || code == 409 {
                imgs[key] = path
            } else {
                let text = String(data: data, encoding: .utf8)?.prefix(160) ?? ""
                if !text.localizedCaseInsensitiveContains("already exists") {
                    throw SyncError.badResponse(code, String(text))
                }
                imgs[key] = path
            }
        }
        if !imgs.isEmpty { q.imgs = imgs }
    }

    func downloadMissingImages(for q: Question, space: String = "", store: LocalStore) async {
        guard let imgs = q.imgs else { return }
        for (key, path) in imgs where !path.isEmpty {
            if store.hasImage(forKey: key) { continue }
            let encodedPath = path.split(separator: "/")
                .map { String($0).addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? String($0) }
                .joined(separator: "/")
            guard let url = URL(string: "\(baseURL)/storage/v1/object/authenticated/\(bucket)/\(encodedPath)") else { continue }
            let effSpace = !space.isEmpty ? space : (path.split(separator: "/").first.map(String.init) ?? "")
            var req = URLRequest(url: url)
            for (k, v) in baseHeaders(space: effSpace, contentType: nil) { req.setValue(v, forHTTPHeaderField: k) }
            if let (data, resp) = try? await session.data(for: req),
               let code = (resp as? HTTPURLResponse)?.statusCode,
               (200..<300).contains(code),
               !data.isEmpty {
                store.saveImageData(data, forKey: key)
            }
        }
    }

    func upsertQuestion(_ q: inout Question, space: String, store: LocalStore) async throws {
        guard !space.isEmpty else { throw SyncError.missingSpace }
        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
        q.u = max(q.u ?? 0, nowMs)
        try await uploadImageIfMissing(for: &q, space: space, store: store)

        struct UpsertBody: Encodable {
            let space: String
            let qid: String
            let payload: Question
            let updated_at: Int64
        }

        guard let url = URL(string: "\(baseURL)/rest/v1/\(table)?on_conflict=space,qid") else {
            throw SyncError.invalidURL
        }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        for (k, v) in baseHeaders(space: space) { req.setValue(v, forHTTPHeaderField: k) }
        req.setValue("resolution=merge-duplicates,return=minimal", forHTTPHeaderField: "Prefer")
        req.httpBody = try JSONEncoder().encode(UpsertBody(space: space, qid: q.id, payload: q, updated_at: q.u ?? nowMs))

        let (data, resp) = try await session.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            let text = String(data: data, encoding: .utf8)?.prefix(200) ?? ""
            throw SyncError.badResponse(code, String(text))
        }
    }

    func deleteQuestion(id: String, space: String) async throws {
        guard !space.isEmpty else { return }
        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)

        struct TombstonePayload: Encodable { let id: String; let deleted: Bool; let u: Int64 }
        struct TombstoneRow: Encodable {
            let space: String
            let qid: String
            let payload: TombstonePayload
            let updated_at: Int64
        }

        guard let url = URL(string: "\(baseURL)/rest/v1/\(table)?on_conflict=space,qid") else {
            throw SyncError.invalidURL
        }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        for (k, v) in baseHeaders(space: space) { req.setValue(v, forHTTPHeaderField: k) }
        req.setValue("resolution=merge-duplicates,return=minimal", forHTTPHeaderField: "Prefer")
        req.httpBody = try JSONEncoder().encode(
            TombstoneRow(space: space, qid: id, payload: TombstonePayload(id: id, deleted: true, u: nowMs), updated_at: nowMs)
        )

        let (data, resp) = try await session.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            let text = String(data: data, encoding: .utf8)?.prefix(200) ?? ""
            throw SyncError.badResponse(code, String(text))
        }
    }

    func deleteRemoteImages(paths: [String]) async {
        let valid = paths.filter { !$0.isEmpty }
        guard !valid.isEmpty, let url = URL(string: "\(baseURL)/storage/v1/object/\(bucket)") else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "DELETE"
        let delSpace = valid.first?.split(separator: "/").first.map(String.init)
        for (k, v) in baseHeaders(space: delSpace) { req.setValue(v, forHTTPHeaderField: k) }
        req.httpBody = try? JSONEncoder().encode(["prefixes": valid])
        _ = try? await session.data(for: req)
    }

    // MARK: - Realtime WebSocket (Phoenix Broadcast Channels)

    func startRealtime(space: String, onEvent: @escaping @Sendable () -> Void) {
        let trimmed = space.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            stopRealtime()
            return
        }

        let wsBase = baseURL
            .replacingOccurrences(of: "https://", with: "wss://")
            .replacingOccurrences(of: "http://", with: "ws://")
        guard let url = URL(string: "\(wsBase)/realtime/v1/websocket?apikey=\(anonKey)&vsn=1.0.0") else { return }

        let topic = "realtime:cuoti-\(trimmed)"
        let (task, gen, joinRef) = wsLock.withLock { () -> (URLSessionWebSocketTask, Int, Int) in
            heartbeatTask?.cancel()
            receiveTask?.cancel()
            reconnectTask?.cancel()
            wsTask?.cancel(with: .normalClosure, reason: nil)

            connGeneration += 1
            let gen = connGeneration
            manuallyStopped = false
            isSubscribed = false
            activeSpace = trimmed
            activeTopic = topic

            let task = session.webSocketTask(with: url)
            wsTask = task
            refCounter += 1
            return (task, gen, refCounter)
        }

        task.resume()

        let joinPayload: [String: Any] = [
            "topic": topic,
            "event": "phx_join",
            "payload": [
                "config": [
                    "broadcast": [
                        "ack": false,
                        "self": false
                    ]
                ]
            ],
            "ref": "\(joinRef)"
        ]
        sendJSON(joinPayload, generation: gen)

        let hbTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 25_000_000_000)
                guard !Task.isCancelled, let self = self else { break }
                guard let ref = self.nextRefIfActive(generation: gen) else { break }
                self.sendJSON([
                    "topic": "phoenix",
                    "event": "heartbeat",
                    "payload": [:] as [String: Any],
                    "ref": "\(ref)"
                ], generation: gen)
            }
        }

        let rxTask = Task { [weak self] in
            while !Task.isCancelled {
                guard let self = self, self.isActive(generation: gen) else { break }
                do {
                    let message = try await task.receive()
                    switch message {
                    case .string(let text):
                        self.handleIncomingText(text, topic: topic, generation: gen, onEvent: onEvent)
                    default:
                        break
                    }
                } catch {
                    guard !Task.isCancelled, let self = self else { break }
                    let shouldReconnect = self.wsLock.withLock { () -> String? in
                        guard self.connGeneration == gen, !self.manuallyStopped else { return nil }
                        self.isSubscribed = false
                        return self.activeSpace
                    }
                    if let sp = shouldReconnect {
                        let rec = Task { [weak self] in
                            try? await Task.sleep(nanoseconds: 5_000_000_000)
                            guard !Task.isCancelled, let self = self else { return }
                            let stillValid = self.wsLock.withLock {
                                self.connGeneration == gen && !self.manuallyStopped
                            }
                            if stillValid {
                                self.startRealtime(space: sp, onEvent: onEvent)
                            }
                        }
                        self.wsLock.withLock {
                            if self.connGeneration == gen { self.reconnectTask = rec }
                        }
                    }
                    break
                }
            }
        }

        wsLock.withLock {
            if connGeneration == gen {
                heartbeatTask = hbTask
                receiveTask = rxTask
            } else {
                hbTask.cancel()
                rxTask.cancel()
            }
        }
    }

    func sendSyncSignal() {
        let payloadToSend = wsLock.withLock { () -> ([String: Any], Int)? in
            guard !manuallyStopped, let topic = activeTopic, wsTask != nil else { return nil }
            guard isSubscribed else {
                pendingSignal = true
                return nil
            }
            refCounter += 1
            let msg: [String: Any] = [
                "topic": topic,
                "event": "broadcast",
                "payload": [
                    "type": "broadcast",
                    "event": "sync",
                    "payload": ["t": Int64(Date().timeIntervalSince1970 * 1000)]
                ],
                "ref": "\(refCounter)"
            ]
            return (msg, connGeneration)
        }
        if let (msg, gen) = payloadToSend {
            sendJSON(msg, generation: gen)
        }
    }

    func stopRealtime() {
        let tasks = wsLock.withLock { () -> (Task<Void, Never>?, Task<Void, Never>?, Task<Void, Never>?, URLSessionWebSocketTask?) in
            manuallyStopped = true
            isSubscribed = false
            pendingSignal = false
            connGeneration += 1
            let hb = heartbeatTask; heartbeatTask = nil
            let rx = receiveTask; receiveTask = nil
            let rc = reconnectTask; reconnectTask = nil
            let ws = wsTask; wsTask = nil
            activeSpace = nil
            activeTopic = nil
            return (hb, rx, rc, ws)
        }
        tasks.0?.cancel()
        tasks.1?.cancel()
        tasks.2?.cancel()
        tasks.3?.cancel(with: .normalClosure, reason: nil)
    }

    private func handleIncomingText(_ text: String, topic: String, generation: Int, onEvent: @escaping @Sendable () -> Void) {
        guard let data = text.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let event = json["event"] as? String else { return }
        let msgTopic = json["topic"] as? String ?? ""

        if event == "phx_reply" && msgTopic == topic {
            let status = (json["payload"] as? [String: Any])?["status"] as? String
            if status == "ok" {
                let flushPending = wsLock.withLock { () -> Bool in
                    guard connGeneration == generation, !manuallyStopped else { return false }
                    isSubscribed = true
                    if pendingSignal {
                        pendingSignal = false
                        return true
                    }
                    return false
                }
                if flushPending { sendSyncSignal() }
            }
            return
        }

        if event == "broadcast" && msgTopic == topic {
            let innerEvent = (json["payload"] as? [String: Any])?["event"] as? String
            if innerEvent == "sync" {
                onEvent()
            }
        }
    }

    private func isActive(generation: Int) -> Bool {
        wsLock.withLock { connGeneration == generation && !manuallyStopped && wsTask != nil }
    }

    private func nextRefIfActive(generation: Int) -> Int? {
        wsLock.withLock {
            guard connGeneration == generation, !manuallyStopped, wsTask != nil else { return nil }
            refCounter += 1
            return refCounter
        }
    }

    private func sendJSON(_ dict: [String: Any], generation: Int) {
        guard let data = try? JSONSerialization.data(withJSONObject: dict),
              let str = String(data: data, encoding: .utf8) else { return }
        let task = wsLock.withLock { () -> URLSessionWebSocketTask? in
            guard connGeneration == generation, !manuallyStopped else { return nil }
            return wsTask
        }
        task?.send(.string(str)) { _ in }
    }
}
