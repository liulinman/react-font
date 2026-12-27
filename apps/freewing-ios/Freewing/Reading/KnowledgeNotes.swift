import SwiftUI

/// Keep a stable server idempotency key if an identical submission is retried.
struct ReadingRequest {
    private var data: Data?
    private var key = ""
    mutating func identify(_ body: [String: Any]) throws -> [String: Any] {
        let encoded = try JSONSerialization.data(withJSONObject: body, options: .sortedKeys)
        if data != encoded {
            data = encoded
            key = UUID().uuidString
        }
        return body.merging(["requestId": key]) { _, v in v }
    }
}

private let notesPath = "/knowledge-notes"
private let noteCategories = ["语法", "句型", "词语辨析", "阅读技巧", "易错点", "其他"]

extension Array where Element == J {
    fileprivate func folderPath(_ id: Int) -> String {
        var names: [String] = []
        var current = id
        var seen = Set<Int>()
        while current > 0 && seen.insert(current).inserted, let node = first(where: { $0["id"].int == current }) {
            names.append(node["name"].string)
            current = node["parentId"].int
        }
        return names.isEmpty ? "未归档" : names.reversed().joined(separator: " / ")
    }
}

struct KnowledgeNotesView: View {
    @EnvironmentObject private var api: API
    @Environment(\.dynamicTypeSize) private var type
    @State private var notes: [J] = []
    @State private var folders: [J] = []
    @State private var search = ""
    @State private var page = 1
    @State private var total = 0
    @State private var selection = Set<String>()
    @State private var moving = false
    @State private var folder = -1
    @State private var category = ""
    @State private var busy = true
    @State private var creating = false
    @State private var managing = false
    @State private var errorMessage = ""
    @State private var deleting: J?
    @State private var refresh = 0

