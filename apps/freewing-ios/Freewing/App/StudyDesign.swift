import SwiftUI

/// Shared visual language for the four tabs and the practice pages they open.
struct StudyBackdrop: View {
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        LinearGradient(colors: scheme == .dark
                       ? [Color(rgb: 0x142237), Color(rgb: 0x0D0F15)]
                       : [Color(rgb: 0xE9F1FF), Color(rgb: 0xF4F6FA)],
                       startPoint: .top, endPoint: UnitPoint(x: 0.5, y: 0.47))
            .ignoresSafeArea()
    }
}

extension Color {
    static let studyPanel = Color(uiColor: UIColor {
        $0.userInterfaceStyle == .dark ? UIColor(red: 0.115, green: 0.13, blue: 0.17, alpha: 1) : .white
    })
}

extension View {
    /// For a List or Form. Each page keeps its native scrolling and swipe actions.
    func studyPage() -> some View {
        listSectionSpacing(16)
            .scrollContentBackground(.hidden)
            .background(StudyBackdrop())
    }

    func studyCard(padding: CGFloat = 16) -> some View {
        self.padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.studyPanel, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
}

struct StudyPrimaryStyle: ButtonStyle {
    @Environment(\.isEnabled) private var enabled
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline).multilineTextAlignment(.center)
            .padding(.horizontal, 14).padding(.vertical, 5)
            .frame(maxWidth: .infinity, minHeight: 50)
            .foregroundStyle(.white).tint(.white)
            .background(enabled ? Color(rgb: 0x1C5CDB) : Color(uiColor: .systemGray),
                        in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .contentShape(Rectangle())
            .opacity(configuration.isPressed ? 0.78 : 1)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

struct StudyIntro: View {
    let tool: StudyTool
    let title: String
    let detail: String
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        let layout = type.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
            : AnyLayout(HStackLayout(spacing: 14))
        layout {
            StudyToolArt(tool: tool)
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.headline)
                Text(detail).font(.subheadline).foregroundStyle(.secondary)
            }
            .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 6)
        .accessibilityElement(children: .combine)
    }
}

struct StudyEmpty: View {
    let title: String
    let detail: String
    let symbol: String
    let tint: Color
    init(_ title: String, _ detail: String, symbol: String, tint: Color = .blue) {
        self.title = title
        self.detail = detail
        self.symbol = symbol
        self.tint = tint
    }
    var body: some View {
        VStack(spacing: 8) {
            Image(systemName: symbol)
                .font(.system(size: 24, weight: .medium)).foregroundStyle(tint)
                .frame(width: 56, height: 56)
                .background(tint.opacity(0.11), in: RoundedRectangle(cornerRadius: 18))
                .padding(.bottom, 6).accessibilityHidden(true)
            Text(title).font(.headline)
            if !detail.isEmpty {
                Text(detail).font(.subheadline).foregroundStyle(.secondary).lineSpacing(2)
            }
        }
        .multilineTextAlignment(.center)
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 8).padding(.vertical, 20)
        .accessibilityElement(children: .combine)
    }
}
