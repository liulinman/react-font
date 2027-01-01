import SwiftUI
import UIKit

struct JournalProofOpening: Identifiable {
    let id = UUID()
    let date: String
    let selection: NSRange
}

// The diary remains plain text. The dashed marks are confined to the UIKit view.
@MainActor final class JournalInput: NSObject, ObservableObject, UITextViewDelegate, UIGestureRecognizerDelegate {
    @Published var target: JournalTarget?
    @Published var checking: JournalProofOpening?
    @Published var message: String?
    @Published private(set) var canUndo = false
    @Published private(set) var canRedo = false
    @Published private(set) var composing = false
    private weak var view: UITextView?
    private weak var store: JournalStore?
    private var originalSelection = NSRange()
    private var originalText = ""
    private var queryAtPresentation: JournalTarget?
    private var replacement: String?
    private var restoreFocus = false
    private var applyingCheck = false

    func attach(_ view: UITextView, store: JournalStore) {
        self.view = view
        self.store = store
        view.delegate = self
        let tap = UITapGestureRecognizer(target: self, action: #selector(tapped(_:)))
        tap.delegate = self
        // A tap on a marked word opens the preview before UITextView begins
        // a caret move. All other taps and long-press selections stay native.
        for case let other as UITapGestureRecognizer in view.gestureRecognizers ?? []
            where other.numberOfTapsRequired == 1 {
            other.require(toFail: tap)
        }
        view.addGestureRecognizer(tap)
        decorate(view)
    }

    private func decorate(_ view: UITextView) {
        guard view.markedTextRange == nil else { return }
        let storage = view.textStorage
        let all = NSRange(location: 0, length: storage.length)
        let blue = UIColor.systemBlue
        let style = NSUnderlineStyle.single.union(.patternDash).rawValue
        storage.beginEditing()
        storage.removeAttribute(.underlineStyle, range: all)
        storage.removeAttribute(.underlineColor, range: all)
        storage.removeAttribute(.backgroundColor, range: all)
        storage.addAttribute(.foregroundColor, value: UIColor.label, range: all)
        for mark in JournalTarget.han.matches(in: storage.string, range: all) {
            storage.addAttributes([.underlineStyle: style, .underlineColor: blue, .foregroundColor: blue], range: mark.range)
        }
        storage.endEditing()
    }

    private func markedRange(at point: CGPoint) -> NSRange? {
        guard let view, view.markedTextRange == nil else { return nil }
        let inset = view.textContainerInset
        let location = CGPoint(x: point.x - inset.left, y: point.y - inset.top)
        let manager = view.layoutManager
        let offset = manager.characterIndex(for: location, in: view.textContainer,
                                            fractionOfDistanceBetweenInsertionPoints: nil)
        let all = NSRange(location: 0, length: view.textStorage.length)
        guard let match = JournalTarget.han.matches(in: view.text, range: all)
            .first(where: { NSLocationInRange(offset, $0.range) }) else { return nil }
        let glyphs = manager.glyphRange(forCharacterRange: match.range, actualCharacterRange: nil)
        guard manager.boundingRect(forGlyphRange: glyphs, in: view.textContainer)
            .insetBy(dx: -2, dy: -3).contains(location) else { return nil }
        return match.range
    }

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
        markedRange(at: touch.location(in: view)) != nil
    }

    @objc private func tapped(_ tap: UITapGestureRecognizer) {
        guard let range = markedRange(at: tap.location(in: view)) else { return }
        preview(range)
    }

    func preview(_ tappedRange: NSRange? = nil) {
        guard let view, let store, view.markedTextRange == nil, target == nil, checking == nil,
              store.entry?.readOnly == false, store.text == view.text else { return }
        var selection = tappedRange ?? view.selectedRange
        if tappedRange == nil, !view.isFirstResponder, selection.length == 0,
           let first = JournalTarget.han.firstMatch(in: view.text, range: NSRange(location: 0, length: view.textStorage.length)) {
            selection = first.range
        }
        guard let query = JournalTarget(view.text, at: selection) else {
            message = "请在同一句内选词，最多 60 个字符，原句不超过 400 个字符。"
            return
        }
        message = nil
        restoreFocus = view.isFirstResponder
        view.resignFirstResponder()
        originalSelection = view.selectedRange
        originalText = view.text
        queryAtPresentation = query
        target = query
    }

    func choose(_ word: String, for query: JournalTarget) {
        guard query.id == target?.id, valid else { invalidate(); return }
        replacement = word
    }

    func openCheck() {
        guard let view, let store, let date = store.entry?.date, view.markedTextRange == nil,
              checking == nil, target == nil, store.canCheck(date: date, draft: view.text) else { return }
        let selection = view.selectedRange
        restoreFocus = view.isFirstResponder
        view.resignFirstResponder()
        checking = JournalProofOpening(date: date, selection: selection)
    }

    func closedCheck() {
        clearCheckMarks()
        view?.contentInset.bottom = 0
        if restoreFocus { view?.becomeFirstResponder() }
        restoreFocus = false
    }

    private func clearCheckMarks() {
        guard let view else { return }
        decorate(view)
    }

