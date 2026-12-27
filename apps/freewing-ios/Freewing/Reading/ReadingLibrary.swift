import SwiftUI

extension String {
    var readingTrimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
    var readingDate: String { String(replacingOccurrences(of: "T", with: " ").prefix(16)) }
}

struct ReadingNotice: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        if !text.isEmpty {
            Label(text, systemImage: "exclamationmark.circle").foregroundStyle(.red).font(.subheadline)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

struct ReadingPages: View {
    @Binding var page: Int
    let count: Int
    var size = 20
    var body: some View {
        if count > size || page > 1 {
            HStack {
                Button("上一页") { page -= 1 }.disabled(page == 1)
                Spacer()
                Text("\(page) / \(max(1, (count + size - 1) / size))").font(.subheadline.monospacedDigit())
                Spacer()
                Button("下一页") { page += 1 }.disabled(page * size >= count)
            }.buttonStyle(.borderless).frame(minHeight: 44)
        }
    }
}

struct ReaderSizing: View {
    @AppStorage("reading.zoom") var zoom = 1.0
    var body: some View {
        Menu {
            ForEach([0.9, 1, 1.15, 1.3, 1.5], id: \.self) { n in
                Button {
                    zoom = n
                } label: {
                    if zoom == n {
                        Label("\(Int((n*100).rounded()))%", systemImage: "checkmark")
                    } else {
                        Text("\(Int((n*100).rounded()))%")
                    }
                }
            }
        } label: {
            Label("正文字号", systemImage: "textformat.size")
        }
    }
}

struct ReadingArticle {
    let title: String
    let paragraphs: [String]

    init(_ task: J) {
        let raw = task["article"].string.replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "**", with: "").readingTrimmed
        var lines = raw.components(separatedBy: .newlines).map(\.readingTrimmed).filter { !$0.isEmpty }
        let words = task["words"].array.prefix(4).map(\.string).joined(separator: " · ")
        var heading = task["title"].string
        if lines.count > 1, raw.contains("\n\n"), let first = lines.first, first.count <= 125,
            !first.hasSuffix("."), !first.hasSuffix("。")
        {
            if heading.isEmpty { heading = first.trimmingCharacters(in: CharacterSet(charactersIn: "# ")) }
            if heading == first || first.hasPrefix("#") { lines.removeFirst() }
        }
        title = !heading.isEmpty ? heading : (!words.isEmpty ? words : "阅读练习 #\(task["taskId"].string)")
        paragraphs = lines
    }
}

struct ReadingView: View {
    @EnvironmentObject private var api: API
    @State private var exam = false
    @State private var page = 1
    @State private var search = ""
    @State private var records: [J] = []
    @State private var total = 0
    @State private var showCreator = false
    @State private var message = ""
    @State private var status = ""
    @State private var busy = true
    @State private var deleting: Int?
    @State private var refresh = 0
    @State private var generation = UUID()

