import SwiftUI
import UIKit

/// 交互式框选裁切视图（支持四角拖拽与整框平移，真实像素坐标输出）
struct ImageCropView: View {
    let image: UIImage
    let title: String
    let onDone: (UIImage) -> Void
    let onSkip: () -> Void

    // Normalized crop rect in [0, 1]
    @State private var cropRect = CGRect(x: 0.05, y: 0.05, width: 0.90, height: 0.90)
    @State private var dragStartRect: CGRect?

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button("整页使用") {
                    onSkip()
                }
                .font(.subheadline)
                Spacer()
                Text(title)
                    .font(.headline)
                Spacer()
                Button("重置") {
                    withAnimation(.spring(response: 0.25)) {
                        cropRect = CGRect(x: 0.05, y: 0.05, width: 0.90, height: 0.90)
                    }
                }
                .font(.subheadline)
            }
            .padding()
            .background(.bar)

            GeometryReader { geo in
                let fitRect = aspectFitRect(imageSize: image.size, in: geo.size)
                let box = CGRect(
                    x: fitRect.minX + cropRect.minX * fitRect.width,
                    y: fitRect.minY + cropRect.minY * fitRect.height,
                    width: cropRect.width * fitRect.width,
                    height: cropRect.height * fitRect.height
                )

                ZStack {
                    Color.black
                    Image(uiImage: image)
                        .resizable()
                        .scaledToFit()
                        .frame(width: fitRect.width, height: fitRect.height)
                        .position(x: fitRect.midX, y: fitRect.midY)

                    // Dimmed mask outside crop rect
                    Path { p in
                        p.addRect(fitRect)
                        p.addRect(box)
                    }
                    .fill(Color.black.opacity(0.45), style: FillStyle(eoFill: true))
                    .allowsHitTesting(false)

                    // Crop box border + drag to move
                    Rectangle()
                        .stroke(Color.accentColor, lineWidth: 2)
                        .frame(width: box.width, height: box.height)
                        .position(x: box.midX, y: box.midY)
                        .contentShape(Rectangle())
                        .gesture(
                            DragGesture()
                                .onChanged { value in
                                    if dragStartRect == nil { dragStartRect = cropRect }
                                    guard let base = dragStartRect, fitRect.width > 0, fitRect.height > 0 else { return }
                                    let dx = value.translation.width / fitRect.width
                                    let dy = value.translation.height / fitRect.height
                                    let nx = max(0, min(1 - base.width, base.minX + dx))
                                    let ny = max(0, min(1 - base.height, base.minY + dy))
                                    cropRect = CGRect(x: nx, y: ny, width: base.width, height: base.height)
                                }
                                .onEnded { _ in dragStartRect = nil }
                        )

                    // 4 draggable corners
                    cornerHandle(at: CGPoint(x: box.minX, y: box.minY), corner: .topLeft, fitRect: fitRect)
                    cornerHandle(at: CGPoint(x: box.maxX, y: box.minY), corner: .topRight, fitRect: fitRect)
                    cornerHandle(at: CGPoint(x: box.minX, y: box.maxY), corner: .bottomLeft, fitRect: fitRect)
                    cornerHandle(at: CGPoint(x: box.maxX, y: box.maxY), corner: .bottomRight, fitRect: fitRect)
                }
            }

            Button {
                let cropped = crop(image: image, normalizedRect: cropRect)
                onDone(cropped)
            } label: {
                Text("确认裁切")
                    .font(.headline)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(Color.accentColor, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .foregroundStyle(.white)
            }
            .padding()
            .background(.bar)
        }
    }

    private enum Corner { case topLeft, topRight, bottomLeft, bottomRight }

    private func cornerHandle(at point: CGPoint, corner: Corner, fitRect: CGRect) -> some View {
        Circle()
            .fill(.white)
            .frame(width: 24, height: 24)
            .overlay(Circle().stroke(Color.accentColor, lineWidth: 3))
            .shadow(radius: 3)
            .position(point)
            .gesture(
                DragGesture()
                    .onChanged { value in
                        if dragStartRect == nil { dragStartRect = cropRect }
                        guard let base = dragStartRect, fitRect.width > 0, fitRect.height > 0 else { return }
                        let minSize: CGFloat = 0.12
                        let dx = value.translation.width / fitRect.width
                        let dy = value.translation.height / fitRect.height

                        var x1 = base.minX
                        var y1 = base.minY
                        var x2 = base.maxX
                        var y2 = base.maxY

                        switch corner {
                        case .topLeft:
                            x1 = max(0, min(x2 - minSize, base.minX + dx))
                            y1 = max(0, min(y2 - minSize, base.minY + dy))
                        case .topRight:
                            x2 = min(1, max(x1 + minSize, base.maxX + dx))
                            y1 = max(0, min(y2 - minSize, base.minY + dy))
                        case .bottomLeft:
                            x1 = max(0, min(x2 - minSize, base.minX + dx))
                            y2 = min(1, max(y1 + minSize, base.maxY + dy))
                        case .bottomRight:
                            x2 = min(1, max(x1 + minSize, base.maxX + dx))
                            y2 = min(1, max(y1 + minSize, base.maxY + dy))
                        }
                        cropRect = CGRect(x: x1, y: y1, width: x2 - x1, height: y2 - y1)
                    }
                    .onEnded { _ in dragStartRect = nil }
            )
    }

    private func aspectFitRect(imageSize: CGSize, in container: CGSize) -> CGRect {
        guard imageSize.width > 0, imageSize.height > 0, container.width > 0, container.height > 0 else {
            return CGRect(origin: .zero, size: container)
        }
        let scale = min(container.width / imageSize.width, container.height / imageSize.height)
        let w = imageSize.width * scale
        let h = imageSize.height * scale
        return CGRect(x: (container.width - w) / 2, y: (container.height - h) / 2, width: w, height: h)
    }

    private func crop(image: UIImage, normalizedRect r: CGRect) -> UIImage {
        let size = image.size
        let renderer = UIGraphicsImageRenderer(size: size)
        let upright = renderer.image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }
        guard let cg = upright.cgImage else { return image }
        let pxW = CGFloat(cg.width)
        let pxH = CGFloat(cg.height)
        let pixelRect = CGRect(
            x: (r.minX * pxW).rounded(),
            y: (r.minY * pxH).rounded(),
            width: max(1, (r.width * pxW).rounded()),
            height: max(1, (r.height * pxH).rounded())
        ).intersection(CGRect(x: 0, y: 0, width: pxW, height: pxH))
        guard let cropped = cg.cropping(to: pixelRect) else { return image }
        return UIImage(cgImage: cropped, scale: 1.0, orientation: .up)
    }
}
