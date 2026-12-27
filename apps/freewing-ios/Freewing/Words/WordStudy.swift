import SwiftUI

struct StudyDeck: Codable {
    var words: [VocabItem]
    var index = 0
    var known = 0
    var revealed = false

    var current: VocabItem? { words.indices.contains(index) ? words[index] : nil }
    var valid: Bool {
        (1...50).contains(words.count) && (0...words.count).contains(index) && (0...index).contains(known)
        && words.allSatisfy { $0.id > 0 && !$0.text.isEmpty } && Set(words.map(\.id)).count == words.count
    }
    mutating func record(remembered: Bool) {
        guard revealed, current != nil else { return }
        if remembered { known += 1 }
        index += 1
        revealed = false
    }
}

struct LearnView: View {
    var words: [J] = []
    @EnvironmentObject private var api: API
    @State private var deck: StudyDeck?
    @State private var count = 10
    @State private var level = -1
    @State private var kind = -1
    @State private var errorMessage = ""
    @State private var busy = false
    @State private var confirmReset = false
    @State private var restored = false
    @State private var storageFailed = false
    private var store: WordDraft<StudyDeck> {
        WordDraft(owner: api.user["id"].int, scope: "learn", ids: words.map { $0["id"].int })
    }

    var body: some View {
        Group {
            if let deck {
                GeometryReader { viewport in
                    ScrollView {
                        VStack(spacing: 18) {
                            if let word = deck.current {
                                flashcard(deck, word, height: viewport.size.height)
                            } else {
                                completion(deck)
                            }
                            VocabError(errorMessage)
                            if storageFailed { Text("本地保存失败，离开前请完成本组学习。").foregroundStyle(.orange) }
                        }.padding()
                    }
                    .id(deck.index)
                }
                .background(StudyBackdrop())
                .safeAreaInset(edge: .bottom) {
                    if deck.current != nil { rating(deck) }
                }
            } else {
                setup
            }
        }
        .navigationTitle(deck == nil ? "词汇学习" : "词卡学习")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(deck?.current == nil ? .automatic : .hidden, for: .tabBar)
        .toolbar {
            if deck?.current != nil { Button("换一组") { confirmReset = true }.disabled(busy) }
        }
        .confirmationDialog("结束本组学习？已保存的掌握程度不会丢失。", isPresented: $confirmReset, titleVisibility: .visible) {
            Button("结束本组", role: .destructive) { reset() }
            Button("取消", role: .cancel) {}
        }
        .task {
            guard !restored else { return }
            restored = true
            if let saved = store.load(), saved.valid { deck = saved }
        }
    }
    private var setup: some View {
        Form {
            Section {
                StudyIntro(tool: .books, title: "先回忆，再翻卡", detail: "根据记忆情况标记单词，进度自动保存在本机。")
            }
            Section {
                if words.isEmpty {
                    WordChoicePicker(title: "掌握程度", options: Vocab.levels, value: $level)
                    WordChoicePicker(title: "词条类型", options: Vocab.kinds, value: $kind)
                    WordCountPicker(count: $count)
                } else {
                    LabeledContent("已选词条", value: "\(words.count) 个")
                }
            } header: { Text("学习范围") }
            VocabError(errorMessage)
            Button { Task { await start() } } label: { WordPrimaryLabel("开始学习", busy) }
                .buttonStyle(StudyPrimaryStyle()).disabled(busy).listRowBackground(Color.clear).listRowInsets(EdgeInsets())
            Section {
                NavigationLink {
                    MixedWordStudy(words: words, query: VocabQuery(kind: kind, level: level), count: count)
                } label: { Label("混合学习", systemImage: "square.grid.2x2") }
                .disabled(words.count > 20)
            } footer: { Text("多种题型交替练习，每轮最多 20 个词。") }
            if words.isEmpty {
                NavigationLink("从词库挑选") { WordLibraryView() }
            }
        }
        .studyPage()
    }

