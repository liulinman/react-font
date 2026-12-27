import SwiftUI

struct WordBookGroup: Identifiable {
    let id: String
    var title: String
    let wordIDs: [Int]
    let notes: [J]

    init(_ source: J) {
        id = source.id
        title = source["title"].string
        wordIDs = source["wordIds"].array.map(\.int)
        notes = source["notes"].array
    }

    var payload: [String: Any] {
        ["id": id, "title": title.trimmingCharacters(in: .whitespacesAndNewlines),
         "wordIds": wordIDs, "notes": notes.map(\.raw)]
    }
}

struct WordBookData {
    let source: J
    var groups: [WordBookGroup]
    let words: [Int: J]

    init(_ raw: J) throws {
        let original = raw["words"].array
        let grouped = raw["groups"].array.map(WordBookGroup.init)
        let ids = grouped.flatMap(\.wordIDs)
        let known = original.map { $0["id"].int }
        guard !grouped.isEmpty, grouped.allSatisfy({ !$0.id.isEmpty && !$0.wordIDs.isEmpty }),
              Set(grouped.map(\.id)).count == grouped.count, known.allSatisfy({ $0 > 0 }),
              Set(known).count == known.count, Set(ids) == Set(known), ids.count == known.count
        else { throw FWError("手册分组不完整，请刷新后再试。") }
        source = raw
        groups = grouped
        words = Dictionary(uniqueKeysWithValues: zip(known, original))
    }

    var savedGroup: Int { groups.firstIndex { $0.id == source["progress"]["groupId"].string } ?? 0 }
    var savedWord: Int? {
        let word = source["progress"]["wordId"].int
        return groups[savedGroup].wordIDs.contains(word) ? word : nil
    }
    static func validTitle(_ text: String) -> Bool {
        (1...60).contains(text.trimmingCharacters(in: .whitespacesAndNewlines).utf16.count)
    }
    static func sourceParams(ids: [Int], filter: VocabQuery?) -> [String: Any] {
        var params: [String: Any] = ["ids": ids]
        if let filter {
            var filters = filter.payload(page: 1)
            filters.removeValue(forKey: "page")
            filters.removeValue(forKey: "pageSize")
            params["filters"] = filters
        }
        return params
    }
}

struct WordBooksView: View {
    var wordIDs: [Int] = []
    var filter: VocabQuery? = nil
    @EnvironmentObject private var api: API
    @State private var books: [J] = []
    @State private var busy = false
    @State private var message = ""
    @State private var creating = false
    @State private var renaming: J?
    @State private var deleting: J?
    @State private var title = ""
    @State private var current = J(NSNull())

    private var continuing: Bool {
        current["status"].string == "pending" || !current["preview"].isNull
    }

    var body: some View {
        List {
            Section {
                Button { creating = true } label: {
                    Label(continuing ? "查看制作进度与预览" : "制作复习手册",
                          systemImage: continuing ? "clock" : "book.closed.fill")
                        .frame(minHeight: 36)
                }
                .buttonStyle(StudyPrimaryStyle()).disabled(busy)
                if !wordIDs.isEmpty { Text("从词库选入 \(wordIDs.count) 个词").font(.subheadline).foregroundStyle(.secondary) }
                if !message.isEmpty { VocabError(message) { Task { await load() } } }
            }
            Section("我的手册 · \(books.count)") {
                if busy { ProgressView() }
                else if books.isEmpty && message.isEmpty {
                    StudyEmpty("还没有复习手册", "把词库中的词按字母或主题分组，随时翻阅和朗读。", symbol: "books.vertical")
                }
                ForEach(books) { row in
                    NavigationLink { WordBookReader(bookID: row.id) } label: {
                        HStack(spacing: 14) {
                            Image(systemName: "book.closed").font(.title2).foregroundStyle(.blue)
                                .frame(width: 48, height: 60).background(.blue.opacity(0.1), in: .rect(cornerRadius: 10))
                            VStack(alignment: .leading, spacing: 6) {
                                Text(row["title"].string).font(.headline)
                                Text("\(row["wordCount"].int) 词 · \(row["groupCount"].int) 组")
                                Text(Vocab.date(row["createdAt"].string)).font(.caption).foregroundStyle(.secondary)
                            }.font(.subheadline)
                        }.padding(.vertical, 5)
                    }
                    .swipeActions(allowsFullSwipe: false) { bookActions(row) }
                    .contextMenu { bookActions(row) }
                }
            }
        }
        .studyPage()
        .navigationTitle("复习手册").navigationBarTitleDisplayMode(.inline)
        .task { await load() }.refreshable { await load() }
        .sheet(isPresented: $creating, onDismiss: { Task { await load() } }) {
            WordBookCreator(wordIDs: wordIDs, filter: filter, current: current)
        }
        .alert("重命名手册", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } }), presenting: renaming) { book in
            TextField("手册名称", text: $title)
            Button("取消", role: .cancel) {}
            Button("保存") { Task { await change(book, name: title) } }.disabled(!WordBookData.validTitle(title))
        }
        .confirmationDialog("删除「\(deleting?["title"].string ?? "")」？",
                            isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
                            titleVisibility: .visible, presenting: deleting) { book in
            Button("删除手册", role: .destructive) { Task { await change(book, name: nil) } }
            Button("取消", role: .cancel) {}
        } message: { _ in Text("手册及其阅读进度将被删除。词库中的词条会保留。") }
    }

    @ViewBuilder private func bookActions(_ row: J) -> some View {
        Button(role: .destructive) { deleting = row } label: { Label("删除", systemImage: "trash") }
        Button { title = row["title"].string; renaming = row } label: { Label("重命名", systemImage: "pencil") }
            .tint(.blue)
    }

    @MainActor private func load() async {
        guard !busy else { return }
        busy = true; message = ""
        defer { busy = false }
        do {
            books = try await api.get("/word-books")["list"].array
            current = try await api.get("/word-books/jobs/current")
        } catch { if !Task.isCancelled { message = error.localizedDescription } }
    }

    @MainActor private func change(_ row: J, name: String?) async {
        guard !busy else { return }
        busy = true; message = ""
        do {
            if let name {
                _ = try await api.put("/word-books/\(row.id)", ["title": name])
            } else {
                _ = try await api.delete("/word-books/\(row.id)")
            }
            busy = false
            await load()
        } catch { message = error.localizedDescription; busy = false }
    }
}

