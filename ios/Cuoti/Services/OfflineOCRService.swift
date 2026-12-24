import Foundation
import UIKit
import Vision

struct OfflineOCRResult {
    let rawText: String
    let stem: String
    let options: [String: String]
}

enum OfflineOCRService {
    static func recognizeText(in images: [UIImage]) async throws -> OfflineOCRResult {
        var allLines: [String] = []
        for image in images {
            guard let cgImage = normalizedCGImage(from: image) else { continue }
            let lines = try await recognizeSingle(cgImage: cgImage)
            allLines.append(contentsOf: lines)
        }
        let raw = allLines.joined(separator: "\n")
        return splitStemAndOptions(from: allLines, rawText: raw)
    }

    private static func recognizeSingle(cgImage: CGImage) async throws -> [String] {
        try await withCheckedThrowingContinuation { continuation in
            DispatchQueue.global(qos: .userInitiated).async {
                let request = VNRecognizeTextRequest { req, err in
                    if let err = err {
                        continuation.resume(throwing: err)
                        return
                    }
                    let obs = (req.results as? [VNRecognizedTextObservation]) ?? []
                    let sorted = obs.sorted { a, b in
                        if abs(a.boundingBox.midY - b.boundingBox.midY) > 0.025 {
                            return a.boundingBox.midY > b.boundingBox.midY
                        }
                        return a.boundingBox.minX < b.boundingBox.minX
                    }
                    let lines = sorted.compactMap { $0.topCandidates(1).first?.string.trimmingCharacters(in: .whitespacesAndNewlines) }
                        .filter { !$0.isEmpty }
                    continuation.resume(returning: lines)
                }
                request.recognitionLevel = .accurate
                request.recognitionLanguages = ["zh-Hans", "zh-Hant", "en-US"]
                request.usesLanguageCorrection = true

                let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
                do {
                    try handler.perform([request])
                } catch {
                    continuation.resume(throwing: error)
                }
            }
        }
    }

    private static func normalizedCGImage(from image: UIImage) -> CGImage? {
        if image.imageOrientation == .up, let cg = image.cgImage { return cg }
        let renderer = UIGraphicsImageRenderer(size: image.size)
        let redrawn = renderer.image { _ in
            image.draw(in: CGRect(origin: .zero, size: image.size))
        }
        return redrawn.cgImage
    }

    static func splitStemAndOptions(from lines: [String], rawText: String) -> OfflineOCRResult {
        var stemLines: [String] = []
        var options: [String: String] = [:]
        let optionRegex = try? NSRegularExpression(pattern: #"^[(\[（]?([A-D])[)\]）]?[.、．:：\s]+(.+)$"#)
        let splitInlineRegex = try? NSRegularExpression(pattern: #"(?:^|\s+)([A-D])[.、．:：]\s*"#)

        for line in lines {
            if let inline = splitInlineRegex,
               inline.numberOfMatches(in: line, range: NSRange(line.startIndex..., in: line)) >= 2 {
                let matches = inline.matches(in: line, range: NSRange(line.startIndex..., in: line))
                for (i, m) in matches.enumerated() {
                    guard let kr = Range(m.range(at: 1), in: line),
                          let fullEnd = Range(m.range, in: line)?.upperBound else { continue }
                    let nextStart = (i + 1 < matches.count)
                        ? (Range(matches[i + 1].range, in: line)?.lowerBound ?? line.endIndex)
                        : line.endIndex
                    let val = line[fullEnd..<nextStart].trimmingCharacters(in: .whitespacesAndNewlines)
                    if !val.isEmpty {
                        options[String(line[kr])] = val
                    }
                }
                continue
            }

            if let rx = optionRegex,
               let m = rx.firstMatch(in: line, range: NSRange(line.startIndex..., in: line)),
               let kr = Range(m.range(at: 1), in: line),
               let vr = Range(m.range(at: 2), in: line) {
                options[String(line[kr])] = String(line[vr]).trimmingCharacters(in: .whitespacesAndNewlines)
            } else if options.isEmpty {
                stemLines.append(line)
            } else if let lastKey = CuotiConstants.optionKeys.reversed().first(where: { options[$0] != nil }) {
                options[lastKey] = (options[lastKey] ?? "") + " " + line
            }
        }

        return OfflineOCRResult(
            rawText: rawText,
            stem: stemLines.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines),
            options: options
        )
    }
}
