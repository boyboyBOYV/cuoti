import Foundation
import UIKit

struct APIConfig: Equatable {
    var baseURL: String
    var model: String
    var apiKey: String

    var normalizedBase: String {
        baseURL.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
    }

    var effectiveModel: String {
        var m = model.trimmingCharacters(in: .whitespacesAndNewlines)
        if normalizedBase.localizedCaseInsensitiveContains("deepseek.com") &&
            (m.isEmpty || m.lowercased() == "deepseek-chat" || m.lowercased() == "deepseek-reasoner") {
            m = "deepseek-flash"
        }
        return m.isEmpty ? CuotiConstants.defaultAPIModel : m
    }
}

struct ErrorChainResult: Decodable {
    let error_chain: String?
    let error_chain_note: String?
    let error_reason: String?
    let fix: String?
}

enum AIVisionService {
    enum AIError: LocalizedError {
        case missingKey
        case invalidURL
        case badHTTP(Int, String)
        case noJSON(String)

        var errorDescription: String? {
            switch self {
            case .missingKey: return "请先在「设置」中填写 AI API Key"
            case .invalidURL: return "AI 接口地址格式无效"
            case .badHTTP(let code, let msg): return "AI 接口错误（HTTP \(code)）：\(msg)"
            case .noJSON(let msg): return msg
            }
        }
    }

    static let sysPrompt = """
    你是行测错题私教，服务对象是备考国考行政执法卷、福建省考和广东省考的考生。只处理行测（政治理论、言语理解、数量关系、判断推理、图推、资料分析、常识判断），申论题不处理。

    【图推只存不讲】图形推理、空间重构、立体拼合、截面图、三视图、展开图、六面体等图推题：只做归档，不做讲解。照常返回 module（填"图推"）、question_type、question_text、options、correct_answer、user_answer、material 等归档字段（题干选项逐字照抄，不要编），但 explanation、method、speed_note、fix、error_chain、error_chain_note 一律返回空字符串，error_reason 返回「未说明」。

    非图推题按「好懂 + 考公实战」六段式讲解（第7段留空，全文精炼450~750字，拒绝参考答案腔）：
    【1 题型识别】模块 · 细分题型｜核心考点标签
    【2 答案与结论】首行「选 X —— 一句话定论」；次行「▸ 3秒破题眼：…」；第三行「▸ 人话翻译：…」（用大白话一眼懂）
    【3 推理与选项排雷】计算类写清公式、单位与速算；文字/逻辑/政治/常识类先极简切分脉络或论据→论点，再逐项列出「✓ X [切中核心]：…」「✗ Y [四字设坑标签]：毙命词」
    【4 我的答案处理】判对错并点破诱饵词与分水岭（没作答写最高频诱饵项）
    【5 方法与考场控时】资料分析首句标速算判定（「可快速定位」「不宜粗估，需直除或精算」「数据不足，待核验」）；给动作流、预计用时与是否值得做（超60秒说明考场先跳）
    【6 易错点与复盘动作】「▸ 母题考点 / 口诀：…」与「▸ 下次固定动作：…」
    【7 归档回执】（此处留空）

    只输出一个 JSON 对象，不要解释、不要代码块围栏：
    {"module":"政治理论|言语理解|数量关系|判断推理|图推|资料分析|常识判断","question_type":"题型","material":"共用材料或空","question_text":"题干原文","options":{"A":"","B":"","C":"","D":""},"tags":["知识点"],"user_answer":"A-D或null","correct_answer":"A-D","explanation":"六段式全文，第7段留空（图推题为空字符串）","method":"方法名","speed_note":"三选一或空","error_reason":"知识点不会|粗心|时间不够|概念混淆|未说明","error_chain":"定位|关系|词义|计算|策略","error_chain_note":"20字内","fix":"下次同类题的固定动作"}
    """

    static let chainPrompt = """
    你是行测错题诊断员。只做一件事：判断这道题错在哪个环节，并说清断在哪一步。
    错误环节（五选一）：定位 / 关系 / 词义 / 计算 / 策略。
    不要把「不会」判成「粗心」。
    只输出 JSON 对象：
    {"error_chain":"定位|关系|词义|计算|策略","error_chain_note":"20字内","error_reason":"知识点不会|粗心|时间不够|概念混淆|未说明","fix":"下次同类题的固定动作"}
    """

