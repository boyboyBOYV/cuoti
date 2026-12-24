import Foundation
import UIKit

enum PDFExporter {
    struct Options {
        var title: String = "行测错题打印卷"
        var includeExplanation: Bool = true
        var includeImages: Bool = true
    }

    static func generatePDF(
        questions: [Question],
        options: Options = Options(),
        imageProvider: ((String) -> UIImage?)? = nil
    ) -> URL? {
        guard !questions.isEmpty else { return nil }

        let pageWidth: CGFloat = 595.2   // A4 pt
        let pageHeight: CGFloat = 841.8
        let margin: CGFloat = 40
        let contentWidth = pageWidth - margin * 2
        let pageRect = CGRect(x: 0, y: 0, width: pageWidth, height: pageHeight)

        let titleFont = UIFont.systemFont(ofSize: 20, weight: .bold)
        let subFont = UIFont.systemFont(ofSize: 10.5, weight: .regular)
        let headFont = UIFont.systemFont(ofSize: 11.5, weight: .semibold)
        let bodyFont = UIFont.systemFont(ofSize: 11, weight: .regular)
        let smallFont = UIFont.systemFont(ofSize: 10, weight: .regular)

        let bodyColor = UIColor(white: 0.12, alpha: 1)
        let mutedColor = UIColor(white: 0.45, alpha: 1)
        let accentColor = UIColor(red: 0.0, green: 0.48, blue: 1.0, alpha: 1)

        let renderer = UIGraphicsPDFRenderer(bounds: pageRect)
        let data = renderer.pdfData { ctx in
            var y: CGFloat = margin
            var pageNo = 0

            func startNewPage() {
                ctx.beginPage()
                pageNo += 1
                y = margin
                let footer = "错题本 · \(options.title)  |  第 \(pageNo) 页" as NSString
                let attrs: [NSAttributedString.Key: Any] = [.font: smallFont, .foregroundColor: mutedColor]
                let fSize = footer.size(withAttributes: attrs)
                footer.draw(at: CGPoint(x: (pageWidth - fSize.width) / 2, y: pageHeight - 28), withAttributes: attrs)
            }

            func ensureSpace(_ height: CGFloat) {
                if y + height > pageHeight - 46 {
                    startNewPage()
                }
            }

            func drawText(_ text: String, font: UIFont, color: UIColor, indent: CGFloat = 0, spacing: CGFloat = 6) {
                guard !text.isEmpty else { return }
                let para = NSMutableParagraphStyle()
                para.lineSpacing = 3.5
                let attrs: [NSAttributedString.Key: Any] = [
                    .font: font,
                    .foregroundColor: color,
                    .paragraphStyle: para
                ]
                let w = contentWidth - indent
                let maxRect = CGSize(width: w, height: .greatestFiniteMagnitude)
                let rect = (text as NSString).boundingRect(with: maxRect, options: [.usesLineFragmentOrigin, .usesFontLeading], attributes: attrs, context: nil)
                ensureSpace(min(rect.height + spacing, pageHeight - 100))
                let drawRect = CGRect(x: margin + indent, y: y, width: w, height: rect.height + 4)
                (text as NSString).draw(in: drawRect, withAttributes: attrs)
                y += rect.height + spacing
            }

            func drawDivider() {
                ensureSpace(14)
                let path = UIBezierPath()
                path.move(to: CGPoint(x: margin, y: y))
                path.addLine(to: CGPoint(x: pageWidth - margin, y: y))
                UIColor(white: 0.85, alpha: 1).setStroke()
                path.lineWidth = 0.6
                path.stroke()
                y += 10
            }

            startNewPage()
            drawText(options.title, font: titleFont, color: bodyColor, spacing: 4)
            drawText("生成日期：\(DateHelper.todayString())    共 \(questions.count) 题", font: subFont, color: mutedColor, spacing: 10)
            drawDivider()

            var seenSets = Set<String>()

            for (idx, q) in questions.enumerated() {
                ensureSpace(90)
                let header = "\(idx + 1). [\(q.module)\(q.question_type.isEmpty || q.question_type == "未分类" ? "" : " · \(q.question_type)")]"
                drawText(header, font: headFont, color: accentColor, spacing: 4)

                // Shared material once per set_id
                if !q.material.isEmpty {
                    let setKey = q.set_id ?? q.id
                    if !seenSets.contains(setKey) {
                        seenSets.insert(setKey)
                        drawText("【共用材料】\n\(q.material)", font: smallFont, color: mutedColor, indent: 8, spacing: 6)
                    }
                }

                // Original images
                if options.includeImages, let provider = imageProvider {
                    var renderedKeys = Set<String>()
                    for key in q.effectivePageKeys {
                        if renderedKeys.contains(key) { continue }
                        renderedKeys.insert(key)
                        guard let img = provider(key), img.size.width > 0, img.size.height > 0 else { continue }
                        let maxH: CGFloat = 220
                        let scale = min(contentWidth / img.size.width, maxH / img.size.height, 1.0)
                        let w = img.size.width * scale
                        let h = img.size.height * scale
                        ensureSpace(h + 10)
                        img.draw(in: CGRect(x: margin, y: y, width: w, height: h))
                        y += h + 8
                    }
                }

                drawText(q.question_text.isEmpty ? "（见上方原图）" : q.question_text, font: bodyFont, color: bodyColor, spacing: 5)

                if let opts = q.options {
                    for k in q.sortedOptionKeys {
                        if let val = opts[k], !val.isEmpty {
                            drawText("\(k). \(val)", font: bodyFont, color: bodyColor, indent: 12, spacing: 3)
                        }
                    }
                    y += 3
                }

                drawDivider()
            }

            // Answer & Analysis Appendix
            if options.includeExplanation {
                startNewPage()
                drawText("答案与解析", font: titleFont, color: bodyColor, spacing: 8)
                drawDivider()
                for (idx, q) in questions.enumerated() {
                    ensureSpace(50)
                    var titleLine = "\(idx + 1). 答案：\(q.correct_answer.isEmpty ? "未填" : q.correct_answer)"
                    if let ua = q.user_answer, !ua.isEmpty {
                        titleLine += "    我的作答：\(ua)"
                    }
                    if !q.error_reason.isEmpty && q.error_reason != "未说明" {
                        titleLine += "    错因：\(q.error_reason)"
                    }
                    drawText(titleLine, font: headFont, color: bodyColor, spacing: 4)
                    if !q.explanation.isEmpty {
                        drawText(q.explanation, font: smallFont, color: mutedColor, indent: 8, spacing: 4)
                    }
                    if !q.fix.isEmpty {
                        drawText("固定动作：\(q.fix)", font: smallFont, color: accentColor, indent: 8, spacing: 6)
                    }
                    drawDivider()
                }
            }
        }

        let filename = "cuoti-print-\(DateHelper.todayString()).pdf"
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(filename)
        do {
            try data.write(to: url, options: .atomic)
            return url
        } catch {
            return nil
        }
    }
}
