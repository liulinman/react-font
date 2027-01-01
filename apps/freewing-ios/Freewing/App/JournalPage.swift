import SwiftUI

struct JournalPage: View {
    @EnvironmentObject private var api: API
    var body: some View {
        JournalScreen(api: api).id(api.user.id)
    }
}

// Protect only diary content, including views presented above the editor.
// Keep the same view hierarchy and first responder while a system alert is up.
private struct JournalPrivacy: ViewModifier {
    @Environment(\.scenePhase) private var phase

    func body(content: Content) -> some View {
        content.overlay {
            if phase != .active {
                Color(.systemBackground).ignoresSafeArea()
                    .overlay { Label("英文日记", systemImage: "lock").foregroundStyle(.secondary) }
                    .allowsHitTesting(false)
                    .transition(.identity)
            }
        }
    }
}

private struct JournalScreen: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    @StateObject private var store: JournalStore
    @StateObject private var input = JournalInput()
    @State private var day = Date()
    @State private var leaving = false
    @State private var nextDay: Date?
    @State private var showFailure = false
    @State private var comparing = false

    init(api: API) {
        _store = StateObject(wrappedValue: JournalStore(api: api))
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                DatePicker("日记日期", selection: Binding(get: { day }, set: { move(to: $0) }),
                           in: ...Date(), displayedComponents: .date)
                    .labelsHidden().fixedSize()
                if !Calendar.current.isDateInToday(day) {
                    Button("今天") { move(to: Date()) }.frame(minHeight: 44)
                }
                Spacer()
                Text(day, format: .dateTime.weekday(.wide)).font(.subheadline).foregroundStyle(.secondary)
            }
            .padding(.horizontal, 18).padding(.vertical, 4).disabled(leaving || store.loading)
            Divider()
            if let entry = store.entry {
                if entry.readOnly {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 16) {
                            Label("这篇日记含有格式或附件，请在电脑或 iPad 上编辑。", systemImage: "lock")
                                .font(.subheadline).foregroundStyle(.secondary)
                                .accessibilityIdentifier("journal.readonly")
                            if !entry.title.isEmpty { Text(entry.title).font(.title2.bold()) }
                            Text(entry.body).font(.system(.body, design: .serif)).lineSpacing(7).textSelection(.enabled)
                        }.padding(20).frame(maxWidth: .infinity, alignment: .leading)
                    }
                } else {
                    editor(entry)
                }
            } else if let problem = store.problem {
                ContentUnavailableView {
                    Label(problem, systemImage: "wifi.exclamationmark")
                } actions: {
                    Button("重新加载") { Task { await store.load(day) } }.buttonStyle(.borderedProminent)
                }
            } else {
                ProgressView("正在打开日记…").frame(maxHeight: .infinity)
            }
        }
        .modifier(JournalPrivacy())
        .navigationTitle("英文日记")
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden()
        .toolbar(.hidden, for: .tabBar)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button { move(to: nil) } label: { Label("工具", systemImage: "chevron.left") }
                    .disabled(leaving).accessibilityIdentifier("journal.back")
            }
            if store.entry?.readOnly == false {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(store.saving ? "保存中" : "保存") {
                        input.finishTyping()
                        Task { _ = await store.save() }
                    }
                    .disabled(!store.dirty || store.saving || leaving || store.conflict != nil)
                    .accessibilityIdentifier("journal.save")
                }
            }
        }
        .task { if store.entry == nil { await store.load(day) } }
        .onDisappear { input.invalidate(); store.stop() }
        .onChange(of: phase) { _, newValue in
            if newValue == .background {
                input.invalidate()
                input.finishTyping()
                if store.dirty { Task { _ = await store.save() } }
            }
        }
        .sheet(item: $input.target, onDismiss: input.dismissed) { query in
            JournalSuggestions(query: query, store: store, input: input)
                .modifier(JournalPrivacy())
        }
        .sheet(item: $input.checking, onDismiss: input.closedCheck) { opening in
            JournalProofSheet(opening: opening, store: store, input: input)
                .modifier(JournalPrivacy())
        }
        .onChange(of: store.versionConflict) { _, conflicted in
            if conflicted { input.invalidate() }
        }
        .sheet(isPresented: $comparing) {
            NavigationStack {
                ScrollView {
                    VStack(alignment: .leading, spacing: 12) {
                        Text("这台手机").font(.headline)
                        Text(store.text).textSelection(.enabled)
                        Divider()
                        Text("最新版本").font(.headline)
                        if let latest = store.conflict, !latest.body.isEmpty {
                            Text(latest.body).textSelection(.enabled)
                        } else { Text("这篇日记已被删除。") }
                    }.padding().frame(maxWidth: .infinity, alignment: .leading)
                }.navigationTitle("对照日记").navigationBarTitleDisplayMode(.inline)
                    .toolbar { Button("关闭") { comparing = false } }
            }
            .modifier(JournalPrivacy())
        }
        .confirmationDialog("日记还没有保存", isPresented: $showFailure, titleVisibility: .visible) {
            if store.conflict != nil { Button("对照最新版本") { comparing = true } }
            else { Button("重试保存") { move(to: nextDay) } }
            Button("复制手机上的文字") { UIPasteboard.general.string = store.text }
            Button("放弃本次修改", role: .destructive) { move(to: nextDay, discard: true) }
            Button("继续编辑", role: .cancel) {}
        } message: { Text(store.problem ?? "保留或复制手机上的文字后再离开。") }
    }

    @ViewBuilder private func editor(_ entry: JournalEntry) -> some View {
        HStack(spacing: 4) {
            Button { input.preview() } label: { Label("AI 用词", systemImage: "pencil.line").frame(minHeight: 44) }
                .disabled(input.composing || store.text.isEmpty)
                .accessibilityIdentifier("journal.preview")
            Button { input.openCheck() } label: { Label("AI 检查", systemImage: "text.badge.checkmark").frame(minHeight: 44) }
                .padding(.leading, 8)
                .disabled(input.composing || store.versionConflict || leaving)
                .accessibilityIdentifier("journal.check")
            Spacer(minLength: 0)
            Button { input.history() } label: { Image(systemName: "arrow.uturn.backward").frame(width: 44, height: 44) }
                .disabled(!input.canUndo || input.composing).accessibilityLabel("撤销").accessibilityIdentifier("journal.undo")
            Button { input.history(redo: true) } label: { Image(systemName: "arrow.uturn.forward").frame(width: 44, height: 44) }
                .disabled(!input.canRedo || input.composing).accessibilityLabel("重做").accessibilityIdentifier("journal.redo")
            Button { input.finishTyping() } label: { Image(systemName: "keyboard.chevron.compact.down").frame(width: 44, height: 44) }
                .accessibilityLabel("收起键盘")
        }
        .font(.subheadline.weight(.semibold)).padding(.leading, 20).padding(.trailing, 8)
        .background(Color(.secondarySystemBackground))
        if !entry.title.isEmpty {
            Text(entry.title).font(.system(.title2, design: .serif).bold()).lineLimit(2)
                .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 20).padding(.top, 12)
        }
        JournalEditor(input: input, store: store)
            .id(entry.date).disabled(leaving)
            .overlay(alignment: .topLeading) {
                if store.text.isEmpty && !input.composing {
                    Text("What stayed with you today?").font(.system(.body, design: .serif)).foregroundStyle(.secondary)
                        .padding(.horizontal, 20).padding(.top, 14).allowsHitTesting(false)
                }
            }
        Divider()
        HStack {
            if let message = store.problem {
                Text(message).foregroundStyle(.orange)
                Spacer()
                if store.conflict != nil { Button("对照") { comparing = true }.frame(minHeight: 44) }
                else { Button("重试") { Task { _ = await store.save() } }.frame(minHeight: 44) }
            } else {
                Text(input.message ?? "点虚线中文，或选词后点「AI 用词」").foregroundStyle(.secondary)
                Spacer()
                Text(store.saving ? "保存中" : store.dirty ? "未保存" : entry.body.isEmpty ? "" : "已保存")
                    .foregroundStyle(.secondary).fixedSize().accessibilityIdentifier("journal.status")
            }
        }.font(.footnote).padding(.horizontal, 16).frame(minHeight: 44)
    }

    private func move(to date: Date?, discard: Bool = false) {
        guard !leaving else { return }
        input.invalidate()
        input.finishTyping()
        nextDay = date
        leaving = true
        Task {
            defer { leaving = false }
            if !discard {
                guard await store.save(), !store.dirty else { showFailure = true; return }
            }
            input.leaveEntry()
            if let date {
                day = date
                await store.load(date)
            } else { dismiss() }
        }
    }
}

