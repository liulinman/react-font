import PDFKit
import SwiftUI
import UniformTypeIdentifiers

private struct IntensiveFile {
    let name: String
    let data: Data
    let mime: String

    static func read(_ urls: [URL]) throws -> [IntensiveFile] {
        guard urls.count <= 20 else { throw FWError("最多选择 20 个文件。") }
        var total = 0
        return try urls.map { url in
            let access = url.startAccessingSecurityScopedResource()
            defer { if access { url.stopAccessingSecurityScopedResource() } }
            let attributes = try url.resourceValues(forKeys: [.fileSizeKey, .contentTypeKey])
            guard let bytes = attributes.fileSize, bytes > 0, bytes <= 20 * 1024 * 1024 else {
                throw FWError("每个文件需为 1 字节至 20 MB。")
            }
            total += bytes
            guard total <= 100 * 1024 * 1024 else { throw FWError("文件合计最多 100 MB。") }
            let bytesRead = try Data(contentsOf: url)
            let mime = attributes.contentType?.preferredMIMEType ?? ""
            guard ["application/pdf", "image/jpeg", "image/png", "image/webp"].contains(mime) else {
                throw FWError("请选择 PDF、JPEG、PNG 或 WebP 文件。")
            }
            if mime == "application/pdf" {
                guard let pdf = PDFDocument(data: bytesRead), !pdf.isLocked, (1...20).contains(pdf.pageCount) else {
                    throw FWError("只支持未加密且不超过 20 页的 PDF。")
                }
            }
            return IntensiveFile(name: url.lastPathComponent, data: bytesRead, mime: mime)
        }
    }
}

struct MaterialUpload: View {
    let material: J
    let changed: (J) -> Void
    @EnvironmentObject private var api: API
    @State private var selecting = false
    @State private var confirming = false
    @State private var busy = false
    @State private var files: [J] = []
    @State private var message = ""
    @State private var progress = ""
    @State private var request = ReadingRequest()
    private var failed: Bool { material["status"].string == "failed" }
    private var missing: [J] {
        let uploaded = Set(files.map { $0["uploadKey"].string })
        return material["uploadPlan"].array.filter { !uploaded.contains($0["key"].string) }
    }
    var body: some View {
        List {
            Section {
                Text(material["title"].string).font(.headline)
                if failed {
                    ReadingNotice(material["job"]["error"].string)
                } else {
                    Button("选择文件", systemImage: "folder.badge.plus") { selecting = true }
                    if !missing.isEmpty {
                        Text("需补传同名原件  " + missing.map { $0["name"].string }.joined(separator: "、")).foregroundStyle(.orange)
                    }
                }
            } footer: {
                Text("支持 PDF、PNG、JPEG、WebP。最多 20 个文件，每个不超过 20 MB，合计不超过 100 MB，每个 PDF 最多 20 页。")
            }
            if !files.isEmpty {
                Section {
                    ForEach(files) { file in
                        HStack {
                            Text(file["name"].string)
                            Spacer()
                            Text("\(file["pages"].int) 页").foregroundStyle(.secondary)
                        }
                    }.onMove { files.move(fromOffsets: $0, toOffset: $1) }
                } header: {
                    HStack {
                        Text("识别顺序")
                        Spacer()
                        if !failed && files.count > 1 { EditButton() }
                    }
                }
            }
            Section {
                if busy { ProgressView(progress) }
                ReadingNotice(message)
                Button(failed ? "重试识别" : "开始识别") { confirming = true }
                    .buttonStyle(StudyPrimaryStyle())
                    .disabled(files.isEmpty || (!failed && !missing.isEmpty))
            } footer: {
                Text("启动识别会将原件交给 AI 服务处理并消耗额度。")
            }
        }
        .studyPage()
        .onAppear { files = material["sources"].array }
        .navigationBarBackButtonHidden(busy).disabled(busy)
        .fileImporter(
            isPresented: $selecting, allowedContentTypes: [.pdf, .png, .jpeg, .webP], allowsMultipleSelection: true
        ) { result in
            switch result {
            case .success(let urls): Task { await upload(urls) }
            case .failure(let error): message = error.localizedDescription
            }
        }
        .confirmationDialog("确认使用 AI 识别材料？", isPresented: $confirming, titleVisibility: .visible) {
            Button("开始识别") { Task { await start() } }
        }
    }
    private func start() async {
        guard !busy else { return }
        busy = true
        message = ""
        progress = "提交中"
        defer { busy = false }
        do {
            let body = material.intensiveParams(["sourceIds": files.map(\.id)])
            let next = try await api.post(
                material.intensiveURL + (failed ? "/import/retry" : "/import"), try request.identify(body))
            changed(material.intensiveResult(next))
        } catch { message = error.localizedDescription }
    }
    private func upload(_ urls: [URL]) async {
        guard !busy, !urls.isEmpty else { return }
        busy = true
        message = ""
        progress = "检查文件"
        defer { busy = false }
        do {
            let selected = try await Task.detached { try IntensiveFile.read(urls) }.value
            var plan = material["uploadPlan"].array
            var assigned = Set(files.map { $0["uploadKey"].string })
            var keys: [String] = []
            for item in selected {
                let existing = plan.first {
                    !assigned.contains($0["key"].string) && $0["name"].string == item.name
                        && $0["size"].int == item.data.count
                }
                let key = existing?["key"].string ?? UUID().uuidString
                if existing == nil {
                    plan.append(J(["key": key, "name": item.name, "size": item.data.count] as [String: Any]))
                }
                assigned.insert(key)
                keys.append(key)
            }
            guard plan.count <= 20, plan.reduce(0, { $0 + $1["size"].int }) <= 100 * 1024 * 1024 else {
                throw FWError("所有文件合计不超过 20 个、100 MB。")
            }
            let body = material.intensiveParams(["uploads": plan.map(\.raw)])
            let next = try await api.post(material.intensiveURL + "/upload-plan", try request.identify(body))
            changed(material.intensiveResult(next))
            for (i, item) in selected.enumerated() {
                progress = "正在上传 \(i+1) / \(selected.count)"
                let value = try await api.upload(
                    material.intensiveURL + "/sources", data: item.data, filename: item.name, mime: item.mime,
                    fields: ["uploadKey": keys[i]])
                files.append(value)
            }
        } catch {
            message = error.localizedDescription
            if let actual = try? await api.get(material.intensiveURL) {
                files = actual["sources"].array
                changed(actual)
            }
        }
    }
}