    var body: some View {
        List {
            Section {
                Picker("文件夹", selection: $folder) {
                    Text("全部文件夹").tag(-1)
                    Text("未归档").tag(0)
                    ForEach(folders) { item in Text(folders.folderPath(item["id"].int)).tag(item["id"].int) }
                }
                Picker("分类", selection: $category) {
                    Text("全部分类").tag("")
                    ForEach(noteCategories, id: \.self) { Text($0).tag($0) }
                }
            }
            if !errorMessage.isEmpty {
                ReadingNotice(errorMessage)
                Button("重试") { refresh += 1 }
            }
            Section {
                if busy && errorMessage.isEmpty && notes.isEmpty {
                    ProgressView()
                } else if notes.isEmpty && errorMessage.isEmpty {
                    if search.isEmpty && folder == -1 && category.isEmpty {
                        StudyEmpty("还没有笔记", "点右上角的加号，记下第一个知识点。", symbol: "note.text", tint: .orange)
                    } else {
                        StudyEmpty("没有匹配的笔记", "试试其他关键词、文件夹或分类。", symbol: "magnifyingglass")
                        Button("清除筛选") {
                            search = ""
                            folder = -1
                            category = ""
                        }
                    }
                }
                ForEach(notes) { note in row(note) }
                ReadingPages(page: $page, count: total)
            } header: {
                Text("共 \(total) 篇")
            }
        }.studyPage()
            .navigationTitle("知识笔记").navigationBarTitleDisplayMode(.inline)
            .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: "搜索笔记或关联词")
            .toolbar {
                if moving {
                    Button("取消") { endMove() }
                } else {
                    Menu {
                        Button("管理文件夹", systemImage: "folder") { managing = true }
                        Button("批量移动", systemImage: "folder.badge.plus") { moving = true }.disabled(notes.isEmpty)
                    } label: {
                        Label("管理", systemImage: "ellipsis.circle")
                    }
                    Button("新建笔记", systemImage: "plus") { creating = true }.accessibilityIdentifier("notes.create")
                }
            }
            .safeAreaInset(edge: .bottom) {
                if moving {
                    Menu {
                        Button("未归档") { Task { await move(0) } }
                        ForEach(folders) { folder in
                            Button(folders.folderPath(folder["id"].int)) { Task { await move(folder["id"].int) } }
                        }
                    } label: {
                        Label("移动所选笔记（\(selection.count)）", systemImage: "folder").frame(maxWidth: .infinity, minHeight: 44)
                    }
                    .disabled(selection.isEmpty || busy).background(.bar)
                }
            }
            .sheet(isPresented: $creating) {
                NoteEditor(note: nil, folders: folders, defaultFolder: max(0, folder), defaultCategory: category) { _ in
                    refresh += 1
                }
            }
            .sheet(isPresented: $managing, onDismiss: { refresh += 1 }) { FolderManager(folders: $folders) }
            .onChange(of: search) { page = 1 }
            .onChange(of: category) { page = 1 }
            .onChange(of: folder) { page = 1 }
            .task(id: "\(folder).\(category).\(page).\(refresh).\(search)") {
                endMove()
                if !search.isEmpty {
                    do { try await Task.sleep(for: .milliseconds(300)) } catch { return }
                }
                await load()
            }
            .refreshable { await load() }
            .confirmationDialog(
                "永久删除这篇笔记？", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
                titleVisibility: .visible, presenting: deleting
            ) { note in
                Button("删除笔记", role: .destructive) {
                    Task {
                        do {
                            _ = try await api.delete("\(notesPath)/\(note.id)")
                            refresh += 1
                        } catch { errorMessage = error.localizedDescription }
                    }
                }
            }
    }
    @ViewBuilder private func row(_ note: J) -> some View {
        let metadata = type >= .xxLarge ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout())
        let content = VStack(alignment: .leading, spacing: 7) {
            Text(note["title"].string).font(.headline).lineLimit(type.isAccessibilitySize ? nil : 2)
            Text(note["body"].string).lineLimit(2).font(.callout).foregroundStyle(.secondary)
            metadata {
                Text(note["category"].string).foregroundStyle(.tint)
                Text(folders.folderPath(note["folderId"].int)).lineLimit(type.isAccessibilitySize ? nil : 1)
                if type < .xxLarge { Spacer() }
                Text(String(note["updatedAt"].string.prefix(10)))
            }.font(.caption).foregroundStyle(.secondary)
        }.padding(.vertical, 6)
        if moving {
            Button {
                if !selection.insert(note.id).inserted { selection.remove(note.id) }
            } label: {
                HStack {
                    Image(systemName: selection.contains(note.id) ? "checkmark.circle.fill" : "circle")
                    content
                }
            }
        } else {
            NavigationLink {
                NoteDetail(id: note.id, folders: folders)
            } label: {
                content
            }
            .swipeActions(allowsFullSwipe: false) {
                Button("删除", role: .destructive) { deleting = note }
            }
        }
    }
    private func endMove() {
        selection.removeAll()
        moving = false
    }
    private func move(_ target: Int) async {
        let moves = notes.filter { selection.contains($0.id) }.map { ["id": $0["id"].int, "version": $0["version"].int] }
        guard !busy, !moves.isEmpty else { return }
        busy = true
        defer { busy = false }
        do {
            _ = try await api.post(
                notesPath + "/move", ["notes": moves, "folderId": target == 0 ? NSNull() as Any : target])
            endMove()
            refresh += 1
        } catch { errorMessage = error.localizedDescription }
    }
    private func load() async {
        busy = true
        errorMessage = ""
        defer { if !Task.isCancelled { busy = false } }
        do {
            var query: [String: Any] = ["page": page, "q": search.readingTrimmed, "category": category]
            if folder == 0 { query["folderId"] = "unfiled" } else if folder > 0 { query["folderId"] = folder }
            let all = try await api.get(notesPath + "/folders")
            if Task.isCancelled { return }
            folders = all["list"].array
            if folder > 0 && !folders.contains(where: { $0["id"].int == folder }) {
                folder = -1
                return
            }
            let response = try await api.get(notesPath, query)
            if Task.isCancelled { return }
            notes = response["list"].array
            total = response["total"].int
            if notes.isEmpty && page > 1 { page -= 1 }
        } catch { if !Task.isCancelled { errorMessage = error.localizedDescription } }
    }
}

private struct NoteDetail: View {
    let id: String
    let folders: [J]
    @EnvironmentObject private var api: API
    @State private var note: J?
    @State private var errorMessage = ""
    @State private var edit = false
    @AppStorage("reading.zoom") private var zoom = 1.0
    @ScaledMetric private var size: CGFloat = 17
    var body: some View {
        List {
            if let note {
                Section {
                    Text(note["title"].string).font(.title2.bold()).textSelection(.enabled)
                    Text(note["body"].string).font(.system(size: size * zoom)).lineSpacing(7).textSelection(.enabled)
                } header: {
                    Text(note["category"].string + " · " + folders.folderPath(note["folderId"].int))
                }
                if !note["examples"].string.isEmpty {
                    Section("例句") {
                        Text(note["examples"].string).font(.system(size: size * zoom, design: .serif)).lineSpacing(6)
                            .textSelection(.enabled)
                    }
                }
                if !note["source"].string.isEmpty {
                    Section("来源") { Text(note["source"].string).textSelection(.enabled) }
                }
                if !note["words"].array.isEmpty {
                    Section("关联单词") {
                        ForEach(note["words"].array) { word in
                            HStack {
                                Text(word["englishWord"].string).textSelection(.enabled)
                                Spacer()
                                PronounceButton(text: word["englishWord"].string, wordID: word["id"].int)
                            }
                        }
                    }
                }
            } else if errorMessage.isEmpty {
                ProgressView()
            }
            if !errorMessage.isEmpty {
                ReadingNotice(errorMessage)
                Button("重试") { Task { await load() } }
            }
        }.studyPage().navigationTitle("笔记详情").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ReaderSizing()
                Button("编辑") { edit = true }.disabled(note == nil)
            }
            .sheet(isPresented: $edit) { NoteEditor(note: note, folders: folders) { note = $0 } }
            .task { await load() }.refreshable { await load() }
    }
    private func load() async {
        errorMessage = ""
        do { note = try await api.get("\(notesPath)/\(id)") } catch {
            if !Task.isCancelled { errorMessage = error.localizedDescription }
        }
    }
}

