import Foundation
import Combine

struct JournalEntry {
    let date: String
    let version: Int
    let title: String
    let body: String
    let readOnly: Bool

    init(_ data: J, date: String) throws {
        guard data["date"].string == date, let title = data["title"].raw as? String,
              let body = data["body"].raw as? String, let version = data["version"].raw as? Int,
              let exists = data["exists"].raw as? Bool, version >= (exists ? 1 : 0),
              exists || (title.isEmpty && body.isEmpty && data["format"].isNull && data["assets"].array.isEmpty)
        else { throw FWError("日记内容不完整") }
        self.date = date
        self.version = version
        self.title = title
        self.body = body
        readOnly = !(data["assets"].isNull || (data["assets"].raw as? [Any])?.isEmpty == true)
            || (!data["format"].isNull && data["format"] != J(Self.document(body)))
    }

    // Only round-trip a canonical plain ProseMirror document. Hard breaks, marks,
    // lists, images and future nodes must never be flattened by a mobile save.
    static func document(_ body: String) -> [String: Any] {
        let paragraphs: [[String: Any]] = body.components(separatedBy: "\n").map { line in
            if line.isEmpty { return ["type": "paragraph"] }
            return ["type": "paragraph", "content": [["type": "text", "text": line]]]
        }
        return ["type": "doc", "content": paragraphs]
    }

    func payload(_ draft: String) throws -> [String: Any] {
        guard !readOnly, draft.utf16.count <= 20_000,
              !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw FWError("请输入正文，最多 20000 字符")
        }
        return ["title": title, "body": draft, "version": version, "format": Self.document(draft)]
    }

    func receipt(_ data: J, sent: String) throws -> JournalEntry {
        let next = try JournalEntry(data, date: date)
        guard !next.readOnly, next.version == version + 1, next.title.utf16.elementsEqual(title.utf16),
              next.body.utf16.elementsEqual(sent.utf16), data["format"] == J(Self.document(sent))
        else { throw FWError("尚未确认保存") }
        return next
    }
}

struct JournalTarget: Identifiable {
    let id = UUID()
    let range: NSRange
    let sentence: String
    let selection: NSRange
    let whole: Bool
    var prefix: String { (sentence as NSString).substring(to: selection.location) }
    var word: String { (sentence as NSString).substring(with: selection) }
    var suffix: String { (sentence as NSString).substring(from: NSMaxRange(selection)) }
    var payload: [String: Any] {
        ["sentence": sentence, "start": selection.location, "end": NSMaxRange(selection)]
    }

