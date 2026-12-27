import SwiftUI
import UIKit

/// The service validates ranges with JavaScript slice, so offsets are UTF-16.
struct ReadingSelection: Identifiable {
    let id = UUID()
    let paragraph: String
    let range: NSRange
    let quote: String

    var targetContext: String? {
        guard let selection = Range(range, in: paragraph), quote.utf16.count <= 200,
            quote.range(of: "^[A-Za-z]+(?:[’'-][A-Za-z]+)*[’']?$", options: .regularExpression) != nil
        else { return nil }
        let target = "<target>" + quote + "</target>"
        let available = 1000 - target.utf16.count
        let before = paragraph[..<selection.lowerBound].utf16
        let after = paragraph[selection.upperBound...].utf16
        let left = min(before.count, max(available / 2, available - after.count))
        return String(decoding: before.suffix(left), as: UTF16.self) + target
            + String(decoding: after.prefix(available - left), as: UTF16.self)
    }

    init?(_ paragraph: String, _ range: NSRange) {
        let source = paragraph as NSString
        guard range.location >= 0, range.location < source.length, range.length > 0,
            range.length <= source.length - range.location,
            !(0xDC00...0xDFFF).contains(source.character(at: range.location)),
            !(0xD800...0xDBFF).contains(source.character(at: NSMaxRange(range) - 1)),
            let indices = Range(range, in: paragraph),
            NSRange(indices, in: paragraph) == range
        else { return nil }
        self.paragraph = paragraph
        self.range = range
        self.quote = String(paragraph[indices])
    }
}

struct ReadingText: UIViewRepresentable {
    let paragraph: String
    let size: CGFloat
    var annotations: [J] = []
    var collect: ((ReadingSelection) -> Void)? = nil
    let action: String
    let select: (ReadingSelection) -> Void

    final class Coordinator: NSObject, UITextViewDelegate {
        var configuration: ReadingText
        init(_ configuration: ReadingText) { self.configuration = configuration }
        func textView(
            _ textView: UITextView, editMenuForTextIn range: NSRange,
            suggestedActions: [UIMenuElement]
        ) -> UIMenu? {
            let options = configuration
            guard let selection = ReadingSelection(options.paragraph, range),
                !selection.quote.readingTrimmed.isEmpty
            else { return nil }
            let capture = UIAction(title: options.action, image: UIImage(systemName: "highlighter")) { [weak textView] _ in
                textView?.resignFirstResponder()
                options.select(selection)
            }
            var custom: [UIMenuElement] = [capture]
            if let collect = options.collect {
                custom.append(
                    UIAction(title: "查询与收词", image: UIImage(systemName: "character.book.closed")) { [weak textView] _ in
                        textView?.resignFirstResponder()
                        collect(selection)
                    })
            }
            return UIMenu(children: custom + suggestedActions)
        }
    }
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func makeUIView(context: Context) -> UITextView {
        let view = UITextView()
        view.isEditable = false
        view.isSelectable = true
        view.isScrollEnabled = false
        view.textContainerInset = .zero
        view.textContainer.lineFragmentPadding = 0
        view.backgroundColor = .clear
        view.delegate = context.coordinator
        view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        return view
    }
    func updateUIView(_ view: UITextView, context: Context) {
        let previous = context.coordinator.configuration
        context.coordinator.configuration = self
        guard view.text != paragraph || previous.size != size || previous.annotations != annotations else { return }
        let style = NSMutableParagraphStyle()
        style.lineSpacing = size * 0.33
        let font = UIFont.systemFont(ofSize: size)
        let serif = UIFont(descriptor: font.fontDescriptor.withDesign(.serif) ?? font.fontDescriptor, size: size)
        let attributed = NSMutableAttributedString(
            string: paragraph,
            attributes: [.font: serif, .foregroundColor: UIColor.label, .paragraphStyle: style])
        for mark in annotations where mark["anchorStatus"].string == "active" {
            let start = mark["start"].int
            let end = mark["end"].int
            guard start >= 0, end > start, end <= attributed.length else { continue }
            let range = NSRange(location: start, length: end - start)
            guard ReadingSelection(paragraph, range)?.quote == mark["quote"].string else { continue }
            let color: UIColor =
                mark["color"].string == "blue" ? .systemBlue : mark["color"].string == "pink" ? .systemPink : .systemYellow
            attributed.addAttribute(.backgroundColor, value: color.withAlphaComponent(0.3), range: range)
        }
        view.attributedText = attributed
    }
    func sizeThatFits(_ proposal: ProposedViewSize, uiView: UITextView, context: Context) -> CGSize? {
        guard let width = proposal.width, width > 0 else { return nil }
        return uiView.sizeThatFits(CGSize(width: width, height: .greatestFiniteMagnitude))
    }
}

