import SwiftUI
import UIKit
import PencilKit

enum ScratchTool: String, CaseIterable {
    case pen
    case eraser
    case lasso
}

/// 原生 PencilKit 零延迟草稿纸（阅后即焚：切题或关闭二刷自动彻底清空，绝不落盘或同步云端）
struct PencilCanvasContainer: View {
    @Binding var paperTheme: PaperTheme
    let clearTrigger: UUID
    var transparentBackground: Bool = false

    @State private var selectedTool: ScratchTool = .pen
    @State private var selectedColorIndex: Int = 0
    @State private var selectedWidthIndex: Int = 1
    @State private var vectorEraser: Bool = true
    @State private var allowFingerDrawing: Bool = UIDevice.current.userInterfaceIdiom != .pad
    @State private var undoTrigger: UUID = UUID()
    @State private var redoTrigger: UUID = UUID()
    @State private var manualClearTrigger: UUID = UUID()

    private let inkPalette: [(name: String, uiColor: UIColor, color: Color)] = [
        ("墨黑", UIColor(red: 0.09, green: 0.145, blue: 0.243, alpha: 1), Color(red: 0.09, green: 0.145, blue: 0.243)),
        ("钢笔蓝", UIColor(red: 0.129, green: 0.361, blue: 0.910, alpha: 1), Color(red: 0.129, green: 0.361, blue: 0.910)),
        ("批改红", UIColor(red: 0.863, green: 0.235, blue: 0.290, alpha: 1), Color(red: 0.863, green: 0.235, blue: 0.290))
    ]
    private let strokeWidths: [CGFloat] = [2.2, 3.4, 5.0]

    private var currentPKTool: PKTool {
        switch selectedTool {
        case .pen:
            return PKInkingTool(.pen, color: inkPalette[selectedColorIndex].uiColor, width: strokeWidths[selectedWidthIndex])
        case .eraser:
            return vectorEraser ? PKEraserTool(.vector) : PKEraserTool(.bitmap)
        case .lasso:
            return PKLassoTool()
        }
    }

    var body: some View {
        ZStack(alignment: .bottom) {
            ZStack {
                if !transparentBackground {
                    paperTheme.color
                    // Subtle dot-grid paper pattern
                    Canvas { context, size in
                        let step: CGFloat = 24
                        let dotColor = paperTheme == .beige
                            ? Color(red: 0.65, green: 0.56, blue: 0.42).opacity(0.18)
                            : Color.gray.opacity(0.16)
                        var x: CGFloat = step
                        while x < size.width {
                            var y: CGFloat = step
                            while y < size.height {
                                let rect = CGRect(x: x - 0.8, y: y - 0.8, width: 1.6, height: 1.6)
                                context.fill(Path(ellipseIn: rect), with: .color(dotColor))
                                y += step
                            }
                            x += step
                        }
                    }
                    .allowsHitTesting(false)
                }

                PKCanvasRepresentable(
                    tool: currentPKTool,
                    allowFingerDrawing: allowFingerDrawing,
                    resetToken: clearTrigger,
                    manualClearToken: manualClearTrigger,
                    undoToken: undoTrigger,
                    redoToken: redoTrigger,
                    onEraseFinished: {
                        if selectedTool == .eraser {
                            selectedTool = .pen
                            Haptics.selection()
                        }
                    }
                )
            }

            // Floating Glassmorphic Toolbar
            floatingToolbar
                .padding(.horizontal, 12)
                .padding(.bottom, 12)
        }
        .clipShape(RoundedRectangle(cornerRadius: transparentBackground ? 0 : 16, style: .continuous))
        .onChange(of: clearTrigger) { _, _ in
            selectedTool = .pen
        }
    }

    private var floatingToolbar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                // Tool selector
                toolButton(.pen, icon: "pencil.tip", label: "钢笔")
                toolButton(.eraser, icon: "eraser.fill", label: vectorEraser ? "整笔擦" : "像素擦")
                toolButton(.lasso, icon: "lasso", label: "套索")

