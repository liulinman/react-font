import SwiftUI

let intensivePath = "/intensive-reading/materials"

struct IntensiveReadingView: View {
    @EnvironmentObject private var api: API
    @State private var page = 1
    @Environment(\.dynamicTypeSize) private var type
    @State private var search = ""
    @State private var records: [J] = []
    @State private var total = 0
    @State private var loading = true
    @State private var message = ""
    @State private var refresh = 0
    @State private var creating = false
    @State private var destination: String?
    private let states = ["processing": "识别中", "uploading": "待上传", "review": "待校对", "failed": "识别失败", "ready": "可精读"]

    var body: some View {
        List {
            Section {
                StudyIntro(tool: .intensive, title: "逐段精读", detail: "粘贴文章或导入 PDF、图片，长按原文添加标注。")
                Button {
                    creating = true
                } label: {
                    Label("导入材料", systemImage: "doc.badge.plus")
                }.buttonStyle(StudyPrimaryStyle()).accessibilityIdentifier("intensive.create")
            }
            if !message.isEmpty {
                ReadingNotice(message)
                Button("重试") { refresh += 1 }
            }
            Section("我的材料 · \(total)") {
                if records.isEmpty && message.isEmpty {
                    if loading {
                        ProgressView()
                    } else if search.isEmpty {
                        StudyEmpty("还没有材料", "导入后可在这里查看处理进度和阅读记录。", symbol: "book.pages", tint: .teal)
                    } else {
                        StudyEmpty("没有匹配的材料", "试试其他标题关键词。", symbol: "magnifyingglass")
                        Button("清除搜索") { search = "" }
                    }
                }
                ForEach(records) { item in
                    NavigationLink {
                        IntensiveDocument(id: item.id)
                    } label: {
                        let metadata = type >= .xxLarge ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout())
                        VStack(alignment: .leading, spacing: 7) {
                            Text(item["title"].string).font(.headline).lineLimit(type.isAccessibilitySize ? nil : 2)
                            metadata {
                                Label(
                                    states[item["status"].string] ?? item["status"].string,
                                    systemImage: item["sourceType"].string == "file" ? "doc" : "text.alignleft")
                                if type < .xxLarge { Spacer() }
                                Text(item["updatedAt"].string.readingDate)
                            }.font(.caption).foregroundStyle(.secondary)
                        }.padding(.vertical, 6)
                    }.accessibilityIdentifier("intensive.\(item.id)")
                }
                ReadingPages(page: $page, count: total)
            }
        }
        .studyPage()
        .navigationTitle("文章精读").navigationBarTitleDisplayMode(.inline)
        .navigationDestination(item: $destination) { id in IntensiveDocument(id: id) }
        .sheet(isPresented: $creating) {
            NewMaterial { id in
                creating = false
                search = ""
                page = 1
                refresh += 1
                destination = id
            }
        }
        .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: "搜索标题").onChange(of: search) { page = 1 }
        .refreshable { await load() }
        .task(id: "\(page).\(refresh).\(search)") {
            if !search.isEmpty { do { try await Task.sleep(for: .milliseconds(300)) } catch { return } }
            repeat {
                await load()
                if !records.contains(where: { $0["status"].string == "processing" }) || !message.isEmpty { return }
                do { try await Task.sleep(for: .seconds(5)) } catch { return }
            } while !Task.isCancelled
        }
    }
    private func load() async {
        loading = true
        defer { if !Task.isCancelled { loading = false } }
        do {
            let result = try await api.get(intensivePath, ["q": search.readingTrimmed, "page": page])
            if !Task.isCancelled {
                records = result["list"].array
                total = result["total"].int
                message = ""
            }
        } catch { if !Task.isCancelled { message = error.localizedDescription } }
    }
}

private struct NewMaterial: View {
    let created: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var api: API
    @State private var title = ""
    @State private var content = ""
    @State private var file = false
    @State private var message = ""
    @State private var busy = false
    @State private var request = ReadingRequest()
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("来源", selection: $file) {
                        Text("粘贴文本").tag(false)
                        Text("PDF 或图片").tag(true)
                    }.pickerStyle(.segmented)
                    TextField("标题", text: $title, axis: .vertical).lineLimit(1...3)
                }
                if file {
                    Section("文件导入") { Text("创建材料后选择文件，核对顺序并手动启动 AI 识别。") }
                } else {
                    Section("粘贴原文") {
                        TextEditor(text: $content).frame(minHeight: 230).autocorrectionDisabled()
                            .textInputAutocapitalization(.never)
                        Text("用空行分段  ·  \(content.utf16.count) / 100,000").font(.footnote).foregroundStyle(.secondary)
                    }
                }
                ReadingNotice(message)
            }
            .studyPage().disabled(busy).scrollDismissesKeyboard(.interactively)
            .navigationTitle("导入材料").navigationBarTitleDisplayMode(.inline)
            .interactiveDismissDisabled(busy || !content.isEmpty)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() }.disabled(busy) }
                ToolbarItem(placement: .confirmationAction) {
                    Button("下一步") { Task { await create() } }.disabled(busy || (!file && content.readingTrimmed.isEmpty))
                }
            }
        }
    }
    private func create() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let params: [String: Any] = [
                "title": title.readingTrimmed, "sourceType": file ? "file" : "text", "text": file ? "" : content,
            ]
            let result = try await api.post(intensivePath, try request.identify(params))
            guard !result.id.isEmpty else { throw FWError("未收到材料编号，请重试。") }
            created(result.id)
        } catch { message = error.localizedDescription }
    }
}

