import SwiftUI

struct WordLibraryView: View {
    @EnvironmentObject private var api: API
    @Environment(\.dynamicTypeSize) private var size
    @Environment(\.colorScheme) private var scheme
    @Environment(\.verticalSizeClass) private var verticalSize
    @State private var afterFilter: Route?
    @State private var query: VocabQuery
    @State private var rows: [J] = []
    @State private var page = 0
    @State private var total = 0
    @State private var more = false
    @State private var loading = true
    @State private var errorMessage = ""
    @State private var current = UUID()
    @State private var retryPage = 1
    @State private var detailID: String?
    @State private var showingDetail = false
    @State private var resumeList = false
    @State private var restoreID: String?
    @State private var refreshAfterEdit = false
    @State private var stepError = ""
    @State private var hideMeanings = false
    @State private var revealed: Set<String> = []
    @State private var selecting = false
    @State private var selection = [J]()
    @State private var filtering = false
    @State private var adding = false
    @State private var pickingPractice = false
    @FocusState private var searching: Bool
    private enum Route: Hashable { case learn, review, scene, books, bulk, stats, lookup }
    @State private var route: Route?
    private let root: Bool

    init(initialQuery: String = "", root: Bool = false) {
        self.root = root
        _query = State(initialValue: VocabQuery(text: initialQuery))
    }

    private var selectedIDs: [Int] { selection.map { $0["id"].int } }
    private var hasSearch: Bool { !query.term.isEmpty || query.filtered }
    private var advanced: Bool { query.kind >= 0 || query.dates || !query.phonetic.isEmpty }
    private var palette: VocabularyPalette { VocabularyPalette(scheme) }
    private var blue: Color { palette.accent }

    // On a short screen all controls must be scrollable, even with the keyboard up.
    private var compactSpace: Bool {
        verticalSize == .compact || size.isAccessibilitySize
    }

