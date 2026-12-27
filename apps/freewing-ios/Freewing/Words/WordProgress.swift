import SwiftUI

private struct DictationScore: View {
    let stats: J
    var aggregate = false
    @ScaledMetric(relativeTo: .headline) private var diameter: CGFloat = 76
    @Environment(\.dynamicTypeSize) private var typeSize
    var body: some View {
        let total = stats["totalCount"].int
        let correct = stats["correctCount"].int
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 16))
            : AnyLayout(HStackLayout(spacing: 20))
        layout {
            ZStack {
                Circle().stroke(Color.secondary.opacity(0.13), lineWidth: 8)
                Circle().trim(from: 0, to: min(1, max(0, CGFloat(correct) / CGFloat(max(total, 1)))))
                    .stroke(Color.teal, style: .init(lineWidth: 8, lineCap: .round)).rotationEffect(.degrees(-90))
                Text(total > 0 ? "\(Int(stats["accuracy"].double.rounded()))%" : "—")
                    .font(.headline.monospacedDigit()).lineLimit(1).minimumScaleFactor(0.6).padding(.horizontal, 7)
            }.frame(width: min(diameter, 160), height: min(diameter, 160))
            VStack(alignment: .leading, spacing: 7) {
                Text(aggregate ? "默写 \(total) 词次" : "共练习 \(total) 个词").font(.headline)
                Text("正确 \(correct) · 错误 \(max(0, total - correct))")
                    .foregroundStyle(.secondary).font(.subheadline)
            }
        }.padding(.vertical, 10).accessibilityElement(children: .combine)
    }
}

struct DictationResultView: View {
    var result: J
    var direction: Int
    var prompts: [Int: String] = [:]
    var restart: (() -> Void)? = nil
    @State private var onlyErrors = false
    private var results: [J] { result["results"].array }
    private var wrong: [J] { results.filter { !$0["isCorrect"].bool } }
    var body: some View {
        List {
            Section {
                DictationScore(stats: result["statistics"])
                if !wrong.isEmpty {
                    NavigationLink {
                        ReviewView(wordIDs: wrong.map { $0["wordId"].int }, direction: direction)
                    } label: { Label("重练 \(wrong.count) 个错词", systemImage: "arrow.clockwise") }
                }
                if let restart { Button("再来一轮", action: restart) }
                else if !results.isEmpty {
                    NavigationLink("再练这一组") { ReviewView(wordIDs: results.map { $0["wordId"].int }, direction: direction) }
                }
            }
            Section("答案对照") {
                if !wrong.isEmpty { Toggle("只看错词", isOn: $onlyErrors) }
                ForEach(Array((onlyErrors ? wrong : results).enumerated()), id: \.offset) { _, row in
                    let correct = row["isCorrect"].bool
                    HStack(alignment: .top) {
                        Image(systemName: correct ? "checkmark.circle.fill" : "xmark.circle.fill")
                            .foregroundStyle(correct ? Color.green : .orange)
                            .accessibilityLabel(correct ? "正确" : "错误")
                        VStack(alignment: .leading, spacing: 6) {
                            let spelling = row["englishWord"].string
                            let prompt = prompts[row["wordId"].int] ?? row["englishChinese"].string
                            let reference = row["correctAnswer"].string
                            Text(spelling).font(.headline)
                            if direction == 0 && !prompt.isEmpty {
                                Text(prompt).foregroundStyle(.secondary)
                            }
                            if !correct {
                                let typed = row["userAnswer"].string
                                Text("我的答案　\(typed.isEmpty ? "未作答" : typed)").foregroundStyle(.orange)
                            }
                            if !reference.isEmpty && reference != spelling {
                                Text("参考答案　\(reference)").foregroundStyle(.secondary)
                            }
                        }.font(.subheadline).textSelection(.enabled)
                        Spacer()
                        PronounceButton(text: row["englishWord"].string, wordID: row["wordId"].int)
                    }.padding(.vertical, 4)
                }
            }
        }
        .studyPage()
    }
}

struct ProgressHistoryView: View {
    @EnvironmentObject private var api: API
    @State private var direction = -1
    @State private var stats = J(NSNull())
    @State private var rows: [J] = []
    @State private var next = 1
    @State private var hasMore = false
    @State private var loading = false
    @State private var errorMessage = ""
    @State private var statsError = ""
    @State private var request = UUID()

