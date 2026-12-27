import SwiftUI

struct ReadingRound: Codable, Equatable {
    var answers: [String: Int] = [:]
    var flags: Set<String> = []
    var index = 0
    var start: Date?
    var end: Date?
    var frozenAt: Date?
    var lastParagraph: Int?
    var session = 0

    func remaining(at date: Date) -> Int {
        guard let end else { return 0 }
        return max(0, Int(ceil(end.timeIntervalSince(date))))
    }
    func elapsed(at date: Date) -> Int {
        guard let start else { return 0 }
        let stop = frozenAt ?? date
        return max(0, Int(min(end ?? stop, stop).timeIntervalSince(start)))
    }
    static func key(_ q: J, _ i: Int) -> String { q.id.isEmpty ? "q-\(i)" : q.id }
    func submitBody(_ questions: [J], now: Date) -> [String: Any] {
        let choices: [[String: Any]] = questions.enumerated().compactMap { i, q in
            let key = Self.key(q, i)
            guard let choice = answers[key], q["options"].array.indices.contains(choice) else { return nil }
            return ["questionId": key, "selectedIndex": choice]
        }
        return ["sessionId": session, "answers": choices, "elapsedSeconds": elapsed(at: now)]
    }
}

struct ReadingSession: View {
    let taskID: Int
    let exam: Bool
    @EnvironmentObject private var api: API
    @Environment(\.scenePhase) private var phase
    @State private var task: J?
    @State private var result: J?
    @State private var round = ReadingRound()
    @State private var minutes = 20
    @State private var confirming = false
    @State private var translating = false
    @State private var confirmTranslation = false
    @State private var showTranslation = false
    @Environment(\.dynamicTypeSize) private var type
    @State private var readingOnly = false
    @State private var translations: [String] = []
    @State private var now = Date.now
    @State private var submitting = false
    @State private var expanded = false
    @State private var questionGrid = false
    @State private var issue = ""
    @State private var restored = false
    @State private var lookup: ReadingSelection?
    private var key: String { "reading.round.v1.\(api.user.id).\(taskID).\(exam)" }
    private var questions: [J] { task?["questions"].array ?? [] }
    private var locked: Bool { round.frozenAt != nil || submitting }
    private var remaining: Int { round.remaining(at: now) }
    private var unanswered: Int {
        questions.enumerated().filter { index, question in
            guard let choice = round.answers[ReadingRound.key(question, index)] else { return true }
            return !question["options"].array.indices.contains(choice)
        }.count
    }

    var body: some View {
        Group {
            if let task {
                if let result {
                    ReadingReview(task: task, score: result) {
                        self.result = nil
                        round = ReadingRound()
                        restored = false
                        expanded = false
                        readingOnly = false
                        showTranslation = false
                        if !exam { start() }
                    }
                } else if round.start == nil {
                    waiting
                } else {
                    paper(task)
                }
            } else if issue.isEmpty {
                ProgressView("正在打开练习…")
            } else {
                ContentUnavailableView {
                    Label("练习暂时无法打开", systemImage: "doc.text.magnifyingglass")
                } description: {
                    Text(issue)
                } actions: {
                    Button("重试") { Task { await load() } }
                }
            }
        }
        .navigationTitle(result == nil ? (exam ? "雅思单篇" : "自主练习") : "作答复盘")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        .navigationBarBackButtonHidden(submitting)
        .toolbar {
            if let task {
                if result == nil, exam, round.start != nil {
                    ToolbarItem(placement: .principal) {
                        Label(String(format: "%02d:%02d", remaining / 60, remaining % 60), systemImage: "timer")
                            .font(.headline.monospacedDigit()).foregroundStyle(remaining < 120 ? Color.red : Color.primary)
                    }
                }
                ToolbarItem(placement: .topBarTrailing) { ReaderSizing() }
                if !exam || round.start == nil || result != nil || (locked && !submitting) {
                    ToolbarItem(placement: .topBarTrailing) {
                        NavigationLink {
                            ReadingHistory(task: task)
                        } label: {
                            Label("作答记录", systemImage: "clock.arrow.circlepath")
                        }
                    }
                }
            }
        }
        .task { if task == nil { await load() } }
        .task(id: round.end) {
            guard exam, round.end != nil, result == nil else { return }
            repeat {
                now = .now
                if remaining == 0 {
                    if !locked, result == nil { await submit() }
                    return
                }
                do { try await Task.sleep(for: .seconds(1)) } catch { return }
            } while !Task.isCancelled && !locked && result == nil
        }
        .onChange(of: phase) {
            if phase != .active {
                persist()
            } else if exam && round.end != nil && !locked && result == nil {
                now = .now
                if remaining == 0 { Task { await submit() } }
            }
        }
        .onChange(of: round) { persist() }
        .onDisappear { persist() }
        .sheet(isPresented: $questionGrid) { navigator }
        .sheet(item: $lookup) { ReadingWordSheet(selection: $0) }
        .confirmationDialog("发送原文进行翻译？此操作会消耗 AI 额度。", isPresented: $confirmTranslation, titleVisibility: .visible) {
            Button("翻译原文") { Task { await translate() } }
        }
        .confirmationDialog(
            confirmationTitle, isPresented: $confirming,
            titleVisibility: .visible
        ) {
            Button("确认交卷") { Task { await submit() } }
            Button("继续检查", role: .cancel) {}
        } message: {
            Text("交卷后将锁定本次答案，并生成评分和解析。")
        }
    }