    var body: some View {
        List {
            Section {
                Picker("模式", selection: $exam) {
                    Text("自主练习").tag(false)
                    Text("雅思考试").tag(true)
                }.pickerStyle(.segmented)
                StudyIntro(tool: .reading, title: exam ? "单篇限时模拟" : "自主选材",
                           detail: exam ? "开始前可设置时长，到时自动交卷。" : "从词库选词或粘贴文章，随时继续作答。")
                Button {
                    showCreator = true
                } label: {
                    Label(exam ? "新建限时阅读" : "新建阅读练习", systemImage: "plus.circle.fill")
                }.buttonStyle(StudyPrimaryStyle()).accessibilityIdentifier("reading.create")
            }
            if !message.isEmpty {
                Section {
                    ReadingNotice(message)
                    Button("重新加载") { refresh += 1 }
                }
            }
            Section {
                if records.isEmpty && busy && message.isEmpty {
                    ProgressView()
                } else if records.isEmpty && message.isEmpty {
                    if search.isEmpty && status.isEmpty {
                        StudyEmpty("还没有练习", "新建一篇阅读练习后，进度会显示在这里。", symbol: "text.book.closed")
                    } else {
                        StudyEmpty("没有匹配的文章", "试试其他关键词或状态。", symbol: "magnifyingglass")
                        Button("清除筛选") { search = ""; status = "" }
                    }
                }
                ForEach(records, id: \.readingTaskID) { item in
                    row(item).swipeActions(edge: .trailing, allowsFullSwipe: false) {
                        if !item.readingPending {
                            Button("删除", role: .destructive) { deleting = item.readingTaskID }
                        }
                    }
                }
                ReadingPages(page: $page, count: total)
            } header: {
                HStack {
                    Text("我的练习 · \(total)")
                    Spacer()
                    Picker("状态", selection: $status) {
                        Text("全部").tag("")
                        Text("已完成").tag("succeeded")
                        Text("处理中").tag("processing")
                        Text("排队中").tag("pending")
                        Text("失败").tag("failed")
                    }.labelsHidden()
                }
            }
        }
        .studyPage()
        .navigationTitle("阅读练习").navigationBarTitleDisplayMode(.inline)
        .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: "搜索标题、单词或内容")
        .onChange(of: search) { page = 1 }
        .onChange(of: status) { page = 1 }
        .onChange(of: exam) { page = 1 }
        .sheet(isPresented: $showCreator) {
            ReadingCreator(exam: exam) {
                search = ""
                status = ""
                page = 1
                refresh += 1
            }
        }
        .confirmationDialog(
            "删除这份练习及其作答记录？",
            isPresented: Binding(
                get: { deleting != nil },
                set: { if !$0 { deleting = nil } }), titleVisibility: .visible, presenting: deleting
        ) { id in
            Button("删除练习和记录", role: .destructive) {
                Task {
                    do {
                        _ = try await api.post("/context-lab/delete-task", ["taskId": id])
                        if records.count == 1 && page > 1 { page -= 1 }
                        refresh += 1
                    } catch { message = error.localizedDescription }
                }
            }
        }
        .refreshable { await load() }
        .task(id: "\(page)|\(status)|\(exam)|\(refresh)|\(search)") {
            if !search.isEmpty {
                do { try await Task.sleep(for: .milliseconds(320)) } catch { return }
            }
            repeat {
                await load()
                if !records.contains(where: \.readingPending) || !message.isEmpty { return }
                do { try await Task.sleep(for: .seconds(5)) } catch { return }
            } while !Task.isCancelled
        }
    }

    @ViewBuilder func row(_ item: J) -> some View {
        if item["status"].string == "succeeded" {
            NavigationLink {
                ReadingSession(taskID: item.readingTaskID, exam: exam)
            } label: {
                ReadingRow(item: item)
            }.accessibilityIdentifier("reading.task.\(item.readingTaskID)")
        } else {
            ReadingRow(item: item)
        }
    }

    private func load() async {
        let token = UUID()
        generation = token
        busy = true
        defer { if generation == token { busy = false } }
        do {
            var params: [String: Any] = ["page": page, "pageSize": 20]
            if !status.isEmpty { params["status"] = status }
            if !search.readingTrimmed.isEmpty { params["keyword"] = search.readingTrimmed }
            let body = try await api.post("/context-lab/history", params)
            guard generation == token, !Task.isCancelled else { return }
            records = body["list"].array.filter { !exam || $0["mode"].string != "micro" }
            total = body["total"].int
            message = ""
        } catch { if generation == token && !Task.isCancelled { message = error.localizedDescription } }
    }
}

extension J {
    var readingTaskID: Int { self["taskId"].int > 0 ? self["taskId"].int : self["id"].int }
    var readingPending: Bool { ["pending", "processing"].contains(self["status"].string) }
}

private struct ReadingRow: View {
    let item: J
    @Environment(\.dynamicTypeSize) private var type
    var body: some View {
        let metadata = type >= .xxLarge ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(spacing: 8))
        VStack(alignment: .leading, spacing: 7) {
            Text(ReadingArticle(item).title).font(.headline).lineLimit(type.isAccessibilitySize ? nil : 2)
            metadata {
                if item.readingPending { ProgressView().controlSize(.small) }
                Text(statusText).foregroundStyle(item["status"].string == "failed" ? Color.red : Color.accentColor)
                if item["attemptCount"].int > 0 { Text("\(item["attemptCount"].int) 次") }
                if type < .xxLarge { Spacer() }
                if !item["createTime"].string.isEmpty { Text(item["createTime"].string.readingDate) }
            }.font(.caption).foregroundStyle(.secondary)
            if !item["errorMessage"].string.isEmpty { ReadingNotice(item["errorMessage"].string) }
        }.padding(.vertical, 6)
    }
    var statusText: String {
        switch item["status"].string {
        case "pending": return "排队中"
        case "processing": return "生成中"
        case "succeeded": return item["latestScore"].isNull ? "可以练习" : "上次 \(item["latestScore"].string) 分"
        default: return "生成失败"
        }
    }
}

struct ReadingPlan: Codable, Equatable {
    var source = "proficiency"
    var levels: Set<Int> = [0, 1]
    var count = 8
    var words = ""
    var passage = ""
    var band = 7.0
    var model = "deepseek"
    var mode = "auto"
    var types: Set<String> = []
    var quantity = 8
    func body() throws -> [String: Any] {
        var input: [String: Any] = ["sourceType": source, "modelProvider": model, "ieltsBand": band]
        switch source {
        case "pasted-article":
            guard !passage.readingTrimmed.isEmpty, passage.utf16.count <= 30000 else {
                throw FWError("请填写不超过 30,000 字符的材料。")
            }
            input["pastedContent"] = passage.readingTrimmed
            input["pastedQuestionMode"] = mode
            input["questionTypes"] = types.sorted()
            input["questionCount"] = quantity
        case "custom":
            var seen = Set<String>()
            let tokens = words.split(whereSeparator: { $0.isWhitespace || $0 == "," || $0 == "，" })
                .map(String.init).filter { seen.insert($0.lowercased()).inserted }
            guard (3...20).contains(tokens.count) else { throw FWError("请输入 3 到 20 个不同的单词。") }
            input["words"] = tokens
        default:
            input["count"] = count
            if source != "random" {
                guard !levels.isEmpty else { throw FWError("请至少选择一个掌握程度。") }
                input["proficiencyLevels"] = levels.sorted()
            }
        }
        return input
    }
}

