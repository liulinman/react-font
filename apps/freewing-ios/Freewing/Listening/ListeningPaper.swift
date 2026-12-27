import SwiftUI
import AVFoundation

struct ListeningPaperView: View {
    @StateObject private var exam: ListeningAttempt
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scene
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @FocusState private var focus: Int?
    @State private var submitting = false
    @State private var leaving = false
    @State private var transcript = false
    @State private var viewportHeight: CGFloat = 0
    let again: (J) -> Void
    let similar: (J) -> Void

    init(api: API, id: String, initial: J?, again: @escaping (J) -> Void, similar: @escaping (J) -> Void) {
        _exam = StateObject(wrappedValue: ListeningAttempt(api: api, id: id, initial: initial))
        self.again = again
        self.similar = similar
    }

    var body: some View {
        Group {
            if exam.loading {
                ProgressView("正在读取题目")
            } else if exam.record.isNull {
                ContentUnavailableView {
                    Label("无法打开练习", systemImage: "wifi.exclamationmark")
                } description: {
                    Text(exam.message)
                } actions: {
                    Button("重新读取") { Task { await exam.load() } }
                }
            } else {
                paper
            }
        }
        .navigationTitle(exam.reviewed ? "听力复盘" : exam.simulation ? "全真模拟" : "专项训练")
        .navigationBarTitleDisplayMode(.inline)
        .interactiveDismissDisabled()
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button {
                    focus = nil
                    if exam.simulation && !exam.reviewed && exam.status != "ready" {
                        leaving = true
                    } else { dismiss() }
                } label: { Label("返回材料", systemImage: "xmark") }
                .disabled(exam.submitting)
            }
            ToolbarItem(placement: .topBarTrailing) {
                if exam.reviewed {
                    Menu("再练习", systemImage: "arrow.clockwise") {
                        Button("重做这份材料") { again(exam.record) }
                        Button("生成相似材料") { similar(exam.record) }
                    }
                } else if !exam.record.isNull {
                    Button(exam.pending ? "重试交卷" : "交卷") {
                        focus = nil
                        submitting = true
                    }
                    .disabled(exam.status == "ready" || exam.conflict || exam.submitting)
                    .accessibilityIdentifier("listening.submit")
                }
            }
            ToolbarItemGroup(placement: .keyboard) {
                if exam.inputIDs.count > 1 {
                    Button("上一空", systemImage: "chevron.up") { nextField(-1) }
                        .disabled(adjacent(-1) == nil)
                    Button("下一空", systemImage: "chevron.down") { nextField(1) }
                        .disabled(adjacent(1) == nil)
                }
                Spacer()
                Button("完成") { focus = nil }.bold()
            }
        }
        .confirmationDialog("退出后会保留作答，模拟成绩将标记为中断。检查倒计时仍会继续。", isPresented: $leaving, titleVisibility: .visible) {
            Button("保留进度并退出", role: .destructive) { dismiss() }
        }
        .sheet(isPresented: $submitting) { confirmation }
        .task { if exam.loading { await exam.load() } }
        .onChange(of: scene) { _, phase in
            if phase == .background {
                exam.interrupt()
                Task { await exam.flush() }
            } else if phase == .active {
                exam.tick()
                if !exam.loading && !exam.reviewed && !exam.ready && !exam.pending && !exam.conflict && exam.audioError.isEmpty && exam.status == "playing" {
                    Task { await exam.prime() }
                }
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.routeChangeNotification)) { event in
            let reason = event.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
            if reason == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue && exam.playing { exam.interrupt() }
        }
        .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.interruptionNotification)) { event in
            if event.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue { exam.interrupt() }
        }
        .onReceive(Timer.publish(every: 0.5, on: .main, in: .common).autoconnect()) { _ in exam.tick() }
        .onDisappear {
            if exam.reviewed { exam.stop(discard: true) }
            else { exam.leave() }
        }
    }

    private func adjacent(_ delta: Int) -> Int? {
        let fields = exam.inputIDs
        guard let n = focus, let index = fields.firstIndex(of: n), fields.indices.contains(index + delta) else { return nil }
        return fields[index + delta]
    }
    private func nextField(_ delta: Int) {
        let target = adjacent(delta)
        if let target { exam.cursor = target }
        focus = target
    }

    private var paper: some View {
        ScrollViewReader { scroll in
            VStack(spacing: 0) {
                ListeningPlayerBar(exam: exam, transcript: $transcript)
                if !exam.message.isEmpty || !exam.note.isEmpty || exam.conflict {
                    notification
                }
                if exam.sections.count > 1 && focus == nil {
                    Picker("切换部分", selection: Binding(get: { exam.part }, set: exam.selectPart)) {
                        ForEach(exam.sections, id: \.selfPart) { s in Text("Part \(s.selfPart)").tag(s.selfPart) }
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal).padding(.bottom, 10)
                }
                Divider()
                ScrollView {
                    VStack(alignment: .leading, spacing: 18) {
                        Text("Part \(exam.part)   \(exam.current["title"].string)")
                            .font(.headline).frame(maxWidth: .infinity, alignment: .leading).id("top")
                        if transcript && exam.reviewed {
                            transcriptText
                        } else {
                            ForEach(Array(exam.current["groups"].array.enumerated()), id: \.offset) { _, group in
                                ListeningGroup(exam: exam, group: group, viewportHeight: viewportHeight, focus: $focus, next: { nextField(1) })
                            }
                        }
                    }
                    .padding()
                }
                .scrollDismissesKeyboard(.interactively)
                .background(StudyBackdrop())
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { viewportHeight = $0 }
                .onChange(of: exam.part) { _,_ in focus = nil; scroll.scrollTo("top", anchor: .top) }
                .onChange(of: transcript) { _,_ in scroll.scrollTo("top", anchor: .top) }
                .onChange(of: exam.reviewed) { _,reviewed in
                    if reviewed { focus = nil; submitting = false; scroll.scrollTo("top", anchor: .top) }
                }
                .onChange(of: focus) { _,n in
                    guard let n else { return }
                    exam.cursor = n
                    revealAnswer(n, in: scroll)
                }
                .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardDidShowNotification)) { _ in
                    if let focus { revealAnswer(focus, in: scroll) }
                }
                if !transcript && focus == nil && exam.currentIDs.count > 1 {
                    Divider()
                    ListeningQuestionIndex(exam: exam) { id in
                        exam.cursor = id
                        revealAnswer(id, in: scroll, editing: false)
                    }
                }
            }
        }
    }

    private func revealAnswer(_ n: Int, in scroll: ScrollViewProxy, editing: Bool = true) {
        let group = exam.current["groups"].array.first { group in
            group["questions"].array.contains { $0["id"].int == n }
        }
        withAnimation(reduceMotion ? nil : .easeOut(duration: 0.2)) {
            if let group, let anchor = ListeningQuestion.mapAnchor(group) {
                scroll.scrollTo(anchor, anchor: .top)
            } else if editing {
                scroll.scrollTo("answer-\(n)", anchor: UnitPoint(x: 0.5, y: 0.65))
            } else {
                scroll.scrollTo(n, anchor: .top)
            }
        }
    }

    private var transcriptText: some View {
        let section = exam.record["result"]["sections"].array.first { $0["part"].int == exam.part }
        return Text(section?["transcript"].string ?? "暂无原文")
            .lineSpacing(6).textSelection(.enabled)
            .frame(maxWidth: .infinity, alignment: .leading)
            .studyCard()
    }

    private var notification: some View {
        HStack {
            Text(exam.message.isEmpty ? exam.note : exam.message)
                .foregroundStyle(exam.message.isEmpty ? Color.secondary : Color.red)
                .frame(maxWidth: .infinity, alignment: .leading)
            if exam.conflict {
                Button("重新读取") { Task { await exam.load() } }
            } else {
                if exam.canEdit && exam.dirty && !exam.saving && !exam.message.isEmpty {
                    Button("重试同步") { Task { await exam.flush() } }
                }
                Button {
                    exam.message = ""
                    exam.note = ""
                } label: {
                    Image(systemName: "xmark").frame(width: 44, height: 44).contentShape(Rectangle())
                }.accessibilityLabel("关闭提示")
            }
        }.font(.footnote).padding(.horizontal).padding(.bottom, 4)
    }

    private var confirmation: some View {
        let skipped = exam.ids.filter { exam.draft.answer($0).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        let flagged = exam.draft.flags.sorted()
        return NavigationStack {
            List {
                LabeledContent("已答题目", value: "\(exam.draft.count) / \(exam.ids.count)")
                if !skipped.isEmpty { Text("未答题号  " + skipped.map(String.init).joined(separator: "、")).foregroundStyle(.orange) }
                if !flagged.isEmpty { Text("标记题号  " + flagged.map(String.init).joined(separator: "、")) }
                if exam.simulation && exam.status == "playing" {
                    Text("录音尚未结束，提前交卷会标记为中断。").foregroundStyle(.red)
                }
                if exam.deadline != nil { LabeledContent("剩余时间", value: exam.remaining) }
                Button {
                    submitting = false
                    exam.submit()
                } label: {
                    Text("确认交卷")
                }
                .buttonStyle(StudyPrimaryStyle())
                .listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
                .accessibilityIdentifier("listening.confirmSubmit")
                .disabled(exam.submitting || exam.conflict)
            }
            .studyPage()
            .navigationTitle("检查答案")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("返回") { submitting = false } } }
        }.presentationDetents([.medium, .large]).presentationCompactAdaptation(.sheet)
    }
}

