import SwiftUI

enum StudyTool: String, Hashable, Identifiable {
    case listening, reading, jobs
    case lookup, bulkImport, review, map
    case scenes, intensive, notes, books, journal
    case history, overwrites

    var id: Self { self }

    var title: String {
        switch self {
        case .listening: "雅思听力"
        case .reading: "阅读练习"
        case .jobs: "任务中心"
        case .lookup: "AI 查词"
        case .bulkImport: "批量导入"
        case .review: "默写复习"
        case .map: "记忆地图"
        case .scenes: "场景听力"
        case .intensive: "文章精读"
        case .notes: "知识笔记"
        case .journal: "英文日记"
        case .books: "复习手册"
        case .history: "默写记录"
        case .overwrites: "覆盖统计"
        }
    }

    @ViewBuilder var destination: some View {
        switch self {
        case .jobs: ListeningTasksView()
        case .listening: ListeningView()
        case .reading: ReadingView()
        case .lookup: WordLookupView()
        case .bulkImport: WordBulkImportView()
        case .review: ReviewView()
        case .map: MemoryMapView()
        case .scenes: SceneListeningView()
        case .intensive: IntensiveReadingView()
        case .notes: KnowledgeNotesView()
        case .journal: JournalPage()
        case .books: WordBooksView()
        case .history: ProgressHistoryView()
        case .overwrites: WordOverwriteStatsView()
        }
    }
}

struct TaskCenterLabel: View {
    @EnvironmentObject private var jobs: ListeningJobs
    @Environment(\.colorScheme) private var scheme
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: "list.bullet.rectangle").font(.body.weight(.semibold))
            if typeSize < .xxLarge { Text("任务中心").font(.subheadline.weight(.medium)).lineLimit(1) }
            if jobs.activeCount > 0 {
                Text(jobs.activeCount, format: .number).monospacedDigit().font(.caption.bold())
                    .padding(.horizontal, 6).frame(minHeight: 20)
                    .foregroundStyle(.white).background(.blue, in: Capsule())
            }
        }
        .foregroundStyle(scheme == .dark ? Color(rgb: 0x9CC4FF) : Color(rgb: 0x2559B0))
        .padding(.horizontal, 13).frame(minHeight: 38)
        .background(Color.studyPanel, in: Capsule())
        .frame(minWidth: 44, minHeight: 44)
        .fixedSize(horizontal: true, vertical: false)
    }
}

struct Toolbox: View {
    @EnvironmentObject private var jobs: ListeningJobs
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        GeometryReader { proxy in
            let width = min(proxy.size.width, 670)
            let narrow = width < 350 || typeSize >= .xxLarge
            let single = typeSize.isAccessibilitySize
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    header
                    LazyVGrid(columns: columns(narrow ? 1 : 2), spacing: 12) {
                        feature(.listening, caption: "专项与整卷模拟", art: "ToolHeadphones")
                        feature(.reading, caption: "自主与限时练习", art: "ToolBook")
                    }
                    section("词汇与复习") {
                        shortcuts([.lookup, .bulkImport, .review, .map], count: single ? 1 : narrow ? 2 : 4)
                    }
                    section("听读与笔记") {
                        record(.journal, symbol: "square.and.pencil", tint: .blue)
                        shortcuts([.scenes, .intensive, .notes, .books], count: single ? 1 : narrow ? 2 : 4)
                    }
                    section("记录与统计") {
                        LazyVGrid(columns: columns(narrow ? 1 : 2), spacing: 12) {
                            record(.history, symbol: "chart.bar.fill", tint: .blue)
                            record(.overwrites, symbol: "square.stack.3d.up.fill", tint: .indigo)
                        }
                    }
                }
                .padding(.horizontal, width < 380 ? 16 : 20)
                .padding(.top, 12).padding(.bottom, 22)
                .frame(width: width).frame(maxWidth: .infinity)
            }
        }
        .background(StudyBackdrop())
        .navigationTitle("学习工具")
        .toolbar(.hidden, for: .navigationBar)
        .navigationDestination(for: StudyTool.self) { $0.destination }
    }

    private func columns(_ count: Int) -> [GridItem] {
        Array(repeating: GridItem(.flexible(), spacing: 12), count: count)
    }

    private var header: some View {
        HStack {
            Text("学习工具").font(.system(.largeTitle, weight: .bold))
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 4)
            link(.jobs) { TaskCenterLabel() }
            .accessibilityValue(jobs.activeCount == 0 ? "" : "\(jobs.activeCount) 项进行中")
        }
    }

    private func section<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 11) {
            Text(title).font(.system(.title3, weight: .bold)).accessibilityAddTraits(.isHeader)
            content()
        }
    }

    private func link<Label: View>(_ tool: StudyTool, @ViewBuilder label: () -> Label) -> some View {
        NavigationLink(value: tool) { label().contentShape(Rectangle()) }
            .buttonStyle(ToolPressStyle())
            .accessibilityLabel(tool.title)
            .accessibilityIdentifier("tools." + tool.rawValue)
    }

    private func feature(_ tool: StudyTool, caption: String, art: String) -> some View {
        link(tool) {
            StudyFeature(title: tool.title, caption: caption, image: art, audio: tool == .listening)
        }
        .accessibilityHint(caption)
    }

    private func shortcuts(_ tools: [StudyTool], count: Int) -> some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 0), count: count), spacing: 10) {
            ForEach(tools) { tool in
                link(tool) {
                    let layout = count == 1
                        ? AnyLayout(HStackLayout(spacing: 14))
                        : AnyLayout(VStackLayout(spacing: 8))
                    layout {
                        StudyToolArt(tool: tool)
                        Text(tool.title).font(.subheadline.weight(.medium))
                            .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                        if count == 1 { Spacer(minLength: 0) }
                    }
                    .frame(maxWidth: .infinity, minHeight: 74)
                }
            }
        }
        .padding(.horizontal, count == 1 ? 18 : 6)
        .padding(.vertical, 14)
        .background(Color.studyPanel, in: RoundedRectangle(cornerRadius: 22))
    }

    private func record(_ tool: StudyTool, symbol: String, tint: Color) -> some View {
        link(tool) {
            HStack(spacing: 9) {
                Image(systemName: symbol)
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(tint)
                    .frame(width: 32, height: 32)
                    .background(tint.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
                Text(tool.title).font(.callout.weight(.medium)).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.caption.weight(.semibold)).foregroundStyle(.tertiary)
            }
            .padding(.horizontal, 13).padding(.vertical, 14)
            .background(Color.studyPanel, in: RoundedRectangle(cornerRadius: 18))
        }
    }
}

struct ToolPressStyle: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(configuration.isPressed ? 0.7 : 1)
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.97 : 1)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.14), value: configuration.isPressed)
    }
}

extension Color {
    init(rgb: UInt32) {
        self.init(red: Double(rgb >> 16 & 255) / 255,
                  green: Double(rgb >> 8 & 255) / 255, blue: Double(rgb & 255) / 255)
    }
}