    static let han = try! NSRegularExpression(pattern: #"\p{script=Han}+"#)
    private static let tokens = try! NSRegularExpression(pattern: #"\p{script=Han}+|[A-Za-z]+(?:['’-][A-Za-z]+)*"#)
    static let stops = try! NSRegularExpression(pattern: #"(?<![0-9])\.|\.(?![0-9])|[!?。！？…．｡﹒﹖﹗\r\n\u2028\u2029]"#)

    init?(_ text: String, at selected: NSRange) {
        let raw = text as NSString
        let all = NSRange(location: 0, length: raw.length)
        func boundary(_ position: Int) -> Bool {
            position == raw.length || !(0xDC00...0xDFFF).contains(raw.character(at: position))
        }
        guard (0...raw.length).contains(selected.location),
              (0...raw.length - selected.location).contains(selected.length),
              boundary(selected.location), boundary(NSMaxRange(selected)),
              Range(selected, in: text) != nil else { return nil }
        var target = selected
        if selected.length == 0 {
            let words = Self.tokens.matches(in: text, range: all).map(\.range)
            guard let hit = words.first(where: { NSLocationInRange(selected.location, $0) })
                    ?? words.first(where: { NSMaxRange($0) == selected.location }) else { return nil }
            target = hit
        }
        let visible = CharacterSet.whitespacesAndNewlines.inverted
        func trimmed(_ range: NSRange) -> NSRange? {
            let first = raw.rangeOfCharacter(from: visible, options: [], range: range)
            guard first.location != NSNotFound else { return nil }
            let last = raw.rangeOfCharacter(from: visible, options: .backwards, range: range)
            return NSRange(location: first.location, length: NSMaxRange(last) - first.location)
        }
        guard let hit = trimmed(target), hit.length <= 60 else { return nil }
        var start = 0, end = raw.length
        for mark in Self.stops.matches(in: text, range: all) {
            if NSMaxRange(mark.range) <= hit.location { start = NSMaxRange(mark.range) }
            else if mark.range.location < NSMaxRange(hit) { return nil }
            else { end = NSMaxRange(mark.range); break }
        }
        guard let line = trimmed(NSRange(location: start, length: end - start)),
              line.length <= 400, Range(line, in: text) != nil, Range(hit, in: text) != nil else { return nil }
        let focus = raw.substring(with: hit)
        let context = raw.substring(with: line)
        guard focus.range(of: #"\p{L}"#, options: .regularExpression) != nil,
              focus.rangeOfCharacter(from: CharacterSet(charactersIn: ".!?。！？…．｡﹒﹖﹗")) == nil,
              context.range(of: #"[\p{Cc}\p{Zl}\p{Zp}\uFFFC]"#, options: .regularExpression) == nil else { return nil }
        range = hit
        sentence = context
        selection = NSRange(location: hit.location - line.location, length: hit.length)
        whole = line == trimmed(all)
    }
}

struct JournalSuggestion {
    let word: String
    let meaning: String
    let reason: String

    init?(_ item: J) {
        guard let word = item["word"].raw as? String, let meaning = item["meaning"].raw as? String,
              let reason = item["reason"].raw as? String, !word.isEmpty, !meaning.isEmpty, !reason.isEmpty,
              word.utf16.count <= 60, meaning.utf16.count <= 80, reason.utf16.count <= 180,
              word.range(of: #"^[A-Za-z]+(?:[ ’'-][A-Za-z]+)*$"#, options: .regularExpression) != nil,
              word.rangeOfCharacter(from: .newlines) == nil else { return nil }
        self.word = word
        self.meaning = meaning
        self.reason = reason
    }
}

@MainActor final class JournalStore: ObservableObject {
    @Published private(set) var entry: JournalEntry?
    @Published private(set) var text = ""
    @Published private(set) var loading = false
    @Published private(set) var saving = false
    @Published private(set) var problem: String?
    @Published private(set) var conflict: JournalEntry?
    @Published private(set) var versionConflict = false
    private var debounce: Task<Void, Never>?
    private var pending: Task<Bool, Never>?
    private let api: API
    private let owner: String

    init(api: API) {
        self.api = api
        owner = api.user.id
    }

    var dirty: Bool {
        guard let entry else { return false }
        return !text.utf16.elementsEqual(entry.body.utf16)
    }

    static func key(_ date: Date) -> String {
        let pieces = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", pieces.year!, pieces.month!, pieces.day!)
    }

    private func read(_ date: String) async throws -> JournalEntry {
        let data = try await api.journal("GET", path: "/writing/journal/" + date, owner: owner)
        return try JournalEntry(data, date: date)
    }

    func load(_ day: Date) async {
        guard !loading, !saving else { return }
        debounce?.cancel()
        loading = true
        problem = nil
        conflict = nil
        versionConflict = false
        entry = nil
        text = ""
        defer { loading = false }
        do {
            let current = try await read(Self.key(day))
            text = current.body
            entry = current
        } catch { problem = "日记暂时无法打开" }
    }

    func edit(_ draft: String) {
        guard entry?.readOnly == false else { return }
        text = draft
        debounce?.cancel()
        guard conflict == nil else { return }
        problem = nil
        // Undo can restore the previous text while an older write is still in
        // flight. Check again after it completes, even if the text matches now.
        guard dirty || saving else { return }
        debounce = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(1.5)) } catch { return }
            _ = await self?.save()
        }
    }

    // One write at a time. A save started before a newer edit can only confirm
    // its own snapshot. Navigation waits for the latest revision too.
    func save() async -> Bool {
        while let pending { if !(await pending.value) { return false } }
        guard dirty else { return true }
        guard let current = entry, conflict == nil else { return false }
        let sent = text
        guard let payload = try? current.payload(sent) else {
            problem = "请保留正文，最多 20000 字符"
            return false
        }
        saving = true
        problem = nil
        let task = Task { () -> Bool in
            defer { pending = nil; saving = false }
            do {
                let data = try await api.journal("PUT", path: "/writing/journal/" + current.date,
                                                 owner: owner, body: payload)
                entry = try current.receipt(data, sent: sent)
                return true
            } catch {
                if let error = error as? FWError, error.status == 409 || error.code == 409 {
                    versionConflict = true
                    conflict = try? await read(current.date)
                    problem = "其他设备已更新，当前文字尚未同步"
                } else { problem = "尚未确认保存，请重试" }
                return false
            }
        }
        pending = task
        return await task.value
    }

    func suggest(_ target: JournalTarget) async throws -> [JournalSuggestion] {
        let data = try await api.journal("POST", path: "/writing/journal/suggestions",
                                         owner: owner, body: target.payload)
        return data["suggestions"].array.prefix(3).compactMap(JournalSuggestion.init)
    }

    func canCheck(date: String, draft: String) -> Bool {
        !versionConflict && api.signedIn && api.user.id == owner && entry?.date == date
            && entry?.readOnly == false && text.utf16.elementsEqual(draft.utf16)
    }

    func check(_ query: JournalProofQuery, date: String, draft: String) async throws -> JournalProofReview {
        guard canCheck(date: date, draft: draft), let match = Range(query.range, in: text),
              text[match].utf16.elementsEqual(query.text.utf16) else { throw CancellationError() }
        let result = try await api.journal("POST", path: "/writing/journal/proofread",
                                           owner: owner, body: query.payload)
        guard canCheck(date: date, draft: draft) else { throw CancellationError() }
        return try JournalProofReview(result, query: query)
    }

    func stop() {
        debounce?.cancel()
        pending?.cancel()
    }
}
