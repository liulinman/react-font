import SwiftUI

struct WordBrowseControls {
    let position: Int
    let total: Int
    let loading: Bool
    let step: (Int) -> Void
}

struct WordDetailView: View {
    @EnvironmentObject private var api: API
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.colorScheme) private var scheme
    @State private var item: VocabItem
    @State private var editing = false
    @State private var deleted = false
    @State private var errorMessage = ""
    @State private var busy = false
    private let browse: WordBrowseControls?
    private let onChange: (VocabItem?) -> Void
    private var actionsDisabled: Bool { busy || browse?.loading == true }
    private var palette: VocabularyPalette { VocabularyPalette(scheme) }
    private var brand: Color { palette.accent }
    private var ink: Color { palette.ink }
    private var soft: Color { palette.secondary }

    init(item: VocabItem, browse: WordBrowseControls? = nil,
         onChange: @escaping (VocabItem?) -> Void = { _ in }) {
        _item = State(initialValue: item)
        self.browse = browse
        self.onChange = onChange
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                definition
                if item.note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    Button { editing = true } label: {
                        Label("补充例句或笔记", systemImage: "plus")
                            .font(.subheadline.weight(.medium)).frame(minHeight: 44)
                    }
                    .disabled(actionsDisabled)
                    .accessibilityIdentifier("word.detail.addNote")
                } else {
                    example
                }
                mastery
                if !item.image.isEmpty {
                    WordImage(path: item.image)
                        .frame(maxWidth: .infinity)
                        .clipShape(RoundedRectangle(cornerRadius: 14))
                }
                if !item.reference.isEmpty || sourceURL != nil { source }
            }
            .frame(maxWidth: 650, alignment: .leading)
            .padding(.horizontal, 22).padding(.vertical, 20)
            .frame(maxWidth: .infinity)
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { shortcuts }
        .background(palette.surface.ignoresSafeArea())
        .tint(brand)
        .navigationTitle("词条详情")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        .toolbar { Button("编辑") { editing = true }.disabled(actionsDisabled) }
        .sheet(isPresented: $editing, onDismiss: {
            // The sheet owns its dismissal. Pop the detail only after that transition.
            guard deleted else { return }
            dismiss()
            onChange(nil)
        }) {
            WordEditSheet(initial: item, onDeleted: { deleted = true }) { updated in
                item = updated
                onChange(updated)
            }
        }
        .alert("操作未完成", isPresented: Binding(
            get: { !errorMessage.isEmpty },
            set: { if !$0 { errorMessage = "" } }
        )) {
            Button("好", role: .cancel) {}
        } message: { Text(errorMessage) }
    }

    private var definition: some View {
        VStack(alignment: .leading, spacing: 24) {
            let layout = typeSize.isAccessibilitySize
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
                : AnyLayout(HStackLayout(spacing: 10))
            layout {
                VStack(alignment: .leading, spacing: 7) {
                    Text(item.text)
                        .font(item.text.count > 15 ? .title2.bold() : .largeTitle.bold())
                        .foregroundStyle(ink)
                        .environment(\.locale, Locale(identifier: "en_GB"))
                        .accessibilityAddTraits(.isHeader)
                    if !item.phonetic.isEmpty { Text(item.phonetic).foregroundStyle(soft) }
                }
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .textSelection(.enabled)
                PronounceButton(text: item.text, wordID: item.id)
                    .id(item.text)
                    .font(.title3.weight(.medium))
                    .fixedSize()
                    .padding(2)
                    .background(scheme == .dark ? Color(rgb: 0x1E344F) : Color(rgb: 0xEAF2FF), in: Capsule())
                    .accessibilityIdentifier("word.detail.speak")
            }
            let prefix = item.shortLabel.isEmpty ? "" : item.shortLabel + "  "
            (Text(prefix).font(.callout).italic().foregroundColor(brand)
             + Text(item.meaning.isEmpty ? "暂无中文释义" : item.meaning).foregroundColor(ink))
                .font(.title3.weight(.medium)).lineSpacing(5)
                .fixedSize(horizontal: false, vertical: true)
                .textSelection(.enabled)
        }
    }

    private var example: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("例句与笔记").font(.subheadline.weight(.semibold)).accessibilityAddTraits(.isHeader)
            Text(highlightedNote).font(.body).lineSpacing(5)
                .fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
        }
        .foregroundStyle(ink)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(17)
        .background(palette.background,
                    in: RoundedRectangle(cornerRadius: 18))
    }

    private var highlightedNote: AttributedString {
        var result = AttributedString()
        let pattern = "(?<![a-z0-9])" + NSRegularExpression.escapedPattern(for: item.text) + "(?![a-z0-9])"
        let lines = item.note.components(separatedBy: .newlines)
        for (index, line) in lines.enumerated() {
            if index > 0 { result += AttributedString("\n") }
            let chinese = line.range(of: #"^\s*\p{Han}"#, options: .regularExpression) != nil
            var text = AttributedString(line)
            if chinese {
                text.font = .subheadline
                text.foregroundColor = soft
            }
            if !item.text.isEmpty, let match = line.range(of: pattern, options: [.regularExpression, .caseInsensitive]),
               let range = Range(match, in: text) {
                text[range].foregroundColor = brand
                text[range].font = .body.weight(.semibold)
            }
            result += text
        }
        return result
    }

    private var mastery: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("掌握程度").font(.subheadline.weight(.semibold)).foregroundStyle(ink)
                    .accessibilityAddTraits(.isHeader)
                if busy { ProgressView().controlSize(.small) }
            }
            WordLevelSelector(level: item.level) { level in
                guard item.level != level else { return }
                Task { await update(level) }
            }
            .disabled(actionsDisabled)
        }
    }

    private func pager(_ controls: WordBrowseControls) -> some View {
        HStack(spacing: 8) {
            stepButton(controls, previous: true)
            Text(verbatim: "\(controls.position) / \(controls.total)")
                .font(.subheadline.monospacedDigit())
                .foregroundStyle(soft)
                .lineLimit(1).minimumScaleFactor(0.7)
                .layoutPriority(1)
                .accessibilityLabel("第 \(controls.position) 词，共 \(controls.total) 词")
                .accessibilityIdentifier("word.position")
            stepButton(controls, previous: false)
        }
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        .frame(maxWidth: 650)
        .padding(.horizontal, 19)
    }

    private func stepButton(_ controls: WordBrowseControls, previous: Bool) -> some View {
        let title = previous ? "上一词" : "下一词"
        let arrow = Image(systemName: previous ? "chevron.backward" : "chevron.forward")
        return Button {
            controls.step(previous ? -1 : 1)
        } label: {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 5) {
                    if previous { arrow }
                    Text(title)
                    if !previous { arrow }
                }
                .fixedSize()
                arrow
            }
            .font(.subheadline.weight(.medium))
            .frame(minWidth: 44, maxWidth: .infinity, minHeight: 44,
                   alignment: previous ? .leading : .trailing)
            .contentShape(Rectangle())
        }
        .disabled(previous ? controls.position <= 1 : controls.position >= controls.total)
        .accessibilityLabel(title)
        .accessibilityIdentifier(previous ? "word.previous" : "word.next")
    }

    private var shortcuts: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(spacing: 6))
            : AnyLayout(HStackLayout(spacing: 13))
        return VStack(spacing: 0) {
            Divider()
            if let browse, browse.total > 1 {
                pager(browse)
            }
            layout {
                NavigationLink {
                    WordLookupView(initialQuery: item.text)
                } label: {
                    Label("AI 查词", systemImage: "sparkles")
                        .font(.subheadline.weight(.medium))
                        .padding(.horizontal, 6)
                        .frame(minHeight: 48)
                        .contentShape(Rectangle())
                }
                .layoutPriority(1)
                .accessibilityIdentifier("word.detail.lookup")
                NavigationLink {
                    ReviewView(wordIDs: [item.id])
                } label: {
                    Label("默写这个词", systemImage: "pencil.line")
                }
                .buttonStyle(StudyPrimaryStyle())
                .accessibilityIdentifier("word.detail.review")
            }
            .frame(maxWidth: 650)
            .padding(.horizontal, 19)
            .padding(.top, (browse?.total ?? 0) > 1 ? 2 : 12)
            .padding(.bottom, 5)
        }
        .disabled(actionsDisabled)
        .background(Color.studyPanel)
    }

    private var sourceURL: URL? {
        guard let url = URL(string: item.source),
              ["https", "http"].contains(url.scheme?.lowercased() ?? "") else { return nil }
        return url
    }

    private var source: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("来源").font(.subheadline.weight(.semibold)).accessibilityAddTraits(.isHeader)
            if !item.reference.isEmpty {
                Text(item.reference).foregroundStyle(soft).lineSpacing(4).textSelection(.enabled)
            }
            if let url = sourceURL {
                Link(destination: url) {
                    Label("查看原文", systemImage: "arrow.up.right.square")
                        .frame(minHeight: 44)
                }
            }
        }
    }

    @MainActor private func update(_ level: Int) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            _ = try await api.post("/english/updateEnglishWordLevel", ["id": item.id, "englishLevel": level])
            item.level = level
            onChange(item)
        } catch { errorMessage = error.localizedDescription }
    }
}

