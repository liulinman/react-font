import SwiftUI
import UniformTypeIdentifiers

enum WordTools {
    static func terms(_ raw: String) -> [String] {
        var seen = Set<String>()
        return raw.components(separatedBy: CharacterSet(charactersIn: ",，、;；\n\r"))
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty && seen.insert($0.lowercased()).inserted }
    }
    static func importPayload(items: [J], selected: Set<Int>, overwrite: Bool) -> [String: Any] {
        let words = items.enumerated().compactMap { index, row -> [String: Any]? in
            guard selected.contains(index), !VocabItem(row).text.isEmpty else { return nil }
            var data = VocabItem(row).payload
            data.removeValue(forKey: "id")
            return data
        }
        return ["words": words, "overwriteExisting": overwrite]
    }
}

struct WordLookupView: View {
    @EnvironmentObject private var api: API
    @State private var query: String
    @State private var results: [J] = []
    @State private var draft: VocabItem?
    @State private var errorMessage = ""
    @State private var busy = false
    @State private var saved = Set<String>()
    @FocusState private var typing: Bool
    private var words: [String] { WordTools.terms(query) }

    init(initialQuery: String = "") { _query = State(initialValue: initialQuery) }

    var body: some View {
        List {
            if results.isEmpty {
                Section {
                    StudyIntro(tool: .lookup, title: "查释义和例句", detail: "支持单词和短语，多个词条用逗号或换行分隔。")
                }
            }
            Section {
                TextField("输入英文单词或短语", text: $query, axis: .vertical)
                    .lineLimit(2...6).textInputAutocapitalization(.never).autocorrectionDisabled()
                    .focused($typing).disabled(busy)
                Button { typing = false; Task { await lookup() } } label: {
                    WordPrimaryLabel(busy ? "查询中…" : "查询", busy)
                }.buttonStyle(StudyPrimaryStyle()).disabled(words.isEmpty || busy)
            } footer: { Text("查询会消耗 AI 用量，结果仅供参考。") }
            if !errorMessage.isEmpty { VocabError(errorMessage) }
            ForEach(Array(results.enumerated()), id: \.offset) { _, row in
                let item = VocabItem(lookup: row)
                Section {
                    HStack {
                        Text(item.text).font(.title2.bold()).textSelection(.enabled)
                        Spacer()
                        PronounceButton(text: item.text)
                    }
                    if !row["correctionReason"].string.isEmpty {
                        Label(row["correctionReason"].string, systemImage: "info.circle").foregroundStyle(.orange)
                    }
                    VStack(alignment: .leading, spacing: 8) {
                        if !item.phonetic.isEmpty { Text(item.phonetic).foregroundStyle(.secondary) }
                        if !item.labels.isEmpty { Text(item.labels).font(.caption).foregroundStyle(.tint) }
                        Text(item.meaning)
                    }.textSelection(.enabled)
                    ForEach(Array(row["examples"].array.enumerated()), id: \.offset) { _, example in
                        bilingual(example["en"].string, example["zh"].string)
                    }
                    if !row["ieltsCase"].isNull {
                        let sample = row["ieltsCase"]
                        DisclosureGroup("雅思用例") {
                            if !sample["source"].string.isEmpty { Text(sample["source"].string).font(.caption) }
                            bilingual(sample["question"].string, sample["questionZh"].string)
                            bilingual(sample["sentence"].string, sample["sentenceZh"].string)
                        }
                    }
                    if saved.contains(item.text) {
                        NavigationLink("已添加，查看词库") { WordLibraryView(initialQuery: item.text) }
                    } else {
                        Button { draft = item } label: { Label("加入词库", systemImage: "plus.circle") }
                            .disabled(item.text.isEmpty)
                    }
                }
            }
        }
        .studyPage()
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle("AI 查词").navigationBarTitleDisplayMode(.inline)
        .sheet(item: $draft) { item in
            WordEditSheet(initial: item) { added in
                if item.text.lowercased() == added.text.lowercased() { saved.insert(item.text) }
            }
        }
    }