    func mark(_ ranges: [NSRange], active: NSRange?) {
        guard let view, checking != nil else { return }
        clearCheckMarks()
        for range in ranges where Range(range, in: view.text) != nil {
            view.textStorage.addAttributes([
                .underlineStyle: NSUnderlineStyle.single.union(.patternDash).rawValue,
                .underlineColor: UIColor.systemOrange
            ], range: range)
        }
        if let active, Range(active, in: view.text) != nil {
            // Even a short document must scroll above the bottom sheet.
            view.contentInset.bottom = view.bounds.height
            view.textStorage.addAttribute(.backgroundColor, value: UIColor.systemYellow.withAlphaComponent(0.32), range: active)
            let glyphs = view.layoutManager.glyphRange(forCharacterRange: active, actualCharacterRange: nil)
            let rect = view.layoutManager.boundingRect(forGlyphRange: glyphs, in: view.textContainer)
            view.setContentOffset(CGPoint(x: 0, y: max(0, rect.minY)), animated: false)
        }
    }

    func changeForCheck(_ edit: JournalProofEdit, draft: String, undo: Bool) -> String? {
        guard let view, let checking, store?.canCheck(date: checking.date, draft: draft) == true,
              view.text.utf16.elementsEqual(draft.utf16), view.markedTextRange == nil else { return nil }
        let action = undo ? JournalProofEdit(kind: edit.kind,
            range: NSRange(location: edit.range.location, length: edit.replacement.utf16.count),
            original: edit.replacement, replacement: edit.original, reason: edit.reason) : edit
        guard let changed = action.applying(to: draft) else { return nil }
        applyingCheck = true
        defer { applyingCheck = false }
        clearCheckMarks()
        if undo { history() } else { replace(action.range, with: action.replacement) }
        guard view.text.utf16.elementsEqual(changed.utf16) else { return nil }
        return changed
    }

    private var valid: Bool {
        guard let view else { return false }
        return view.markedTextRange == nil && view.selectedRange == originalSelection
            && view.text.utf16.elementsEqual(originalText.utf16) && store?.text == originalText
    }

    func dismissed() {
        defer { invalidate() }
        guard let view, valid else { return }
        if restoreFocus || replacement != nil { view.becomeFirstResponder() }
        if let query = queryAtPresentation, let replacement {
            replace(query.range, with: replacement)
            message = "已替换，可在工具栏撤销"
        } else { view.selectedRange = originalSelection }
    }

    func leaveEntry() {
        invalidate()
        view?.delegate = nil
        view = nil
        message = nil
        canUndo = false
        canRedo = false
        composing = false
    }

    func invalidate() {
        if checking != nil { checking = nil; clearCheckMarks() }
        target = nil
        queryAtPresentation = nil
        replacement = nil
        originalText = ""
        restoreFocus = false
    }

    private func replace(_ range: NSRange, with word: String) {
        guard let view, Range(range, in: view.text) != nil else { return }
        let previous = (view.text as NSString).substring(with: range)
        let newRange = NSRange(location: range.location, length: word.utf16.count)
        view.undoManager?.registerUndo(withTarget: self) { input in input.replace(newRange, with: previous) }
        view.textStorage.replaceCharacters(in: range, with: word)
        view.selectedRange = NSRange(location: NSMaxRange(newRange), length: 0)
        view.scrollRangeToVisible(view.selectedRange)
        textViewDidChange(view)
    }

    func history(redo: Bool = false) {
        guard let view, view.markedTextRange == nil else { return }
        if redo { view.undoManager?.redo() } else { view.undoManager?.undo() }
        refreshHistory(view)
    }

    func finishTyping() {
        view?.resignFirstResponder()
        if let view, view.markedTextRange == nil, view.text != store?.text { textViewDidChange(view) }
    }

    private func refreshHistory(_ view: UITextView) {
        canUndo = view.undoManager?.canUndo == true
        canRedo = view.undoManager?.canRedo == true
    }

    func textViewDidChange(_ textView: UITextView) {
        composing = textView.markedTextRange != nil
        guard !composing else { return }
        if target != nil || (checking != nil && !applyingCheck) { invalidate() }
        message = nil
        decorate(textView)
        store?.edit(textView.text)
        refreshHistory(textView)
    }

    func textViewDidChangeSelection(_ textView: UITextView) {
        if target != nil && textView.selectedRange != originalSelection { invalidate() }
        if composing && textView.markedTextRange == nil {
            DispatchQueue.main.async { [weak self, weak textView] in
                if let self, let textView, self.composing { self.textViewDidChange(textView) }
            }
        }
    }
}

struct JournalEditor: UIViewRepresentable {
    let input: JournalInput
    let store: JournalStore

    func makeUIView(context: Context) -> UITextView {
        let view = UITextView(usingTextLayoutManager: false)
        view.accessibilityLabel = "英文日记正文"
        view.accessibilityIdentifier = "journal.body"
        view.backgroundColor = .clear
        view.font = UIFontMetrics(forTextStyle: .body).scaledFont(for: UIFont(name: "Georgia", size: 19)
            ?? .systemFont(ofSize: 19))
        view.adjustsFontForContentSizeCategory = true
        view.textContainerInset = UIEdgeInsets(top: 12, left: 16, bottom: 28, right: 16)
        view.keyboardDismissMode = .interactive
        view.autocorrectionType = .no
        view.spellCheckingType = .no
        if #available(iOS 18.0, *) { view.writingToolsBehavior = .none }
        view.text = store.text
        input.attach(view, store: store)
        return view
    }

    // UITextView owns editing, the marked range and undo history for this date.
    func updateUIView(_ view: UITextView, context: Context) {}
}