                Divider().frame(height: 22)

                if selectedTool == .pen {
                    // 3 Colors
                    ForEach(inkPalette.indices, id: \.self) { idx in
                        Button {
                            selectedColorIndex = idx
                            Haptics.selection()
                        } label: {
                            Circle()
                                .fill(inkPalette[idx].color)
                                .frame(width: 22, height: 22)
                                .overlay(
                                    Circle().stroke(Color.primary, lineWidth: selectedColorIndex == idx ? 2.5 : 0)
                                        .padding(-3)
                                )
                        }
                        .accessibilityLabel(inkPalette[idx].name)
                    }

                    Divider().frame(height: 22)

                    // 3 Stroke widths
                    ForEach(strokeWidths.indices, id: \.self) { idx in
                        Button {
                            selectedWidthIndex = idx
                            Haptics.selection()
                        } label: {
                            Circle()
                                .fill(selectedWidthIndex == idx ? Color.accentColor : Color.secondary.opacity(0.6))
                                .frame(width: 6 + CGFloat(idx) * 4, height: 6 + CGFloat(idx) * 4)
                                .frame(width: 26, height: 26)
                                .background(selectedWidthIndex == idx ? Color.accentColor.opacity(0.14) : Color.clear, in: Circle())
                        }
                        .accessibilityLabel("粗细 \(idx + 1)")
                    }
                } else if selectedTool == .eraser {
                    Button {
                        vectorEraser.toggle()
                        Haptics.selection()
                    } label: {
                        Text(vectorEraser ? "整笔擦" : "像素擦")
                            .font(.caption.weight(.semibold))
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                            .background(Color.accentColor.opacity(0.15), in: Capsule())
                    }
                }

                Divider().frame(height: 22)

                // Undo / Redo / Clear
                Button {
                    undoTrigger = UUID()
                    Haptics.light()
                } label: {
                    Image(systemName: "arrow.uturn.backward")
                        .frame(width: 30, height: 30)
                }
                .accessibilityLabel("撤销")

                Button {
                    redoTrigger = UUID()
                    Haptics.light()
                } label: {
                    Image(systemName: "arrow.uturn.forward")
                        .frame(width: 30, height: 30)
                }
                .accessibilityLabel("重做")

                Button(role: .destructive) {
                    manualClearTrigger = UUID()
                    Haptics.medium()
                } label: {
                    Image(systemName: "trash")
                        .foregroundStyle(.red)
                        .frame(width: 30, height: 30)
                }
                .accessibilityLabel("清屏")

                Divider().frame(height: 22)

                // Finger / Pencil toggle
                Button {
                    allowFingerDrawing.toggle()
                    Haptics.selection()
                } label: {
                    Image(systemName: allowFingerDrawing ? "hand.draw.fill" : "applepencil")
                        .foregroundStyle(allowFingerDrawing ? Color.accentColor : Color.primary)
                        .frame(width: 30, height: 30)
                }
                .accessibilityLabel(allowFingerDrawing ? "手指可写" : "仅 Apple Pencil")

                // Paper Theme toggle
                if !transparentBackground {
                    Button {
                        paperTheme = (paperTheme == .white) ? .beige : .white
                        Haptics.selection()
                    } label: {
                        Circle()
                            .fill(paperTheme.color)
                            .frame(width: 22, height: 22)
                            .overlay(Circle().stroke(Color.secondary.opacity(0.5), lineWidth: 1))
                            .frame(width: 30, height: 30)
                    }
                    .accessibilityLabel("切换纸底")
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 7)
        }
        .background(.ultraThinMaterial, in: Capsule())
        .overlay(Capsule().stroke(Color.primary.opacity(0.1), lineWidth: 0.6))
        .shadow(color: .black.opacity(0.12), radius: 12, y: 4)
    }

    private func toolButton(_ tool: ScratchTool, icon: String, label: String) -> some View {
        Button {
            selectedTool = tool
            Haptics.selection()
        } label: {
            Image(systemName: icon)
                .font(.system(size: 16, weight: .medium))
                .foregroundStyle(selectedTool == tool ? Color.white : Color.primary)
                .frame(width: 32, height: 32)
                .background(selectedTool == tool ? Color.accentColor : Color.clear, in: Circle())
        }
        .accessibilityLabel(label)
    }
}