struct ReadingWordSheet: View {
    let selection: ReadingSelection
    @EnvironmentObject private var api: API
    @Environment(\.dismiss) private var dismiss
    @State private var word = ""
    @State private var meaning = ""
    @State private var note = ""
    @State private var message = ""
    @State private var busy = false
    @State private var draft: J?
    @State private var known: J?

    var body: some View {
        NavigationStack {
            Form {
                Section("生词或短语") {
                    HStack {
                        TextField("英文", text: $word).textInputAutocapitalization(.never).autocorrectionDisabled()
                        if !word.readingTrimmed.isEmpty { PronounceButton(text: word.readingTrimmed) }
                    }
                    if draft == nil && known == nil {
                        TextField("中文释义", text: $meaning, axis: .vertical)
                        TextField("笔记", text: $note, axis: .vertical)
                    }
                }
                if let known {
                    Section("已在词库") {
                        Text(known["englishWord"].string).font(.headline)
                        Text(known["englishPhonetic"].string)
                        Text(known["englishChinese"].string)
                        Text(known["englishNote"].string)
                    }.textSelection(.enabled)
                } else if let draft {
                    Section {
                        Text(draft["lemma"].string + "  " + draft["phonetic"].string).font(.headline)
                        Text(draft["dictionaryMeaning"].string)
                        Text(draft["meaning"].string).fontWeight(.semibold)
                        Text(draft["explanation"].string)
                        Button("改为手动填写") { self.draft = nil }
                    } header: {
                        Text("本句含义")
                    } footer: {
                        Text("AI 释义仅供参考。保存会收录原型词及其语境笔记。")
                    }
                }
                if busy {
                    ProgressView()
                } else if known == nil, word == selection.quote, let excerpt = selection.targetContext {
                    Section {
                        Button(draft == nil ? "查询本句含义" : "重新查询") { Task { await explain(excerpt) } }
                    } footer: {
                        Text("将选词和上下文发送至 AI 服务，消耗 AI 额度。")
                    }
                }
                ReadingNotice(message)
                Section("原文") { Text(selection.paragraph).textSelection(.enabled) }
            }
            .studyPage().scrollDismissesKeyboard(.interactively)
            .disabled(busy).interactiveDismissDisabled(busy)
            .navigationTitle("收进词库").navigationBarTitleDisplayMode(.inline)
            .onAppear { word = selection.quote.readingTrimmed }
            .onChange(of: word) {
                draft = nil
                known = nil
                message = ""
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() }.disabled(busy) }
                ToolbarItem(placement: .confirmationAction) {
                    if known == nil {
                        Button("保存") { Task { await save() } }.disabled(word.readingTrimmed.isEmpty || busy)
                    } else {
                        Button("完成") { dismiss() }
                    }
                }
            }
        }
    }
    private func explain(_ excerpt: String) async {
        guard !busy else { return }
        message = ""
        busy = true
        defer { busy = false }
        do {
            let result = try await api.post("/english/explainReadingWord", ["englishWord": word, "context": excerpt])
            if !result["word"].isNull {
                known = result["word"]
            } else if !result["draft"]["previewToken"].string.isEmpty {
                draft = result["draft"]
            } else {
                throw FWError("暂时无法确定本句含义。")
            }
        } catch { message = error.localizedDescription }
    }
    private func save() async {
        guard !busy else { return }
        let value = word.readingTrimmed
        busy = true
        defer { busy = false }
        do {
            if let draft {
                _ = try await api.post("/english/collectReadingWord", ["previewToken": draft["previewToken"].string])
                dismiss()
                return
            }
            if try await api.post("/english/existEnglishWord", ["englishWord": value]).bool {
                message = "词库里已有这个词。"
                return
            }
            _ = try await api.post(
                "/english/AddEnglishWord",
                [
                    "englishWord": value, "englishType": value.contains(" ") ? 1 : 0,
                    "englishPartSpeech": [Int](), "englishLevel": 0, "englishChinese": meaning, "englishNote": note,
                    "englishReference": selection.paragraph,
                ])
            dismiss()
        } catch { message = error.localizedDescription }
    }
}
