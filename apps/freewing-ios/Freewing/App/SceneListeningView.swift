import SwiftUI

private struct SceneEntry:Identifiable, Hashable {
    let id:String
}

struct SceneListeningView: View {
    @EnvironmentObject private var api:API
    @State private var selected:[Int]
    @State private var words = [J]()
    @State private var history = [J]()
    @State private var suggested = [Int]()
    @State private var query = ""
    @State private var page = 1
    @State private var total = 0
    @State private var busy = false
    @State private var loading = true
    @State private var historyLoading = true
    @State private var historyError = ""
    @State private var searchError = ""
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var message = ""
    @State private var session:SceneEntry?
    @State private var removing:J?
    @State private var requestID = UUID()
    @State private var scope = 0

    init(wordIDs:[Int] = []) { _selected = State(initialValue:Array(wordIDs.prefix(10))) }
    private var available:[Int] { words.map { $0["id"].int }.filter { !selected.contains($0) } }
    private var quickCount:Int { min(5, 10-selected.count, available.count) }
    var body:some View {
        List {
            Section {
                Picker("练习",selection:$scope) {
                    Text("选择单词").tag(0)
                    Text("练习记录").tag(1)
                }.pickerStyle(.segmented)
            }.listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
            if !message.isEmpty { Text(message).foregroundStyle(.red) }
            if scope == 0 { selection } else { historySection }
        }
        .studyPage()
        .navigationTitle("场景听力").navigationBarTitleDisplayMode(.inline)
        .scrollDismissesKeyboard(.interactively)
        .disabled(busy)
        .overlay { if busy { ProgressView("正在处理…").padding().background(.regularMaterial,in:RoundedRectangle(cornerRadius:14)) } }
        .navigationDestination(item:$session) { entry in SceneExercise(id:entry.id) }
        .onChange(of:selected) { _,_ in requestID = UUID() }
        .onChange(of:query) { _,_ in loading = true; page = 1 }
        .onChange(of:scope) { _,_ in message = "" }
        .task(id:"\(page)\n\(query)") { await loadPage() }
        .task { await loadHistory() }
        .refreshable { await loadHistory(); await loadPage() }
        .confirmationDialog("移除这条练习记录？",isPresented:Binding(get:{removing != nil},set:{ if !$0 {removing = nil} }),titleVisibility:.visible,presenting:removing) { row in
            Button("移除",role:.destructive) {
                Task {
                    do { _ = try await api.post("/ai-learning/sessions/"+row.id+"/remove",["confirmed":true]); await loadHistory() }
                    catch { message = error.localizedDescription }
                }
            }
        }
    }
    private var selection:some View {
        Group {
            Section {
                StudyIntro(tool:.scenes,title:"用自己的单词练听力",detail:"先核对释义，再听录音填空。每次可选 1～10 个词。")
                HStack(spacing:10) {
                    Image(systemName:"magnifyingglass").foregroundStyle(.secondary)
                    TextField("搜索英语单词",text:$query).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .submitLabel(.search).frame(minHeight:38)
                    if !query.isEmpty {
                        Button { query = "" } label: {
                            Image(systemName:"xmark.circle.fill").frame(width:36,height:40)
                        }.buttonStyle(.borderless).accessibilityLabel("清除搜索")
                    }
                }
                let layout = textSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment:.leading)) : AnyLayout(HStackLayout())
                layout {
                    Text("已选 \(selected.count) / 10").foregroundStyle(.secondary).monospacedDigit()
                    HStack(spacing:18) {
                        if !selected.isEmpty { Button("清空") { selected.removeAll() } }
                        if quickCount > 0 && !loading {
                            Button("快选 \(quickCount) 个") {
                                selected.append(contentsOf:available.prefix(quickCount))
                            }
                        }
                    }.buttonStyle(.borderless).frame(maxWidth:.infinity,minHeight:38,alignment:.trailing)
                }.font(.subheadline)
                Button("开始复习") { Task { await create() } }
                    .buttonStyle(StudyPrimaryStyle())
                    .disabled(selected.isEmpty).accessibilityIdentifier("scene.create")
            } footer: { Text("校验单词和生成场景会使用 AI 服务额度。") }
            Section("我的词库") {
                if loading { ProgressView("正在加载…").frame(maxWidth:.infinity) }
                else if !searchError.isEmpty {
                    StudyEmpty("词库加载失败",searchError,symbol:"wifi.exclamationmark",tint:.orange)
                    Button("重新加载") { Task { await loadPage() } }
                } else if words.isEmpty {
                    if query.isEmpty {
                        StudyEmpty("词库里还没有单词","请先添加想练习的单词。",symbol:"books.vertical")
                        NavigationLink("前往词库") { WordLibraryView() }
                    } else {
                        StudyEmpty("没有匹配的单词","换个单词搜索，或清除搜索查看全部。",symbol:"magnifyingglass")
                    }
                }
                ForEach(loading ? [] : words) { word in
                    let id = word["id"].int
                    Button {
                        if selected.contains(id) { selected.removeAll { $0 == id } }
                        else if selected.count < 10 { selected.append(id) }
                    } label: {
                        HStack(spacing:12) {
                            Image(systemName:selected.contains(id) ? "checkmark.circle.fill" : "circle").foregroundStyle(.blue)
                            VStack(alignment:.leading,spacing:4) {
                                Text(word["englishWord"].string).font(.headline)
                                Text(word["englishChinese"].string).font(.subheadline).foregroundStyle(.secondary)
                            }
                            Spacer()
                        }.contentShape(Rectangle())
                    }.buttonStyle(.plain).disabled(!selected.contains(id) && selected.count == 10)
                        .accessibilityValue(selected.contains(id) ? "已选" : "未选")
                        .accessibilityIdentifier("scene.word."+word.id)
                }
                if total > 20 && !loading {
                    HStack {
                        Button("上一页") { page -= 1 }.disabled(page <= 1)
                        Spacer()
                        Text("\(page) / \((total+19)/20)")
                        Spacer()
                        Button("下一页") { page += 1 }.disabled(page * 20 >= total)
                    }.buttonStyle(.borderless)
                }
            }
        }
    }
    private var historySection:some View {
        Group {
            if !suggested.isEmpty {
                Button("复习待练单词") { selected = Array(suggested.prefix(10)); scope = 0 }
            }
            if historyLoading && history.isEmpty { ProgressView().frame(maxWidth:.infinity) }
            else if !historyError.isEmpty {
                Text(historyError).foregroundStyle(.red)
                Button("重新加载") { Task { await loadHistory() } }
            } else if history.isEmpty {
                StudyEmpty("暂无练习记录","从词库选择单词，完成第一组场景听力。",symbol:"waveform",tint:.purple)
                Button("选择单词") { scope = 0 }
            }
            ForEach(history) { row in
                Button { session = SceneEntry(id:row.id) } label: {
                    VStack(alignment:.leading,spacing:7) {
                        Text(row["words"].array.map { $0["word"].string }.joined(separator:" · ")).lineLimit(2)
                        Text("\(row["createdAt"].string.prefix(10))  ·  \(row["status"].string == "completed" ? "查看结果" : "继续练习")").font(.subheadline).foregroundStyle(.secondary)
                    }
                }.swipeActions { Button("移除",role:.destructive) { removing = row } }
            }
        }
    }
    private func loadPage() async {
        loading = true; searchError = ""; words = []; total = 0
        defer { if !Task.isCancelled { loading = false } }
        do {
            if !query.isEmpty { try await Task.sleep(for:.milliseconds(300)) }
            var params:[String:Any] = ["page":page,"pageSize":20]
            if !query.isEmpty { params["englishWord"] = query }
            let result = try await api.post("/english/filterWordList",params)
            guard !Task.isCancelled else { return }
            words = result["list"].array
            total = result["total"].int
        } catch { if !Task.isCancelled { searchError = error.localizedDescription } }
    }
    private func loadHistory() async {
        historyError = ""; historyLoading = true
        defer { historyLoading = false }
        do {
            let result = try await api.get("/ai-learning/history")
            suggested = result["reviewWordIds"].array.map(\.int)
            history = result["sessions"].array
        } catch { if !Task.isCancelled { historyError = error.localizedDescription } }
    }
    private func create() async {
        guard !busy, !selected.isEmpty else { return }
        busy = true; message = ""
        defer { busy = false }
        do {
            let result = try await api.post("/ai-learning/sessions",["wordIds":selected,"requestUid":requestID.uuidString.lowercased()])
            guard !result.id.isEmpty else { throw FWError("练习未创建，请重试") }
            requestID = UUID()
            session = SceneEntry(id:result.id)
        } catch { message = error.localizedDescription }
    }
}

