import SwiftUI

struct IntensiveMark: Identifiable {
    var id = UUID().uuidString
    var existing = false
    var pending = false
    var paragraph: String
    var start: Int
    var end: Int
    var quote: String
    var color = "yellow"
    var category = ""
    var note = ""
    var question = false
    var resolved = false

    init(_ item: J) {
        id = item.id
        existing = true
        pending = item["anchorStatus"].string == "needs_confirmation"
        paragraph = item["paragraphId"].string
        start = item["start"].int
        end = item["end"].int
        quote = item["quote"].string
        color = item["color"].string
        category = item["category"].string
        note = item["note"].string
        question = item["isQuestion"].bool
        resolved = item["resolved"].bool
    }
    init(_ id: String, _ selection: ReadingSelection) {
        paragraph = id
        start = selection.range.location
        end = NSMaxRange(selection.range)
        quote = selection.quote
    }
    mutating func replaceAnchor(_ id: String, _ selection: ReadingSelection) {
        paragraph = id
        start = selection.range.location
        end = NSMaxRange(selection.range)
        quote = selection.quote
        pending = false
    }
    func params(_ material: J) -> [String: Any] {
        material.intensiveParams([
            "bodyVersionId": material["activeBodyVersionId"].string,
            "paragraphId": paragraph, "start": start, "end": end, "quote": quote, "category": category,
            "anchorStatus": pending ? "needs_confirmation" : "active", "color": color, "note": note,
            "isQuestion": question, "resolved": question && resolved,
        ])
    }
}

struct IntensiveReader: View {
    let material: J
    let changed: (J) -> Void
    @EnvironmentObject private var api: API
    @AppStorage("reading.zoom") private var zoom = 1.0
    @ScaledMetric private var size: CGFloat = 18
    @State private var position: String?
    @State private var lookup: ReadingSelection?
    @State private var editing: IntensiveMark?
    @State private var reanchor: IntensiveMark?
    @State private var filter = 0
    @State private var notes = false
    @State private var message = ""
    @State private var saving = false
    @State private var request = ReadingRequest()
    @State private var showMarks = true
    private var paragraphs: [J] { material["paragraphs"].array }
    private var marks: [J] { material["annotations"].array }
    private var visibleMarks: [J] {
        marks.filter { mark in
            switch filter {
            case 1: return mark["isQuestion"].bool && !mark["resolved"].bool
            case 2: return mark["anchorStatus"].string == "needs_confirmation"
            default: return true
            }
        }
    }
    private var positionKey: String { "intensive.\(api.user.id).\(material.id).\(material["activeBodyVersionId"].string)" }
    private var selectedParagraph: String { position ?? paragraphs.first?.id ?? "" }

