import SwiftUI

struct StudyFeature: View {
    let title: String
    let caption: String
    let image: String
    let audio: Bool
    @Environment(\.colorScheme) private var mode
    @Environment(\.dynamicTypeSize) private var typeSize

    private var dark: Bool { mode == .dark }
    private var ink: Color {
        if dark { return Color(rgb: audio ? 0xE4EFFF : 0xD7FFF5) }
        return Color(rgb: audio ? 0x142E60 : 0x0C423D)
    }
    private var colors: [Color] {
        if dark {
            return audio ? [Color(rgb: 0x1D3057), Color(rgb: 0x263F76)]
                         : [Color(rgb: 0x13393D), Color(rgb: 0x145453)]
        }
        return audio ? [Color(rgb: 0xE0EAFF), Color(rgb: 0xBCD4FF)]
                     : [Color(rgb: 0xD8F7F2), Color(rgb: 0xA5E8DD)]
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(title).font(.title3.bold())
            Text(caption).font(.footnote.weight(.medium)).opacity(0.78)
            if !typeSize.isAccessibilitySize {
                ZStack(alignment: .bottomLeading) {
                    Image(image)
                        .resizable().scaledToFit()
                        .frame(width: audio ? 104 : 122, height: 102)
                        .shadow(color: Color(rgb: audio ? 0x1747A4 : 0x056556).opacity(dark ? 0.3 : 0.2), radius: 7, y: 7)
                        .offset(x: 8, y: audio ? 1 : 5)
                        .frame(maxWidth: .infinity, alignment: .trailing)
                    Image(systemName: "arrow.right")
                        .font(.system(size: 14, weight: .bold))
                        .frame(width: 30, height: 30)
                        .background(.white.opacity(dark ? 0.14 : 0.8), in: Circle())
                        .padding(.bottom, 2)
                }.accessibilityHidden(true)
            }
        }
        .foregroundStyle(ink)
        .fixedSize(horizontal: false, vertical: true)
        .padding(.horizontal, 16).padding(.top, 16).padding(.bottom, 11)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            ZStack {
                LinearGradient(colors: colors, startPoint: .topLeading, endPoint: .bottomTrailing)
                if !typeSize.isAccessibilitySize {
                    Canvas { ctx, size in
                        // Place the illustration over a sound wave or turning pages.
                        let w = size.width, h = size.height
                        if audio {
                            for (i, height) in [6, 13, 24, 15, 9, 18, 33, 25, 11, 17, 9, 6].enumerated() {
                                let rect = CGRect(x: CGFloat(6 * i) - 1, y: h - 75 - CGFloat(height) / 2,
                                                  width: 3.2, height: CGFloat(height))
                                ctx.fill(Path(roundedRect: rect, cornerRadius: 1.6), with: .color(.white.opacity(dark ? 0.13 : 0.52)))
                            }
                        } else {
                            for i in 0..<4 {
                                let y = h - 64 + CGFloat(i * 8)
                                var path = Path()
                                path.move(to: CGPoint(x: -8, y: y))
                                path.addCurve(to: CGPoint(x: w + 8, y: y - 22),
                                              control1: CGPoint(x: w * 0.32, y: y - 45),
                                              control2: CGPoint(x: w * 0.52, y: y + 24))
                                ctx.stroke(path, with: .color(.white.opacity(dark ? 0.12 : 0.52)), lineWidth: 1.25)
                            }
                        }
                    }
                }
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 23))
    }
}

/// Small, layered illustrations. Each uses the same optical size and light source.
struct StudyToolArt: View {
    let tool: StudyTool
    @Environment(\.colorScheme) private var mode
    private let paper = Color(rgb: 0xFCFEFF)