extension J {
    var intensiveURL: String { intensivePath + "/" + id }
    func intensiveParams(_ fields: [String: Any]) -> [String: Any] {
        fields.merging(["expectedVersion": self["version"].int]) { _, v in v }
    }
    func intensiveResult(_ result: J) -> J {
        guard result["sources"].isNull, !self["sources"].isNull, var dictionary = result.raw as? [String: Any] else {
            return result
        }
        dictionary["sources"] = self["sources"].raw
        return J(dictionary)
    }
}

private struct IntensiveDocument: View {
    let id: String
    @EnvironmentObject private var api: API
    @State private var material: J?
    @State private var message = ""
    @State private var editing = false
    @State private var reload = 0
    @State private var snapshots = false
    private var status: String { material?["status"].string ?? "" }

    var body: some View {
        Group {
            if let m = material {
                switch status {
                case "ready": IntensiveReader(material: m, changed: { material = $0 })
                case "review": MaterialEditor(material: m) { material = $0 }
                case "uploading", "failed": MaterialUpload(material: m) { material = $0 }
                case "processing":
                    VStack(spacing: 20) {
                        ProgressView("正在识别材料…")
                        Text("可以离开此页，稍后回到材料库继续。").foregroundStyle(.secondary)
                    }
                default: Text("无法识别材料状态，请刷新。")
                }
            } else if message.isEmpty {
                ProgressView("正在打开材料…")
            } else {
                ContentUnavailableView {
                    Label("暂时无法打开材料", systemImage: "doc.badge.ellipsis")
                } description: {
                    Text(message)
                } actions: {
                    Button("重试") { reload += 1 }
                }
            }
        }
        .toolbar(.hidden, for: .tabBar)
        .safeAreaInset(edge: .bottom) {
            if material != nil && !message.isEmpty {
                HStack {
                    ReadingNotice(message)
                    Button("重试") { reload += 1 }
                }.padding().background(.bar)
            }
        }
        .navigationTitle(status == "review" ? "校对原文" : "文章精读")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if status == "ready" {
                ReaderSizing()
                Menu {
                    Button("修订原文", systemImage: "square.and.pencil") { editing = true }
                    Button("历史版本", systemImage: "clock.arrow.circlepath") { snapshots = true }
                    Button("重新加载", systemImage: "arrow.clockwise") { reload += 1 }
                } label: {
                    Label("管理材料", systemImage: "ellipsis.circle")
                }
            }
        }
        .sheet(isPresented: $editing) {
            if let m = material {
                NavigationStack {
                    MaterialEditor(material: m) {
                        material = $0
                        editing = false
                    }
                    .navigationTitle("修订原文").navigationBarTitleDisplayMode(.inline)
                    .toolbar { ToolbarItem(placement: .cancellationAction) { Button("取消") { editing = false } } }
                }
            }
        }
        .navigationDestination(isPresented: $snapshots) { MaterialVersions(id: id) }
        .task(id: "\(reload).\(status)") {
            if material != nil && status != "processing" && reload == 0 { return }
            repeat {
                if status == "processing" && message.isEmpty {
                    do { try await Task.sleep(for: .seconds(4)) } catch { return }
                }
                do {
                    let current = try await api.get(intensivePath + "/" + id)
                    if Task.isCancelled { return }
                    material = current
                    message = ""
                } catch {
                    if !Task.isCancelled { message = error.localizedDescription }
                    return
                }
            } while status == "processing" && !Task.isCancelled
        }
    }
}

struct IntensiveParagraph: Identifiable {
    let id: String
    var text: String
    var role: String
    init(_ paragraph: J) {
        id = paragraph.id.isEmpty ? UUID().uuidString : paragraph.id
        text = paragraph["text"].string
        role = paragraph["role"].string.isEmpty ? "body" : paragraph["role"].string
    }
    var fields: [String: String] { ["id": id, "text": text, "role": role] }
    static let roles = ["body", "heading", "exercise", "instruction", "answer"]
    static let names = ["body": "正文", "heading": "标题", "exercise": "题目", "instruction": "说明", "answer": "答案"]
}