    var body: some View {
        VStack(spacing: 0) {
            if notes { annotationsList } else { passage }
            Divider()
            if !message.isEmpty { ReadingNotice(message).padding(.horizontal) }
            if reanchor != nil {
                HStack {
                    Text("长按并选择新原文，点「确认位置」。").font(.callout)
                    Spacer()
                    Button("取消") { reanchor = nil }
                }.padding()
            } else {
                HStack(spacing: 18) {
                    Button {
                        notes.toggle()
                    } label: {
                        Label(notes ? "原文" : "标注 \(marks.count)", systemImage: notes ? "book" : "highlighter")
                    }
                    Spacer()
                    if !notes {
                        Button {
                            showMarks.toggle()
                        } label: {
                            Label(showMarks ? "隐藏标注" : "显示标注", systemImage: showMarks ? "eye" : "eye.slash")
                        }.labelStyle(.iconOnly).frame(width: 44, height: 44)
                        Button {
                            Task { await bookmark() }
                        } label: {
                            let saved = selectedParagraph == material["progress"]["paragraphId"].string
                            Label(saved ? "已同步" : "同步进度", systemImage: saved ? "bookmark.fill" : "bookmark")
                        }.disabled(saving)
                    }
                }.frame(minHeight: 50).padding(.horizontal).background(.bar)
            }
        }.disabled(saving).navigationBarBackButtonHidden(saving)
            .sheet(item: $editing) { mark in
                MarkEditor(material: material, mark: mark, changed: changed) { relocate in
                    notes = false
                    reanchor = relocate
                }
            }
            .sheet(item: $lookup) { selection in ReadingWordSheet(selection: selection) }
            .onChange(of: position) {
                if let position { UserDefaults.standard.set(position, forKey: positionKey) }
            }
            .task(id: positionKey) {
                let local = UserDefaults.standard.string(forKey: positionKey)
                let saved = material["progress"]["paragraphId"].string
                if let local, paragraphs.contains(where: { $0.id == local }) {
                    position = local
                } else if !saved.isEmpty {
                    position = saved
                }
            }
    }
    private var passage: some View {
        let grouped = Dictionary(grouping: marks, by: { $0["paragraphId"].string })
        return ScrollView {
            LazyVStack(alignment: .leading, spacing: 20) {
                VStack(alignment: .leading, spacing: 7) {
                    Text(material["title"].string).font(.title2.bold())
                    Text("长按选文可标注或收词。进度自动保存在本机。").font(.footnote).foregroundStyle(.secondary)
                }
                ForEach(paragraphs) { paragraph in
                    let annotations = showMarks ? grouped[paragraph.id] ?? [] : []
                    VStack(alignment: .leading, spacing: 8) {
                        if let role = IntensiveParagraph.names[paragraph["role"].string], role != "正文" {
                            Text(role).font(.caption.bold()).foregroundStyle(.secondary)
                        }
                        ReadingText(
                            paragraph: paragraph["text"].string, size: size * zoom, annotations: annotations,
                            collect: { lookup = $0 }, action: reanchor == nil ? "添加标注" : "确认位置"
                        ) { quote in
                            if var next = reanchor {
                                next.replaceAnchor(paragraph.id, quote)
                                editing = next
                                reanchor = nil
                            } else {
                                editing = IntensiveMark(paragraph.id, quote)
                            }
                        }
                        ForEach(annotations) { item in
                            Button {
                                editing = IntensiveMark(item)
                            } label: {
                                annotationLabel(item)
                            }.buttonStyle(.plain)
                        }
                    }.id(paragraph.id)
                }
            }.scrollTargetLayout().padding(18)
        }.scrollPosition(id: $position, anchor: .top)
    }
    private var annotationsList: some View {
        List {
            Picker("筛选", selection: $filter) {
                Text("全部").tag(0)
                Text("未解决").tag(1)
                Text("待定位").tag(2)
            }.pickerStyle(.segmented)
            if visibleMarks.isEmpty {
                if filter == 0 {
                    StudyEmpty("暂无标注", "长按原文选取文字后，选择「添加标注」。", symbol: "highlighter", tint: .teal)
                } else {
                    StudyEmpty(filter == 1 ? "没有未解决的疑问" : "没有待定位的标注", "切换到「全部」查看其他标注。", symbol: "checkmark.circle", tint: .teal)
                }
            }
            ForEach(visibleMarks) { item in
                VStack(alignment: .leading, spacing: 10) {
                    annotationLabel(item)
                    HStack {
                        Button("编辑") { editing = IntensiveMark(item) }
                        Spacer()
                        if item["anchorStatus"].string == "active" {
                            Button("查看原文") {
                                position = item["paragraphId"].string
                                notes = false
                            }
                        }
                    }.buttonStyle(.borderless)
                }
            }
        }.studyPage()
    }
    private func annotationLabel(_ mark: J) -> some View {
        let question = mark["isQuestion"].bool
        let pending = mark["anchorStatus"].string != "active"
        let icon =
            pending
            ? "exclamationmark.circle"
            : question ? (mark["resolved"].bool ? "checkmark.circle" : "questionmark.circle") : "highlighter"
        let color: Color = mark["color"].string == "pink" ? .pink : mark["color"].string == "blue" ? .blue : .yellow
        return HStack(alignment: .firstTextBaseline) {
            Image(systemName: icon).foregroundStyle(color)
            VStack(alignment: .leading, spacing: 4) {
                if pending { Text("需重新定位").font(.caption).foregroundStyle(.orange) }
                if !mark["category"].string.isEmpty { Text(mark["category"].string).font(.caption.bold()) }
                Text(mark["quote"].string).foregroundStyle(.secondary).lineLimit(notes ? nil : 2)
                if !mark["note"].string.isEmpty { Text(mark["note"].string).lineLimit(notes ? nil : 3) }
            }
        }.padding(10).frame(maxWidth: .infinity, alignment: .leading).font(.callout)
            .background(color.opacity(0.1), in: RoundedRectangle(cornerRadius: 12))
    }
    private func bookmark() async {
        guard !saving, !selectedParagraph.isEmpty else { return }
        saving = true
        message = ""
        defer { saving = false }
        do {
            // ratio is the intra-paragraph offset on the desktop reader.
            let body = material.intensiveParams(["paragraphId": selectedParagraph, "ratio": 0])
            let next = try await api.put(material.intensiveURL + "/progress", try request.identify(body))
            changed(material.intensiveResult(next))
        } catch { message = error.localizedDescription }
    }
}