    private var confirmationTitle: String {
        var title = unanswered == 0 ? "已全部作答" : "还有 \(unanswered) 题未答"
        if !round.flags.isEmpty { title += "，已标记 \(round.flags.count) 题" }
        return title + "。确认交卷吗？"
    }

    private var waiting: some View {
        Form {
            Section {
                Label("单篇限时模拟", systemImage: "timer").font(.title3.bold())
                Text("本篇共 \(questions.count) 题。倒计时会在切换应用或退出页面后继续。时间到将自动提交。若已离开，重新打开时提交，空题按未作答计。").foregroundStyle(.secondary)
                Picker("答题时间", selection: $minutes) {
                    ForEach([10, 20, 30, 60], id: \.self) { n in Text("\(n) 分钟").tag(n) }
                }
            } footer: {
                Text("交卷后由服务端评分并生成解析，可能使用 AI 额度。")
            }
            Section {
                Button("开始考试") { start() }.buttonStyle(StudyPrimaryStyle())
                    .listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
            }
        }.studyPage()
    }

    private func paper(_ task: J) -> some View {
        GeometryReader { geo in
            let singlePane = geo.size.height < 600 || type.isAccessibilitySize
            VStack(spacing: 0) {
                if singlePane ? readingOnly : !expanded {
                    ReadingPassage(
                        article: ReadingArticle(task), translations: showTranslation ? translations : [],
                        position: $round.lastParagraph,
                        canCollect: !exam, select: { lookup = $0 }
                    )
                    .overlay(alignment: .bottomTrailing) {
                        if !exam {
                            Button {
                                if translations.isEmpty { confirmTranslation = true } else { showTranslation.toggle() }
                            } label: {
                                Group {
                                    if translating {
                                        ProgressView()
                                    } else {
                                        Image(systemName: showTranslation ? "text.justify.left" : "character.book.closed")
                                    }
                                }.frame(width: 44, height: 44).contentShape(Circle())
                            }
                            .accessibilityLabel("切换 AI 翻译")
                            .background(.regularMaterial, in: Circle()).padding(10).disabled(translating)
                        }
                    }
                }
                Divider()
                VStack(spacing: 0) {
                    questionHeader(singlePane: singlePane)
                    if !readingOnly && questions.indices.contains(round.index) {
                        ScrollView {
                            question(questions[round.index]).padding(.horizontal, 16).padding(.bottom, 12)
                        }.id(round.index)
                    }
                    if !issue.isEmpty { ReadingNotice(issue).padding(.horizontal).lineLimit(3) }
                    if !readingOnly { controls }
                }
                .frame(height: singlePane || expanded || readingOnly ? nil : geo.size.height * 0.48)
                .background(Color.studyPanel)
            }
            .background(StudyBackdrop())
        }
    }

