import SwiftUI
import PhotosUI

struct WordEditSheet: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var api: API
    @Environment(\.colorScheme) private var scheme
    private var palette: VocabularyPalette { VocabularyPalette(scheme) }
    @Environment(\.dynamicTypeSize) private var typeSize
    private enum Field: Int, Hashable { case spelling, meaning, phonetic, note, reference }
    @FocusState private var focus: Field?
    @State private var showingParts = false
    @State private var classifying = false
    @State private var showingExtras = false
    @State private var deleting = false
    let initial: VocabItem
    let onDeleted: (() -> Void)?
    var onSaved: (VocabItem) -> Void
    @State private var item: VocabItem
    @State private var photo: PhotosPickerItem?
    @State private var errorMessage = ""
    @State private var recovering: VocabItem?
    @State private var busy = false
    @State private var askLeave = false
    @State private var changedType = false
    @State private var askingAI = false
    @State private var storageFailed = false
    private var store: WordDraft<VocabItem> {
        WordDraft(owner: api.user["id"].int, scope: "edit", ids: [initial.id])
    }
    init(initial: VocabItem, onDeleted: (() -> Void)? = nil, onSaved: @escaping (VocabItem) -> Void) {
        self.initial = initial
        self.onDeleted = onDeleted
        _showingExtras = State(initialValue: !initial.image.isEmpty || !initial.reference.isEmpty)
        self.onSaved = onSaved
        _item = State(initialValue: initial)
    }
    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    if let recovering { draftCard(recovering) }
                    entryCard
                    classificationCard
                    notesCard
                    if initial.id > 0 { deleteButton }
                }
                .frame(maxWidth: 620)
                .padding(.horizontal, 16).padding(.top, 12).padding(.bottom, 24)
                .frame(maxWidth: .infinity)
            }
            .background(palette.background.ignoresSafeArea())
            .tint(palette.accent)
            .disabled(busy)
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(initial.id == 0 ? "添加词条" : "编辑词条")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { editorBar }
            .sheet(isPresented: $classifying) { classificationSheet }
            .safeAreaInset(edge: .bottom) {
                if storageFailed {
                    Label("草稿存储失败，请先保存再离开。", systemImage: "exclamationmark.triangle.fill")
                        .font(.callout).foregroundStyle(.orange)
                        .padding().frame(maxWidth: .infinity).background(.bar)
                }
            }
            .interactiveDismissDisabled(item != initial || busy)
            .task {
                if let draft = store.load(), draft != initial { recovering = draft }
            }
            .onChange(of: item) { _, value in
                guard recovering == nil, !busy else { return }
                if value == initial {
                    store.remove()
                    storageFailed = false
                } else {
                    storageFailed = !store.save(value)
                }
            }
            .onChange(of: photo) { _, photo in
                if let photo {
                    focus = nil
                    Task { await upload(photo) }
                }
            }
            .confirmationDialog("退出编辑？", isPresented: $askLeave, titleVisibility: .visible) {
                Button("保留草稿") { if store.save(item) { dismiss() } else { storageFailed = true } }
                Button("放弃更改", role: .destructive) { store.remove(); dismiss() }
                Button("取消", role: .cancel) {}
            }
            .confirmationDialog("使用 AI 补全词条？", isPresented: $askingAI, titleVisibility: .visible) {
                Button("查询并填入") { Task { await lookup() } }
                Button("取消", role: .cancel) {}
            } message: {
                Text("查询会使用 AI 额度，并更新释义、音标和词性。")
            }
            .alert("操作未完成", isPresented: Binding(get: { !errorMessage.isEmpty }, set: { _ in errorMessage = "" })) {
                Button("好", role: .cancel) {}
            } message: { Text(errorMessage) }
        }
    }

    @ToolbarContentBuilder private var editorBar: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button("取消") {
                focus = nil
                if item != initial { askLeave = true } else { dismiss() }
            }.disabled(busy)
        }
        ToolbarItem(placement: .confirmationAction) {
            if busy { ProgressView() }
            else {
                Button("保存") {
                    focus = nil
                    Task { await save() }
                }
                .disabled(item.text.isEmpty || (initial.id != 0 && item == initial))
                .accessibilityIdentifier("editor.save")
            }
        }
        ToolbarItemGroup(placement: .keyboard) {
            Button("上一项", systemImage: "chevron.up") { moveFocus(-1) }
                .disabled(focus == .spelling)
            Button("下一项", systemImage: "chevron.down") { moveFocus(1) }
                .disabled(focus == .reference || (focus == .note && !showingExtras))
            Spacer()
            Button("完成") { focus = nil }.bold()
        }
    }

    private func moveFocus(_ offset: Int) {
        if let focus, let next = Field(rawValue: focus.rawValue + offset) {
            self.focus = next
        }
    }

    private func draftCard(_ draft: VocabItem) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("未保存的草稿", systemImage: "doc.badge.clock").font(.headline)
            if !draft.text.isEmpty { Text(draft.text).lineLimit(2).foregroundStyle(.secondary) }
            let layout = typeSize.isAccessibilitySize
                ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(spacing: 16))
            layout {
                Button("恢复草稿") {
                    changedType = true
                    item = draft
                    showingExtras = !draft.image.isEmpty || !draft.reference.isEmpty
                    recovering = nil
                }.fontWeight(.semibold).frame(minHeight: 44)
                Button("放弃草稿", role: .destructive) {
                    recovering = nil
                    store.remove()
                }.frame(minHeight: 44)
            }
        }.studyCard()
    }

    private var entryCard: some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack {
                fieldLabel("英文", .spelling)
                Spacer(minLength: 6)
                Button {
                    focus = nil
                    askingAI = true
                } label: {
                    Label("AI 补全", systemImage: "sparkles")
                        .font(.subheadline.weight(.semibold))
                        .frame(minHeight: 44).contentShape(Rectangle())
                }
                .disabled(item.text.isEmpty)
                .accessibilityHint("补全释义、音标和词性")
                .accessibilityIdentifier("editor.ai")
            }
            TextField("单词、短语或句子", text: $item.spelling, axis: .vertical)
                .font(.title2.bold()).lineLimit(1...6)
                .autocorrectionDisabled().textInputAutocapitalization(.never)
                .focused($focus, equals: .spelling)
                .accessibilityLabel("英文").accessibilityIdentifier("editor.spelling")
                .frame(minHeight: 44)
                .onChange(of: item.spelling) { _, _ in
                    if initial.id == 0 && !changedType {
                        item.kind = item.text.contains(where: { $0.isWhitespace }) ? 1 : 0
                    }
                }
            Divider()
            fieldLabel("中文释义", .meaning).padding(.top, 5)
            TextField("输入中文释义", text: $item.meaning, axis: .vertical)
                .lineLimit(2...8)
                .focused($focus, equals: .meaning)
                .accessibilityLabel("中文释义").accessibilityIdentifier("editor.meaning")
            Divider()
            fieldLabel("音标", .phonetic).padding(.top, 5)
            TextField("选填", text: $item.phonetic, axis: .vertical)
                .lineLimit(1...4).focused($focus, equals: .phonetic)
                .accessibilityLabel("音标").accessibilityIdentifier("editor.phonetic")
                .frame(minHeight: 44)
                .autocorrectionDisabled().textInputAutocapitalization(.never)
        }
        .studyCard()
    }

    private func fieldLabel(_ title: String, _ field: Field) -> some View {
        Text(title).font(.subheadline.weight(.semibold))
            .foregroundStyle(focus == field ? Color.accentColor : Color.secondary)
            .accessibilityHidden(true)
    }

    private func inlineField(_ title: String, field: Field, hint: String, text: Binding<String>, id: String) -> some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6))
            : AnyLayout(HStackLayout(alignment: .center, spacing: 16))
        return layout {
            fieldLabel(title, field).fixedSize(horizontal: true, vertical: false)
            TextField(hint, text: text, axis: .vertical)
                .lineLimit(1...4).focused($focus, equals: field)
                .accessibilityLabel(title).accessibilityIdentifier(id)
                .frame(minHeight: 44)
        }
    }

    private var classificationCard: some View {
        let summary = [Vocab.kind(item.kind), Vocab.level(item.level), item.kind == 0 ? item.labels : ""]
            .filter { !$0.isEmpty }.joined(separator: " · ")
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6))
            : AnyLayout(HStackLayout(spacing: 8))
        return Button {
            focus = nil
            classifying = true
        } label: {
            HStack(spacing: 8) {
                layout {
                    Text("分类与掌握程度").font(.subheadline.weight(.semibold))
                        .layoutPriority(1)
                    Text(summary).font(.subheadline).foregroundStyle(.secondary)
                        .lineLimit(typeSize.isAccessibilitySize ? nil : 1)
                        .frame(maxWidth: .infinity, alignment: typeSize.isAccessibilitySize ? .leading : .trailing)
                }
                Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.secondary)
            }
            .frame(minHeight: 24).studyCard()
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("editor.classify")
    }

    private var classificationSheet: some View {
        NavigationStack {
            ScrollView {
                classificationChoices.padding(16)
            }
            .background(palette.background.ignoresSafeArea())
            .navigationTitle("词条设置")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("完成") { classifying = false }
                        .accessibilityIdentifier("editor.classify.done")
                }
            }
        }
        .presentationDetents(typeSize.isAccessibilitySize ? [.large] : [.height(450), .large])
        .presentationDragIndicator(.visible)
    }

    private var classificationChoices: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 10) {
                Text("词条类型").font(.subheadline.weight(.semibold))
                WordOptionSelector(options: Vocab.kinds, selected: item.kind, idPrefix: "word.kind") { kind in
                    focus = nil
                    changedType = true
                    item.kind = kind
                }
            }
            VStack(alignment: .leading, spacing: 10) {
                Text("掌握程度").font(.subheadline.weight(.semibold))
                WordLevelSelector(level: item.level) { level in
                    focus = nil
                    item.level = level
                }
            }
            Divider()
            Button {
                focus = nil
                showingParts.toggle()
            } label: {
                HStack(spacing: 10) {
                    Text("词性").font(.subheadline.weight(.semibold)).fixedSize(horizontal: true, vertical: false)
                    Spacer(minLength: 0)
                    Text(item.parts.isEmpty ? "选择词性" : item.labels)
                        .font(.subheadline).foregroundStyle(.secondary)
                        .multilineTextAlignment(.trailing)
                    Image(systemName: showingParts ? "chevron.up" : "chevron.down")
                        .font(.caption.bold()).foregroundStyle(.secondary)
                }.frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain).accessibilityIdentifier("editor.parts")
            .accessibilityValue(showingParts ? "已展开" : "已收起")
            if showingParts {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: typeSize.isAccessibilitySize ? 130 : 84), spacing: 8)], spacing: 8) {
                    ForEach(1...Vocab.parts.count, id: \.self) { n in
                        let selected = item.parts.contains(n)
                        Button {
                            if selected { item.parts.remove(n) } else { item.parts.insert(n) }
                        } label: {
                            HStack(spacing: 3) {
                                if selected { Image(systemName: "checkmark").font(.caption.bold()) }
                                Text(Vocab.parts[n - 1]).font(.subheadline)
                            }
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .foregroundStyle(selected ? Color.accentColor : .primary)
                            .background(selected ? Color.blue.opacity(0.12) : Color(uiColor: .tertiarySystemFill),
                                        in: RoundedRectangle(cornerRadius: 12))
                            .contentShape(Rectangle())
                        }.buttonStyle(.plain)
                        .accessibilityAddTraits(selected ? .isSelected : [])
                        .accessibilityIdentifier("editor.part.\(n)")
                    }
                }
            }
        }
        .studyCard()
    }

    private var notesCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            fieldLabel("例句与笔记", .note)
            TextField("记录一个例句或用法", text: $item.note, axis: .vertical)
                .lineLimit(2...12).focused($focus, equals: .note)
                .accessibilityLabel("例句与笔记").accessibilityIdentifier("editor.note")
            Button {
                focus = nil
                showingExtras.toggle()
            } label: {
                HStack {
                    Label("配图与来源", systemImage: "paperclip")
                    Spacer()
                    Image(systemName: showingExtras ? "chevron.up" : "chevron.down")
                        .font(.caption.bold())
                }
                .font(.subheadline.weight(.semibold))
                .frame(minHeight: 44).contentShape(Rectangle())
            }
            .accessibilityIdentifier("editor.extras")
            .accessibilityValue(showingExtras ? "已展开" : "已收起")
            if showingExtras {
                Divider()
                if !item.image.isEmpty {
                    WordImage(path: item.image)
                        .frame(maxWidth: .infinity).clipShape(RoundedRectangle(cornerRadius: 12))
                }
                let layout = typeSize.isAccessibilitySize
                    ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(spacing: 20))
                layout {
                    PhotosPicker(selection: $photo, matching: .images) {
                        Label(item.image.isEmpty ? "上传配图" : "更换配图", systemImage: "photo")
                            .frame(minHeight: 44)
                    }
                    .accessibilityIdentifier("editor.photo")
                    if !item.image.isEmpty {
                        Button("移除配图", role: .destructive) { item.image = "" }
                            .frame(minHeight: 44)
                            .accessibilityIdentifier("editor.photo.remove")
                    }
                }
                .font(.subheadline.weight(.medium))
                inlineField("参考来源", field: .reference, hint: "选填", text: $item.reference, id: "editor.reference")
            }
        }
        .studyCard()
    }

    private var deleteButton: some View {
        Button(role: .destructive) {
            focus = nil
            deleting = true
        } label: {
            Text("删除词条").font(.subheadline.weight(.medium))
                .padding(.horizontal, 12).frame(minHeight: 44)
        }
        .accessibilityIdentifier("word.detail.delete")
        .confirmationDialog("确定删除「\(initial.text)」？", isPresented: $deleting, titleVisibility: .visible) {
            Button("删除", role: .destructive) { Task { await deleteWord() } }
            Button("取消", role: .cancel) {}
        } message: {
            Text("词条和相关草稿将从词库中移除，此操作无法撤销。")
        }
    }

    @MainActor private func deleteWord() async {
        guard !busy, initial.id > 0 else { return }
        busy = true
        defer { busy = false }
        do {
            _ = try await api.post("/english/delEnglishWord", ["id": initial.id])
            store.remove()
            onDeleted?()
            dismiss()
        } catch { errorMessage = error.localizedDescription }
    }

    @MainActor private func save() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            if initial.id == 0 {
                let check = try await api.post("/english/existEnglishWord", ["englishWord": item.text])
                if check.bool { throw FWError("这个词已在你的词库中。") }
            }
            _ = try await api.post(initial.id == 0 ? "/english/addEnglishWord" : "/english/updateEnglishWord", item.payload)
            store.remove()
            onSaved(item)
            dismiss()
        } catch { errorMessage = error.localizedDescription }
    }

    @MainActor private func lookup() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let result = try await api.post("/word-agent/query", ["words": [item.text]])
            guard let record = result["words"].array.first(where: { $0["word"].string.caseInsensitiveCompare(item.text) == .orderedSame }) else {
                throw FWError("未找到完全匹配的结果。请用 AI 查词核对拼写。")
            }
            let entry = VocabItem(lookup: record)
            if !entry.meaning.isEmpty { item.meaning = entry.meaning }
            if !entry.phonetic.isEmpty { item.phonetic = entry.phonetic }
            if !entry.parts.isEmpty { item.parts = entry.parts }
        } catch { errorMessage = error.localizedDescription }
    }

    @MainActor private func upload(_ attachment: PhotosPickerItem) async {
        guard !busy else { return }
        busy = true
        defer { busy = false; photo = nil }
        do {
            guard let data = try await attachment.loadTransferable(type: Data.self),
                  let image = UIImage(data: data), let jpeg = image.jpegData(compressionQuality: 0.82),
                  jpeg.count <= 5 * 1024 * 1024 else { throw FWError("请使用 5 MB 以内的图片") }
            let result = try await api.upload("/upload/file", data: jpeg, filename: "\(UUID().uuidString).jpg", mime: "image/jpeg")
            guard !result.string.isEmpty else { throw FWError("未收到图片地址") }
            item.image = result.string
        } catch { errorMessage = error.localizedDescription }
    }
}