private struct ReadingCreator: View {
    let exam: Bool
    let done: () -> Void
    @Environment(\.dismiss) var dismiss
    @EnvironmentObject private var api: API
    @State private var plan = ReadingPlan()
    @State private var busy = false
    @State private var errorMessage = ""
    private var key: String { "reader.new.\(api.user.id).\(exam)" }
    private let sources = ["proficiency", "ielts-core", "random", "custom", "pasted-article"]
    private let sourceNames = ["词库熟练度", "雅思核心词", "随机选词", "自选单词", "粘贴文章或试题"]
    private let types = [
        "detail", "paraphrase", "inference", "main_idea", "vocabulary", "true_false_not_given", "matching_headings",
        "summary_completion", "writer_view", "matching_information",
    ]
    private let typeNames = ["细节", "同义改写", "推断", "主旨", "词义", "判断", "标题配对", "摘要填空", "作者观点", "信息匹配"]

    var body: some View {
        NavigationStack {
            Form {
                Section("材料") {
                    Picker("来源", selection: $plan.source) {
                        ForEach(sources.indices, id: \.self) { i in Text(sourceNames[i]).tag(sources[i]) }
                    }
                    if plan.source == "pasted-article" {
                        pasted
                    } else if plan.source == "custom" {
                        TextField("输入 3–20 个单词，用空格或逗号分隔", text: $plan.words, axis: .vertical)
                            .autocorrectionDisabled().textInputAutocapitalization(.never).lineLimit(3...9)
                    } else {
                        Stepper("单词数  \(plan.count)", value: $plan.count, in: 3...20)
                        if plan.source != "random" {
                            ForEach(0..<4, id: \.self) { i in
                                Toggle(
                                    ["不会", "一般", "熟练", "精通"][i],
                                    isOn: Binding(
                                        get: { plan.levels.contains(i) },
                                        set: { if $0 { plan.levels.insert(i) } else { plan.levels.remove(i) } }))
                            }
                        }
                    }
                }
                Section {
                    Stepper("雅思分数档  \(plan.band, specifier: "%.1f")", value: $plan.band, in: 5...9, step: 0.5)
                    Picker("出题模型", selection: $plan.model) {
                        Text("DeepSeek").tag("deepseek")
                        Text("GPT").tag("gpt")
                    }
                } footer: {
                    Text("生成会将所选内容发送给出题服务，消耗 AI 额度。提交后可在练习列表查看进度。")
                }
                Section {
                    if !errorMessage.isEmpty { ReadingNotice(errorMessage) }
                    Button {
                        Task { await generate() }
                    } label: {
                        if busy { ProgressView() } else { Text("生成练习").frame(maxWidth: .infinity) }
                    }.buttonStyle(StudyPrimaryStyle()).listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
                }
            }
            .studyPage()
            .disabled(busy).interactiveDismissDisabled(busy).scrollDismissesKeyboard(.interactively)
            .navigationTitle("新建练习").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() }.disabled(busy) } }
            .onAppear {
                if let data = UserDefaults.standard.data(forKey: key),
                    let saved = try? JSONDecoder().decode(ReadingPlan.self, from: data)
                {
                    plan = saved
                } else if exam {
                    plan.source = "random"
                }
            }
            .onChange(of: plan) {
                if let data = try? JSONEncoder().encode(plan) { UserDefaults.standard.set(data, forKey: key) }
            }
        }
    }
    @ViewBuilder private var pasted: some View {
        TextField("粘贴英文原文及可选题目", text: $plan.passage, axis: .vertical).lineLimit(5...12)
            .autocorrectionDisabled().textInputAutocapitalization(.never)
        Picker("处理方式", selection: $plan.mode) {
            Text("自动判断").tag("auto")
            Text("只出新题").tag("generate")
            Text("解析自带题目").tag("parse")
        }
        if plan.mode != "parse" { Stepper("题数  \(plan.quantity)", value: $plan.quantity, in: 1...13) }
        DisclosureGroup("限定题型（可选）") {
            ForEach(types.indices, id: \.self) { i in
                Toggle(
                    typeNames[i],
                    isOn: Binding(
                        get: { plan.types.contains(types[i]) },
                        set: { if $0 { plan.types.insert(types[i]) } else { plan.types.remove(types[i]) } }))
            }
        }
    }
    func generate() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            _ = try await api.post("/context-lab/generate-task", try plan.body())
            UserDefaults.standard.removeObject(forKey: key)
            done()
            dismiss()
        } catch { errorMessage = error.localizedDescription }
    }
}