    private func bilingual(_ en: String, _ zh: String) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 6) {
                if !en.isEmpty { Text(en) }
                if !zh.isEmpty { Text(zh).font(.subheadline).foregroundStyle(.secondary) }
            }.textSelection(.enabled)
            Spacer()
            if !en.isEmpty { PronounceButton(text: en) }
        }
    }

    @MainActor private func lookup() async {
        guard !busy, !words.isEmpty else { return }
        busy = true; results = []; errorMessage = ""
        defer { busy = false }
        do {
            let data = try await api.post("/word-agent/query", ["words": words])
            results = data["words"].array
            if results.isEmpty { errorMessage = "没有找到释义，请检查拼写。" }
        } catch { errorMessage = error.localizedDescription }
    }
}

struct WordBulkImportView: View {
    @EnvironmentObject private var api: API
    @State private var text = ""
    @State private var level = 0
    @State private var ai = false
    @State private var limit = 120
    @State private var overwrite = false
    @State private var preview = J(NSNull())
    @State private var selected = Set<Int>()
    @State private var importing = false
    @State private var filePicker = false
    @State private var result = J(NSNull())
    @State private var busy = false
    @State private var message = ""
    @FocusState private var typing: Bool
    private var items: [J] { preview["items"].array }
    private var input: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        Form {
            if !message.isEmpty { VocabError(message) }
            if !result.isNull {
                Section("导入完成") {
                    LabeledContent("新增", value: result["inserted"].string)
                    LabeledContent("更新", value: "\(result["updated"].int)")
                    LabeledContent("已在词库", value: "\(result["skippedExisting"].int)")
                    LabeledContent("重复", value: "\(result["skippedDuplicate"].int)")
                    NavigationLink("查看词库") { WordLibraryView() }
                    Button("继续导入") { text = ""; reset(); result = J(NSNull()) }
                }
            } else if preview.isNull {
                Section {
                    StudyIntro(tool: .bulkImport, title: "先预览，再导入", detail: "可粘贴英文词条或读取文本文件，确认后才写入词库。")
                }
                Section {
                    TextField("粘贴英文词条，每行一个", text: $text, axis: .vertical)
                        .lineLimit(5...12).focused($typing)
                        .autocorrectionDisabled().textInputAutocapitalization(.never)
                    Button { typing = false; filePicker = true } label: { Label("从文本文件读取", systemImage: "doc") }
                } footer: { Text("\(input.utf16.count) / 20,000 字符").foregroundStyle(input.utf16.count > 20000 ? Color.red : .secondary) }
                Section {
                    WordChoicePicker(title: "初始掌握程度", options: Vocab.levels, value: $level, all: false)
                    Stepper("最多提取 \(limit) 个词条", value: $limit, in: 10...300, step: 10)
                    Toggle("用 AI 补充释义", isOn: $ai)
                    Button { typing = false; Task { await extract() } } label: {
                        WordPrimaryLabel("预览词条", busy)
                    }.buttonStyle(StudyPrimaryStyle()).disabled(input.isEmpty || input.utf16.count > 20000)
                } footer: { if ai { Text("预览时会消耗 AI 用量。") } }
            } else {
                Section {
                    if ai && !preview["aiEnhanced"].bool {
                        Text("未能补全释义。请核对下方词条后再导入。").foregroundStyle(.orange)
                    }
                    Button("返回修改") { reset() }
                    Toggle("覆盖已有词条", isOn: $overwrite)
                    if overwrite { Text("已存在的同名词条将按预览更新，请检查释义和笔记。").foregroundStyle(.orange) }
                    Button { importing = true } label: { WordPrimaryLabel("导入 \(selected.count) 个词条", busy) }
                        .buttonStyle(StudyPrimaryStyle()).disabled(selected.isEmpty)
                }
                Section {
                    Button(selected.count == items.count ? "取消全选" : "全选") {
                        selected = selected.count == items.count ? [] : Set(items.indices)
                    }
                    ForEach(Array(items.enumerated()), id: \.offset) { index, row in
                        Button {
                            if selected.contains(index) { selected.remove(index) } else { selected.insert(index) }
                        } label: {
                            HStack {
                                Image(systemName: selected.contains(index) ? "checkmark.circle.fill" : "circle")
                                    .font(.title2).foregroundStyle(.blue)
                                WordHeadline(word: row)
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                } header: { Text("已提取 \(items.count) 个词条") }
            }
        }
        .studyPage()
        .disabled(busy)
        .navigationTitle("批量导入").navigationBarTitleDisplayMode(.inline)
        .scrollDismissesKeyboard(.interactively)
        .confirmationDialog("确定导入 \(selected.count) 个词条？", isPresented: $importing, titleVisibility: .visible) {
            Button(overwrite ? "导入并覆盖同名词条" : "仅导入新词", role: overwrite ? .destructive : nil) {
                Task { await save() }
            }
            Button("取消", role: .cancel) {}
        }
        .fileImporter(isPresented: $filePicker, allowedContentTypes: [.plainText]) { result in
            do {
                let file = try result.get()
                guard file.startAccessingSecurityScopedResource() else { throw FWError("无法访问此文件") }
                defer { file.stopAccessingSecurityScopedResource() }
                let handle = try FileHandle(forReadingFrom: file)
                defer { try? handle.close() }
                let bytes = try handle.read(upToCount: 80001) ?? Data()
                guard bytes.count <= 80000 else { throw FWError("文件过大，请分批导入。") }
                guard let decoded = String(data: bytes, encoding: .utf8) else { throw FWError("请选择 UTF-8 文本。") }
                text = decoded; message = ""
            } catch { message = error.localizedDescription }
        }
    }

    private func reset() { preview = J(NSNull()); selected = []; overwrite = false; message = "" }

    @MainActor private func extract() async {
        guard !busy else { return }
        busy = true; message = ""
        defer { busy = false }
        do {
            let data = try await api.post("/english/bulkImportWords/preview", [
                "rawText": input, "defaultLevel": level, "maxItems": limit, "useAi": ai
            ])
            guard !data["items"].array.isEmpty else { throw FWError("没有提取到词条，请调整输入。") }
            preview = data
            selected = Set(items.indices)
        } catch { message = error.localizedDescription }
    }
    @MainActor private func save() async {
        guard !busy, !selected.isEmpty else { return }
        busy = true; message = ""
        defer { busy = false }
        do {
            result = try await api.post("/english/importMissingWords",
                                        WordTools.importPayload(items: items, selected: selected, overwrite: overwrite))
        } catch { message = error.localizedDescription }
    }
}

struct WordOverwriteStatsView: View {
    @EnvironmentObject private var api: API
    @State private var rows: [J] = []
    @State private var page = 0
    @State private var total = 0
    @State private var more = false
    @State private var busy = false
    @State private var message = ""
    var body: some View {
        List {
            Section("共 \(total) 个曾被覆盖的词条") {
                ForEach(rows) { row in
                    NavigationLink {
                        WordLibraryView(initialQuery: row["englishWord"].string)
                    } label: {
                        HStack {
                            WordHeadline(word: row)
                            Text("\(row["englishOverwriteCount"].int) 次").font(.subheadline).monospacedDigit()
                                .foregroundStyle(.secondary).fixedSize()
                        }
                    }
                }
                if busy { ProgressView() }
                else if !message.isEmpty { VocabError(message) { Task { await load(page + 1) } } }
                else if rows.isEmpty {
                    StudyEmpty("暂无覆盖记录", "导入时覆盖的同名词条会显示在这里。", symbol: "doc.on.doc")
                }
                else if more { Button("加载更多") { Task { await load(page + 1) } } }
            }
        }
        .studyPage()
        .navigationTitle("覆盖统计").navigationBarTitleDisplayMode(.inline)
        .task { await load(1) }.refreshable { await load(1) }
    }
    @MainActor private func load(_ n: Int) async {
        guard !busy else { return }
        busy = true; message = ""
        defer { busy = false }
        do {
            let data = try await api.post("/english/overwriteStats", ["page": n, "pageSize": 40])
            rows = Vocab.append(n == 1 ? [] : rows, data["list"].array)
            page = n; total = data["total"].int; more = n < data["totalPages"].int
        } catch { if !Task.isCancelled { message = error.localizedDescription } }
    }
}