private struct PKCanvasRepresentable: UIViewRepresentable {
    let tool: PKTool
    let allowFingerDrawing: Bool
    let resetToken: UUID
    let manualClearToken: UUID
    let undoToken: UUID
    let redoToken: UUID
    let onEraseFinished: () -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(
            resetToken: resetToken,
            manualClearToken: manualClearToken,
            undoToken: undoToken,
            redoToken: redoToken,
            onEraseFinished: onEraseFinished
        )
    }

    func makeUIView(context: Context) -> PKCanvasView {
        let canvas = PKCanvasView()
        canvas.delegate = context.coordinator
        canvas.backgroundColor = .clear
        canvas.isOpaque = false
        canvas.tool = tool
        canvas.drawingPolicy = allowFingerDrawing ? .anyInput : .pencilOnly
        canvas.alwaysBounceVertical = false
        canvas.alwaysBounceHorizontal = false
        canvas.showsVerticalScrollIndicator = false
        canvas.showsHorizontalScrollIndicator = false
        return canvas
    }

    func updateUIView(_ canvas: PKCanvasView, context: Context) {
        context.coordinator.onEraseFinished = onEraseFinished
        canvas.tool = tool
        let desiredPolicy: PKCanvasViewDrawingPolicy = allowFingerDrawing ? .anyInput : .pencilOnly
        if canvas.drawingPolicy != desiredPolicy {
            canvas.drawingPolicy = desiredPolicy
        }

        if context.coordinator.resetToken != resetToken {
            context.coordinator.resetToken = resetToken
            canvas.drawing = PKDrawing()
            canvas.undoManager?.removeAllActions()
        }
        if context.coordinator.manualClearToken != manualClearToken {
            context.coordinator.manualClearToken = manualClearToken
            canvas.drawing = PKDrawing()
            canvas.undoManager?.removeAllActions()
        }
        if context.coordinator.undoToken != undoToken {
            context.coordinator.undoToken = undoToken
            canvas.undoManager?.undo()
        }
        if context.coordinator.redoToken != redoToken {
            context.coordinator.redoToken = redoToken
            canvas.undoManager?.redo()
        }
    }

    final class Coordinator: NSObject, PKCanvasViewDelegate {
        var resetToken: UUID
        var manualClearToken: UUID
        var undoToken: UUID
        var redoToken: UUID
        var onEraseFinished: () -> Void
        private var erasedInCurrentStroke = false

        init(
            resetToken: UUID,
            manualClearToken: UUID,
            undoToken: UUID,
            redoToken: UUID,
            onEraseFinished: @escaping () -> Void
        ) {
            self.resetToken = resetToken
            self.manualClearToken = manualClearToken
            self.undoToken = undoToken
            self.redoToken = redoToken
            self.onEraseFinished = onEraseFinished
        }

        func canvasViewDidBeginUsingTool(_ canvasView: PKCanvasView) {
            erasedInCurrentStroke = false
        }

        func canvasViewDrawingDidChange(_ canvasView: PKCanvasView) {
            if canvasView.tool is PKEraserTool {
                erasedInCurrentStroke = true
            }
        }

        func canvasViewDidEndUsingTool(_ canvasView: PKCanvasView) {
            if canvasView.tool is PKEraserTool && erasedInCurrentStroke {
                erasedInCurrentStroke = false
                DispatchQueue.main.async { [weak self] in
                    self?.onEraseFinished()
                }
            }
        }
    }
}
