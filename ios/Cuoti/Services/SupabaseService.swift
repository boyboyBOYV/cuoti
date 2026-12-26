import Foundation
import Security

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

final class SupabaseService {
    static let shared = SupabaseService()

    private let baseURL = CuotiConstants.supabaseURL
    private let anonKey = CuotiConstants.supabaseAnonKey
    private let table = CuotiConstants.supabaseTable
    private let bucket = CuotiConstants.supabaseBucket
    private let session: URLSession

    private var wsTask: URLSessionWebSocketTask?
    private var heartbeatTask: Task<Void, Never>?
    private var receiveTask: Task<Void, Never>?
    private var activeSpace: String?
    private var refCounter: Int = 1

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

    static func generateSpaceCode(length: Int = 16) -> String {
        let chars = Array("abcdefghijklmnopqrstuvwxyz0123456789")
        var bytes = [UInt8](repeating: 0, count: length)
        let status = SecRandomCopyBytes(kSecRandomDefault, length, &bytes)
        if status == errSecSuccess {
            return String(bytes.map { chars[Int($0) % chars.count] })
        }
        return String((0..<length).map { _ in chars.randomElement()! })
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

    func pullAll(space: String) async throws -> [RemoteQuestionRow] {
        let trimmed = space.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { throw SyncError.missingSpace }

        var all: [RemoteQuestionRow] = []
        var offset = 0
        let pageSize = 500
        let decoder = JSONDecoder()

        while true {
            var comps = URLComponents(string: "\(baseURL)/rest/v1/\(table)")
            comps?.queryItems = [
                URLQueryItem(name: "select", value: "qid,payload,updated_at"),
                URLQueryItem(name: "space", value: "eq.\(trimmed)"),
                URLQueryItem(name: "order", value: "qid.asc"),
                URLQueryItem(name: "offset", value: "\(offset)"),
                URLQueryItem(name: "limit", value: "\(pageSize)")
            ]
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
        var comps = URLComponents(string: "\(baseURL)/rest/v1/\(table)")
        comps?.queryItems = [
            URLQueryItem(name: "select", value: "qid,updated_at"),
            URLQueryItem(name: "space", value: "eq.\(space)"),
            URLQueryItem(name: "limit", value: "5000")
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

        struct RowMeta: Decodable { let qid: String; let updated_at: Int64 }
        let rows = (try? JSONDecoder().decode([RowMeta].self, from: data)) ?? []
        var map: [String: Int64] = [:]
        for r in rows { map[r.qid] = r.updated_at }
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

    func downloadMissingImages(for q: Question, store: LocalStore) async {
        guard let imgs = q.imgs else { return }
        for (key, path) in imgs where !path.isEmpty {
            if store.hasImage(forKey: key) { continue }
            guard let url = URL(string: "\(baseURL)/storage/v1/object/public/\(bucket)/\(path)") else { continue }
            if let (data, resp) = try? await session.data(from: url),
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

    // MARK: - Realtime WebSocket (Phoenix Channels)

    func startRealtime(space: String, onEvent: @escaping @Sendable () -> Void) {
        stopRealtime()
        let trimmed = space.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        activeSpace = trimmed

        let wsBase = baseURL
            .replacingOccurrences(of: "https://", with: "wss://")
            .replacingOccurrences(of: "http://", with: "ws://")
        guard let url = URL(string: "\(wsBase)/realtime/v1/websocket?apikey=\(anonKey)&vsn=1.0.0") else { return }

        let task = session.webSocketTask(with: url)
        wsTask = task
        task.resume()

        // Join postgres_changes channel for cuoti_questions filtered by space
        let topic = "realtime:public:\(table):space=eq.\(trimmed)"
        let joinPayload: [String: Any] = [
            "topic": topic,
            "event": "phx_join",
            "payload": [
                "config": [
                    "postgres_changes": [
                        [
                            "event": "*",
                            "schema": "public",
                            "table": table,
                            "filter": "space=eq.\(trimmed)"
                        ]
                    ]
                ]
            ],
            "ref": "\(nextRef())"
        ]
        sendJSON(joinPayload)

        heartbeatTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 25_000_000_000)
                guard !Task.isCancelled, let self = self else { break }
                self.sendJSON([
                    "topic": "phoenix",
                    "event": "heartbeat",
                    "payload": [:] as [String: Any],
                    "ref": "\(self.nextRef())"
                ])
            }
        }

        receiveTask = Task { [weak self] in
            while !Task.isCancelled, let self = self, let task = self.wsTask {
                do {
                    let message = try await task.receive()
                    switch message {
                    case .string(let text):
                        if text.contains("\"postgres_changes\"") {
                            onEvent()
                        }
                    default:
                        break
                    }
                } catch {
                    if !Task.isCancelled {
                        try? await Task.sleep(nanoseconds: 5_000_000_000)
                        if !Task.isCancelled, let s = self.activeSpace {
                            self.startRealtime(space: s, onEvent: onEvent)
                        }
                    }
                    break
                }
            }
        }
    }

    func stopRealtime() {
        heartbeatTask?.cancel()
        heartbeatTask = nil
        receiveTask?.cancel()
        receiveTask = nil
        wsTask?.cancel(with: .normalClosure, reason: nil)
        wsTask = nil
        activeSpace = nil
    }

    private func nextRef() -> Int {
        refCounter += 1
        return refCounter
    }

    private func sendJSON(_ dict: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: dict),
              let str = String(data: data, encoding: .utf8) else { return }
        wsTask?.send(.string(str)) { _ in }
    }
}