struct NotePayload: Equatable {
    var title = ""
    var content = ""
    var category = "其他"
    var folder = 0
    var examples = ""
    var source = ""
    var words: [J] = []

    func fields() throws -> [String: Any] {
        guard !title.readingTrimmed.isEmpty, title.utf16.count <= 120 else { throw FWError("请填写 120 字以内的标题。") }
        guard !content.readingTrimmed.isEmpty, content.utf16.count <= 30000 else { throw FWError("请填写 30,000 字以内的正文。") }
        guard examples.utf16.count <= 10000, source.utf16.count <= 1000 else { throw FWError("例句最多 10,000 字，来源最多 1,000 字。") }
        let ids = words.map { $0["id"].int }
        guard ids.count <= 20, ids.allSatisfy({ $0 > 0 }), Set(ids).count == ids.count else {
            throw FWError("最多关联 20 个不同的单词。")
        }
        return [
            "title": title.readingTrimmed, "body": content, "category": category, "examples": examples, "source": source,
            "folderId": folder == 0 ? NSNull() as Any : folder, "wordIds": ids,
        ]
    }
}

private struct NoteEditor: View {
    let note: J?
    let folders: [J]
    var defaultFolder = 0
    var defaultCategory = ""
    let saved: (J) -> Void
    @EnvironmentObject private var api: API
    @Environment(\.dismiss) private var dismiss
    @State private var fields = NotePayload()
    @State private var search = ""
    @State private var candidates: [J] = []
    @State private var busy = false
    @State private var message = ""
    @State private var request = ReadingRequest()
    @State private var prepared = false
    @State private var initial = NotePayload()
    private var modified: Bool { initial != fields }
    @State private var discard = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("标题", text: $fields.title, axis: .vertical).lineLimit(1...3)
                    Picker("分类", selection: $fields.category) { ForEach(noteCategories, id: \.self) { Text($0).tag($0) } }
                    Picker("文件夹", selection: $fields.folder) {
                        Text("未归档").tag(0)
                        ForEach(folders) { f in Text(folders.folderPath(f["id"].int)).tag(f["id"].int) }
                    }
                }
                Section("正文") {
                    TextEditor(text: $fields.content).frame(minHeight: 155).lineSpacing(4)
                }
                Section {
                    TextField("例句（可选）", text: $fields.examples, axis: .vertical).lineLimit(2...8)
                    TextField("来源（可选）", text: $fields.source, axis: .vertical)
                }
                wordLinks
            }.studyPage().scrollDismissesKeyboard(.interactively).disabled(busy).interactiveDismissDisabled(busy || modified)
                .safeAreaInset(edge: .bottom) { if !message.isEmpty { ReadingNotice(message).padding().background(.bar) } }
                .navigationTitle(note == nil ? "新建笔记" : "编辑笔记").navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("取消") { if modified { discard = true } else { dismiss() } }.disabled(busy)
                    }
                    ToolbarItem(placement: .confirmationAction) { Button("保存") { Task { await save() } }.disabled(busy) }
                }
                .confirmationDialog("放弃未保存的更改？", isPresented: $discard, titleVisibility: .visible) {
                    Button("放弃", role: .destructive) { dismiss() }
                }
                .onAppear {
                    guard !prepared else { return }
                    prepared = true
                    if let n = note {
                        fields = NotePayload(
                            title: n["title"].string, content: n["body"].string, category: n["category"].string,
                            folder: n["folderId"].int, examples: n["examples"].string, source: n["source"].string,
                            words: n["words"].array)
                    } else {
                        fields.folder = defaultFolder
                        if !defaultCategory.isEmpty { fields.category = defaultCategory }
                    }
                    initial = fields
                }
        }
    }
    private var wordLinks: some View {
        Section("关联词库单词（\(fields.words.count) / 20）") {
            ForEach(fields.words) { word in
                HStack {
                    Text(word["englishWord"].string)
                    Spacer()
                    if fields.content.isEmpty {
                        Button("复制词条笔记") { Task { await copy(word) } }.buttonStyle(.borderless)
                    }
                    Button("取消关联", systemImage: "minus.circle") { fields.words.removeAll { $0.id == word.id } }
                        .labelStyle(.iconOnly).buttonStyle(.borderless)
                }
            }
            if fields.words.count < 20 {
                TextField("搜索词库", text: $search).textInputAutocapitalization(.never)
                    .task(id: search) {
                        candidates = []
                        guard !search.readingTrimmed.isEmpty else { return }
                        do {
                            try await Task.sleep(for: .milliseconds(300))
                            let response = try await api.get(notesPath + "/words", ["q": search.readingTrimmed])
                            if !Task.isCancelled { candidates = response.array }
                        } catch { if !Task.isCancelled { message = error.localizedDescription } }
                    }
                ForEach(candidates) { word in
                    if !fields.words.contains(where: { $0.id == word.id }) {
                        Button {
                            fields.words.append(word)
                            search = ""
                        } label: {
                            Label(word["englishWord"].string, systemImage: "plus")
                        }
                    }
                }
            }
        }
    }
    private func copy(_ word: J) async {
        busy = true
        defer { busy = false }
        do {
            let source = try await api.get(notesPath + "/copy-source/" + word.id)
            fields.content = source["englishNote"].string
            if fields.source.isEmpty { fields.source = source["englishReference"].string }
            if fields.title.isEmpty { fields.title = word["englishWord"].string }
            message = fields.content.isEmpty ? "该词条暂无笔记。" : ""
        } catch { message = error.localizedDescription }
    }
    private func save() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            var body = try fields.fields()
            let response: J
            if let note {
                body["version"] = note["version"].int
                response = try await api.put(notesPath + "/" + note.id, body)
            } else {
                response = try await api.post(notesPath, try request.identify(body))
            }
            saved(response)
            dismiss()
        } catch { message = error.localizedDescription }
    }
}