private struct SceneExercise:View {
    let id:String
    @EnvironmentObject var api:API
    @StateObject private var player = ShortAudio()
    @State private var session = J(NSNull())
    @State private var index = 0
    @State private var busy = false
    @State private var message = ""
    @State private var answer = ""
    @State private var reveal = false
    @State private var retrying = false
    @State private var audioFailed = false
    @State private var playingSlow = false
    @State private var visible = true
    @State private var requests = [String:String]()
    @FocusState private var focused:Bool
    private var base:String { "/ai-learning/sessions/"+id }
    private var questions:[J] { session["questions"].array }
    private var question:J { session["questions"][index] }
    private var stem:String { "questions/"+question.id }
    private var valid:Bool { session["words"].array.contains { $0["validation"]["status"].string == "valid" } }
    private var score:Int { questions.filter { $0["feedback"]["correct"].bool }.count }

    var body:some View {
        ScrollViewReader { scroll in
            List {
                if !message.isEmpty {
                    Text(message).foregroundStyle(.red)
                    if session.isNull { Button("重试") { Task { await load() } } }
                }
                if !session["error"].string.isEmpty { Text(session["error"].string).foregroundStyle(.secondary) }
                if !session.isNull {
                    if questions.isEmpty { review }
                    else { listening }
                }
            }
            .studyPage()
            .scrollDismissesKeyboard(.interactively)
            .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidShowNotification)) { _ in
                guard focused else { return }
                // Keep the sentence and submit action near the focused field on short screens.
                scroll.scrollTo("scene-input", anchor: UnitPoint(x: 0.5, y: 0.58))
            }
        }
        .toolbar(.hidden,for:.tabBar)
        .navigationTitle(questions.isEmpty ? "单词复习" : "听力填空")
        .navigationBarTitleDisplayMode(.inline)
        .disabled(busy)
        .overlay { if busy { ProgressView().padding(18).background(.regularMaterial,in:Circle()) } }
        .task { visible = true; if session.isNull { await load() } }
        .onDisappear { visible = false; player.stop() }
        .onChange(of:index) { _,_ in
            player.stop(); answer = ""; message = ""; retrying = false; audioFailed = false; focused = false
        }
        .confirmationDialog("查看后不计独立答对",isPresented:$reveal,titleVisibility:.visible) {
            Button("查看答案") { action(stem+"/event",payload:["type":"revealed"]) }
            Button("取消",role:.cancel) {}
        }
    }
    private var review:some View {
        Group {
            ForEach(session["words"].array) { word in
                Section {
                    HStack {
                        Text(word["word"].string).font(.title3.bold())
                        Spacer()
                        PronounceButton(text:word["word"].string,wordID:word["id"].int)
                    }
                    Text([word["phonetic"].string,word["meaning"].string].filter{ !$0.isEmpty }.joined(separator:"  "))
                    if !word["example"].string.isEmpty { Text(word["example"].string).foregroundStyle(.secondary) }
                    if word["validation"]["status"].string != "valid" {
                        Text([word["validation"]["reason"].string,word["validation"]["suggestion"].string].joined(separator:" ")).font(.callout).foregroundStyle(.orange)
                    }
                }
            }
            Section {
                Button("看完了，生成场景") { action("ready") }
                    .buttonStyle(StudyPrimaryStyle())
                    .disabled(!valid || session["status"].string != "review")
                    .accessibilityIdentifier("scene.ready")
                Button("重新校验") { action("recheck") }
            } footer: { Text("将使用校验通过的单词生成录音。") }
        }
    }
    private var listening:some View {
        Group {
            if session["status"].string == "completed" && questions.count > 1 {
                Section {
                    LabeledContent("答对", value:"\(score) / \(questions.count)")
                    ForEach(Array(questions.enumerated()),id:\.offset) { i,item in
                        Button { index = i } label: {
                            HStack {
                                Image(systemName:item["feedback"]["correct"].bool ? "checkmark.circle.fill" : "xmark.circle.fill")
                                    .foregroundStyle(item["feedback"]["correct"].bool ? .green : .orange)
                                Text("第 \(i+1) 题").bold(i == index)
                                Spacer()
                                Text(item["feedback"]["answer"].string)
                            }
                        }
                    }
                }
            }
            Section(questions.count > 1 ? "第 \(index + 1) 题，共 \(questions.count) 题" : "听录音，补全句子") {
                Text(question["gap"].string).font(.title3.weight(.medium)).textSelection(.enabled)
                HStack {
                    Button(player.playing && !playingSlow ? "停止" : "播放录音") { play(false) }.accessibilityIdentifier("scene.play")
                    Spacer()
                    Button(player.playing && playingSlow ? "停止" : "慢速播放") { play(true) }
                }.buttonStyle(.bordered)
                if question["status"].string == "ready" || retrying {
                    TextField("输入听到的单词",text:$answer).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .focused($focused).submitLabel(.done).onSubmit { focused = false }
                        .frame(minHeight:44).accessibilityIdentifier("scene.answer").id("scene-input")
                    if question["played"].int == 0 {
                        Label("请先播放录音，再提交答案。",systemImage:"headphones").font(.footnote).foregroundStyle(.secondary)
                    }
                    HStack {
                        Button("提交答案") { focused = false; action(stem+"/submit",payload:["answer":answer.trimmingCharacters(in:.whitespaces)]) }
                            .buttonStyle(.borderedProminent).controlSize(.large)
                            .disabled(question["played"].int == 0 || answer.trimmingCharacters(in:.whitespaces).isEmpty)
                        Spacer()
                        if retrying { Button("取消再练") { retrying = false } }
                        else { Button("跳过") { action(stem+"/skip") } }
                    }.buttonStyle(.bordered)
                    if !retrying && !question["revealed"].bool { Button("查看答案") { focused = false; reveal = true } }
                }
            }
            let feedback = question["feedback"]
            if !feedback.isNull && !retrying {
                Section {
                    LabeledContent("参考答案", value:feedback["answer"].string)
                    if !feedback["userAnswer"].string.isEmpty { LabeledContent("你的答案",value:feedback["userAnswer"].string) }
                    Text(feedback["transcript"].string).textSelection(.enabled)
                    Text(feedback["explanation"].string).foregroundStyle(.secondary)
                    if question["status"].string == "submitted" {
                        Button("再练一次") { answer = ""; retrying = true }
                            .buttonStyle(StudyPrimaryStyle())
                    }
                } header: {
                    Label(feedback["correct"].bool ? "回答正确" : "对照原文",
                          systemImage:feedback["correct"].bool ? "checkmark.circle.fill" : "text.alignleft")
                    .font(.headline).foregroundStyle(feedback["correct"].bool ? .green : .primary)
                }
            }
            if questions.count > 1 {
                HStack {
                    Button("上一题") { index -= 1 }.disabled(index == 0)
                    Spacer()
                    Button("下一题") { index += 1 }.disabled(index + 1 >= questions.count)
                }.buttonStyle(.borderless)
            }
        }
    }
    private func load() async {
        busy = true; message = ""
        defer { busy = false }
        do {
            session = try await api.get(base)
            index = questions.firstIndex { $0["status"].string == "ready" } ?? 0
        } catch { if !Task.isCancelled { message = error.localizedDescription } }
    }
    private func action(_ suffix:String,payload:[String:Any] = [:]) {
        guard !busy else { return }
        focused = false; busy = true; message = ""; player.stop()
        Task {
            defer { busy = false }
            let key = suffix + (payload["answer"] as? String ?? "")
            var data = payload
            let uid = requests[key] ?? UUID().uuidString.lowercased()
            requests[key] = uid
            data["requestUid"] = uid
            do {
                session = try await api.post(base+"/"+suffix,data)
                requests[key] = nil
                retrying = false
            } catch {
                if let failure = error as? FWError, failure.status > 0 { requests[key] = nil }
                message = error.localizedDescription
            }
        }
    }
    private func play(_ slow:Bool) {
        guard !busy else { return }
        if player.playing && playingSlow == slow { player.stop(); return }
        player.stop(); busy = true; message = ""; playingSlow = slow
        let path = base+"/"+stem
        Task {
            defer { busy = false }
            do {
                let bytes = try await api.audio(path+"/audio"+(audioFailed ? "?retryUid="+UUID().uuidString.lowercased() : ""))
                guard visible else { return }
                try player.play(bytes, rate:slow ? 0.75 : 1)
                audioFailed = false
            } catch {
                message = error.localizedDescription
                audioFailed = true
                _ = try? await api.post(path+"/event",["type":"audio_failed","requestUid":UUID().uuidString.lowercased()])
                return
            }
            do {
                for kind in (slow ? ["played","slow"] : ["played"]) {
                    session = try await api.post(path+"/event",["type":kind,"requestUid":UUID().uuidString.lowercased()])
                }
            } catch { message = error.localizedDescription }
        }
    }
}