    private func flashcard(_ deck: StudyDeck, _ item: VocabItem, height: CGFloat) -> some View {
        VStack(spacing: 18) {
            StudyPosition(index: deck.index, count: deck.words.count, detail: "记住了 \(deck.known) 个")
            VStack(spacing: 16) {
                Text(item.text).font(.largeTitle.bold()).multilineTextAlignment(.center)
                    .textSelection(.enabled).environment(\.locale, Locale(identifier: "en_GB"))
                HStack {
                    if !item.phonetic.isEmpty { Text(item.phonetic).foregroundStyle(.secondary) }
                    PronounceButton(text: item.text, wordID: item.id).id(item.id)
                }
                Divider()
                if deck.revealed {
                    if !item.labels.isEmpty { Text(item.labels).font(.caption).foregroundStyle(.blue) }
                    Text(item.meaning.isEmpty ? "暂无中文释义" : item.meaning)
                        .font(.title2.weight(.semibold)).textSelection(.enabled)
                    if !item.note.isEmpty {
                        Text(item.note).frame(maxWidth: .infinity, alignment: .leading).lineSpacing(5).textSelection(.enabled)
                    }
                    if !item.reference.isEmpty { Text(item.reference).font(.footnote).foregroundStyle(.secondary) }
                    NavigationLink("在词库中查看") { WordLibraryView(initialQuery: item.text) }
                } else {
                    Label("先想一想它的意思", systemImage: "lightbulb")
                        .font(.subheadline).foregroundStyle(.secondary)
                }
            }
            .frame(maxWidth: .infinity, minHeight: min(480, max(240, height - 142)))
            .studyCard(padding: 22)
        }
    }
    private func rating(_ deck: StudyDeck) -> some View {
        HStack(spacing: 12) {
            if deck.revealed {
                Button { Task { await rate(false) } } label: { WordPrimaryLabel("还不熟") }.buttonStyle(.bordered).buttonBorderShape(.roundedRectangle(radius: 16))
                Button { Task { await rate(true) } } label: { WordPrimaryLabel("记住了", busy) }.buttonStyle(StudyPrimaryStyle())
            } else {
                Button {
                    var current = deck
                    current.revealed = true
                    persist(current)
                } label: { WordPrimaryLabel("查看释义") }.buttonStyle(StudyPrimaryStyle())
            }
        }.disabled(busy).padding().background(.bar)
    }
    private func completion(_ finished: StudyDeck) -> some View {
        VStack(spacing: 18) {
            Image(systemName: "checkmark.seal.fill").font(.system(size: 60)).foregroundStyle(.green)
            Text("这一组学完了").font(.title2.bold())
            Text("学习 \(finished.words.count) 个词，记住 \(finished.known) 个").foregroundStyle(.secondary)
            NavigationLink {
                ReviewView(wordIDs: finished.words.map(\.id))
            } label: { WordPrimaryLabel("默写这一组") }.buttonStyle(StudyPrimaryStyle())
            Button("再学一组") { reset() }.frame(minHeight: 44)
        }.padding(.top, 50)
    }
    private func reset() { store.remove(); deck = nil; errorMessage = ""; storageFailed = false }
    private func persist(_ model: StudyDeck) {
        deck = model
        if model.current == nil { store.remove() } else { storageFailed = !store.save(model) }
    }
    @MainActor private func start() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        errorMessage = ""
        do {
            var group = words
            if words.isEmpty {
                let query = VocabQuery(kind: kind, level: level)
                let response = try await api.post("/english/filterWordList", query.payload(page: 1, pageSize: count))
                group = Array(response["list"].array.prefix(count))
            }
            guard !group.isEmpty else { throw FWError("这个范围没有词条，请换个范围或先去词库添加。") }
            let model = StudyDeck(words: group.map { VocabItem($0) })
            guard model.valid else { throw FWError("请选择 1 至 50 个有效词条。") }
            persist(model)
        } catch { errorMessage = error.localizedDescription }
    }
    @MainActor private func rate(_ remembered: Bool) async {
        guard !busy, var model = deck, let word = model.current, model.revealed else { return }
        busy = true
        defer { busy = false }
        errorMessage = ""
        do {
            _ = try await api.post("/english/updateEnglishWordLevel", ["id": word.id, "englishLevel": remembered ? max(2, word.level) : 0])
            model.record(remembered: remembered)
            persist(model)
        } catch { errorMessage = "掌握程度尚未保存。\(error.localizedDescription)" }
    }
}