    private func questionHeader(singlePane: Bool) -> some View {
        HStack {
            Button {
                questionGrid = true
            } label: {
                Label("\(round.index + 1) / \(questions.count)", systemImage: "square.grid.2x2")
            }
            .accessibilityLabel("答题卡，第 \(round.index + 1) 题，共 \(questions.count) 题")
            if type < .xLarge && !singlePane {
                Text(restored ? "已恢复进度" : "已答 \(round.answers.count) 题")
                    .foregroundStyle(.secondary).font(.caption)
            }
            Spacer()
            if singlePane {
                Button(readingOnly ? "查看题目" : "查看原文") {
                    expanded = false
                    readingOnly.toggle()
                }.font(.subheadline).frame(minHeight: 44)
            } else if !expanded {
                Button {
                    readingOnly.toggle()
                } label: {
                    Label(readingOnly ? "恢复答题" : "通读", systemImage: "book")
                        .font(.subheadline)
                }
            }
            if !singlePane && !readingOnly {
                Button {
                    expanded.toggle()
                } label: {
                    Label(expanded ? "查看原文" : "展开答题", systemImage: expanded ? "book" : "arrow.up.left.and.arrow.down.right")
                        .font(.subheadline)
                }
            }
        }.padding(.horizontal).frame(minHeight: 48)
    }

    private func question(_ q: J) -> some View {
        let qid = ReadingRound.key(q, round.index)
        return VStack(alignment: .leading, spacing: 10) {
            Text(q["stem"].string).font(.body.weight(.semibold)).fixedSize(horizontal: false, vertical: true)
            ForEach(q["options"].array.indices, id: \.self) { i in
                let selected = round.answers[qid] == i
                Button {
                    if exam && round.remaining(at: .now) == 0 { return }
                    round.answers[qid] = selected ? nil : i
                    restored = false
                } label: {
                    HStack(alignment: .firstTextBaseline, spacing: 10) {
                        Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                            .foregroundStyle(selected ? Color.accentColor : Color.secondary)
                        Text(q["options"][i].string).fixedSize(horizontal: false, vertical: true)
                            .multilineTextAlignment(.leading)
                        Spacer(minLength: 0)
                    }.padding(.horizontal, 12).padding(.vertical, 10).frame(maxWidth: .infinity, minHeight: 44)
                        .background(
                            selected ? Color.accentColor.opacity(0.12) : Color(uiColor: .secondarySystemBackground),
                            in: RoundedRectangle(cornerRadius: 13)
                        )
                        .contentShape(Rectangle())
                }.buttonStyle(.plain).disabled(locked).accessibilityAddTraits(selected ? .isSelected : [])
                    .accessibilityIdentifier("reading.answer.\(qid).\(i)")
            }
        }
    }

    private var controls: some View {
        HStack(spacing: 10) {
            if questions.count > 1 {
                Button {
                    round.index -= 1
                } label: {
                    Image(systemName: "chevron.left").frame(width: 44, height: 44)
                }
                .disabled(round.index == 0).accessibilityLabel("上一题")
                Button {
                    round.index += 1
                } label: {
                    Image(systemName: "chevron.right").frame(width: 44, height: 44)
                }
                .disabled(round.index + 1 >= questions.count).accessibilityLabel("下一题")
            }
            if questions.indices.contains(round.index) {
                let key = ReadingRound.key(questions[round.index], round.index)
                Button {
                    if !round.flags.insert(key).inserted { round.flags.remove(key) }
                } label: {
                    Image(systemName: round.flags.contains(key) ? "flag.fill" : "flag").frame(width: 44, height: 44)
                }.disabled(locked).accessibilityLabel(round.flags.contains(key) ? "取消标记" : "标记")
            }
            Spacer()
            if submitting {
                ProgressView("评分中")
            } else {
                Button(locked ? "重试交卷" : "交卷") {
                    if !exam && unanswered > 0 { questionGrid = true } else { confirming = true }
                }.buttonStyle(.borderedProminent).controlSize(.large).accessibilityIdentifier("reading.submit")
            }
        }.padding(.horizontal, 12).padding(.vertical, 5).background(.bar)
    }

