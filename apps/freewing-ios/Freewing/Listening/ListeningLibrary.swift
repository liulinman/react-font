import SwiftUI

struct ListeningView: View {
    var body: some View { ListeningLibrary(tasksOnly: false) }
}

struct ListeningTasksView: View {
    var body: some View { ListeningLibrary(tasksOnly: true) }
}

struct ListeningForm: Identifiable {
    let id = UUID()
    var topic = ""
    var kind = "mixed"
    var part = 1
    var mode = "training"
    var requestID = ListeningRoutes.uid()

    init(mode: String, similar: J? = nil) {
        self.mode = mode
        if let m = similar {
            topic = m["topic"].string
            if !m["kind"].string.isEmpty { kind = m["kind"].string }
            part = m["requestedParts"].array.count > 1 ? 0 : (m["requestedParts"].array.first?.int ?? 1)
        }
    }

    var payload: [String:Any] {
        ["requestId": requestID, "topic": topic.trimmingCharacters(in: .whitespacesAndNewlines),
         "kind": kind, "parts": part == 0 ? "full" : "single", "part": max(1,part)]
    }
}

private struct ListeningCreation: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var api: API
    @EnvironmentObject private var jobs: ListeningJobs
    @ScaledMetric(relativeTo: .subheadline) private var partWidth: CGFloat = 58
    @State var form: ListeningForm
    let onCreated: (String) -> Void
    @State private var working = false
    @State private var message = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("练习范围") {
                    ForEach([1,2,3,4,0], id: \.self) { n in
                        Button {
                            form.part = n
                        } label: {
                            HStack(spacing: 12) {
                                Text(n == 0 ? "整卷" : "Part \(n)").font(.subheadline.bold()).frame(minWidth: partWidth, alignment: .leading)
                                Text(ListeningRoutes.parts[n])
                                Spacer()
                                Text(n == 0 ? "40 题" : "10 题").font(.footnote).foregroundStyle(.secondary)
                                Image(systemName: form.part == n ? "checkmark.circle.fill" : "circle")
                                    .foregroundStyle(form.part == n ? Color.accentColor : .secondary)
                            }.foregroundStyle(.primary).frame(minHeight: 44).contentShape(Rectangle())
                        }.accessibilityAddTraits(form.part == n ? .isSelected : [])
                    }
                }
                Section {
                    Picker("题型", selection: $form.kind) {
                        ForEach(ListeningRoutes.types, id: \.0) { item in Text(item.1).tag(item.0) }
                    }
                    Picker("作答模式", selection: $form.mode) {
                        Text("专项训练").tag("training")
                        Text("考试模拟").tag("simulation")
                    }
                    TextField("主题选填，例如校园参观", text: $form.topic, axis: .vertical)
                        .lineLimit(1...3)
                } footer: {
                    Text("出题和配音会消耗 AI 额度。整卷先完成四部分审核，再逐段合成录音。可在任务中心查看和暂停。")
                }
                if !message.isEmpty { Text(message).foregroundStyle(.red) }
                Button {
                    working = true
                    message = ""
                    Task {
                        defer { working = false }
                        do {
                            let new = try await api.post(ListeningRoutes.materials, form.payload)
                            guard !new.id.isEmpty else { throw FWError("未收到材料，请刷新后重试") }
                            jobs.resume(new, mode: form.mode, api: api)
                            onCreated(form.mode)
                            dismiss()
                        } catch { message = error.localizedDescription }
                    }
                } label: {
                    HStack {
                        Spacer()
                        if working { ProgressView() }
                        Text(working ? "正在创建…" : "生成听力材料").fontWeight(.semibold)
                        Spacer()
                    }
                }
                .buttonStyle(StudyPrimaryStyle())
                .listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
                .disabled(form.topic.utf16.count > 80 || jobs.activeCount > 0)
                if form.topic.utf16.count > 80 { Text("请将主题缩短到 80 个字符以内").foregroundStyle(.red) }
                if jobs.activeCount > 0 { Text("已有生成任务，请先完成或暂停").foregroundStyle(.secondary) }
            }
            .studyPage()
            .scrollDismissesKeyboard(.interactively)
            .disabled(working)
            .interactiveDismissDisabled(working)
            .navigationTitle("新建材料").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("取消") { dismiss() }.disabled(working)
                }
            }
            .onChange(of: form.topic) { form.requestID = ListeningRoutes.uid() }
            .onChange(of: form.kind) { form.requestID = ListeningRoutes.uid() }
            .onChange(of: form.part) { form.requestID = ListeningRoutes.uid() }
        }
    }
}