private struct StudyPosition: View {
    let index: Int
    let count: Int
    let detail: String

    var body: some View {
        VStack(spacing: 9) {
            HStack {
                Text("\(index + 1) / \(count)").monospacedDigit().fontWeight(.semibold)
                Spacer()
                Text(detail).foregroundStyle(.secondary)
            }.font(.subheadline)
            ProgressView(value: Double(index + 1), total: Double(max(1, count)))
        }
    }
}

private struct WordCountPicker: View {
    @Binding var count: Int
    var body: some View {
        Picker("本次词数", selection: $count) {
            ForEach([5, 10, 20, 30, 50], id: \.self) { n in Text("\(n) 个").tag(n) }
        }
    }
}

struct DictationRound: Codable {
    struct Question: Codable {
        let id: Int
        let text: String
        var answer = ""
    }
    var questions: [Question]
    let direction: Int
    var index = 0
    var pending = false

    init(_ response: J) throws {
        direction = response["direction"].int
        questions = response["questions"].array.map {
            Question(id: $0["wordId"].int, text: $0["question"].string)
        }
        guard valid else { throw FWError("本轮没有可用的题目，请重新选择。") }
    }
    var valid: Bool {
        (1...50).contains(questions.count) && questions.indices.contains(index) && (0...1).contains(direction)
            && questions.allSatisfy { $0.id > 0 && !$0.text.isEmpty } && Set(questions.map(\.id)).count == questions.count
    }
    var answered: Int { questions.filter { !$0.answer.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }.count }
    var payload: [String: Any] {
        let submitted: [[String: Any]] = questions.map { ["wordId": $0.id, "userAnswer": $0.answer.trimmingCharacters(in: .whitespacesAndNewlines)] }
        return ["answers": submitted, "direction": direction]
    }
    static func request(wordIDs: [Int], count: Int, level: Int, direction: Int, kind: Int = -1) -> [String: Any] {
        var body: [String: Any] = ["wordCount": wordIDs.isEmpty ? count : wordIDs.count, "direction": direction]
        if !wordIDs.isEmpty { body["wordIds"] = wordIDs }
        else if level >= 0 { body["proficiencyLevels"] = [level] }
        else { body["proficiencyLevels"] = [0, 1, 2, 3] }
        if wordIDs.isEmpty { body["types"] = kind >= 0 ? [kind] : [0, 1, 2] }
        return body
    }
}

struct ReviewView: View {
    @EnvironmentObject private var api: API
    private let wordIDs: [Int]
    @State private var direction: Int
    @State private var count = 10
    @State private var level = -1
    @State private var kind = -1
    @State private var round: DictationRound?
    @State private var result: J?
    @State private var prompts: [Int: String] = [:]
    @State private var confirmation = false
    @State private var resetPrompt = false
    @State private var busy = false
    @State private var restored = false
    @State private var storageFailed = false
    @State private var errorMessage = ""
    @FocusState private var focus: Bool
    private var store: WordDraft<DictationRound> {
        WordDraft(owner: api.user["id"].int, scope: "dictation", ids: wordIDs)
    }