private struct MarkEditor: View {
    let material: J
    @State var mark: IntensiveMark
    let changed: (J) -> Void
    let reanchor: (IntensiveMark) -> Void
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var api: API
    @State private var request = ReadingRequest()
    @State private var message = ""
    @State private var busy = false
    @State private var removing = false

    var body: some View {
        NavigationStack {
            Form {
                Section("选中文本") {
                    Text(mark.quote).font(.system(.body, design: .serif)).textSelection(.enabled)
                    if mark.existing {
                        Button(mark.pending ? "原文有修改，重新定位" : "更换标注位置") {
                            reanchor(mark)
                            dismiss()
                        }
                    }
                }
                Section {
                    Picker("颜色", selection: $mark.color) {
                        Text("黄色").tag("yellow")
                        Text("蓝色").tag("blue")
                        Text("粉色").tag("pink")
                    }.pickerStyle(.segmented)
                    Picker("分类", selection: $mark.category) {
                        Text("无").tag("")
                        ForEach(["词汇", "语法", "段意", "疑问"], id: \.self) { Text($0).tag($0) }
                    }
                    TextField("写下笔记", text: $mark.note, axis: .vertical).lineLimit(3...9)
                    Toggle("标为疑问", isOn: $mark.question)
                    if mark.question { Toggle("已解决", isOn: $mark.resolved) }
                }
                ReadingNotice(message)
                if mark.existing { Button("删除标注", role: .destructive) { removing = true } }
            }.studyPage().disabled(busy).interactiveDismissDisabled(busy || !mark.note.isEmpty)
                .scrollDismissesKeyboard(.interactively)
                .navigationTitle(mark.existing ? "编辑标注" : "添加标注").navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() }.disabled(busy) }
                    ToolbarItem(placement: .confirmationAction) { Button("保存") { Task { await save() } }.disabled(busy) }
                }
                .confirmationDialog("永久删除此标注和笔记？", isPresented: $removing, titleVisibility: .visible) {
                    Button("删除", role: .destructive) { Task { await save(remove: true) } }
                }
        }
    }
    private func save(remove: Bool = false) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let path = material.intensiveURL + "/annotations"
            let next: J
            if remove {
                next = try await api.delete(path + "/" + mark.id, try request.identify(material.intensiveParams([:])))
            } else {
                let body = try request.identify(mark.params(material))
                if mark.existing {
                    next = try await api.put(path + "/" + mark.id, body)
                } else {
                    next = try await api.post(path, body)
                }
            }
            changed(material.intensiveResult(next))
            dismiss()
        } catch { message = error.localizedDescription }
    }
}