    var body: some View {
        List {
            Section("近 7 天 · 全部方向") {
                if !stats.isNull {
                    DictationScore(stats: stats["statistics"], aggregate: true)
                    ForEach(0..<2, id: \.self) { n in
                        let d = stats["directionStats"]["\(n)"]
                        if !d.isNull {
                            LabeledContent(Vocab.directions[n], value: "\(d["correct"].int) / \(d["total"].int)")
                        }
                    }
                }
                if !statsError.isEmpty { VocabError(statsError) { Task { await overview() } } }
                else if stats.isNull { ProgressView("正在读取学习进度") }
            }
            Section("历次练习") {
                WordChoicePicker(title: "默写方向", options: Vocab.directions, value: $direction)
                ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                    NavigationLink { DictationHistoryDetail(sessionID: row["sessionId"].int) } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 6) {
                                Text(Vocab.directions[row["direction"].int == 1 ? 1 : 0]).font(.headline)
                                Text(Vocab.date(row["createTime"].string)).font(.caption).foregroundStyle(.secondary)
                            }
                            Spacer()
                            Text("\(row["correctCount"].int) / \(row["wordCount"].int)").monospacedDigit()
                        }.padding(.vertical, 3)
                    }.accessibilityIdentifier("history.session." + row["sessionId"].string)
                }
                if loading { ProgressView() }
                else if !errorMessage.isEmpty { VocabError(errorMessage) { Task { await page(next) } } }
                else if hasMore { Button("加载更多") { Task { await page(next) } } }
                else if rows.isEmpty {
                    StudyEmpty("还没有默写记录", direction == -1 ? "完成一次默写后，就能在这里回看答案。" : "换个默写方向，查看其他记录。", symbol: "clock.arrow.circlepath")
                }
            }
            NavigationLink("记忆地图") { MemoryMapView() }
        }
        .studyPage()
        .navigationTitle("默写记录").navigationBarTitleDisplayMode(.inline)
        .task(id: direction) { await page(1) }
        .task { await overview() }
        .refreshable { await overview(); await page(1) }
    }
    @MainActor private func overview() async {
        statsError = ""
        do { stats = try await api.post("/recite/stats", ["days": 7]) }
        catch { if !Task.isCancelled { statsError = error.localizedDescription } }
    }
    @MainActor private func page(_ n: Int) async {
        let id = UUID()
        request = id
        loading = true
        errorMessage = ""
        if n == 1 { rows = []; next = 1 }
        defer { if id == request { loading = false } }
        var payload = ["page": n, "pageSize": 20]
        if direction != -1 { payload["direction"] = direction }
        do {
            let response = try await api.post("/recite/history", payload)
            guard request == id, !Task.isCancelled else { return }
            rows += response["list"].array
            hasMore = !response["list"].array.isEmpty && (response["totalPages"].int > n || rows.count < response["total"].int)
            next = n + 1
        } catch { if request == id && !Task.isCancelled { errorMessage = error.localizedDescription } }
    }
}

private struct DictationHistoryDetail: View {
    let sessionID: Int
    @EnvironmentObject private var api: API
    @State private var result = J(NSNull())
    @State private var message = ""
    var body: some View {
        Group {
            if !result.isNull { DictationResultView(result: result, direction: result["direction"].int) }
            else if !message.isEmpty { VocabError(message) { Task { await load() } }.padding() }
            else { ProgressView() }
        }.navigationTitle("默写详情").navigationBarTitleDisplayMode(.inline).task { await load() }
    }
    @MainActor private func load() async {
        message = ""
        do { result = try await api.post("/recite/session-result", ["sessionId": sessionID]) }
        catch { if !Task.isCancelled { message = error.localizedDescription } }
    }
}