    var body: some View {
        VStack(spacing: 0) {
            if !compactSpace { controls }
            ScrollViewReader { reader in
                ScrollView {
                    VStack(spacing: 0) {
                        Color.clear.frame(height: 0).id("library-top")
                        if compactSpace { controls }
                        results
                        Color.clear.frame(height: 0).id("library-bottom")
                    }
                }
                .onChange(of: query) { _, _ in reader.scrollTo("library-top", anchor: .top) }
                .scrollDismissesKeyboard(.interactively)
                .refreshable { await load(1) }
                .task(id: query) {
                    if resumeList {
                        // A detail push must not discard already downloaded pages.
                        resumeList = false
                        if refreshAfterEdit {
                            refreshAfterEdit = false
                            await load(1, restoring: true)
                        }
                        if let id = restoreID, rows.contains(where: { $0.id == id }) {
                            if id == rows.last?.id && !more {
                                // The final row can have moved when the filter was refreshed.
                                reader.scrollTo("library-bottom", anchor: .bottom)
                            } else {
                                reader.scrollTo(id, anchor: .center)
                            }
                        }
                        restoreID = nil
                        return
                    }
                    if !query.term.isEmpty {
                        do { try await Task.sleep(for: .milliseconds(260)) } catch { return }
                    }
                    await load(1)
                }
            }
        }
        .frame(maxWidth: 720)
        .frame(maxWidth: .infinity)
        .background(palette.surface.ignoresSafeArea())
        .navigationTitle("词库").navigationBarTitleDisplayMode(.inline)
        .toolbar(root ? .hidden : .visible, for: .navigationBar)
        .toolbar(selecting ? .hidden : .automatic, for: .tabBar)
        .safeAreaInset(edge: .bottom, spacing: 0) { if selecting { selectionBar } }
        .navigationDestination(isPresented: $showingDetail) { detail }
        .onChange(of: query) { _,_ in
            // Do not allow selecting results belonging to a previous query during debounce.
            current = UUID()
            resumeList = false; restoreID = nil; refreshAfterEdit = false
            revealed.removeAll()
            loading = true; more = false; page = 0; rows = []; total = 0; errorMessage = ""
        }
        .sheet(isPresented: $filtering, onDismiss: {
            if let afterFilter { route = afterFilter; self.afterFilter = nil }
        }) {
            WordFilterSheet(initial: query, apply: { query = $0 },
                            books: { afterFilter = .books }, stats: { afterFilter = .stats })
        }
        .sheet(isPresented: $adding) {
            let name = query.term.range(of: #"\p{Han}"#, options: .regularExpression) == nil ? query.term : ""
            WordEditSheet(initial: VocabItem(J(["englishWord": name]))) { _ in
                if hasSearch { query = VocabQuery() }
                else { Task { await load(1) } }
            }
        }
        .navigationDestination(item: $route) { target in
            switch target {
            case .learn: LearnView(words: selection)
            case .review: ReviewView(wordIDs: selectedIDs)
            case .scene: SceneListeningView(wordIDs: selectedIDs)
            case .books: WordBooksView(wordIDs: selectedIDs, filter: hasSearch ? query : nil)
            case .bulk: WordBulkImportView()
            case .stats: WordOverwriteStatsView()
            case .lookup: WordLookupView(initialQuery: query.term)
            }
        }
        .confirmationDialog("用已选的 \(selection.count) 个词练习", isPresented: $pickingPractice, titleVisibility: .visible) {
            Button(selection.count > 50 ? "词卡学习（最多 50 个）" : "词卡学习") { route = .learn }.disabled(selection.count > 50)
            Button(selection.count > 50 ? "默写复习（最多 50 个）" : "默写复习") { route = .review }.disabled(selection.count > 50)
            Button(selection.count > 10 ? "场景听力（最多 10 个）" : "场景听力") { route = .scene }.disabled(selection.count > 10)
            Button("制作复习手册") { route = .books }
            Button("取消", role: .cancel) {}
        }
    }

    private var controls: some View {
        VStack(spacing: 0) {
            if !searching || selecting { header }
            search
            if advanced { appliedFilters.padding(.horizontal, 12) }
            levels
        }
        .padding(.top, 6)
        .background(palette.surface)
    }

    private var header: some View {
        HStack(spacing: 9) {
            if root {
                Text("词库").font(.title.bold()).foregroundStyle(palette.ink).accessibilityAddTraits(.isHeader)
                    .accessibilityIdentifier("library.title")
            }
            if selecting {
                Text("已选 \(selection.count)").font(.subheadline.weight(.medium))
                    .foregroundStyle(.secondary).monospacedDigit()
            } else if hideMeanings && !size.isAccessibilitySize {
                ViewThatFits(in: .horizontal) {
                    Text("点词看释义").fixedSize()
                    Text("自测")
                }
                .font(.subheadline).foregroundStyle(palette.secondary)
            } else if !size.isAccessibilitySize || !root {
                Text(loading && page == 0 ? "…" : "\(total)")
                    .font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
                    .monospacedDigit().accessibilityIdentifier("library.count")
                    .accessibilityHint(hasSearch ? "匹配的词条数" : "词条总数")
            }
            Spacer(minLength: 0)
            if selecting {
                Button("完成") { searching = false; selecting = false; selection = [] }
                    .font(.headline).frame(minWidth: 44, minHeight: 44)
            } else {
                Button {
                    hideMeanings.toggle()
                    revealed.removeAll()
                } label: {
                    Image(systemName: hideMeanings ? "eye.slash.fill" : "eye")
                        .font(.body.weight(.medium)).foregroundStyle(hideMeanings ? blue : palette.secondary)
                        .frame(width: 36, height: 36)
                        .background(hideMeanings ? blue.opacity(0.1) : .clear, in: Circle())
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .accessibilityLabel(hideMeanings ? "显示全部释义" : "隐藏释义")
                .accessibilityIdentifier("library.conceal")
                Button { searching = false; selecting = true } label: {
                    if size.isAccessibilitySize {
                        Image(systemName: "checklist").frame(minWidth: 44)
                    } else {
                        Text("选词练习")
                    }
                }
                    .accessibilityLabel("选词练习")
                    .font(.subheadline.weight(.medium)).foregroundStyle(blue)
                    .frame(minHeight: 44).accessibilityIdentifier("library.practice")
                Menu {
                    Button("添加词条", systemImage: "square.and.pencil") { adding = true }
                    Button("批量导入", systemImage: "square.and.arrow.down") { route = .bulk }
                } label: {
                    Image(systemName: "plus").font(.body.weight(.semibold))
                        .foregroundStyle(.white)
                        .frame(width: 35, height: 35)
                        .background(Color(rgb: 0x155DDA), in: Circle())
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .accessibilityLabel("添加").accessibilityIdentifier("library.add")
            }
        }
        .padding(.leading, 19).padding(.trailing, 12).padding(.bottom, 9)
    }

    private var search: some View {
        HStack(spacing: 6) {
            HStack(spacing: 7) {
                Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                TextField("搜索英文或中文", text: $query.text)
                    .textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.search)
                    .focused($searching).onSubmit { searching = false }
                    .accessibilityIdentifier("library.search").frame(minHeight: 44)
                if !query.text.isEmpty {
                    Button { query.text = "" } label: {
                        Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary)
                            .frame(width: 44, height: 44)
                    }.accessibilityLabel("清除搜索")
                }
                if !selecting {
                    Divider().frame(height: 18)
                    Button { searching = false; route = .lookup } label: {
                        HStack(spacing: 4) {
                            Image(systemName: "sparkles")
                            if !size.isAccessibilitySize && !(searching && !query.text.isEmpty) {
                                Text("AI 查词")
                            }
                        }
                        .font(.subheadline.weight(.medium)).foregroundStyle(blue)
                        .frame(minWidth: 44, minHeight: 44)
                        .fixedSize(horizontal: true, vertical: false)
                    }
                    .accessibilityLabel("AI 查词").accessibilityIdentifier("library.lookup")
                }
            }
            .padding(.leading, 12).padding(.trailing, 10)
            .background(palette.control,
                        in: RoundedRectangle(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(blue.opacity(searching ? 0.6 : 0)))
            if searching {
                Button("取消") { searching = false; query.text = "" }
                    .font(.subheadline).frame(minWidth: 44, minHeight: 44)
            }
        }
        .padding(.horizontal, 18)
    }

    private var appliedFilters: some View {
        HStack {
            Text([query.kind >= 0 ? Vocab.kind(query.kind) : "",query.phonetic,query.dates ? "限定日期" : ""]
                .filter { !$0.isEmpty }.joined(separator:" · "))
                .foregroundStyle(blue)
            Spacer()
            Button("清除筛选") { query = VocabQuery(text: query.text) }
        }.font(.subheadline).padding(.horizontal, 6)
    }

    private var results: some View {
        LazyVStack(spacing: 0) {
            ForEach(rows) { word in
                VStack(spacing: 0) {
                    row(word)
                    if word.id != rows.last?.id { Divider() }
                }
                .id(word.id)
            }
            if loading {
                ProgressView("正在加载…").frame(maxWidth:.infinity, minHeight: 96)
            } else if !errorMessage.isEmpty {
                VocabError(errorMessage) { Task { await load(retryPage, restoring: retryPage == 1) } }.padding(.vertical)
            } else if rows.isEmpty {
                StudyEmpty(hasSearch ? "没有匹配的词条" : "词库还是空的",
                           hasSearch ? "试试其他关键词，或清除筛选条件。" : "添加第一个单词，或一次导入多个词条。",
                           symbol: hasSearch ? "magnifyingglass" : "books.vertical")
                if hasSearch {
                    Button("查看全部词条") { searching = false; query = VocabQuery() }.frame(minHeight: 44)
                }
                if !selecting {
                    Button("添加词条") { searching = false; adding = true }
                        .buttonStyle(StudyPrimaryStyle()).padding(.vertical, 12)
                }
            } else if more {
                Button("加载更多") { Task { await load(page + 1) } }
                    .frame(maxWidth:.infinity,minHeight: 52)
            }
        }
        .padding(.horizontal, 19)
        // The floating tab bar reappears after the navigation transition.
        .padding(.bottom, root && !selecting && !more ? 92 : 12)
    }

    private var levels: some View {
        let count = size >= .accessibility4 ? 2 : size.isAccessibilitySize ? 3 : 6
        return VStack(spacing: 0) {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 0), count: count), spacing: 0) {
                levelButtons
                Button { searching = false; filtering = true } label: {
                    Image(systemName: advanced ? "line.3.horizontal.decrease.circle.fill" : "slider.horizontal.3")
                        .font(.body.weight(.medium)).foregroundStyle(advanced ? blue : .secondary)
                        .frame(minWidth: 44, minHeight: 48)
                }
                .accessibilityLabel("筛选").accessibilityHint("类型、音标、日期和更多工具")
            }
            .padding(.horizontal, 11).padding(.top, 3)
            Divider()
        }
    }

    private var levelButtons: some View {
        ForEach(-1..<Vocab.levels.count, id: \.self) { level in
            let active = query.level == level
            Button {
                searching = false
                query.level = level
            } label: {
                Text(level < 0 ? "全部" : Vocab.level(level))
                    .font(.subheadline.weight(active ? .bold : .medium))
                    .foregroundStyle(active ? blue : palette.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(minWidth: 44, maxWidth: .infinity, minHeight: 49)
                    .contentShape(Rectangle())
                    .overlay(alignment: .bottom) {
                        if active { Capsule().fill(blue).frame(width: 26, height: 3) }
                    }
            }
            .buttonStyle(.plain).accessibilityAddTraits(active ? .isSelected : [])
            .accessibilityIdentifier("library.level.\(level)")
        }
    }

    @ViewBuilder private func row(_ word: J) -> some View {
        let item = VocabItem(word)
        let selected = selection.contains { $0.id == word.id }
        HStack(spacing: 10) {
            if selecting {
                Button {
                    if selected { selection.removeAll { $0.id == word.id } }
                    else { selection.append(word) }
                } label: {
                    HStack(spacing:12) {
                        Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                            .font(.title2).foregroundStyle(selected ? blue : Color.secondary.opacity(0.55))
                        LibraryEntryLabel(item: item, match: query.term)
                    }.contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityValue(selected ? "已选择" : "未选择")
                .accessibilityIdentifier("library.pick." + word.id)
            } else {
                let concealed = hideMeanings && !item.meaning.isEmpty && !revealed.contains(word.id)
                Button {
                    searching = false
                    if concealed {
                        revealed.insert(word.id)
                    } else {
                        detailID = word.id
                        restoreID = word.id == rows.last?.id ? word.id : nil
                        stepError = ""
                        resumeList = true
                        showingDetail = true
                    }
                } label: {
                    LibraryEntryLabel(item: item, match: query.term, concealed: concealed)
                }
                .buttonStyle(.plain)
                .accessibilityHint(concealed ? "显示中文释义" : "打开词条详情")
                .accessibilityIdentifier("library.entry." + word.id)
            }
            VStack(spacing: 1) {
                if !selecting {
                    PronounceButton(text: item.text, wordID: item.id)
                        .id(item.text).tint(blue)
                        .accessibilityIdentifier("library.speak." + word.id)
                }
                HStack(spacing: 5) {
                    Circle().fill(Vocab.color(item.level)).frame(width: 6, height: 6)
                    Text(Vocab.level(item.level)).font(.caption.weight(.medium)).foregroundStyle(palette.secondary)
                }
                .fixedSize().accessibilityLabel("掌握程度，" + Vocab.level(item.level))
            }
            .frame(minWidth: 44)
            .padding(.top, 4).padding(.bottom, 9)
        }
    }

    private var selectionBar: some View {
        let ids = Set(rows.map(\.id))
        let all = !ids.isEmpty && ids.isSubset(of: Set(selection.map(\.id)))
        let layout = size.isAccessibilitySize
            ? AnyLayout(VStackLayout(spacing: 6))
            : AnyLayout(HStackLayout(spacing: 14))
        return layout {
            Button(all ? "取消全选" : "全选已加载") {
                if all { selection.removeAll { ids.contains($0.id) } }
                else { selection = Vocab.append(selection, rows) }
            }
            .disabled(rows.isEmpty || loading)
            .font(.subheadline.weight(.medium)).frame(minHeight: 44)
            Button(selection.isEmpty ? "开始练习" : "开始练习 · \(selection.count)") {
                searching = false
                pickingPractice = true
            }
            .buttonStyle(StudyPrimaryStyle()).disabled(selection.isEmpty)
            .accessibilityIdentifier("library.start")
        }
        .padding(.horizontal, 16).padding(.vertical, 10).background(.regularMaterial)
    }

    @ViewBuilder private var detail: some View {
        if let id = detailID, let index = rows.firstIndex(where: { $0.id == id }) {
            let browse = WordBrowseControls(
                position: index + 1, total: more ? max(total, rows.count) : rows.count,
                loading: loading, step: { delta in
                    Task { await step(from: id, by: delta) }
                })
            WordDetailView(item: VocabItem(rows[index]), browse: browse) { update(id, $0) }
                .id(id)
                .alert("下一词加载失败", isPresented: Binding(
                    get: { !stepError.isEmpty }, set: { if !$0 { stepError = "" } }
                )) {
                    Button("重试") { Task { await step(from: id, by: 1) } }
                    Button("取消", role: .cancel) {}
                } message: { Text(stepError) }
        }
    }

    @MainActor private func step(from id: String, by delta: Int) async {
        guard showingDetail, detailID == id, !loading,
              let index = rows.firstIndex(where: { $0.id == id }) else { return }
        let target = index + delta
        if target == rows.count && more {
            await load(page + 1)
            guard showingDetail, detailID == id else { return }
            if !errorMessage.isEmpty { stepError = errorMessage; return }
        }
        guard rows.indices.contains(target) else { return }
        detailID = rows[target].id
        restoreID = detailID
        if hideMeanings { revealed.insert(rows[target].id) }
    }

    private func update(_ id: String, _ item: VocabItem?) {
        // Keep the browsing sequence stable until the user closes the detail.
        if hasSearch || item == nil {
            if resumeList || showingDetail {
                refreshAfterEdit = true
            } else {
                // Saving the grade can finish after the back gesture.
                Task { await load(1, restoring: true) }
            }
        }
        if let item, let i = rows.firstIndex(where: { $0.id == id }) {
            var data = rows[i].raw as? [String: Any] ?? [:]
            data.merge(item.payload) { _, new in new }
            rows[i] = J(data)
        } else if item == nil {
            rows.removeAll { $0.id == id }
            selection.removeAll { $0.id == id }
            total = max(0, total - 1)
        }
    }

    @MainActor private func load(_ requested: Int, restoring: Bool = false) async {
        let revision = UUID()
        current = revision
        loading = true
        errorMessage = ""
        defer { if revision == current { loading = false } }
        do {
            // Offset pagination uses 40 rows. Recheck the loaded range after a
            // filtered edit or deletion in aligned batches within the API limit of 500.
            let target = restoring ? max(page, 1) : requested
            var loaded = requested == 1 ? [] : rows
            // The last edited word may have left a filter, shifting the next
            // word into the previous page. Merge by ID until the detail closes.
            let reconcile = refreshAfterEdit && requested > 1
            var n = reconcile ? 1 : requested
            var count = 0
            var hasNext = false
            repeat {
                let batch = VocabQuery.batch(startingAt: n, through: target)
                let payload = query.payload(page: batch.page, pageSize: batch.size)
                let data = try await api.post("/english/filterWordList", payload)
                guard revision == current, !Task.isCancelled else { return }
                let items = data["list"].array
                loaded = Vocab.append(loaded, items)
                count = data["total"].int
                n += batch.size / VocabQuery.pageSize
                hasNext = !items.isEmpty && (n - 1) * VocabQuery.pageSize < count
            } while n <= target && hasNext
            rows = loaded
            total = reconcile ? loaded.count + max(0, count - (n - 1) * VocabQuery.pageSize) : count
            page = min(n - 1, max(1, (count + VocabQuery.pageSize - 1) / VocabQuery.pageSize))
            more = hasNext
            let fresh = Dictionary(uniqueKeysWithValues: rows.map { ($0.id, $0) })
            selection = selection.map { fresh[$0.id] ?? $0 }
        } catch {
            guard revision == current, !Task.isCancelled else { return }
            retryPage = requested
            errorMessage = error.localizedDescription
        }
    }
}

private struct WordFilterSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State private var query: VocabQuery
    var apply: (VocabQuery) -> Void

    let books: () -> Void
    let stats: () -> Void

    init(initial: VocabQuery, apply: @escaping (VocabQuery) -> Void,
         books: @escaping () -> Void, stats: @escaping () -> Void) {
        self.books = books
        self.stats = stats
        _query = State(initialValue: initial)
        self.apply = apply
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    WordChoicePicker(title: "掌握程度", options: Vocab.levels, value: $query.level)
                    WordChoicePicker(title: "词条类型", options: Vocab.kinds, value: $query.kind)
                    TextField("按音标筛选", text: $query.phonetic)
                        .autocorrectionDisabled().textInputAutocapitalization(.never)
                }
                Section {
                    Toggle("限定添加日期", isOn: $query.dates)
                    if query.dates {
                        DatePicker("从", selection: $query.start, in: ...query.end, displayedComponents: .date)
                        DatePicker("至", selection: $query.end, in: query.start..., displayedComponents: .date)
                    }
                }
                Button("重置筛选") { query = VocabQuery(text: query.text) }
                Section("词库工具") {
                    Button("制作复习手册", systemImage: "book.closed") { books(); dismiss() }
                    Button("覆盖统计", systemImage: "square.stack") { stats(); dismiss() }
                }
            }
            .studyPage()
            .navigationTitle("筛选词库")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("应用") { apply(query); dismiss() } }
            }
        }.presentationDetents([.large])
    }
}

