import AVFoundation
import SwiftUI

enum MixedWordTask {
    static func label(_ mode: String) -> String {
        switch mode {
        case "root_family": return "词根词族"
        case "micro_scene": return "情境填空"
        case "confusion": return "易混辨析"
        case "listening": return "听音识词"
        case "output": return "主动拼写"
        default: return mode
        }
    }

    static func audioPath(_ value: String) -> String? {
        let path = value.hasPrefix("/api/") ? String(value.dropFirst(4)) : value
        guard path.hasPrefix("/learning-session/audio/"), !path.contains(".."),
              !path.contains("%"), path.hasSuffix(".mp3") else { return nil }
        return path
    }

    static func attempt(snapshot: J, answer: [String: String], hints: Set<String>, uid: String) -> [String: Any] {
        ["sessionId": snapshot["sessionId"].int, "sessionVersion": snapshot["sessionVersion"].int,
         "itemId": snapshot["currentItem"]["itemId"].int, "attemptUid": uid,
         "answer": answer, "hintCount": hints.count, "hintTypes": hints.sorted()]
    }
}

struct MixedWordStudy: View {
    let words: [J]
    let query: VocabQuery
    let count: Int
    @EnvironmentObject private var api: API
    @State private var modes = [String]()
    @State private var selected = Set<String>()
    @State private var ids = [Int]()
    @State private var plan = J(NSNull())
    @State private var session = J(NSNull())
    @State private var feedback = J(NSNull())
    @State private var uid = UUID().uuidString
    @State private var text = ""
    @State private var choice = ""
    @State private var hints = Set<String>()
    @State private var storyExpanded: Bool?
    @State private var busy = false
    @State private var message = ""
    @State private var player: AVAudioPlayer?
    @State private var playing = false
    @State private var audioFailed = false
    @State private var restored = false
    @State private var reset = false
    @FocusState private var typing: Bool

    private var store: WordDraft<Int> { WordDraft(owner: api.user["id"].int, scope: "mixed") }
    private var current: J { session["currentItem"] }
    private var question: J { current["item"] }
    private var status: String { session["status"].string }
    private var setupBody: [String: Any] {
        ["wordIds": ids, "selectedModes": modes.filter { selected.contains($0) }]
    }

