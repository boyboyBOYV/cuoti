import SwiftUI

struct StructuredExplanationView: View {
    let text: String
    var isTuTui: Bool = false

    private struct Section: Identifiable {
        let id = UUID()
        let number: String?
        let title: String?
        let body: String
    }

    var body: some View {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty {
            Text(isTuTui ? "图推题 · 只存原图与答案，不附文字解析" : "暂无详细解析")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 4)
        } else {
            let sections = Self.parseSections(trimmed)
            if sections.count == 1 && sections[0].number == nil {
                linesView(sections[0].body)
            } else {
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(sections) { sec in
                        VStack(alignment: .leading, spacing: 6) {
                            if let num = sec.number, let title = sec.title {
                                HStack(spacing: 8) {
                                    Text(num)
                                        .font(.caption2.weight(.bold))
                                        .foregroundStyle(.white)
                                        .frame(width: 20, height: 20)
                                        .background(Color.accentColor, in: Circle())
                                    Text(title)
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(.primary)
                                }
                            }
                            linesView(sec.body)
                        }
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color(.tertiarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func linesView(_ bodyText: String) -> some View {
        let rawLines = bodyText
            .components(separatedBy: .newlines)
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
        VStack(alignment: .leading, spacing: 6) {
            ForEach(Array(rawLines.enumerated()), id: \.offset) { _, line in
                lineView(line)
            }
        }
    }

    @ViewBuilder
    private func lineView(_ line: String) -> some View {
        if Self.matchesPrefix(line, pattern: "^(?:▸\\s*)?3秒破题眼[：:]") {
            calloutView(line, tint: .orange, icon: "bolt.fill")
        } else if Self.matchesPrefix(line, pattern: "^(?:▸\\s*)?人话翻译[：:]") {
            calloutView(line, tint: .blue, icon: "bubble.left.fill")
        } else if Self.matchesPrefix(line, pattern: "^(?:▸\\s*老坑联动[：:]|⚠️)") ||
                    line.contains("老坑预警") ||
                    line.contains("答案存疑") {
            calloutView(line, tint: .red, icon: "exclamationmark.triangle.fill")
        } else if Self.matchesPrefix(line, pattern: "^(?:[-•*]\\s*)?✓") {
            optionRowView(line.replacingOccurrences(of: "^[-•*]\\s*", with: "", options: .regularExpression), isPositive: true)
        } else if Self.matchesPrefix(line, pattern: "^(?:[-•*]\\s*)?✗") {
            optionRowView(line.replacingOccurrences(of: "^[-•*]\\s*", with: "", options: .regularExpression), isPositive: false)
        } else {
            markdownText(line)
                .font(.subheadline)
                .lineSpacing(3.5)
                .foregroundStyle(.primary)
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func calloutView(_ line: String, tint: Color, icon: String) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: icon)
                .font(.caption)
                .foregroundStyle(tint)
                .padding(.top, 2)
            markdownText(line)
                .font(.subheadline)
                .lineSpacing(3)
                .foregroundStyle(.primary)
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .background(tint.opacity(0.09), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .stroke(tint.opacity(0.22), lineWidth: 0.8)
        )
    }

    private func optionRowView(_ line: String, isPositive: Bool) -> some View {
        let tint: Color = isPositive ? .green : .red
        let split = Self.splitOptionMarker(line, symbol: isPositive ? "✓" : "✗")
        return HStack(alignment: .top, spacing: 6) {
            if let marker = split.marker {
                Text(marker)
                    .font(.caption.weight(.bold))
                    .foregroundStyle(tint)
                    .padding(.top, 1)
                markdownText(split.rest)
                    .font(.subheadline)
                    .lineSpacing(3)
                    .textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                markdownText(line)
                    .font(.subheadline)
                    .lineSpacing(3)
                    .foregroundStyle(.primary)
                    .textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .background(tint.opacity(0.07), in: RoundedRectangle(cornerRadius: 9, style: .continuous))
    }

    private func markdownText(_ raw: String) -> Text {
        if let attr = try? AttributedString(
            markdown: raw,
            options: AttributedString.MarkdownParsingOptions(interpretedSyntax: .inlineOnlyPreservingWhitespace)
        ) {
            return Text(attr)
        }
        return Text(raw)
    }

    private static func matchesPrefix(_ line: String, pattern: String) -> Bool {
        line.range(of: pattern, options: .regularExpression) != nil
    }

    private static func splitOptionMarker(_ line: String, symbol: String) -> (marker: String?, rest: String) {
        let escaped = NSRegularExpression.escapedPattern(for: symbol)
        let pattern = "^(\(escaped)\\s*[A-H]?(?:\\s*\\[[^\\]]+\\])?)(.*)$"
        guard let regex = try? NSRegularExpression(pattern: pattern),
              let match = regex.firstMatch(in: line, range: NSRange(line.startIndex..., in: line)),
              let r1 = Range(match.range(at: 1), in: line),
              let r2 = Range(match.range(at: 2), in: line) else {
            return (nil, line)
        }
        return (String(line[r1]), String(line[r2]))
    }

    private static func parseSections(_ text: String) -> [Section] {
        guard let regex = try? NSRegularExpression(pattern: "【(\\d+)\\s*([^】]+)】") else {
            return [Section(number: nil, title: nil, body: text)]
        }
        let matches = regex.matches(in: text, range: NSRange(text.startIndex..., in: text))
        guard !matches.isEmpty else {
            return [Section(number: nil, title: nil, body: text)]
        }

        var result: [Section] = []
        if let firstRange = Range(matches[0].range, in: text) {
            let lead = String(text[..<firstRange.lowerBound]).trimmingCharacters(in: .whitespacesAndNewlines)
            if !lead.isEmpty {
                result.append(Section(number: nil, title: nil, body: lead))
            }
        }

        for i in matches.indices {
            let m = matches[i]
            guard let fullRange = Range(m.range, in: text),
                  let numRange = Range(m.range(at: 1), in: text),
                  let titleRange = Range(m.range(at: 2), in: text) else { continue }
            let num = String(text[numRange])
            let title = String(text[titleRange]).trimmingCharacters(in: .whitespacesAndNewlines)
            let bodyEnd: String.Index
            if i + 1 < matches.count, let nextRange = Range(matches[i + 1].range, in: text) {
                bodyEnd = nextRange.lowerBound
            } else {
                bodyEnd = text.endIndex
            }
            let body = String(text[fullRange.upperBound..<bodyEnd]).trimmingCharacters(in: .whitespacesAndNewlines)
            if body.isEmpty && num == "7" { continue }
            result.append(Section(number: num, title: title, body: body))
        }
        return result.isEmpty ? [Section(number: nil, title: nil, body: text)] : result
    }
}
