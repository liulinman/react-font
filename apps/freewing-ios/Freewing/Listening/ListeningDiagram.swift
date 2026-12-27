import SwiftUI
import UIKit

/// The server supplies a coordinate plan, including letter markers, rather than an image.
struct ListeningProjection {
    let stretch: CGFloat
    let size: CGSize
    init(_ map: J) {
        let paths = map["paths"].array
        stretch = !paths.isEmpty && paths.allSatisfy {
            $0["from"]["x"].double == $0["to"]["x"].double || $0["from"]["y"].double == $0["to"]["y"].double
        } ? 1.4 : 1
        size = CGSize(width: 100 * stretch + 19, height: 108)
    }
    func point(_ item: J) -> CGPoint {
        CGPoint(x: CGFloat(item["x"].double) * stretch + 9, y: item["y"].double + 2)
    }
}

struct ListeningDiagram: View {
    let map: J
    let correct: String
    let incorrect: String
    let compactHeight: CGFloat?
    let selected: String
    let expanded: Bool
    @State private var command = 0
    @State private var factor: CGFloat = 1
    var body: some View {
        let size = ListeningProjection(map).size
        VStack(spacing: 5) {
            ListeningZoomMap(map: map, correct: correct, incorrect: incorrect, selected: selected, command: command, factor: factor)
                .aspectRatio(size.width / size.height, contentMode: .fit)
                .frame(maxWidth: compactHeight.map { $0 * size.width / size.height } ?? .infinity)
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .overlay { RoundedRectangle(cornerRadius: 10).stroke(.quaternary).allowsHitTesting(false) }
            if expanded && compactHeight == nil {
                ViewThatFits(in: .horizontal) {
                    HStack {
                        mapAction.fixedSize()
                        Spacer()
                        zoomButtons
                    }
                    VStack(spacing: 4) {
                        mapAction
                        zoomButtons
                    }
                }
            }
        }
        .frame(maxWidth: .infinity)
    }

    @ViewBuilder private var mapAction: some View {
        Text("双指缩放 · 双击复位").font(.caption).foregroundStyle(.secondary)
    }

    private var zoomButtons: some View {
        HStack(spacing: 8) {
            Button { factor = 0.66; command += 1 } label: {
                Image(systemName: "minus.magnifyingglass").frame(width: 44, height: 44).contentShape(Rectangle())
            }.accessibilityLabel("缩小地图")
            Button { factor = 0; command += 1 } label: {
                Text("复位").font(.subheadline).frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
            }
            .accessibilityIdentifier("listening.detail.reset")
            Button { factor = 1.5; command += 1 } label: {
                Image(systemName: "plus.magnifyingglass").frame(width: 44, height: 44).contentShape(Rectangle())
            }.accessibilityLabel("放大地图")
                .accessibilityIdentifier("listening.detail.zoom")
        }
    }
}

private struct ListeningZoomMap: UIViewRepresentable {
    let map: J
    let correct: String
    let incorrect: String
    let selected: String
    let command: Int
    let factor: CGFloat

    func makeUIView(context: Context) -> PlanViewport { PlanViewport(frame: .zero) }
    func updateUIView(_ view: PlanViewport, context: Context) {
        view.update(map: map, correct: correct, incorrect: incorrect, selected: selected)
        if view.lastCommand != command {
            view.lastCommand = command
            view.zoom(factor)
        }
    }
}

private final class PlanViewport: UIScrollView, UIScrollViewDelegate {
    let plan = UIImageView()
    var lastCommand = 0
    private var current = J(NSNull())
    private var highlight = ""
    private var wrong = ""
    private var choice = ""
    private var fitted = CGSize.zero