    var body: some View {
        ZStack {
            switch tool {
            case .listening, .reading:
                Image(tool == .listening ? "ToolHeadphones" : "ToolBook")
                    .resizable().scaledToFit().frame(width: 46, height: 44)
            case .lookup:
                Capsule().fill(gradient(0x689CFF, 0x2651D7))
                    .frame(width: 8, height: 19).rotationEffect(.degrees(-43)).offset(x: 11, y: 12)
                Circle().fill(gradient(0x9FD9FF, 0xE9F3FF))
                    .frame(width: 32, height: 32)
                    .overlay { Circle().strokeBorder(gradient(0x66B4FF, 0x2255DD), lineWidth: 5) }
                    .offset(x: -4, y: -3)
                Image(systemName: "sparkle").font(.system(size: 14, weight: .heavy))
                    .foregroundStyle(.blue).offset(x: -4, y: -4)
                Image(systemName: "sparkle").font(.system(size: 11, weight: .bold))
                    .foregroundStyle(Color(rgb: 0xF4AF31)).offset(x: 14, y: -14)
            case .bulkImport:
                box(36, 27, 6, 0x3FCDB1, 0x0B9977).offset(y: 3)
                box(27, 32, 4, 0xEDFFF8, 0x9EEBD3).rotationEffect(.degrees(10)).offset(x: 2, y: -2)
                box(39, 23, 6, 0x61E6CD, 0x08AE8B).offset(y: 7)
                Image(systemName: "arrow.down").font(.system(size: 16, weight: .heavy))
                    .offset(y: 6)
            case .review:
                box(30, 36, 6, 0xFFDB73, 0xF7992C).rotationEffect(.degrees(-8)).offset(x: -2)
                box(25, 29, 4, 0xFFFEF4, 0xFFF5D8).rotationEffect(.degrees(-8)).offset(x: -2)
                VStack(alignment: .leading, spacing: 4) {
                    ForEach([14, 10, 7], id: \.self) { width in
                        Capsule().fill(Color(rgb: 0xF7BA58)).frame(width: CGFloat(width), height: 2.2)
                    }
                }.rotationEffect(.degrees(-8)).offset(x: -4, y: -2)
                pencil.rotationEffect(.degrees(35)).offset(x: 10, y: 2)
            case .map:
                HStack(spacing: 0) {
                    box(13, 32, 3, 0xC2AAFF, 0x8972ED).offset(y: 2)
                    box(12, 32, 2, 0x896DE8, 0x6340CB).offset(y: 5)
                    box(13, 32, 3, 0xC7ADFF, 0x8D75EB).offset(y: 2)
                }.scaleEffect(y: 0.83)
                Image(systemName: "mappin.circle.fill").font(.system(size: 25, weight: .semibold))
                    .symbolRenderingMode(.palette).foregroundStyle(paper, Color(rgb: 0x7241DF))
                    .offset(x: 2, y: -7)
            case .scenes:
                box(37, 31, 11, 0xAE87FD, 0x7350D9).offset(y: -2)
                RoundedRectangle(cornerRadius: 2).fill(Color(rgb: 0x7751E2))
                    .frame(width: 10, height: 12).rotationEffect(.degrees(35)).offset(x: -7, y: 11)
                HStack(spacing: 2.7) {
                    ForEach(Array([7, 14, 20, 12, 6].enumerated()), id: \.offset) { _, length in
                        Capsule().frame(width: 2.8, height: CGFloat(length))
                    }
                }.offset(y: -2)
            case .intensive:
                box(30, 36, 6, 0x83C8FF, 0x2976ED).rotationEffect(.degrees(9)).offset(x: 3, y: -1)
                box(31, 36, 6, 0x58ADFF, 0x235EE1).rotationEffect(.degrees(-6)).offset(x: -2, y: 1)
                VStack(alignment: .leading, spacing: 4) {
                    Capsule().frame(width: 18, height: 2.6)
                    Capsule().frame(width: 13, height: 2.6)
                    Capsule().fill(Color(rgb: 0xFFDF83)).frame(width: 18, height: 4.5)
                }.rotationEffect(.degrees(-6)).offset(x: -2, y: 1)
            case .journal:
                Image(systemName: "square.and.pencil").font(.largeTitle).foregroundStyle(.blue)
            case .notes:
                box(32, 37, 7, 0xFDC96C, 0xF98438)
                HStack(spacing: 6) {
                    ForEach(0..<3, id: \.self) { _ in
                        Capsule().fill(Color(rgb: 0xB86135)).frame(width: 3.5, height: 8)
                    }
                }.offset(y: -16)
                VStack(alignment: .leading, spacing: 5) {
                    Capsule().frame(width: 18, height: 3)
                    Capsule().frame(width: 12, height: 3)
                }.offset(y: 2)
            case .books:
                box(33, 36, 6, 0x3DD6C2, 0x07897F)
                box(30, 32, 4, 0xF7FFFA, 0xBAEFE6).offset(x: 1, y: -1)
                box(32, 33, 6, 0x55DEBE, 0x0FAB98).offset(x: -1, y: -2)
                Capsule().fill(Color(rgb: 0x03786D).opacity(0.55)).frame(width: 2, height: 29)
                    .offset(x: -10, y: -2)
                Image(systemName: "bookmark.fill").font(.system(size: 16, weight: .bold))
                    .offset(x: 4, y: -11)
            case .jobs, .history, .overwrites:
                let icon = tool == .jobs ? "list.bullet.rectangle.fill"
                    : (tool == .history ? "chart.bar.fill" : "square.stack.3d.up.fill")
                Image(systemName: icon)
                    .font(.system(size: 31, weight: .semibold))
                    .foregroundStyle(gradient(0x66B4FF, 0x2255DD))
            }
        }
        .foregroundStyle(paper).frame(width: 46, height: 46)
        .shadow(color: Color(rgb: 0x152A55).opacity(mode == .dark ? 0.18 : 0.09), radius: 3, y: 3)
        .accessibilityHidden(true)
    }

    private var pencil: some View {
        VStack(spacing: 0) {
            box(8, 5, 2, 0xF87154, 0xEC5037)
            Rectangle().fill(paper).frame(width: 8, height: 2)
            Rectangle().fill(gradient(0xFFBF38, 0xF67225)).frame(width: 8, height: 20)
            Image(systemName: "arrowtriangle.down.fill").font(.system(size: 8))
                .foregroundStyle(Color(rgb: 0x854229))
        }.shadow(color: .brown.opacity(0.14), radius: 1, x: -1, y: 1)
    }

    private func gradient(_ top: UInt32, _ bottom: UInt32) -> LinearGradient {
        LinearGradient(colors: [Color(rgb: top), Color(rgb: bottom)], startPoint: .topLeading, endPoint: .bottomTrailing)
    }

    private func box(_ width: CGFloat, _ height: CGFloat, _ corner: CGFloat, _ top: UInt32, _ bottom: UInt32) -> some View {
        RoundedRectangle(cornerRadius: corner).fill(gradient(top, bottom))
            .frame(width: width, height: height)
    }
}
