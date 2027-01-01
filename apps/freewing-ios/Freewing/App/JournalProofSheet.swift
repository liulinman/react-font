import SwiftUI

struct JournalProofSheet: View {
    let opening: JournalProofOpening
    @ObservedObject var store: JournalStore
    @ObservedObject var input: JournalInput
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.verticalSizeClass) private var height
    @Environment(\.colorScheme) private var scheme
    @State private var draft: String
    @State private var selection: NSRange
    @State private var scope = JournalProofQuery.Scope.sentence
    @State private var work: Task<Void, Never>?
    @State private var failed = false
    @State private var review: JournalProofReview?

    init(opening: JournalProofOpening, store: JournalStore, input: JournalInput) {
        self.opening = opening
        self.store = store
        self.input = input
        _draft = State(initialValue: store.text)
        _selection = State(initialValue: opening.selection)
    }

    private var valid: Bool {
        input.checking?.id == opening.id && store.canCheck(date: opening.date, draft: draft)
    }

    private var preview: Result<JournalProofQuery, Error> {
        Result { try JournalProofQuery(draft, selection: selection, scope: scope) }
    }

    private var corrected: Color {
        scheme == .dark ? .mint : Color(red: 0.03, green: 0.41, blue: 0.30)
    }

    var body: some View {
        NavigationStack {
            if valid {
                VStack(spacing: 0) {
                    let scrollAll = typeSize.isAccessibilitySize || height == .compact
                    ScrollView {
                        VStack(alignment: .leading, spacing: 12) {
                            content
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 18).padding(.vertical, 10)
                        if scrollAll { footer }
                    }
                    .id(review?.current?.range ?? NSRange(location: selection.location, length: scope == .body ? 0 : selection.length))
                    if !scrollAll { Divider(); footer }
                }
                .font(.subheadline)
                .navigationTitle("AI 检查")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    if let review, review.accepted > 0 {
                        ToolbarItem(placement: .topBarLeading) {
                            Button { undo(review) } label: { Label("撤销", systemImage: "arrow.uturn.backward") }
                                .accessibilityIdentifier("proof.undo")
                        }
                    }
                    ToolbarItem(placement: .topBarTrailing) {
                        Button("关闭", action: close).accessibilityIdentifier("proof.close")
                    }
                }
            }
        }
        .presentationDetents([.fraction(0.64), .large])
        .presentationContentInteraction(.scrolls)
        .onAppear { highlight() }
        .onChange(of: valid) { _, current in if !current { close() } }
        .onChange(of: scope) { _, _ in highlight() }
        .onDisappear { work?.cancel() }
    }

    @ViewBuilder private var content: some View {
        if work != nil {
            ProgressView(scope == .body ? "正在检查正文…" : "正在检查这句话…")
                .padding(.top, 40).frame(maxWidth: .infinity)
        } else if failed {
            Label("这次没能完成检查，原文已保留。", systemImage: "exclamationmark.circle")
                .font(.headline).accessibilityIdentifier("proof.failure")
            Text("重新预览后，由你决定是否再次发送。").foregroundStyle(.secondary)
        } else if let review {
            if review.partial {
                Label("仅显示部分结果，还有内容未检查。", systemImage: "info.circle")
                    .foregroundStyle(.secondary).accessibilityIdentifier("proof.partial")
            }
            if let edit = review.current {
                suggestion(edit, review)
            } else {
                let acted = review.accepted + review.skipped > 0
                let summary = acted ? "建议已处理" : review.partial ? "已检查的部分没有明显问题" : "没有发现明显问题"
                Label(summary, systemImage: "checkmark.circle").font(.headline)
                    .accessibilityElement(children: .ignore).accessibilityLabel(summary)
                    .accessibilityIdentifier("proof.done")
                if acted {
                    Text("采纳 \(review.accepted) 处，忽略 \(review.skipped) 处。")
                }
                Text(review.accepted > 0 ? "如果改得不合适，点「撤销」可逐步恢复。" : "原文没有改动。")
                    .foregroundStyle(.secondary)
            }
        } else {
            Picker("检查范围", selection: $scope) {
                Text("当前句").tag(JournalProofQuery.Scope.sentence)
                Text("整篇正文").tag(JournalProofQuery.Scope.body)
            }.pickerStyle(.segmented)
            switch preview {
            case .success(let query):
                Text(scope == .body ? "将发送以下全部正文" : "将发送以下一句").foregroundStyle(.secondary)
                Text(verbatim: query.text)
                    .font(.system(.body, design: .serif)).lineSpacing(5).fixedSize(horizontal: false, vertical: true)
                    .padding(12).frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
                    .accessibilityIdentifier("proof.preview")
                Text("检查语法、拼写和标点，可逐条采纳。")
            case .failure(let error):
                Text(error.localizedDescription).foregroundStyle(.secondary)
            }
        }
    }

    private func suggestion(_ edit: JournalProofEdit, _ result: JournalProofReview) -> some View {
        let names: [JournalProofEdit.Kind: String] = [
            .grammar: "语法", .spelling: "拼写", .format: "格式", .style: "表达 · 可以保留"
        ]
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(names[edit.kind] ?? "").bold()
                    .foregroundStyle(edit.kind == .style ? Color.secondary : Color.blue)
                    .padding(.horizontal, 10).padding(.vertical, 6)
                    .background(Color(.secondarySystemBackground), in: Capsule())
                Spacer()
                if result.count > 1 { navigation(-1) }
                Text("\(result.index + 1) / \(result.count)").monospacedDigit().foregroundStyle(.secondary)
                if result.count > 1 { navigation(1) }
            }
            let before = visibleSpaces(edit.original)
            let after = edit.replacement.isEmpty ? "删除" : visibleSpaces(edit.replacement)
            (Text(before).strikethrough().foregroundColor(.secondary) + Text("  →  ").foregroundColor(.secondary)
                + Text(after).bold().foregroundColor(corrected))
                .font(.system(.title3, design: .serif)).accessibilityIdentifier("proof.diff")
            Text(edit.reason).lineSpacing(3).accessibilityIdentifier("proof.reason")
            if edit.applying(to: draft) != nil {
                Text("仅修改这一处").font(.footnote).foregroundStyle(.secondary)
                sentencePreview(edit).font(.system(.body, design: .serif)).lineSpacing(4)
                    .accessibilityIdentifier("proof.change")
            } else {
                Text("无法安全替换这一处，请保留原文或手动调整。").foregroundStyle(.secondary)
            }
        }
    }

    private func visibleSpaces(_ value: String) -> String {
        guard value.hasPrefix(" ") || value.hasSuffix(" ") || value.contains("  ") else { return value }
        return value.replacingOccurrences(of: " ", with: "␣")
    }

    private func sentencePreview(_ edit: JournalProofEdit) -> Text {
        let raw = draft as NSString
        let range = JournalProofQuery.sentences(draft).first {
            $0.location <= edit.range.location && NSMaxRange($0) >= NSMaxRange(edit.range)
        } ?? raw.lineRange(for: edit.range)
        let before = raw.substring(with: NSRange(location: range.location, length: edit.range.location - range.location))
        let after = raw.substring(with: NSRange(location: NSMaxRange(edit.range), length: NSMaxRange(range) - NSMaxRange(edit.range)))
        return Text(before) + Text(edit.replacement).bold().foregroundColor(corrected) + Text(after)
    }

    private func navigation(_ step: Int) -> some View {
        Button { review?.move(step); highlight() } label: {
            Image(systemName: step < 0 ? "chevron.left" : "chevron.right").frame(width: 44, height: 44)
        }
        .accessibilityLabel(step < 0 ? "上一处" : "下一处")
        .accessibilityIdentifier(step < 0 ? "proof.prev" : "proof.next")
    }

    private var footer: some View {
        VStack(spacing: 8) {
            if work != nil {
                Button("取消检查", action: close).frame(minHeight: 44).accessibilityIdentifier("proof.cancel")
            } else if failed {
                primary("重新预览", id: "retry") { failed = false; scope = .sentence; highlight() }
            } else if let review {
                HStack {
                    if let current = review.current {
                        Button("忽略") { resolve(review, accept: false) }.frame(minWidth: 72, minHeight: 44)
                            .accessibilityIdentifier("proof.skip")
                        primary("采纳", id: "take") { resolve(review, accept: true) }
                            .disabled(current.applying(to: draft) == nil)
                    } else {
                        if let next = review.next(in: draft) {
                            Button("预览下一句") {
                                selection = next
                                self.review = nil
                                highlight()
                            }.fixedSize().frame(minHeight: 44).accessibilityIdentifier("proof.advance")
                        }
                        primary("返回日记", id: "back", action: close)
                    }
                }
            } else if case .success(let query) = preview {
                let warning = query.onlySentence ? "这篇日记只有一句，将发送全部正文。" :
                    scope == .body ? "将发送整篇正文。" : "只发当前句。"
                let notice = warning + "不含标题、图片、图注或附件。AI 服务商可能保留发送的文字。"
                Label(notice, systemImage: "lock")
                    .font(.footnote).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                    .accessibilityElement(children: .ignore).accessibilityLabel(notice)
                    .accessibilityIdentifier("proof.notice")
                HStack {
                    Button("取消", action: close).frame(minWidth: 72, minHeight: 44)
                    primary(scope == .body ? "发送正文并检查" : "发送本句并检查", id: "send") { send(query) }
                }
            }
        }
        .padding(.horizontal, 18).padding(.vertical, 8)
    }

    private func primary(_ label: String, id: String, action: @escaping () -> Void) -> some View {
        Button(action: action) { Text(label).bold().frame(maxWidth: .infinity, minHeight: 34) }
            .buttonStyle(.borderedProminent).accessibilityIdentifier("proof." + id)
    }

    private func close() {
        work?.cancel()
        dismiss()
    }

    private func highlight() {
        if let review { input.mark(review.ranges, active: review.current?.range) }
        else if scope == .sentence, case .success(let query) = preview { input.mark([], active: query.range) }
        else { input.mark([], active: nil) }
    }

    // This is the only call site that sends text. The button captures the same
    // snapshot shown on screen. No request is made by any lifecycle callback.
    private func send(_ query: JournalProofQuery) {
        guard valid, work == nil, !failed, review == nil, scope == query.scope else { return }
        work = Task {
            defer { work = nil }
            do {
                try Task.checkCancellation()
                guard valid else { return }
                let result = try await store.check(query, date: opening.date, draft: draft)
                guard valid, !Task.isCancelled else { return }
                review = result
                highlight()
            } catch {
                if valid && !Task.isCancelled { failed = true }
            }
        }
    }

    private func resolve(_ result: JournalProofReview, accept: Bool) {
        guard valid, let edit = result.current else { return }
        if accept {
            guard let text = input.changeForCheck(edit, draft: draft, undo: false) else { close(); return }
            draft = text
        }
        review?.resolve(accept: accept)
        highlight()
    }

    private func undo(_ result: JournalProofReview) {
        var previous = result
        previous.undo()
        guard valid, let edit = previous.current, let text = input.changeForCheck(edit, draft: draft, undo: true)
        else { close(); return }
        draft = text
        review = previous
        highlight()
    }
}