struct WordLevelSelector: View {
    let level: Int
    let select: (Int) -> Void

    var body: some View {
        WordOptionSelector(options: Vocab.levels, selected: level, idPrefix: "word.level", select: select)
    }
}

struct WordOptionSelector: View {
    let options: [String]
    let selected: Int
    let idPrefix: String
    let select: (Int) -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    private var columnCount: Int {
        if typeSize >= .accessibility3 { return 1 }
        if typeSize >= .xxLarge { return options.count == 4 ? 2 : 1 }
        return max(1, options.count)
    }

    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let columns = Array(repeating: GridItem(.flexible(), spacing: 3), count: columnCount)
        LazyVGrid(columns: columns, spacing: 3) {
            ForEach(options.indices, id: \.self) { index in
                let active = selected == index
                Button { select(index) } label: {
                    Text(options[index])
                        .font(.subheadline.weight(active ? .semibold : .regular))
                        .foregroundStyle(active ? VocabularyPalette(scheme).accent : Color.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.vertical, 5)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .background {
                            if active {
                                RoundedRectangle(cornerRadius: 11)
                                    .fill(Color.studyPanel)
                                    .shadow(color: .black.opacity(0.12), radius: 2, y: 1)
                            }
                        }
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("\(idPrefix).\(index)")
                .accessibilityAddTraits(active ? [.isSelected] : [])
            }
        }
        .padding(3)
        .background(VocabularyPalette(scheme).control,
                    in: RoundedRectangle(cornerRadius: 14))
    }
}

struct WordImage: View {
    let path: String
    var body: some View {
        if let url = URL(string: path), url.scheme?.lowercased() == "https" {
            AsyncImage(url: url) { phase in
                switch phase {
                case .success(let image): image.resizable().scaledToFit().frame(maxHeight: 340)
                case .failure: Label("图片暂不可用", systemImage: "photo")
                default: ProgressView()
                }
            }
        } else {
            Label("暂不支持此图片地址", systemImage: "photo")
        }
    }
}