private struct WordBookCreator: View {
    let wordIDs: [Int]
    let filter: VocabQuery?
    @EnvironmentObject private var api: API
    @Environment(\.dismiss) private var dismiss
    @State private var scope: String
    @State private var mode = "basic"
    @State private var counts = J(NSNull())
    @State private var job: J
    @State private var preview: WordBookData?
    @State private var title = ""
    @State private var message = ""
    @State private var busy = false
    @State private var requestID = UUID().uuidString
    @State private var confirmingCost = false
    @State private var refreshing = UUID()

    init(wordIDs: [Int], filter: VocabQuery?, current: J) {
        self.wordIDs = wordIDs
        self.filter = filter
        _scope = State(initialValue: !wordIDs.isEmpty ? "selected" : (filter == nil ? "all" : "filtered"))
        _job = State(initialValue: current)
    }
    private var size: Int { counts[scope].int }
    private var ready: Bool {
        !busy && (1...5000).contains(size) && (scope != "selected" || size == wordIDs.count)
    }

    var body: some View {
        NavigationStack {
            Form {
                if !message.isEmpty {
                    VocabError(message)
                    if preview == nil {
                        Button("刷新状态") { refreshing = UUID() }
                    }
                }
                if let book = preview {
                    Section {
                        TextField("手册名称", text: $title)
                        Text("\(book.words.count) 词 · \(book.groups.count) 组").foregroundStyle(.secondary)
                        Button { Task { await save(book) } } label: { WordPrimaryLabel("保存手册", busy) }
                            .buttonStyle(StudyPrimaryStyle())
                            .disabled(!WordBookData.validTitle(title) || !book.groups.allSatisfy { WordBookData.validTitle($0.title) })
                        Button("重新选择制作范围") {
                            preview = nil; job = J(NSNull()); message = ""; requestID = UUID().uuidString
                            Task { await loadCounts() }
                        }
                    } footer: { Text("名称和分组名均为 1–60 字。可展开核对分组内容。") }
                    Section("分组预览") {
                        ForEach(book.groups.indices, id: \.self) { index in
                            let group = book.groups[index]
                            DisclosureGroup {
                                TextField("分组名", text: Binding(get: {
                                    preview?.groups[index].title ?? ""
                                }, set: { preview?.groups[index].title = $0 }))
                                ForEach(group.wordIDs, id: \.self) { id in
                                    if let word = book.words[id] { WordHeadline(word: word, level: false) }
                                }
                            } label: {
                                Text("\(group.title) · \(group.wordIDs.count) 词")
                            }
                        }
                    }
                } else if job["status"].string == "pending" {
                    Section {
                        ProgressView("正在制作复习手册")
                        Text("可以先关闭，制作完成后回到复习手册查看预览。").foregroundStyle(.secondary)
                    }
                } else { source }
            }
            .studyPage()
            .disabled(busy)
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(preview == nil ? "制作手册" : "预览手册")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("关闭") { dismiss() }.disabled(busy) }
            }
            .interactiveDismissDisabled(busy)
            .task(id: refreshing) { await resume() }
            .confirmationDialog("使用 AI 为 \(size) 个词分组？", isPresented: $confirmingCost, titleVisibility: .visible) {
                Button("使用 AI 制作") { Task { await start() } }
                Button("取消", role: .cancel) {}
            } message: { Text("这会消耗 AI 用量。") }
        }
    }

    private var source: some View {
        Section {
            Picker("制作范围", selection: $scope) {
                if !wordIDs.isEmpty { Text("已选词条 · \(counts["selected"].int)").tag("selected") }
                if filter != nil { Text("当前筛选 · \(counts["filtered"].int)").tag("filtered") }
                Text("全部词库 · \(counts["all"].int)").tag("all")
            }
            Picker("制作方式", selection: $mode) {
                Text("按字母排序").tag("basic")
                Text("AI 主题分组").tag("organized")
            }
            if !counts.isNull {
                if size > 5000 { Text("每册最多 5,000 个词。请回到词库缩小范围。").foregroundStyle(.orange) }
                else if size == 0 { Text("当前范围没有词条。").foregroundStyle(.secondary) }
                else if scope == "selected" && size != wordIDs.count {
                    Text("所选词条已变化，请回到词库重新选择。").foregroundStyle(.orange)
                }
            }
            Button {
                if mode == "organized" { confirmingCost = true }
                else { Task { await start() } }
            } label: { WordPrimaryLabel("制作预览", busy) }
                .buttonStyle(StudyPrimaryStyle()).disabled(!ready)
        } footer: {
            Text(mode == "basic" ? "按英文排序，保留词条释义与原笔记。" : "根据词义归类并提取笔记要点，会消耗 AI 用量。")
        }
    }

    @MainActor private func loadCounts() async {
        do { counts = try await api.post("/word-books/counts", WordBookData.sourceParams(ids: wordIDs, filter: filter)) }
        catch { if !Task.isCancelled { message = error.localizedDescription } }
    }
    @MainActor private func start() async {
        guard ready else { return }
        busy = true; message = ""
        defer { busy = false }
        var body = WordBookData.sourceParams(ids: wordIDs, filter: filter)
        body["mode"] = mode; body["scope"] = scope; body["expectedCount"] = size
        do {
            job = try await api.post("/word-books/jobs", body)
            refreshing = UUID()
        } catch { message = error.localizedDescription }
    }
    @MainActor private func resume() async {
        message = ""
        do {
            if job["status"].string != "pending" {
                job = try await api.get("/word-books/jobs/current")
            }
            while job["status"].string == "pending" {
                try await Task.sleep(for: .seconds(2))
                job = try await api.get("/word-books/jobs/\(job["jobId"].string)")
            }
            if !job["preview"].isNull {
                let book = try WordBookData(job["preview"])
                preview = book
                title = "词汇复习 · \(book.words.count) 词"
            } else {
                if job["status"].string == "failed" { message = job["error"].string }
                await loadCounts()
            }
        } catch { if !Task.isCancelled { message = error.localizedDescription } }
    }
    @MainActor private func save(_ book: WordBookData) async {
        guard !busy else { return }
        busy = true; message = ""
        defer { busy = false }
        do {
            _ = try await api.post("/word-books", [
                "requestId": requestID, "title": title.trimmingCharacters(in: .whitespacesAndNewlines),
                "previewId": book.source["previewId"].string, "groups": book.groups.map(\.payload)
            ])
            dismiss()
        } catch { message = error.localizedDescription }
    }
}