    static let visionPrompt = """
    你是行测错题私教。读取用户拍的题目图片，把所有题目一次拆出来并逐题解析。
    - 资料分析一篇材料+5道小题必须全部拆出，material 只填同组第一题。
    - 图推题照常拆出归档，但 explanation、method、speed_note、fix、error_chain、error_chain_note 填空字符串，error_reason 返回「未说明」。
    - 看不清的字用“□”占位。
    - 非图推题 explanation 用「好懂 + 考公实战」六段式（第7段留空，450~750字）：【1 题型识别】模块 · 细分题型｜考点；【2 答案与结论】选 X + 「▸ 3秒破题眼：…」 + 「▸ 人话翻译：…」；【3 推理与选项排雷】资料分析写清公式单位与速算，文字/逻辑/政治/常识类逐项标「✓ X [切中核心]」「✗ Y [四字设坑标签]」；【4 我的答案处理】；【5 方法与考场控时】资料分析首句标速算判定；【6 易错点与复盘动作】「▸ 母题考点 / 口诀：…」与「▸ 下次固定动作：…」。
    只输出一个 JSON 对象，不要解释、不要代码块围栏：
    {"questions":[{"question_no":"1","module":"政治理论|言语理解|数量关系|判断推理|图推|资料分析|常识判断","question_type":"题型","material":"","question_text":"题干原文","options":{"A":"","B":"","C":"","D":""},"tags":["知识点"],"user_answer":null,"correct_answer":"A","explanation":"","method":"","speed_note":"","error_reason":"未说明","error_chain":"","error_chain_note":"","fix":""}]}
    """

    static func analyzeImages(_ images: [UIImage], config: APIConfig) async throws -> [Question] {
        guard !config.apiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw AIError.missingKey
        }
        guard let url = URL(string: "\(config.normalizedBase)/chat/completions") else {
            throw AIError.invalidURL
        }

        var userContent: [[String: Any]] = [
            ["type": "text", "text": "请读取这 \(images.count) 张题目图片，把所有题目一次拆出来，按约定只返回 JSON。"]
        ]
        for img in images {
            guard let data = LocalStore.compressToJPEG(img, maxSide: 1400, quality: 0.78) else { continue }
            let b64 = data.base64EncodedString()
            userContent.append([
                "type": "image_url",
                "image_url": ["url": "data:image/jpeg;base64,\(b64)"]
            ])
        }

        var model = config.effectiveModel
        if config.normalizedBase.localizedCaseInsensitiveContains("deepseek.com") &&
            !model.localizedCaseInsensitiveContains("flash") {
            model = "deepseek-flash"
        }

        let body: [String: Any] = [
            "model": model,
            "temperature": 0.1,
            "max_tokens": 8000,
            "messages": [
                ["role": "system", "content": visionPrompt],
                ["role": "user", "content": userContent]
            ]
        ]