    var body: some View {
        List {
            if !message.isEmpty {
                VocabError(message) { Task { await restore() } }
            }
            if session.isNull {
                setup
            } else if status == "completed" {
                result
            } else if status == "paused" {
                Section {
                    Label("学习已暂停", systemImage: "pause.circle")
                    Button("继续学习") { Task { await transition("pause") } }
                }
            } else if !feedback.isNull {
                evaluation
            } else if !current.isNull {
                activity
            } else if status == "active" {
                Button { Task { await transition("complete") } } label: {
                    WordPrimaryLabel("查看学习结果")
                }.buttonStyle(StudyPrimaryStyle())
            } else {
                Text(status == "failed" ? "本次学习无法继续" : "学习内容准备中")
                Button("刷新学习进度") { Task { await restore() } }
            }
            if busy { ProgressView("正在同步…") }
        }
        .studyPage()
        .disabled(busy)
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle("混合学习").navigationBarTitleDisplayMode(.inline)
        .toolbar(status == "active" ? .hidden : .automatic, for: .tabBar)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                if status == "active" && !current.isNull && feedback.isNull {
                    Button("暂停") { Task { await transition("pause") } }.disabled(busy)
                }
                if !session.isNull || !message.isEmpty {
                    Button("新一轮") { reset = true }.disabled(busy)
                }
            }
        }
        .confirmationDialog("重新选择学习范围？本机将不再恢复当前进度。", isPresented: $reset, titleVisibility: .visible) {
            Button("新一轮", role: .destructive) {
                store.remove(); session = J(NSNull()); plan = J(NSNull()); clear()
                Task { await restore() }
            }
            Button("取消", role: .cancel) {}
        }
        .task { if !restored { restored = true; await restore() } }
        .onDisappear { player?.stop() }
    }

    @ViewBuilder private var setup: some View {
        if !modes.isEmpty {
            Section("学习方式 · \(ids.count) 个词") {
                ForEach(modes, id: \.self) { mode in
                    Button {
                        if selected.contains(mode) { selected.remove(mode) } else { selected.insert(mode) }
                        plan = J(NSNull()); uid = UUID().uuidString
                    } label: {
                        HStack {
                            Text(MixedWordTask.label(mode)).foregroundStyle(.primary)
                            Spacer()
                            Image(systemName: selected.contains(mode) ? "checkmark.circle.fill" : "circle")
                                .font(.title2).foregroundStyle(.blue)
                        }.contentShape(Rectangle()).frame(minHeight: 38)
                    }.buttonStyle(.plain)
                }
                Button("预览学习计划") { Task { await preview() } }.disabled(ids.isEmpty || selected.isEmpty)
            }
        }
        if !plan.isNull {
            Section {
                ForEach(Array(plan["blocks"].array.enumerated()), id: \.offset) { _, block in
                    LabeledContent(MixedWordTask.label(block["mode"].string), value: "\(block["answerItemCount"].int) 题")
                }
                let unavailable = plan["words"].array.filter { $0["adaptationStatus"].string == "unadapted" }
                if !unavailable.isEmpty {
                    Text("\(unavailable.count) 个词尚未适配，请换一种学习方式。").foregroundStyle(.orange)
                }
                Button { Task { await start() } } label: { WordPrimaryLabel("开始混合学习", busy) }
                    .buttonStyle(StudyPrimaryStyle()).disabled(!unavailable.isEmpty || plan["blocks"].array.isEmpty)
            } header: { Text("预计 \(max(1, (plan["estimatedSeconds"].int + 59) / 60)) 分钟") }
            footer: { Text("按所选模式生成练习可能消耗 AI 用量。学习结果将计入掌握程度。") }
        }
    }

    @ViewBuilder private var activity: some View {
        let choices = question["choices"].isNull ? question["meaningChoices"].array : question["choices"].array
        Section("\(MixedWordTask.label(current["mode"].string)) · 已完成 \(session["submittedResults"].array.count) 题") {
            if current["mode"].string == "listening" {
                ForEach(["britishUrl", "americanUrl"], id: \.self) { key in
                    if let path = MixedWordTask.audioPath(question["audio"][key].string) {
                        HStack {
                            Button { Task { await play(path, slow: false) } } label: {
                                Label(key == "britishUrl" ? "播放英音" : "播放美音", systemImage: "speaker.wave.2.fill")
                            }
                            Spacer()
                            Button("慢速提示") { Task { await play(path, slow: true) } }
                        }.buttonStyle(.borderless).frame(minHeight: 40).disabled(playing)
                    }
                }
                if audioFailed { Text("音频暂不可用，可重新播放或跳过。").foregroundStyle(.orange) }
            }
            if !question["scene"]["sentences"].array.isEmpty {
                let scene = question["scene"]
                DisclosureGroup(isExpanded: Binding(get: {
                    storyExpanded ?? question["showStoryInitially"].bool
                }, set: { expanded in
                    storyExpanded = expanded
                    if expanded && !question["showStoryInitially"].bool { hints.insert("show_meaning") }
                })) {
                    ForEach(Array(scene["sentences"].array.enumerated()), id: \.offset) { _, sentence in
                        Text(sentence.string)
                    }
                } label: { Text(scene["title"].string) }
            }
            ForEach(["root", "targetWord", "contrast", "sceneTitle", "scene", "meaning", "clozeSentence", "transferSentence", "prompt"], id: \.self) { key in
                if !question[key].string.isEmpty {
                    Text(question[key].string).font(key == "prompt" ? .headline : .body)
                }
            }
            if !choices.isEmpty {
                ForEach(Array(choices.enumerated()), id: \.offset) { _, option in
                    Button {
                        choice = option["value"].string
                    } label: {
                        HStack {
                            Image(systemName: choice == option["value"].string ? "checkmark.circle.fill" : "circle").foregroundStyle(.blue)
                            Text(option["label"].string)
                            Spacer()
                        }.frame(minHeight: 40).contentShape(Rectangle())
                    }.buttonStyle(.plain)
                }
            } else {
                let cue = question["cue"].isNull ? question["spellingCue"] : question["cue"]
                if !cue.isNull {
                    if hints.contains("show_spelling") {
                        Text("首字母 \(cue["firstLetter"].string) · 共 \(cue["length"].int) 个字母").foregroundStyle(.secondary)
                    } else { Button("查看拼写提示") { hints.insert("show_spelling") } }
                }
                TextField("输入英文", text: $text).textInputAutocapitalization(.never)
                    .autocorrectionDisabled().focused($typing).submitLabel(.done)
            }
        }
        Section {
            Button {
                typing = false
                let kind = question["itemType"].string == "listening_spelling" ? "spelling" : "output"
                let typed = text.trimmingCharacters(in: .whitespacesAndNewlines)
                let answer = choices.isEmpty ? ["kind": kind, "text": typed] : ["kind": "choice", "selectedValue": choice]
                Task { await submit(answer) }
            } label: { WordPrimaryLabel("核对答案", busy) }
                .buttonStyle(StudyPrimaryStyle())
                .disabled(choices.isEmpty ? text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || text.utf16.count > 160 : choice.isEmpty)
            Button("暂时不会") { Task { await submit(["kind": "skip", "reason": "dont_know"]) } }
            if audioFailed {
                Button("音频无法播放，跳过") { Task { await submit(["kind": "skip", "reason": "audio_unavailable"]) } }
            }
        }
    }

    private var evaluation: some View {
        Section {
            let correct = feedback["outcome"].string == "correct"
            let info = feedback["feedback"]
            Label(correct ? "回答正确" : "再复习一下", systemImage: correct ? "checkmark.circle.fill" : "book")
                .font(.headline).foregroundStyle(correct ? Color.green : .orange)
            if !info["expectedLabel"].string.isEmpty { Text(info["expectedLabel"].string) }
            if !info["expected"].string.isEmpty { Text(info["expected"].string).font(.title2.bold()) }
            if !info["explanation"].string.isEmpty { Text(info["explanation"].string) }
            if !question["usageNote"].string.isEmpty { Text(question["usageNote"].string) }
            Button { Task { await restore() } } label: { WordPrimaryLabel("继续", busy) }.buttonStyle(StudyPrimaryStyle())
        }
    }

    @ViewBuilder private var result: some View {
        let report = session["result"]
        Section("本轮完成") {
            if report.isNull {
                LabeledContent("已完成", value: "\(session["submittedResults"].array.count) 题")
            } else {
                LabeledContent("词汇数", value: report["completedWords"].string)
                LabeledContent("独立答对", value: report["independentCorrect"].string)
                LabeledContent("提示后答对", value: report["hintedCorrect"].string)
                LabeledContent("仍需加强", value: report["needsWork"].string)
            }
        }
        ForEach(Array(report["words"].array.enumerated()), id: \.offset) { _, row in
            NavigationLink { WordLibraryView(initialQuery: row["word"].string) } label: {
                VStack(alignment: .leading, spacing: 4) {
                    Text(row["word"].string).font(.headline)
                    Text("建议复习　\(Vocab.date(row["nextReviewAt"].string))").font(.caption).foregroundStyle(.secondary)
                }
            }
        }
    }

    private func clear() {
        storyExpanded = nil
        feedback = J(NSNull()); uid = UUID().uuidString; text = ""; choice = ""; hints = []; message = ""
        player?.stop(); audioFailed = false
    }

    @MainActor private func run(_ work: () async throws -> Void) async {
        guard !busy else { return }
        busy = true; message = ""
        defer { busy = false }
        do { try await work() }
        catch { if !Task.isCancelled { message = error.localizedDescription } }
    }

    @MainActor private func restore() async {
        await run {
            if let id = store.load() { try await detail(id); return }
            let data = try await api.post("/learning-session/capabilities")
            modes = data["modes"].array.filter { $0["status"].string == "enabled" }.map { $0["mode"].string }
            selected = Set(modes)
            guard !modes.isEmpty else { throw FWError("暂无可用的学习方式。") }
            if words.isEmpty {
                let list = try await api.post("/english/filterWordList", query.payload(page: 1, pageSize: min(20, count)))
                ids = list["list"].array.prefix(min(20, count)).map { $0["id"].int }
            } else { ids = words.map { $0["id"].int } }
            guard (1...20).contains(ids.count) else { throw FWError("请在词库中选择 1 至 20 个词。") }
        }
    }
    @MainActor private func detail(_ id: Int) async throws {
        let data = try await api.post("/learning-session/detail", ["sessionId": id])
        guard data["sessionId"].int == id else { throw FWError("无法读取本轮学习。") }
        clear(); session = data
        if status == "completed" { store.remove() }
    }
    @MainActor private func preview() async {
        await run { plan = try await api.post("/learning-session/preview", setupBody) }
    }
    @MainActor private func start() async {
        await run {
            var payload = setupBody
            payload["requestUid"] = uid
            let created = try await api.post("/learning-session/create", payload)
            let id = created["sessionId"].int
            guard id > 0 else { throw FWError("无法读取本轮编号。") }
            store.save(id)
            try await detail(id)
        }
    }
    @MainActor private func transition(_ action: String) async {
        await run {
            let id = session["sessionId"].int
            _ = try await api.post("/learning-session/\(action)", ["sessionId": id, "sessionVersion": session["sessionVersion"].int])
            try await detail(id)
        }
    }
    @MainActor private func submit(_ answer: [String: String]) async {
        await run {
            player?.stop()
            let payload = MixedWordTask.attempt(snapshot: session, answer: answer, hints: hints, uid: uid)
            feedback = try await api.post("/learning-session/submit", payload)
        }
    }
    @MainActor private func play(_ path: String, slow: Bool) async {
        guard !playing else { return }
        playing = true; audioFailed = false
        let itemID = current["itemId"].int
        defer { playing = false }
        do {
            let data = try await api.audio(path)
            guard itemID == current["itemId"].int, feedback.isNull, status == "active" else { return }
            let sound = try AVAudioPlayer(data: data)
            sound.enableRate = true; sound.rate = slow ? 0.75 : 1
            player?.stop(); player = sound
            if !sound.play() { throw FWError("音频无法播放") }
            if slow { hints.insert("replay_slow") }
        } catch { audioFailed = true }
    }
}