private extension J {
    var selfPart: Int { self["part"].int }
}

private struct ListeningPlayerBar: View {
    @ObservedObject var exam: ListeningAttempt
    @Binding var transcript: Bool
    @Environment(\.dynamicTypeSize) private var textSize
    private var barLayout: AnyLayout {
        textSize >= .xxLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout(spacing: 8))
    }
    var body: some View {
        VStack(spacing: 8) {
            if exam.reviewed {
                barLayout {
                    Text("答对 \(exam.record["result"]["score"].int) / \(exam.record["result"]["total"].int) 题")
                        .font(.title2.bold().monospacedDigit()).foregroundStyle(.tint)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .accessibilityIdentifier("listening.score")
                    Button(exam.playing || exam.audioBusy ? "停止播放" : "重听本部分", systemImage: exam.playing || exam.audioBusy ? "stop.fill" : "headphones") {
                        if exam.playing || exam.audioBusy { exam.stop() } else { exam.play() }
                    }.buttonStyle(.bordered).controlSize(.large)
                }
                if exam.invalidSimulation { Text("本次模拟有中断，成绩仅供练习参考").font(.footnote).foregroundStyle(.secondary) }
                Picker("复盘内容", selection: $transcript) {
                    Text("原题与解析").tag(false)
                    Text("录音稿").tag(true)
                }.pickerStyle(.segmented)
            } else if exam.submitting {
                ProgressView("正在提交答案")
            } else if exam.pending {
                Text("交卷尚未确认，已保留答案。请重试交卷。").font(.subheadline)
            } else {
                barLayout {
                    VStack(alignment: .leading, spacing: 4) {
                        if exam.deadline != nil {
                            Label("检查 \(exam.remaining)", systemImage: "timer").monospacedDigit().foregroundStyle(.orange)
                        } else {
                            Text(playerStatus)
                        }
                        Text(exam.status == "ready" ? (exam.simulation ? "整卷只播放一次" : "可暂停、慢放和重听") : "已答 \(exam.draft.count)/\(exam.ids.count) · \(saveStatus)")
                            .font(.caption).foregroundStyle(.secondary)
                    }.frame(maxWidth: .infinity, alignment: .leading)
                    playbackControls
                }.font(.subheadline.weight(.medium))
            }
            if !exam.audioError.isEmpty {
                HStack {
                    Text(exam.audioError).foregroundStyle(.red)
                    Spacer()
                    if !exam.reviewed {
                        Button("重新加载") { Task { await exam.prime() } }
                    }
                }.font(.footnote)
            }
        }.padding(.horizontal).padding(.vertical, 10)
    }

    private var playbackControls: some View {
        HStack(spacing: 8) {
            if !exam.simulation && exam.canEdit && exam.ready {
                Button { exam.changeSpeed() } label: {
                    Text(exam.slow ? "0.8×" : "1.0×").monospacedDigit()
                        .frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
                }
                .accessibilityLabel("播放速度，\(exam.slow ? "0.8" : "1") 倍")
                if exam.status == "playing" {
                    Button { exam.replayCurrent() } label: {
                        Image(systemName: "gobackward").frame(width: 44, height: 44).contentShape(Rectangle())
                    }.disabled(exam.audioBusy).accessibilityLabel("重听当前段")
                }
            }
            if exam.audioBusy || (!exam.ready && exam.audioError.isEmpty && !(exam.simulation && exam.status == "checking")) {
                ProgressView().frame(minHeight: 44)
            } else if exam.ready && !(exam.simulation && (exam.playing || exam.status == "checking")) {
                Button(playLabel) { if exam.playing { exam.pause() } else { exam.play() } }
                    .buttonStyle(.borderedProminent).controlSize(.large)
                    .disabled(exam.conflict)
                    .accessibilityIdentifier("listening.play")
            }
        }.layoutPriority(1)
    }

    private var playerStatus: String {
        if exam.playing { return "Part \(exam.audioPart ?? exam.part) · \(exam.position + 1)/\(exam.clipCount) 段" }
        if exam.audioBusy || !exam.ready { return exam.audioError.isEmpty ? "正在缓冲" : "加载失败" }
        if exam.status == "ready" { return "音频已就绪" }
        if exam.status == "checking" { return "录音结束，请检查答案" }
        return exam.simulation ? "模拟已中断" : "已暂停"
    }
    private var saveStatus: String { exam.saving ? "同步中" : exam.dirty ? "已暂存" : "已保存" }
    private var playLabel: String {
        if exam.playing { return "暂停" }
        if exam.status == "ready" { return "开始听力" }
        if exam.status == "checking" { return "重听" }
        return "继续"
    }
}