private struct WordBookReader: View {
    let bookID: String
    @EnvironmentObject private var api: API
    @State private var book: WordBookData?
    @State private var index = 0
    @State private var search = ""
    @State private var bookmark: Int?
    @State private var message = ""
    @State private var saving = false
    @State private var largeText = false
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        Group {
            if let book {
                ScrollViewReader { scroll in
                    pages(book)
                        .onAppear { if let bookmark { scroll.scrollTo(bookmark, anchor: .center) } }
                        .onChange(of: index) { _, _ in scroll.scrollTo("bookTop", anchor: .top) }
                }
                .searchable(text: $search, prompt: "在本册搜索英文或中文")
                .autocorrectionDisabled().textInputAutocapitalization(.never)
                .toolbar {
                    ToolbarItemGroup(placement: .topBarTrailing) {
                        Button { largeText.toggle() } label: { Label("切换大字", systemImage: "textformat.size") }
                            .accessibilityValue(largeText ? "已开启" : "已关闭")
                        Menu {
                            ForEach(book.groups.indices, id: \.self) { i in
                                Button(book.groups[i].title) { search = ""; index = i }
                            }
                        } label: { Label("目录", systemImage: "list.bullet") }
                    }
                }
                .safeAreaInset(edge: .bottom) { if search.isEmpty { pager(book) } }
            } else if !message.isEmpty {
                VocabError(message) { Task { await load() } }.padding()
            } else { ProgressView() }
        }
        .navigationTitle(book?.source["title"].string ?? "阅读手册")
        .navigationBarTitleDisplayMode(.inline)
        .task { if book == nil { await load() } }
    }
    private func pager(_ book: WordBookData) -> some View {
        HStack {
            Button { index -= 1 } label: {
                HStack {
                    Image(systemName: "chevron.left")
                    if !typeSize.isAccessibilitySize { Text("上一组") }
                }.frame(minWidth: 44, minHeight: 44)
            }.disabled(index == 0).accessibilityLabel("上一组")
            Spacer()
            Text("\(index + 1) / \(book.groups.count)").monospacedDigit()
            Spacer()
            Button { index += 1 } label: {
                HStack {
                    if !typeSize.isAccessibilitySize { Text("下一组") }
                    Image(systemName: "chevron.right")
                }.frame(minWidth: 44, minHeight: 44)
            }.disabled(index + 1 >= book.groups.count).accessibilityLabel("下一组")
        }.padding(.horizontal).background(.regularMaterial)
    }
    private func pages(_ book: WordBookData) -> some View {
        let groups = search.isEmpty ? [book.groups[index]] : book.groups
        return List {
            if !message.isEmpty { VocabError(message) }
            Text(search.isEmpty ? "点击书签可保存阅读位置" : "搜索「\(search)」")
                .font(.caption).foregroundStyle(.secondary).id("bookTop")
            ForEach(groups) { group in
                let rows = matching(group: group, book: book)
                if !rows.isEmpty {
                    Section(group.title) {
                        if search.isEmpty {
                            ForEach(Array(group.notes.enumerated()), id: \.offset) { _, note in
                                Label(note["text"].string, systemImage: "lightbulb").font(.subheadline)
                            }
                        }
                        ForEach(rows) { row in
                            entry(row, group: group).id(row["id"].int)
                        }
                    }
                }
            }
            if !search.isEmpty && groups.allSatisfy({ matching(group: $0, book: book).isEmpty }) {
                StudyEmpty("本册未找到匹配词条", "可以尝试搜索英文单词或中文释义。", symbol: "magnifyingglass")
            }
        }
        .studyPage()
        .scrollDismissesKeyboard(.interactively)
    }

    private func matching(group: WordBookGroup, book: WordBookData) -> [J] {
        group.wordIDs.compactMap { book.words[$0] }.filter {
            search.isEmpty || $0["englishWord"].string.localizedCaseInsensitiveContains(search)
                || $0["englishChinese"].string.localizedCaseInsensitiveContains(search)
        }
    }

    private func entry(_ row: J, group: WordBookGroup) -> some View {
        let word = VocabItem(row)
        let saved = bookmark == word.id
        let layout = typeSize.isAccessibilitySize || largeText
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
            : AnyLayout(HStackLayout(spacing: 8))
        return VStack(alignment: .leading, spacing: 8) {
            layout {
                Text(word.text).font(largeText ? .title.bold() : .title3.bold()).textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
                HStack(spacing: 8) {
                    PronounceButton(text: word.text, wordID: word.id)
                    Button { Task { await mark(group.id, word.id) } } label: {
                        Image(systemName: saved ? "bookmark.fill" : "bookmark")
                            .frame(width: 44, height: 44).accessibilityLabel(saved ? "已保存阅读位置" : "读到这里")
                    }.buttonStyle(.borderless).disabled(saving || saved)
                }
            }
            if !word.phonetic.isEmpty { Text(word.phonetic).foregroundStyle(.secondary) }
            if !word.labels.isEmpty { Text(word.labels).font(.caption).foregroundStyle(.tint) }
            if !word.meaning.isEmpty { Text(word.meaning).textSelection(.enabled) }
            ForEach(Array(row["keyPoints"].array.enumerated()), id: \.offset) { _, point in
                Label(point.string, systemImage: "lightbulb").foregroundStyle(.secondary)
            }
            if !word.note.isEmpty {
                DisclosureGroup("原笔记") { Text(word.note).textSelection(.enabled).padding(.top, 4) }
            }
        }.font(largeText ? .title3 : .body).padding(.vertical, 6)
    }
    @MainActor private func load() async {
        message = ""
        do {
            let data = try WordBookData(await api.get("/word-books/\(bookID)"))
            index = data.savedGroup; bookmark = data.savedWord; book = data
        } catch { if !Task.isCancelled { message = error.localizedDescription } }
    }
    @MainActor private func mark(_ group: String, _ word: Int) async {
        guard !saving else { return }
        saving = true; message = ""
        defer { saving = false }
        do {
            _ = try await api.put("/word-books/\(bookID)", ["progress": ["groupId": group, "wordId": word] as [String: Any]])
            bookmark = word
        } catch { message = error.localizedDescription }
    }
}