private struct MaterialEditor: View {
    let material: J
    let changed: (J) -> Void
    @EnvironmentObject private var api: API
    @State private var title = ""
    @State private var rows: [IntensiveParagraph] = []
    @State private var prepared = false
    @State private var message = ""
    @State private var busy = false
    @State private var request = ReadingRequest()
    @State private var confirming = false

    var body: some View {
        Form {
            Section {
                TextField("标题", text: $title, axis: .vertical).lineLimit(1...3)
                if !material["originalText"].string.isEmpty {
                    DisclosureGroup("对照原始文本") {
                        Text(material["originalText"].string).textSelection(.enabled).font(.callout)
                    }
                }
                if !material["sources"].array.isEmpty { SourceLinks(material: material) }
                if !material["uncertainties"].array.isEmpty {
                    Text(material["uncertainties"].array.map(\.string).joined(separator: "\n")).foregroundStyle(.orange)
                }
            }
            Section {
                ForEach($rows) { $row in
                    VStack(alignment: .leading) {
                        Picker("段落类型", selection: $row.role) {
                            ForEach(IntensiveParagraph.roles, id: \.self) { role in
                                Text(IntensiveParagraph.names[role] ?? role).tag(role)
                            }
                        }
                        TextField("段落内容", text: $row.text, axis: .vertical).lineLimit(2...12).autocorrectionDisabled()
                    }
                }.onDelete { rows.remove(atOffsets: $0) }.onMove { rows.move(fromOffsets: $0, toOffset: $1) }
                Button("添加段落", systemImage: "plus") { rows.append(IntensiveParagraph(J([:]))) }
            } header: {
                HStack {
                    Text("正文 · \(rows.count) 段")
                    Spacer()
                    EditButton()
                }
            }
        }
        .studyPage().disabled(busy).interactiveDismissDisabled().scrollDismissesKeyboard(.interactively)
        .navigationBarBackButtonHidden(busy)
        .safeAreaInset(edge: .bottom) {
            VStack {
                ReadingNotice(message)
                Button {
                    if material["status"].string == "ready" { confirming = true } else { Task { await save() } }
                } label: {
                    if busy {
                        ProgressView()
                    } else {
                        Text(material["status"].string == "ready" ? "保存新版本" : "确认原文，开始精读").frame(
                            maxWidth: .infinity, minHeight: 32)
                    }
                }.buttonStyle(StudyPrimaryStyle()).disabled(busy || title.readingTrimmed.isEmpty || rows.isEmpty)
            }.padding().background(.bar)
        }
        .confirmationDialog(
            "保存后将保留旧版本。修改过的段落需要重新确认标注位置，阅读进度将重置。",
            isPresented: $confirming, titleVisibility: .visible
        ) {
            Button("保存新版本") { Task { await save() } }
        }
        .onAppear {
            guard !prepared else { return }
            prepared = true
            title = material["title"].string
            rows = material["paragraphs"].array.map(IntensiveParagraph.init)
        }
    }
    private func save() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let params = material.intensiveParams(["title": title.readingTrimmed, "paragraphs": rows.map(\.fields)])
            let next = try await api.post(material.intensiveURL + "/versions", try request.identify(params))
            changed(material.intensiveResult(next))
        } catch { message = error.localizedDescription }
    }
}

private struct MaterialVersions: View {
    let id: String
    @EnvironmentObject private var api: API
    @State private var versions: [J]?
    @State private var errorMessage = ""
    var body: some View {
        List {
            if let versions {
                if versions.isEmpty { StudyEmpty("尚无历史版本", "修订原文后可在这里查看旧版本。", symbol: "doc.on.doc") }
                ForEach(versions) { item in
                    let snapshot = item["snapshot"]
                    NavigationLink {
                        ScrollView {
                            LazyVStack(alignment: .leading, spacing: 18) {
                                Text(snapshot["title"].string).font(.title2.bold())
                                ForEach(snapshot["paragraphs"].array) { paragraph in
                                    Text(paragraph["text"].string).lineSpacing(6).textSelection(.enabled)
                                }
                                ForEach(snapshot["annotations"].array) { mark in
                                    Text(mark["quote"].string).font(.headline)
                                    Text(mark["note"].string)
                                }
                            }.padding()
                        }.navigationTitle("历史版本").navigationBarTitleDisplayMode(.inline)
                    } label: {
                        VStack(alignment: .leading) {
                            Text(snapshot["title"].string)
                            Text(item["createdAt"].string.readingDate).foregroundStyle(.secondary).font(.caption)
                        }
                    }
                }
            } else if !errorMessage.isEmpty {
                ReadingNotice(errorMessage)
            } else {
                ProgressView()
            }
        }.studyPage().navigationTitle("历史版本").navigationBarTitleDisplayMode(.inline)
            .task {
                do { versions = try await api.get(intensivePath + "/" + id + "/versions").array } catch {
                    errorMessage = error.localizedDescription
                }
            }
    }
}