private struct LibraryEntryLabel: View {
    let item: VocabItem
    let match: String
    var concealed = false
    @Environment(\.dynamicTypeSize) private var size
    @Environment(\.colorScheme) private var scheme
    private var palette: VocabularyPalette { VocabularyPalette(scheme) }

    private func highlighted(_ text: String) -> Text {
        guard !match.isEmpty, let range = text.range(of: match, options: .caseInsensitive) else {
            return Text(text)
        }
        return Text(String(text[..<range.lowerBound]))
            + Text(String(text[range])).bold().foregroundColor(palette.accent)
            + Text(String(text[range.upperBound...]))
    }

    private var term: some View {
        highlighted(item.text)
            .font(item.kind == 2 ? .headline : .title3.bold())
            .foregroundStyle(palette.ink)
            .environment(\.locale, Locale(identifier: "en_GB"))
            .fixedSize(horizontal: false, vertical: true)
    }

    private var ipa: some View {
        Text(item.phonetic).font(.subheadline).foregroundStyle(palette.secondary)
            .fixedSize(horizontal: false, vertical: true)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            if item.phonetic.isEmpty {
                term
            } else {
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .firstTextBaseline, spacing: 10) {
                        term
                        ipa
                    }.fixedSize(horizontal: true, vertical: false)
                    VStack(alignment: .leading, spacing: 3) {
                        term
                        ipa
                    }
                }
            }
            let prefix = item.shortLabel.isEmpty ? "" : item.shortLabel + "  "
            if concealed {
                HStack(spacing: 7) {
                    if !item.shortLabel.isEmpty {
                        Text(item.shortLabel).italic().foregroundStyle(palette.secondary)
                    }
                    RoundedRectangle(cornerRadius: 5)
                        .fill(palette.control)
                        .frame(maxWidth: 100, minHeight: 17, maxHeight: 17)
                        .accessibilityElement()
                        .accessibilityLabel("点按查看释义")
                }
                .font(.subheadline).frame(minHeight: 20)
            } else {
                (Text(prefix).foregroundColor(.secondary).italic() +
                    highlighted(item.meaning.isEmpty ? "暂无中文释义" : item.meaning))
                    .foregroundStyle(palette.ink.opacity(0.9))
                    .font(.subheadline).lineLimit(size.isAccessibilitySize ? nil : 2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.vertical, 12).multilineTextAlignment(.leading)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