    override init(frame: CGRect) {
        super.init(frame: frame)
        minimumZoomScale = 1
        maximumZoomScale = 4
        delegate = self
        backgroundColor = .white
        bouncesZoom = false
        contentInsetAdjustmentBehavior = .never
        addSubview(plan)
        let tap = UITapGestureRecognizer(target: self, action: #selector(reset))
        tap.numberOfTapsRequired = 2
        addGestureRecognizer(tap)
    }
    required init?(coder: NSCoder) { nil }
    override func layoutSubviews() {
        super.layoutSubviews()
        guard bounds.width > 0, bounds.height > 0, bounds.size != fitted else { return }
        fitted = bounds.size
        setZoomScale(1, animated: false)
        plan.frame = CGRect(origin: .zero, size: fitted)
        contentSize = fitted
    }

    func viewForZooming(in scrollView: UIScrollView) -> UIView? { plan }

    func update(map: J, correct: String, incorrect: String, selected: String) {
        guard current != map || highlight != correct || wrong != incorrect || choice != selected else { return }
        if current != map { setZoomScale(1, animated: false) }
        highlight = correct
        wrong = incorrect
        choice = selected
        current = map
        let projection = ListeningProjection(map)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 10
        format.opaque = true
        plan.image = UIGraphicsImageRenderer(size: projection.size, format: format).image { context in
            render(map, projection, context.cgContext)
        }
        plan.isAccessibilityElement = true
        let legend = map["landmarks"].array.map { $0["label"].string }.joined(separator: ", ")
        plan.accessibilityLabel = legend.isEmpty ? "地图" : "地图，地标 \(legend)"
        if !correct.isEmpty {
            plan.accessibilityValue = "参考位置 \(correct)" + (incorrect.isEmpty ? "" : "，选择位置 \(incorrect)")
        } else {
            plan.accessibilityValue = selected.isEmpty ? nil : "当前标记 \(selected)"
        }
        let focusID = correct.isEmpty ? selected : correct
        if zoomScale > 1, let marker = map["nodes"].array.first(where: { $0.id == focusID }) {
            let target = projection.point(marker)
            let rect = CGRect(x: contentSize.width * target.x / projection.size.width - bounds.width / 2,
                              y: contentSize.height * target.y / projection.size.height - bounds.height / 2,
                              width: bounds.width, height: bounds.height)
            scrollRectToVisible(rect, animated: !UIAccessibility.isReduceMotionEnabled)
        }
    }

    @objc private func reset() { setZoomScale(1, animated: !UIAccessibility.isReduceMotionEnabled) }

    func zoom(_ factor: CGFloat) {
        let value = min(max(zoomScale * factor, minimumZoomScale), maximumZoomScale)
        let focusID = highlight.isEmpty ? choice : highlight
        let center: CGPoint
        if value > zoomScale, let marker = current["nodes"].array.first(where: { $0.id == focusID }) {
            let projection = ListeningProjection(current)
            let target = projection.point(marker)
            center = CGPoint(x: plan.bounds.width * target.x / projection.size.width,
                             y: plan.bounds.height * target.y / projection.size.height)
        } else {
            center = convert(CGPoint(x: bounds.midX, y: bounds.midY), to: plan)
        }
        let width = bounds.width / value, height = bounds.height / value
        zoom(to: CGRect(x: center.x - width / 2, y: center.y - height / 2, width: width, height: height), animated: !UIAccessibility.isReduceMotionEnabled)
    }

    private func render(_ map: J, _ geometry: ListeningProjection, _ context: CGContext) {
        UIColor.white.setFill()
        context.fill(CGRect(origin: .zero, size: geometry.size))
        let lines = UIBezierPath()
        lines.lineCapStyle = .round
        for path in map["paths"].array {
            lines.move(to: geometry.point(path["from"]))
            lines.addLine(to: geometry.point(path["to"]))
        }
        UIColor.black.setStroke()
        lines.lineWidth = 3.6
        lines.stroke()
        UIColor.white.setStroke()
        lines.lineWidth = 2.85
        lines.stroke()
        for mark in map["landmarks"].array {
            landmark(mark["label"].string, at: geometry.point(mark))
        }
        for marker in map["nodes"].array {
            let pt = geometry.point(marker)
            let color: UIColor
            if marker.id == highlight { color = .systemGreen }
            else if marker.id == wrong { color = .systemRed }
            else if marker.id == choice { color = .systemBlue }
            else { color = .black }
            let box = UIBezierPath(roundedRect: CGRect(x: pt.x - 4.3, y: pt.y - 4.3, width: 8.6, height: 8.6), cornerRadius: 1)
            box.lineWidth = color == .black ? 0.44 : 0.85
            UIColor.white.setFill()
            box.fill()
            color.withAlphaComponent(color == .black ? 0 : 0.2).setFill()
            box.fill()
            color.setStroke()
            box.stroke()
            label(marker.id, at: pt, size: 5.4, width: 8, bold: true)
        }
    }

    private func label(_ text: String, at pt: CGPoint, size: CGFloat, width: CGFloat, bold: Bool) {
        let word = text as NSString
        var attributes: [NSAttributedString.Key: Any] = [.font: UIFont.systemFont(ofSize: size, weight: bold ? .bold : .regular), .foregroundColor: UIColor.black]
        let original = word.size(withAttributes: attributes).width
        if original > width {
            attributes[.font] = UIFont.systemFont(ofSize: size * width / original, weight: bold ? .bold : .regular)
        }
        let box = word.size(withAttributes: attributes)
        let rect = CGRect(x: pt.x - box.width / 2, y: pt.y - box.height / 2, width: box.width, height: box.height)
        if !bold { UIColor.white.setFill(); UIRectFill(rect.insetBy(dx: -0.1, dy: 0)) }
        word.draw(at: rect.origin, withAttributes: attributes)
    }

    private func landmark(_ name: String, at point: CGPoint) {
        let x = point.x, y = point.y
        if name.lowercased() == "north" {
            label("N", at: CGPoint(x: x, y: y - 2.2), size: 3, width: 6, bold: true)
            let north = UIBezierPath()
            north.move(to: CGPoint(x: x, y: y+6))
            north.addLine(to: point)
            north.move(to: CGPoint(x: x-1.2, y: y+2))
            north.addLine(to: point)
            north.addLine(to: CGPoint(x: x+1.2, y: y+2))
            UIColor.black.setStroke()
            north.lineWidth = 0.38
            north.stroke()
            return
        }
        UIColor.black.setFill()
        UIRectFill(CGRect(x: x-0.85, y: y-0.85, width: 1.7, height: 1.7))
        var lines: [String] = []
        for word in name.split(whereSeparator: \.isWhitespace) {
            if let previous = lines.last, previous.count + word.count < (x <= 19 ? 10 : 13) {
                lines[lines.count-1] += " " + word
            } else { lines.append(String(word)) }
        }
        let gap: CGFloat = x <= 19 ? 8 : 5
        let height = CGFloat(lines.count - 1) * 4
        let top = y + gap + height <= 106 ? y + gap - 1.2 : y - 3.2 - height
        for (i, line) in lines.enumerated() {
            label(line, at: CGPoint(x: x, y: top + 4 * CGFloat(i)), size: 4.1, width: 21, bold: false)
        }
    }
}