private struct ListeningEntry: Identifiable {
    let id: String
    var initial: J?
}

private struct ListeningLibrary: View {
    let tasksOnly: Bool
    @EnvironmentObject private var api: API
    @EnvironmentObject private var jobs: ListeningJobs
    @Environment(\.scenePhase) private var scene
    @Environment(\.dynamicTypeSize) private var textSize
    @State private var history: [J] = []
    @State private var historyTab = false
    @State private var mode = "training"
    @State private var filter = ""
    @State private var part = 0
    @State private var kind = ""
    @State private var completion = ""
    @State private var selected: ListeningEntry?
    @State private var form: ListeningForm?
    @State private var afterClose: ListeningForm?
    @State private var repeatRecord: J?
    @State private var removal: J?
    @State private var retryKey: String?
    @State private var requestID = ListeningRoutes.uid()
    @State private var busyID: String?
    @State private var loading = true
    @State private var message = ""

    private var rows: [J] {
        let items = tasksOnly ? jobs.tasks : (historyTab ? history : jobs.materials)
        return items.filter { row in
            if !filter.isEmpty && !(ListeningRoutes.title(row) + " " + row["topic"].string).localizedCaseInsensitiveContains(filter) { return false }
            if historyTab { return true }
            if part > 0 && !row["requestedParts"].array.contains(where: { $0.int == part }) { return false }
            if !kind.isEmpty && row["kind"].string != kind && !row["sections"].array.flatMap({ $0["groups"].array }).contains(where: { $0["kind"].string == kind }) { return false }
            if completion == "ready" { return row["status"].string == "ready" }
            if completion == "done" { return row["completed"].bool }
            if completion == "todo" { return !row["completed"].bool }
            return true
        }
    }
    private var filtered: Bool { !filter.isEmpty || (!historyTab && (part != 0 || !kind.isEmpty || !completion.isEmpty)) }
    private func clearFilters() { part = 0; kind = ""; completion = ""; filter = "" }