    private var navigator: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(questions.indices, id: \.self) { i in
                        let key = ReadingRound.key(questions[i], i)
                        Button {
                            round.index = i
                            questionGrid = false
                            readingOnly = false
                        } label: {
                            HStack {
                                Image(systemName: round.answers[key] == nil ? "circle" : "checkmark.circle.fill")
                                Text("第 \(i+1) 题")
                                Spacer()
                                if round.flags.contains(key) { Image(systemName: "flag.fill").foregroundStyle(.orange) }
                            }
                        }
                    }
                } header: {
                    Text(
                        !exam && unanswered > 0
                            ? "自主练习需全部作答，还有 \(unanswered) 题" : "已答 \(round.answers.count) / \(questions.count)")
                }
            }.studyPage().navigationTitle("答题卡").navigationBarTitleDisplayMode(.inline)
                .toolbar { Button("完成") { questionGrid = false } }
        }.presentationDetents([.medium, .large])
    }

    private func load() async {
        issue = ""
        do {
            let fetched = try await api.post("/context-lab/detail", ["taskId": taskID])
            guard !fetched["questions"].array.isEmpty, !fetched["article"].string.isEmpty else {
                throw FWError("练习还没有准备好，请返回列表查看生成进度。")
            }
            task = fetched
            if let data = UserDefaults.standard.data(forKey: key),
                let saved = try? JSONDecoder().decode(ReadingRound.self, from: data),
                saved.session == sessionID, questions.indices.contains(saved.index), saved.start != nil
            {
                round = saved
                restored = true
                if saved.frozenAt != nil { issue = "上次提交未确认，请先在作答记录中核实。" }
            } else if !exam {
                start()
            }
        } catch { issue = error.localizedDescription }
    }
    private var sessionID: Int {
        let id = task?["articleExerciseId"].int ?? 0
        return id > 0 ? id : taskID
    }
    private func start() {
        now = .now
        round = ReadingRound(start: now, end: exam ? now.addingTimeInterval(Double(minutes * 60)) : nil, session: sessionID)
        issue = ""
    }
    private func persist() {
        guard !api.user.id.isEmpty, result == nil, round.start != nil, let data = try? JSONEncoder().encode(round) else {
            return
        }
        UserDefaults.standard.set(data, forKey: key)
    }
    private func submit() async {
        guard !submitting, result == nil, !questions.isEmpty else { return }
        submitting = true
        questionGrid = false
        confirming = false
        readingOnly = false
        issue = ""
        if round.frozenAt == nil { round.frozenAt = .now }
        persist()
        defer { submitting = false }
        do {
            let response = try await api.post("/context-lab/submit", round.submitBody(questions, now: .now))
            guard !response["results"].array.isEmpty else { throw FWError("没有收到评分结果。") }
            result = response
            UserDefaults.standard.removeObject(forKey: key)
        } catch { issue = "\(error.localizedDescription) 答案已保留，请先核对作答记录，再决定是否重试。" }
    }
    private func translate() async {
        guard !translating, let task else { return }
        if !translations.isEmpty {
            showTranslation.toggle()
            return
        }
        translating = true
        defer { translating = false }
        do {
            let paragraphs = ReadingArticle(task).paragraphs
            let response = try await api.post(
                "/context-lab/translate-article", ["article": paragraphs.joined(separator: "\n\n")])
            let lines = response["translations"].array.map(\.string)
            guard lines.count == paragraphs.count else { throw FWError("译文和原文段落数量不匹配。") }
            translations = lines
            showTranslation = true
            issue = ""
        } catch { issue = error.localizedDescription }
    }
}

struct ReadingPassage: View {
    let article: ReadingArticle
    var translations: [String] = []
    @Binding var position: Int?
    var canCollect = true
    var select: (ReadingSelection) -> Void
    @AppStorage("reading.zoom") private var zoom = 1.0
    @ScaledMetric private var base: CGFloat = 18
    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 18) {
                Text(article.title).font(.title2.bold()).textSelection(.enabled)
                ForEach(article.paragraphs.indices, id: \.self) { i in
                    let text = article.paragraphs[i]
                    VStack(alignment: .leading, spacing: 9) {
                        if canCollect {
                            ReadingText(paragraph: text, size: base * zoom, action: "收进词库", select: select)
                        } else {
                            Text(text).font(.system(size: base * zoom, design: .serif)).lineSpacing(6).textSelection(
                                .enabled)
                        }
                        if translations.indices.contains(i) {
                            Text(translations[i]).foregroundStyle(.secondary).lineSpacing(5).textSelection(.enabled)
                        }
                    }.id(i)
                }
            }.scrollTargetLayout().padding(18).padding(.bottom, 56)
        }.scrollPosition(id: $position, anchor: .top)
    }
}