private struct FolderManager: View {
    @Binding var folders: [J]
    @EnvironmentObject private var api: API
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var editing = 0
    @State private var parent = 0
    @State private var deleting: J?
    @State private var message = ""
    @State private var busy = false

    var body: some View {
        NavigationStack {
            Form {
                Section(editing == 0 ? "新建文件夹" : "编辑文件夹") {
                    TextField("文件夹名称", text: $name)
                    Picker("上级文件夹", selection: $parent) {
                        Text("顶层").tag(0)
                        ForEach(folders) { f in
                            if editing == 0 || f["id"].int != editing {
                                Text(folders.folderPath(f["id"].int)).tag(f["id"].int)
                            }
                        }
                    }
                    ReadingNotice(message)
                    Button(editing == 0 ? "创建" : "保存") { Task { await apply() } }.disabled(name.readingTrimmed.isEmpty)
                    if editing != 0 { Button("取消编辑") { reset() } }
                }
                Section("我的文件夹") {
                    ForEach(folders) { folder in
                        Button {
                            editing = folder["id"].int
                            parent = folder["parentId"].int
                            name = folder["name"].string
                        } label: {
                            HStack {
                                Label(folders.folderPath(folder["id"].int), systemImage: "folder")
                                Spacer()
                                Text("\(folder["noteCount"].int)").foregroundStyle(.secondary)
                            }
                        }.swipeActions(allowsFullSwipe: false) {
                            Button("删除", role: .destructive) { deleting = folder }
                        }
                    }
                }
            }
            .studyPage().scrollDismissesKeyboard(.interactively)
            .navigationTitle("管理文件夹").navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("完成") { dismiss() }.disabled(busy) }.disabled(busy).interactiveDismissDisabled(busy)
            .confirmationDialog(
                "删除文件夹及其子文件夹？其中的笔记将移至「未归档」。",
                isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
                titleVisibility: .visible, presenting: deleting
            ) { f in
                Button("删除文件夹", role: .destructive) { Task { await apply(remove: f.id) } }
            }
        }
    }
    private func reset() {
        editing = 0
        name = ""
        parent = 0
        message = ""
    }
    private func apply(remove: String? = nil) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let path = notesPath + "/folders"
            let body: [String: Any] = ["name": name.readingTrimmed, "parentId": parent == 0 ? NSNull() as Any : parent]
            if let remove {
                _ = try await api.delete(path + "/" + remove)
            } else if editing > 0 {
                _ = try await api.put(path + "/\(editing)", body)
            } else {
                _ = try await api.post(path, body)
            }
            reset()
            folders = try await api.get(path)["list"].array
        } catch { message = error.localizedDescription }
    }
}