private struct ListeningQuestionIndex: View {
    @ObservedObject var exam: ListeningAttempt
    let jump: (Int) -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 3) {
                    ForEach(exam.currentIDs, id: \.self) { id in
                        let color: Color = exam.cursor == id && !exam.reviewed ? .accentColor : tint(id)
                        let flagged = exam.draft.flags.contains(id)
                        Button { jump(id) } label: {
                            Text("\(id)").font(.subheadline.bold()).monospacedDigit()
                                .frame(minWidth: 39, minHeight: 38)
                                .foregroundStyle(color)
                                .background(color.opacity(0.11), in: RoundedRectangle(cornerRadius: 9))
                                .overlay { if exam.cursor == id { RoundedRectangle(cornerRadius: 9).stroke(color, lineWidth: 2) } }
                                .overlay(alignment: .topTrailing) {
                                    if flagged { Image(systemName: "flag.fill").font(.caption2).foregroundStyle(.orange) }
                                }
                                .frame(minWidth: 44, minHeight: 44)
                        }
                        .id("index-\(id)")
                        .accessibilityLabel("第 \(id) 题\(flagged ? "，已标记" : "")")
                        .accessibilityValue(status(id))
                        .accessibilityAddTraits(exam.cursor == id ? [.isSelected] : [])
                    }
                }.padding(.horizontal, 12).padding(.vertical, 6)
            }
            .onChange(of: exam.cursor, initial: true) { _, id in
                withAnimation(reduceMotion ? nil : .default) { proxy.scrollTo("index-\(id)", anchor: .center) }
            }
        }
    }

    private func status(_ n: Int) -> String {
        if exam.draft.answer(n).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "未作答" }
        guard exam.reviewed else { return "已作答" }
        let row = exam.record["result"]["items"].array.first { $0["id"].int == n }
        return row?["correct"].bool == true ? "正确" : "错误"
    }

    private func tint(_ n: Int) -> Color {
        if exam.reviewed {
            let row = exam.record["result"]["items"].array.first { $0["id"].int == n }
            return row?["correct"].bool == true ? .green : .red
        }
        return exam.draft.answer(n).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? .secondary : .accentColor
    }
}