    var body: some View {
        List {
            if tasksOnly && !jobs.tasks.isEmpty {
                Section {
                    StudyIntro(tool: .jobs, title: jobs.activeCount > 0 ? "正在生成 \(jobs.activeCount) 份材料" : "听力材料生成",
                               detail: "已完成的步骤会保留，暂停后可以继续生成。")
                }.listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
            }
            if !tasksOnly {
                Section {
                    Picker("列表", selection: $historyTab) {
                        Text("听力材料").tag(false)
                        Text("作答记录").tag(true)
                    }.pickerStyle(.segmented).listRowBackground(Color.clear).listRowInsets(EdgeInsets())
                }
                if !historyTab { controls }
            }
            if !message.isEmpty {
                Section {
                    Text(message).foregroundStyle(.red)
                    Button("重新加载") { Task { await refresh() } }
                }
            }
            if loading && rows.isEmpty {
                ProgressView("正在加载…").frame(maxWidth: .infinity).listRowBackground(Color.clear)
            } else if rows.isEmpty && message.isEmpty {
                empty
            }
            ForEach(rows) { row in
                Section {
                    if historyTab { historyCell(row) }
                    else { materialCell(row) }
                }
            }
        }
        .studyPage()
        .navigationTitle(tasksOnly ? "任务中心" : "雅思听力")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if !tasksOnly { toolbarItems }
            else {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("刷新任务", systemImage: "arrow.clockwise") { Task { await refresh() } }
                }
            }
        }
        .searchable(text: $filter, placement: .navigationBarDrawer(displayMode: .automatic), prompt: "搜索材料或主题")
        .task { await refresh() }
        .onChange(of: scene) { _, value in
            if value == .active && selected == nil { Task { await refresh() } }
        }
        .refreshable { await refresh() }
        .sheet(item: $form) { f in
            ListeningCreation(form: f) { value in
                mode = value
                historyTab = false
                clearFilters()
            }
        }
        .fullScreenCover(item: $selected, onDismiss: closed) { entry in
            NavigationStack {
                ListeningPaperView(api: api, id: entry.id, initial: entry.initial,
                                   again: { a in repeatRecord = a; selected = nil },
                                   similar: { a in afterClose = ListeningForm(mode: a["mode"].string, similar: a["material"]); selected = nil })
            }
        }
        .alert(historyTab ? "删除作答记录？" : "删除听力材料？",
               isPresented: Binding(get: { removal != nil }, set: { if !$0 { removal = nil } }), presenting: removal) { row in
            Button("删除", role: .destructive) { let record = historyTab; Task { await delete(row, record: record) } }
            Button("取消", role: .cancel) { }
        } message: { row in
            Text("「\(ListeningRoutes.title(row))」删除后无法恢复。\(historyTab ? "" : "已有作答记录会保留。")")
        }
    }

    @ToolbarContentBuilder private var toolbarItems: some ToolbarContent {
        ToolbarItemGroup(placement: .topBarTrailing) {
            NavigationLink { ListeningTasksView() } label: {
                Image(systemName: jobs.activeCount > 0 ? "list.bullet.rectangle.fill" : "list.bullet.rectangle")
                    .accessibilityLabel("任务中心")
                    .accessibilityValue(jobs.activeCount > 0 ? "\(jobs.activeCount) 个任务进行中" : "")
            }
            Button { form = ListeningForm(mode: mode) } label: {
                Image(systemName: "plus").accessibilityLabel("新建材料")
            }
        }
    }

    private var controls: some View {
        Section {
            HStack {
                Picker("模式", selection: $mode) {
                    Text("专项训练").tag("training")
                    Text("考试模拟").tag("simulation")
                }.pickerStyle(.menu).labelsHidden()
                Spacer()
                Menu {
                    Picker("范围", selection: $part) {
                        Text("全部部分").tag(0)
                        ForEach(1...4, id: \.self) { Text("Part \($0)").tag($0) }
                    }
                    Picker("题型", selection: $kind) {
                        Text("所有题型").tag("")
                        ForEach(ListeningRoutes.types.dropFirst(), id: \.0) { Text($0.1).tag($0.0) }
                    }
                    Picker("状态", selection: $completion) {
                        Text("全部状态").tag(""); Text("可作答").tag("ready"); Text("未练习").tag("todo"); Text("已练习").tag("done")
                    }
                    Button("清除筛选", action: clearFilters)
                } label: {
                    Label("筛选", systemImage: filtered ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle")
                }
            }
        } footer: {
            Text(mode == "training" ? "可暂停、慢放和重听。续答沿用上次模式。" : "录音只播一次，结束后有两分钟检查。退出会标记中断。")
        }
    }

    private var empty: some View {
        VStack(spacing: 14) {
            if filtered {
                StudyEmpty("没有匹配的结果", "试试其他关键词或清除筛选。", symbol: "magnifyingglass", tint: .blue)
                Button("清除筛选", action: clearFilters).buttonStyle(.bordered)
            } else if historyTab {
                StudyEmpty("暂无作答记录", "开始练习后，可在这里继续作答或查看复盘。", symbol: "clock", tint: .blue)
            } else {
                StudyEmpty(tasksOnly ? "暂无生成任务" : "暂无听力材料",
                           tasksOnly ? "新建听力材料后，可在这里查看生成进度。" : "选择一个部分或整卷，开始听力练习。",
                           symbol: tasksOnly ? "list.bullet.rectangle" : "headphones", tint: .blue)
                Button("新建材料") { form = ListeningForm(mode: mode) }.buttonStyle(StudyPrimaryStyle())
            }
        }.frame(maxWidth: .infinity).listRowBackground(Color.clear)
    }

    private var actionLayout: AnyLayout {
        textSize >= .xxLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: 10))
    }

    private func historyCell(_ row: J) -> some View {
        let finished = row["status"].string == "submitted"
        return Button {
            selected = ListeningEntry(id: row.id)
        } label: {
            VStack(alignment: .leading, spacing: 9) {
                Text(ListeningRoutes.title(row)).font(.headline).foregroundStyle(.primary)
                if row["createdAt"].double > 0 {
                    Text(Date(timeIntervalSince1970: row["createdAt"].double / 1000).formatted(date: .abbreviated, time: .shortened))
                        .font(.caption).foregroundStyle(.secondary)
                }
                actionLayout {
                    Text(ListeningRoutes.modeName(row["mode"].string))
                    if row["interrupted"].bool && row["mode"].string == "simulation" {
                        Image(systemName: "exclamationmark.triangle").foregroundStyle(.orange).accessibilityLabel("模拟已中断")
                    }
                    if finished { Text("\(row["score"].int) / \(row["total"].int)").bold() }
                    Text(finished ? "查看复盘" : "继续作答").foregroundStyle(Color.accentColor)
                        .frame(maxWidth: .infinity, alignment: textSize >= .xxLarge ? .leading : .trailing)
                }.font(.subheadline)
            }.padding(.vertical,6).contentShape(Rectangle())
        }.buttonStyle(.plain).swipeActions(allowsFullSwipe: false) {
            Button("删除", role: .destructive) { removal = row }
        }
    }

    private func materialCell(_ m: J) -> some View {
        let previous = history.first { $0["materialId"].string == m.id && $0["status"].string != "submitted" }
        let ready = m["status"].string == "ready"
        let active = jobs.isRunning(m)
        let failed = !active && (m["status"].string == "failed" || jobs.failures[m.id] != nil || m["generationExhausted"].bool)
        let paused = !active && !failed && ListeningRoutes.canPrepare(m)
        let symbol = ready ? "headphones" : active ? "waveform" : failed ? "exclamationmark.triangle" : paused ? "pause.fill" : "clock"
        let tint: Color = ready || active ? .accentColor : failed ? .red : paused ? .orange : .secondary
        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: symbol).font(.title3.weight(.medium)).foregroundStyle(tint)
                    .frame(width: 44, height: 44).background(tint.opacity(0.1), in: RoundedRectangle(cornerRadius: 12))
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 5) {
                    Text(ListeningRoutes.title(m)).font(.headline)
                    let summary = ListeningRoutes.summary(m)
                    if !summary.isEmpty { Text(summary).font(.subheadline).foregroundStyle(.secondary) }
                }.frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true)
            }
            if ready {
                if let previous {
                    Text("上次练习 · " + ListeningRoutes.modeName(previous["mode"].string)).font(.footnote).foregroundStyle(.secondary)
                } else if tasksOnly {
                    Label("已生成 · " + ListeningRoutes.modeName(jobs.mode(m.id)), systemImage: "checkmark.circle")
                        .font(.subheadline).foregroundStyle(.green)
                } else if m["completed"].bool {
                    Label("已练习", systemImage: "checkmark.circle").font(.footnote).foregroundStyle(.green)
                }
                actionLayout {
                    if let previous {
                        Button("继续作答") { selected = ListeningEntry(id: previous.id) }
                            .buttonStyle(StudyPrimaryStyle())
                    }
                    startButton(m, primary: previous == nil)
                    if tasksOnly {
                        Button("移除") { jobs.dismiss(m.id) }.buttonStyle(.borderless).controlSize(.large)
                            .accessibilityHint("仅从任务中心移除，保留听力材料")
                    }
                }.disabled(busyID != nil)
            } else {
                statusPanel(m, active: active, paused: paused, failed: failed)
            }
        }.padding(.vertical, 6)
        .swipeActions(allowsFullSwipe: false) {
            if !tasksOnly && m["owner"].bool && m["visibility"].string != "public" && !jobs.isRunning(m) {
                Button("删除", role: .destructive) { removal = m }
            }
        }
    }

    @ViewBuilder private func startButton(_ m: J, primary: Bool) -> some View {
        let button = Button {
            let newMode = tasksOnly ? jobs.mode(m.id) : mode
            Task { await start(m, mode: newMode) }
        } label: {
            if busyID == m.id { ProgressView("正在打开") }
            else { Text(primary ? "开始作答" : "另开练习") }
        }.accessibilityIdentifier("listening.startAttempt")
        if primary { button.buttonStyle(StudyPrimaryStyle()) }
        else { button.buttonStyle(.bordered).controlSize(.large) }
    }

    @ViewBuilder private func statusPanel(_ m: J, active: Bool, paused: Bool, failed: Bool) -> some View {
        let label = active && m["status"].string == "failed" ? "正在重试" : jobs.failures[m.id] ?? ListeningRoutes.status(m)
        let prefix = paused ? "已暂停 · " : active ? "进行中 · " : failed ? "生成失败 · " : ""
        Text(prefix + label).font(.subheadline).foregroundStyle(active ? Color.accentColor : failed ? .red : .secondary)
            .fixedSize(horizontal: false, vertical: true)
        if let date = jobs.waiting[m.id], date > Date() {
            HStack { Text("等待额度恢复"); Text(timerInterval: Date()...max(Date(),date), countsDown: true).monospacedDigit() }.font(.footnote)
        }
        if active {
            let progress = m["audioProgress"]
            if progress["total"].int > 0 {
                ProgressView(value: progress["completed"].double, total: progress["total"].double)
            } else if m["requestedParts"].array.count > 1 {
                ProgressView(value: m["reviewedParts"].double + m["completedParts"].double,
                             total: Double(m["requestedParts"].array.count * 2))
            } else { ProgressView() }
            if jobs.activeIDs.contains(m.id) {
                Button(jobs.stopping.contains(m.id) ? "当前请求结束后暂停" : "暂停生成") { jobs.pause(m.id) }
                    .buttonStyle(.bordered).controlSize(.large).disabled(jobs.stopping.contains(m.id))
            }
        } else if ListeningRoutes.canPrepare(m) {
            Button {
                jobs.resume(m, mode: tasksOnly ? jobs.mode(m.id) : mode, api: api)
            } label: {
                Label(failed ? "重试生成" : "继续生成", systemImage: failed ? "arrow.clockwise" : "play.fill")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered).controlSize(.large).disabled(jobs.activeCount > 0)
        }
    }

    private func closed() {
        if let f = afterClose {
            afterClose = nil
            form = f
        }
        if let record = repeatRecord {
            repeatRecord = nil
            Task { await start(record["material"], mode: record["mode"].string) }
        }
        Task { await refresh() }
    }
    private func start(_ material: J, mode: String) async {
        guard busyID == nil else { return }
        let key = material.id + mode
        if retryKey != key { retryKey = key; requestID = ListeningRoutes.uid() }
        busyID = material.id
        message = ""
        defer { busyID = nil }
        do {
            let attempt = try await api.post(ListeningRoutes.attempts, ["requestId": requestID, "materialId": material.id, "mode": mode])
            guard !attempt.id.isEmpty else { throw FWError("创建记录失败，请重试") }
            retryKey = nil
            selected = ListeningEntry(id: attempt.id, initial: attempt)
        } catch { message = error.localizedDescription }
    }

    private func refresh() async {
        defer { loading = false }
        do {
            try await jobs.refresh(api)
            history = try await api.get(ListeningRoutes.attempts).array
            message = ""
        } catch { if !Task.isCancelled { message = error.localizedDescription } }
    }

    private func delete(_ row: J, record: Bool) async {
        do {
            let path = record ? ListeningRoutes.attempts : ListeningRoutes.materials
            _ = try await api.post("\(path)/\(row.id)/delete")
            if record { ListeningDraft.remove(user: api.user["id"].int, attempt: row.id) }
            else { jobs.dismiss(row.id) }
            await refresh()
        } catch { message = error.localizedDescription }
    }
}