    init(wordIDs: [Int] = [], direction: Int = 0) {
        self.wordIDs = wordIDs
        _direction = State(initialValue: direction == 1 ? 1 : 0)
    }
    var body: some View {
        Group {
            if let result {
                DictationResultView(result: result, direction: direction, prompts: prompts) {
                    self.result = nil
                }
            } else if let round {
                ScrollView {
                    VStack(spacing: 18) {
                        StudyPosition(index: round.index, count: round.questions.count, detail: "已答 \(round.answered) 题")
                        answerPanel(round)
                        if round.pending {
                            Text("上次提交未确认，请先检查默写记录，避免重复交卷。")
                                .foregroundStyle(.orange)
                            NavigationLink("默写记录") { ProgressHistoryView() }
                        }
                        if storageFailed { Text("本机存储失败，退出后可能丢失答案。").foregroundStyle(.orange) }
                        VocabError(errorMessage)
                    }.padding()
                }
                .scrollDismissesKeyboard(.interactively)
                .background(StudyBackdrop())
                .safeAreaInset(edge: .bottom) { controls(round) }
                .toolbar {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button("放弃本轮") { resetPrompt = true }.disabled(busy)
                    }
                }
                .confirmationDialog("放弃本轮答案？", isPresented: $resetPrompt, titleVisibility: .visible) {
                    Button("放弃本轮", role: .destructive) {
                        store.remove()
                        self.round = nil
                        errorMessage = ""
                    }
                    Button("取消", role: .cancel) {}
                }
                .confirmationDialog(confirmationText(round), isPresented: $confirmation, titleVisibility: .visible) {
                    Button(round.pending ? "确认重新提交" : "确认交卷") { Task { await submit() } }
                    Button("继续作答", role: .cancel) {}
                }
            } else { setup }
        }
        .toolbar(round != nil && result == nil ? .hidden : .automatic, for: .tabBar)
        .navigationTitle(result == nil ? "默写复习" : "学习回顾")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            guard !restored else { return }
            restored = true
            if let draft = store.load(), draft.valid {
                round = draft
                direction = draft.direction
            }
        }
    }
    private func confirmationText(_ draft: DictationRound) -> String {
        if draft.pending { return "上次提交可能已经保存。确定再提交一次？" }
        let n = draft.questions.count - draft.answered
        return n == 0 ? "本轮已答完，确认交卷？" : "还有 \(n) 题未答，仍要交卷吗？"
    }

    private var setup: some View {
        Form {
            Section {
                StudyIntro(tool: .review, title: "交卷后核对答案", detail: "途中退出会保留本轮答案，可以随时回来继续。")
            }
            Section {
                WordChoicePicker(title: "默写方向", options: Vocab.directions, value: $direction, all: false)
                if wordIDs.isEmpty {
                    WordChoicePicker(title: "掌握程度", options: Vocab.levels, value: $level)
                    WordChoicePicker(title: "词条类型", options: Vocab.kinds, value: $kind)
                    WordCountPicker(count: $count)
                } else {
                    LabeledContent("指定词条", value: "\(wordIDs.count) 个")
                }
            }
            VocabError(errorMessage)
            Section {
                Button { Task { await start() } } label: { WordPrimaryLabel("开始默写", busy) }
                    .buttonStyle(StudyPrimaryStyle()).disabled(busy)
                    .listRowBackground(Color.clear).listRowInsets(EdgeInsets())
            }
            Section {
                NavigationLink { ProgressHistoryView() } label: { Label("默写记录", systemImage: "clock.arrow.circlepath") }
            }
        }
        .studyPage()
    }
    private func answerPanel(_ state: DictationRound) -> some View {
        let q = state.questions[state.index]
        return VStack(spacing: 15) {
            Text(Vocab.directions[state.direction]).font(.subheadline).foregroundStyle(.secondary)
            Text(q.text).font(.title2.bold()).multilineTextAlignment(.center)
            if state.direction == 1 { PronounceButton(text: q.text, wordID: q.id).id(q.id) }
            TextField(state.direction == 0 ? "输入英文" : "输入中文释义", text: answerBinding(state.index))
                .textInputAutocapitalization(.never).autocorrectionDisabled()
                .font(.title3).padding(14)
                .background(Color(uiColor: .tertiarySystemFill), in: RoundedRectangle(cornerRadius: 12))
                .focused($focus).disabled(busy)
                .submitLabel(state.index + 1 < state.questions.count ? .next : .done)
                .onSubmit {
                    if state.index + 1 < state.questions.count { jump(state.index + 1); focus = true }
                    else { focus = false }
                }
                .accessibilityIdentifier("words.dictation.answer")
        }
        .studyCard(padding: 20)
    }
    private func answerBinding(_ index: Int) -> Binding<String> {
        Binding(get: {
            guard let draft = round, draft.questions.indices.contains(index) else { return "" }
            return draft.questions[index].answer
        }, set: { text in
            guard var draft = round, draft.questions.indices.contains(index), !busy else { return }
            draft.questions[index].answer = text
            persist(draft)
        })
    }
    private func controls(_ draft: DictationRound) -> some View {
        VStack(spacing: 8) {
            if !focus {
                ScrollViewReader { proxy in
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(draft.questions.indices, id: \.self) { i in
                                let answered = !draft.questions[i].answer.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                                Button { jump(i) } label: {
                                    Text("\(i + 1)").monospacedDigit().frame(minWidth: 44, minHeight: 44)
                                        .foregroundStyle(i == draft.index ? Color.white : Color.primary)
                                        .background(i == draft.index ? Color.blue : (answered ? Color.green.opacity(0.20) : Color.secondary.opacity(0.10)), in: Circle())
                                }
                                .accessibilityLabel("第 \(i+1) 题，\(answered ? "已答" : "未答")")
                                .accessibilityAddTraits(i == draft.index ? .isSelected : [])
                                .id(i)
                            }
                        }
                    }
                    .onChange(of: draft.index, initial: true) { _, n in proxy.scrollTo(n, anchor: .center) }
                }
            }
            HStack(spacing: 8) {
                stepButton("上一题", symbol: "chevron.left", index: draft.index - 1)
                    .disabled(draft.index == 0)
                stepButton("下一题", symbol: "chevron.right", index: draft.index + 1)
                    .disabled(draft.index == draft.questions.count - 1)
                if focus {
                    Button { focus = false } label: {
                        Image(systemName: "keyboard.chevron.compact.down").frame(width: 44, height: 44)
                    }.accessibilityLabel("收起键盘")
                }
                Button { focus = false; confirmation = true } label: { WordPrimaryLabel("交卷", busy) }.buttonStyle(StudyPrimaryStyle())
            }
        }.disabled(busy).padding(.horizontal).padding(.vertical, 10).background(.bar)
    }

    private func stepButton(_ title: String, symbol: String, index: Int) -> some View {
        Button { jump(index) } label: {
            ViewThatFits(in: .horizontal) {
                Text(title).font(.headline).fixedSize()
                Image(systemName: symbol)
            }
            .frame(maxWidth: .infinity, minHeight: 35)
        }
        .buttonStyle(.bordered).buttonBorderShape(.roundedRectangle(radius: 16))
        .accessibilityLabel(title)
    }

    private func jump(_ n: Int) {
        guard var draft = round, draft.questions.indices.contains(n) else { return }
        draft.index = n
        persist(draft)
    }
    private func persist(_ model: DictationRound) {
        round = model
        storageFailed = !store.save(model)
    }
    @MainActor private func start() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        errorMessage = ""
        do {
            let data = DictationRound.request(wordIDs: wordIDs, count: count, level: level, direction: direction, kind: kind)
            let model = try DictationRound(try await api.post("/recite/start", data))
            direction = model.direction
            persist(model)
        } catch { errorMessage = error.localizedDescription }
    }
    @MainActor private func submit() async {
        guard !busy, var model = round else { return }
        busy = true
        defer { busy = false }
        errorMessage = ""
        model.pending = true
        persist(model)
        do {
            let response = try await api.post("/recite/submit", model.payload)
            guard response["sessionId"].int > 0, !response["results"].array.isEmpty else {
                throw FWError("未收到本次交卷结果。")
            }
            prompts = Dictionary(uniqueKeysWithValues: model.questions.map { ($0.id, $0.text) })
            result = response
            round = nil
            store.remove()
        } catch { errorMessage = error.localizedDescription }
    }
}