private struct JournalSuggestions: View {
    let query: JournalTarget
    @ObservedObject var store: JournalStore
    @ObservedObject var input: JournalInput
    @Environment(\.dismiss) private var dismiss
    @State private var work: Task<Void, Never>?
    @State private var options: [JournalSuggestion]?
    @State private var failed = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    sentence(query.word).padding(14).frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
                    if work != nil {
                        ProgressView("正在根据这句话找表达…")
                    } else if let options {
                        if options.isEmpty { Text("暂时没有合适的表达，原文已保留。") }
                        ForEach(options.indices, id: \.self) { i in
                            let option = options[i]
                            Button {
                                input.choose(option.word, for: query)
                                dismiss()
                            } label: {
                                VStack(alignment: .leading, spacing: 7) {
                                    HStack {
                                        Text(option.word).font(.system(.title3, design: .serif).bold())
                                        Spacer()
                                        Text("替换").foregroundStyle(.blue).font(.subheadline.bold())
                                    }
                                    Text(option.meaning).font(.subheadline)
                                    Text(option.reason).font(.subheadline).foregroundStyle(.secondary)
                                    sentence(option.word)
                                }
                                .multilineTextAlignment(.leading).padding(14)
                                .background(Color.blue.opacity(i == 0 ? 0.09 : 0.035), in: RoundedRectangle(cornerRadius: 12))
                            }.buttonStyle(.plain).accessibilityIdentifier("journal.choice.\(i)")
                        }
                    } else {
                        if failed { Text("暂时无法获取建议，原文没有改动。").foregroundStyle(.orange) }
                        if query.whole { Text("这篇日记只有一句，发送范围包括全部正文。").bold() }
                        Text("只发送上面这句话和标出的位置。标题、其他句子和附件不会发送。")
                        Text("这句话可能含有个人信息，AI 服务商可能保留收到的内容。").foregroundStyle(.secondary)
                        HStack {
                            Button("取消") { dismiss() }.frame(minHeight: 44)
                            Spacer()
                            Button(action: request) { Text("获取建议").frame(minHeight: 34) }
                                .buttonStyle(.borderedProminent).accessibilityIdentifier("journal.request")
                        }
                    }
                }.font(.subheadline).padding(20).frame(maxWidth: .infinity, alignment: .leading)
            }
            .navigationTitle("AI 用词").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("关闭") { work?.cancel(); dismiss() }.accessibilityIdentifier("journal.close")
                }
            }
        }
        .presentationDetents([.medium, .large])
        .onDisappear { work?.cancel() }
    }

    private func sentence(_ word: String) -> some View {
        (Text(query.prefix) + Text(word).bold().foregroundColor(.blue) + Text(query.suffix))
            .font(.system(.body, design: .serif)).lineSpacing(4)
    }

    private func request() {
        guard work == nil, input.target?.id == query.id else { return }
        failed = false
        work = Task {
            defer { work = nil }
            do {
                let result = try await store.suggest(query)
                guard !Task.isCancelled, input.target?.id == query.id else { return }
                options = result
            } catch { if !Task.isCancelled { failed = true } }
        }
    }
}