struct MemoryMapView: View {
    @EnvironmentObject private var api: API
    @State private var data = J(NSNull())
    @State private var message = ""
    @State private var group = 0
    @Environment(\.dynamicTypeSize) private var typeSize
    private var levels: [J] { data["levels"].array }
    private var words: [J] { data[group == 0 ? "dueWords" : "weakWords"].array }
    private var total: Int { levels.reduce(0) { $0 + $1["count"].int } }
    var body: some View {
        List {
            if !message.isEmpty { VocabError(message) { Task { await load() } } }
            if data.isNull {
                if message.isEmpty { ProgressView("正在读取学习进度") }
            } else if total == 0 && data["dueWords"].array.isEmpty && data["weakWords"].array.isEmpty {
                StudyEmpty("还没有学习进度", "先从词库选择几个词，开始学习。", symbol: "map", tint: .teal)
                NavigationLink("从词库挑选") { WordLibraryView() }
            } else {
                Section("掌握程度 · 共 \(total) 个词") {
                    ForEach(Array(levels.enumerated()), id: \.offset) { _, item in
                        let level = item["level"].int
                        let count = item["count"].int
                        let layout = typeSize.isAccessibilitySize
                            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6))
                            : AnyLayout(HStackLayout(spacing: 14))
                        layout {
                            Text(Vocab.level(level)).font(.subheadline)
                            ProgressView(value: Double(count), total: Double(max(total, 1))).tint(Vocab.color(level))
                            Text("\(count)").monospacedDigit().foregroundStyle(.secondary)
                        }.accessibilityElement(children: .combine)
                    }
                }
                Section {
                    Picker("复习范围", selection: $group) {
                        Text("待复习").tag(0)
                        Text("薄弱词").tag(1)
                    }.pickerStyle(.segmented)
                    if words.isEmpty {
                        StudyEmpty(group == 0 ? "暂无待复习的词" : "暂无薄弱词", "可以继续学习新词。", symbol: "checkmark.circle", tint: .green)
                    }
                    else {
                        NavigationLink {
                            ReviewView(wordIDs: Array(words.prefix(50).map { $0["id"].int }))
                        } label: { Label("默写这 \(min(50, words.count)) 个词", systemImage: "pencil.line") }
                    }
                    ForEach(words) { word in
                        NavigationLink { MemoryWordView(word: word) } label: {
                            VStack(alignment: .leading, spacing: 5) {
                                Text(word["word"].string).font(.headline)
                                Text(word["meaning"].string).font(.subheadline).foregroundStyle(.secondary)
                                if !word["journey"]["reason"].string.isEmpty {
                                    Text(word["journey"]["reason"].string).font(.caption).foregroundStyle(.tint)
                                }
                            }.padding(.vertical, 3)
                        }
                    }
                }
            }
        }
        .studyPage()
        .navigationTitle("记忆地图").navigationBarTitleDisplayMode(.inline)
        .task { await load() }.refreshable { await load() }
    }
    @MainActor private func load() async {
        message = ""
        do { data = try await api.post("/memory-map/overview", ["days": 7]) }
        catch { if !Task.isCancelled { message = error.localizedDescription } }
    }
}

private struct MemoryWordView: View {
    let word: J
    @EnvironmentObject private var api: API
    @State private var detail = J(NSNull())
    @State private var level = 0
    @State private var message = ""
    @State private var saving = false
    private var item: J { detail.isNull ? word : detail }
    private var journey: J { item["journey"] }
    var body: some View {
        List {
            Section {
                HStack {
                    Text(item["word"].string).font(.title2.bold()).textSelection(.enabled)
                    Spacer()
                    PronounceButton(text: item["word"].string, wordID: word["id"].int)
                }
                if !item["phonetic"].string.isEmpty { Text(item["phonetic"].string).foregroundStyle(.secondary) }
                Text(item["meaning"].string)
                if !journey.isNull {
                    Text(journey["label"].string).font(.headline).foregroundStyle(.tint)
                    Text(journey["reason"].string)
                    if !journey["nextAction"]["description"].string.isEmpty {
                        Text(journey["nextAction"]["description"].string).foregroundStyle(.secondary)
                    }
                }
                if !message.isEmpty { VocabError(message) { Task { await load() } } }
                if !detail.isNull {
                    WordChoicePicker(title: "掌握程度", options: Vocab.levels, value: $level, all: false).disabled(saving)
                    if detail["level"].int != level {
                        Button { Task { await save() } } label: { WordPrimaryLabel("保存掌握程度", saving) }.disabled(saving)
                    }
                }
            }
            if !journey["evidence"].array.isEmpty {
                Section("学习轨迹") {
                    ForEach(Array(journey["evidence"].array.enumerated()), id: \.offset) { _, event in
                        VStack(alignment: .leading, spacing: 5) {
                            Text(event["title"].string).font(.headline)
                            Text(event["detail"].string)
                            if !event["occurredAt"].string.isEmpty {
                                Text(Vocab.date(event["occurredAt"].string)).font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }
            NavigationLink("在词库中查看") { WordLibraryView(initialQuery: word["word"].string) }
        }
        .studyPage()
        .navigationTitle("记忆详情").navigationBarTitleDisplayMode(.inline).task { await load() }
    }
    @MainActor private func load() async {
        message = ""
        do {
            detail = try await api.post("/memory-map/word-detail", ["wordId": word["id"].int])
            level = detail["level"].int
        } catch { if !Task.isCancelled { message = error.localizedDescription } }
    }
    @MainActor private func save() async {
        saving = true
        defer { saving = false }
        do {
            _ = try await api.post("/memory-map/update-level", ["wordId": word["id"].int, "level": level])
            await load()
        } catch { message = error.localizedDescription }
    }
}