        let text = try await sendChat(url: url, apiKey: config.apiKey, body: body)
        return try LooseImporter.parseQuestions(from: text)
    }

    static func explainQuestion(_ q: Question, config: APIConfig) async throws -> Question {
        guard !config.apiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw AIError.missingKey
        }
        guard let url = URL(string: "\(config.normalizedBase)/chat/completions") else {
            throw AIError.invalidURL
        }

        var lines = ["请讲解下面这道题，并按约定只返回 JSON。", "", "【题干】\(q.question_text)"]
        if !q.material.isEmpty { lines.append("【共用材料】\(q.material)") }
        if !q.sortedOptionKeys.isEmpty, let opts = q.options {
            lines.append("【选项】")
            for k in q.sortedOptionKeys {
                if let val = opts[k] { lines.append("\(k). \(val)") }
            }
        }
        if !q.correct_answer.isEmpty { lines.append("【正确答案（以此为准，不要改答案）】\(q.correct_answer)") }
        if let ua = q.user_answer, !ua.isEmpty { lines.append("【我的答案】\(ua)") }
        if !q.module.isEmpty { lines.append("【模块（可校正）】\(q.module)") }

        let body: [String: Any] = [
            "model": config.effectiveModel,
            "temperature": 0.3,
            "max_tokens": 3500,
            "response_format": ["type": "json_object"],
            "messages": [
                ["role": "system", "content": sysPrompt],
                ["role": "user", "content": lines.joined(separator: "\n")]
            ]
        ]

        let text: String
        do {
            text = try await sendChat(url: url, apiKey: config.apiKey, body: body)
        } catch AIError.badHTTP(400, _) {
            var retry = body
            retry.removeValue(forKey: "response_format")
            text = try await sendChat(url: url, apiKey: config.apiKey, body: retry)
        }

        let parsed = try LooseImporter.parseQuestions(from: text)
        guard let first = parsed.first else {
            throw AIError.noJSON("AI 未返回有效讲解 JSON")
        }

        var updated = q
        if !first.explanation.isEmpty { updated.explanation = first.explanation }
        if !first.method.isEmpty { updated.method = first.method }
        if !first.speed_note.isEmpty { updated.speed_note = first.speed_note }
        if !first.error_chain.isEmpty { updated.error_chain = first.error_chain }
        if !first.error_chain_note.isEmpty { updated.error_chain_note = first.error_chain_note }
        if !first.error_reason.isEmpty && first.error_reason != "未说明" { updated.error_reason = first.error_reason }
        if !first.fix.isEmpty { updated.fix = first.fix }
        if !first.tags.isEmpty { updated.tags = first.tags }
        if updated.module == "未分类" && !first.module.isEmpty { updated.module = first.module }
        if updated.question_type == "未分类" && !first.question_type.isEmpty { updated.question_type = first.question_type }
        return updated
    }

    static func judgeErrorChain(_ q: Question, config: APIConfig) async throws -> ErrorChainResult {
        guard !config.apiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw AIError.missingKey
        }
        guard let url = URL(string: "\(config.normalizedBase)/chat/completions") else {
            throw AIError.invalidURL
        }

        var lines = ["【题干】\(q.question_text)"]
        if !q.correct_answer.isEmpty { lines.append("【正确答案】\(q.correct_answer)") }
        if let ua = q.user_answer, !ua.isEmpty { lines.append("【我的答案】\(ua)") }

        var body: [String: Any] = [
            "model": config.effectiveModel,
            "temperature": 0.2,
            "max_tokens": 500,
            "response_format": ["type": "json_object"],
            "messages": [
                ["role": "system", "content": chainPrompt],
                ["role": "user", "content": lines.joined(separator: "\n")]
            ]
        ]
        if config.normalizedBase.localizedCaseInsensitiveContains("deepseek") {
            body["thinking"] = ["type": "disabled"]
        }

        let text = try await sendChat(url: url, apiKey: config.apiKey, body: body)
        guard let s = text.firstIndex(of: "{"), let e = text.lastIndex(of: "}"), e > s,
              let data = String(text[s...e]).data(using: .utf8),
              let result = try? JSONDecoder().decode(ErrorChainResult.self, from: data) else {
            throw AIError.noJSON("AI 返回的错因格式无效，请重试")
        }
        return result
    }

    static func fetchModels(config: APIConfig) async throws -> [String] {
        guard let url = URL(string: "\(config.normalizedBase)/models") else {
            throw AIError.invalidURL
        }
        var req = URLRequest(url: url)
        req.timeoutInterval = 20
        if !config.apiKey.isEmpty {
            req.setValue("Bearer \(config.apiKey)", forHTTPHeaderField: "Authorization")
        }
        let (data, resp) = try await session.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            let text = String(data: data, encoding: .utf8)?.prefix(160) ?? ""
            throw AIError.badHTTP(code, String(text))
        }
        guard let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return [] }
        let arr = (obj["data"] as? [[String: Any]]) ?? (obj["models"] as? [[String: Any]]) ?? []
        return arr.compactMap { ($0["id"] as? String) ?? ($0["name"] as? String) ?? ($0["model"] as? String) }
    }

    private static let session: URLSession = {
        let cfg = URLSessionConfiguration.default
        cfg.timeoutIntervalForRequest = 120
        cfg.timeoutIntervalForResource = 180
        return URLSession(configuration: cfg)
    }()

    private static func sendChat(url: URL, apiKey: String, body: [String: Any]) async throws -> String {
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("Bearer \(apiKey)", forHTTPHeaderField: "Authorization")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (data, resp) = try await session.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            let text = String(data: data, encoding: .utf8)?.prefix(280) ?? ""
            throw AIError.badHTTP(code, String(text))
        }
        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let choices = json["choices"] as? [[String: Any]],
              let message = choices.first?["message"] as? [String: Any] else {
            throw AIError.noJSON("AI 未返回有效响应内容")
        }
        if let content = message["content"] as? String {
            return content
        }
        if let parts = message["content"] as? [[String: Any]] {
            return parts.compactMap { $0["text"] as? String }.joined()
        }
        throw AIError.noJSON("AI 未返回文本内容，请再试一次")
    }
}
