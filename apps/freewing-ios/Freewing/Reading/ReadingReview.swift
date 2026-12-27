import SwiftUI

struct ReadingReview: View {
    let task: J
    let score: J
    var restart: (() -> Void)? = nil
    @Environment(\.dynamicTypeSize) private var type
    @State private var passage = false
    @State private var mistakes = false
    @State private var lookup: ReadingSelection?
    @State private var paragraph: Int?
    var body: some View {
        VStack(spacing: 0) {
            Picker("复盘", selection: $passage) {
                Text("答题解析").tag(false)
                Text("对照原文").tag(true)
            }.pickerStyle(.segmented).padding(.horizontal).padding(.vertical, 8)
            if passage {
                ReadingPassage(article: ReadingArticle(task), position: $paragraph) { lookup = $0 }
            } else {
                List {
                    summary
                    Section {
                        let results = score["results"].array
                        let hasErrors = results.contains { !$0["correct"].bool }
                        if hasErrors { Toggle("只看错题", isOn: $mistakes) }
                        ForEach(results.indices, id: \.self) { index in
                            let result = results[index]
                            if !hasErrors || !mistakes || !result["correct"].bool { answer(result, index) }
                        }
                    }
                    if let restart {
                        Section {
                            Button("重新练习", action: restart).buttonStyle(StudyPrimaryStyle())
                                .listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
                        }
                    }
                }.studyPage()
            }
        }.background(StudyBackdrop()).sheet(item: $lookup) { ReadingWordSheet(selection: $0) }
    }
    private var summary: some View {
        let compact = type >= .xxLarge
        let layout = compact ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout())
        return Section {
            layout {
                Text("\(score["score"].string) 分").font(.system(.largeTitle, design: .rounded, weight: .bold)).foregroundStyle(.tint)
                    .accessibilityIdentifier("reading.score")
                if !compact { Spacer() }
                VStack(alignment: compact ? .leading : .trailing) {
                    Text("答对 \(score["correctCount"].int) · 答错 \(score["wrongCount"].int)")
                    if !score["elapsedSeconds"].isNull {
                        let elapsed = score["elapsedSeconds"].int
                        Text("用时 \(elapsed/60) 分 \(elapsed%60) 秒").foregroundStyle(.secondary)
                    }
                }.font(.subheadline)
            }
            if !score["weakWords"].array.isEmpty {
                Text("待复习词汇  " + score["weakWords"].array.map(\.string).joined(separator: " · ")).textSelection(.enabled)
            }
            ForEach(score["nextSuggestions"].array.indices, id: \.self) { index in
                Text(score["nextSuggestions"][index].string).font(.callout)
            }
        } header: {
            Text(ReadingArticle(task).title).textCase(nil)
        }
    }
    private func answer(_ result: J, _ index: Int) -> some View {
        let questions = task["questions"].array
        let id = result["questionId"].string
        let offset = questions.firstIndex(where: { $0.id == id }) ?? index
        let q = task["questions"][offset]
        let ok = result["correct"].bool
        let fallback = score["answers"].array.first(where: { $0["questionId"].string == id })
        let selected =
            result["userSelectedIndex"].isNull ? (fallback?["selectedIndex"].int ?? -1) : result["userSelectedIndex"].int
        return VStack(alignment: .leading, spacing: 9) {
            HStack(alignment: .firstTextBaseline) {
                Image(systemName: ok ? "checkmark.circle.fill" : "xmark.circle.fill")
                    .foregroundStyle(ok ? Color.green : .red).accessibilityLabel(ok ? "正确" : "错误")
                Text("\(offset + 1). " + q["stem"].string).font(.headline).fixedSize(horizontal: false, vertical: true)
            }
            if !ok { Text("你的答案  " + (selected < 0 ? "未作答" : q["options"][selected].string)) }
            Text("正确答案  " + q["options"][result["correctIndex"].int].string).fontWeight(.medium)
            if !result["explanation"].string.readingTrimmed.isEmpty {
                Text(result["explanation"].string).font(.callout).lineSpacing(4).foregroundStyle(.secondary)
            }
        }.textSelection(.enabled).padding(.vertical, 8)
    }
}

struct ReadingHistory: View {
    let task: J
    @EnvironmentObject private var api: API
    @State private var records: [J] = []
    @State private var total = 0
    @State private var page = 1
    @State private var message = ""
    @State private var loading = true
    @State private var deleting: Int?
    var body: some View {
        List {
            if !message.isEmpty {
                ReadingNotice(message)
                Button("重试") { Task { await load() } }
            } else if loading {
                ProgressView()
            } else if records.isEmpty {
                StudyEmpty("还没有作答记录", "交卷后可在这里查看历次得分和解析。", symbol: "clock")
            }
            ForEach(records, id: \.readingAttemptID) { attempt in
                let id = attempt.readingAttemptID
                NavigationLink {
                    ReadingPastAttempt(task: task, id: id)
                } label: {
                    HStack {
                        Text("\(attempt["score"].string) 分").font(.headline)
                        Spacer()
                        Text(attempt["createTime"].string.readingDate).font(.subheadline).foregroundStyle(.secondary)
                    }.frame(minHeight: 40)
                }.swipeActions(allowsFullSwipe: false) {
                    Button("删除", role: .destructive) { deleting = id }
                }
            }
            ReadingPages(page: $page, count: total)
        }
        .studyPage()
        .toolbar(.hidden, for: .tabBar)
        .navigationTitle("作答记录").navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }.task(id: page) { await load() }
        .confirmationDialog(
            "永久删除本次作答记录？", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
            titleVisibility: .visible, presenting: deleting
        ) { id in
            Button("删除", role: .destructive) {
                Task {
                    do {
                        _ = try await api.post("/context-lab/delete-attempt", ["attemptId": id])
                        if records.count == 1 && page > 1 { page -= 1 } else { await load() }
                    } catch { message = error.localizedDescription }
                }
            }
        }
    }
    private func load() async {
        loading = true
        message = ""
        defer { loading = false }
        do {
            let result = try await api.post(
                "/context-lab/attempt-history", ["taskId": task.readingTaskID, "page": page, "pageSize": 20])
            guard !Task.isCancelled else { return }
            records = result["list"].array
            total = result["total"].int
        } catch { if !Task.isCancelled { message = error.localizedDescription } }
    }
}
extension J {
    fileprivate var readingAttemptID: Int { self["attemptId"].int > 0 ? self["attemptId"].int : self["id"].int }
}
private struct ReadingPastAttempt: View {
    let task: J
    let id: Int
    @EnvironmentObject private var api: API
    @State private var score: J?
    @State private var message = ""
    var body: some View {
        Group {
            if let score {
                ReadingReview(task: task, score: score)
            } else if message.isEmpty {
                ProgressView()
            } else {
                ReadingNotice(message)
                Button("重试") { Task { await load() } }
            }
        }.navigationTitle("作答复盘").navigationBarTitleDisplayMode(.inline)
            .toolbar(.hidden, for: .tabBar)
            .toolbar { ReaderSizing() }
            .task { await load() }
    }
    private func load() async {
        message = ""
        do { score = try await api.post("/context-lab/attempt-detail", ["attemptId": id]) } catch {
            message = error.localizedDescription
        }
    }
}