struct SourceLinks: View {
    let material: J
    @State private var preview: J?
    var body: some View {
        DisclosureGroup("核对上传原件") {
            ForEach(material["sources"].array) { source in
                Button(source["name"].string) { preview = source }.buttonStyle(.borderless)
            }
        }
        .sheet(item: $preview) { source in
            SourcePreview(path: material.intensiveURL + "/sources/" + source.id, file: source)
        }
    }
}

private struct SourcePreview: View {
    let path: String
    let file: J
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var api: API
    @State private var document: PDFDocument?
    @State private var message = ""
    var body: some View {
        NavigationStack {
            Group {
                if let document {
                    PDFOriginal(document: document)
                } else if !message.isEmpty {
                    ReadingNotice(message)
                } else {
                    ProgressView()
                }
            }.navigationTitle(file["name"].string).navigationBarTitleDisplayMode(.inline)
                .toolbar { Button("完成") { dismiss() } }
                .task {
                    do {
                        let data = try await api.sourceData(path)
                        if file["mime"].string == "application/pdf" {
                            document = PDFDocument(data: data)
                        } else if let image = UIImage(data: data), let page = PDFPage(image: image) {
                            let pdf = PDFDocument()
                            pdf.insert(page, at: 0)
                            document = pdf
                        }
                        if document == nil { throw FWError("无法显示该原件。") }
                    } catch { message = error.localizedDescription }
                }
        }
    }
}

private struct PDFOriginal: UIViewRepresentable {
    let document: PDFDocument
    func makeUIView(context: Context) -> PDFView {
        let view = PDFView()
        view.document = document
        view.autoScales = true
        return view
    }
    func updateUIView(_ view: PDFView, context: Context) {}
}
