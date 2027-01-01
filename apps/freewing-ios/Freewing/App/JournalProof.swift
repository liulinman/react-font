import Foundation

private extension NSRange {
    // Foundation can return a String.Index inside a surrogate pair.
    func intact(in text: String) -> Range<String.Index>? {
        let n = text.utf16.count
        guard (0...n).contains(location), (0...n - location).contains(length),
              let start = String.Index(utf16Offset: location, in: text).samePosition(in: text),
              let end = String.Index(utf16Offset: NSMaxRange(self), in: text).samePosition(in: text)
        else { return nil }
        return start..<end
    }
}

// These ranges always refer to the original UTF-16 buffer. Only the displayed
// slice is included in the request, even when identical sentences are repeated.
struct JournalProofQuery {
    enum Scope: String { case sentence, body }
    let scope: Scope
    let range: NSRange
    let text: String
    let onlySentence: Bool
    var payload: [String: String] { ["scope": scope.rawValue, "text": text] }

    static func sentences(_ body: String) -> [NSRange] {
        let raw = body as NSString
        let all = NSRange(location: 0, length: raw.length)
        let stops = JournalTarget.stops.matches(in: body, range: all)
        let visible = CharacterSet.whitespacesAndNewlines.inverted
        var start = 0
        var result = [NSRange]()
        for end in stops.map({ NSMaxRange($0.range) }) + [raw.length] {
            let line = NSRange(location: start, length: end - start)
            start = end
            let first = raw.rangeOfCharacter(from: visible, options: [], range: line)
            guard first.location != NSNotFound else { continue }
            let last = raw.rangeOfCharacter(from: visible, options: .backwards, range: line)
            result.append(NSRange(location: first.location, length: NSMaxRange(last) - first.location))
        }
        return result
    }

    init(_ body: String, selection: NSRange, scope: Scope) throws {
        self.scope = scope
        let raw = body as NSString
        if scope == .body, raw.length > 20_000 {
            throw FWError("正文超过 20000 个字符，请改选当前句。")
        }
        let lines = Self.sentences(body)
        guard !lines.isEmpty else { throw FWError("写下正文后再来检查。") }
        onlySentence = lines.count == 1
        switch scope {
        case .sentence:
            let invalid = FWError("请返回日记，把光标放在要检查的一句话里。")
            guard selection.intact(in: body) != nil else { throw invalid }
            var hit = lines.first { NSLocationInRange(selection.location, $0) && NSMaxRange(selection) <= NSMaxRange($0) }
            if hit == nil && selection.length == 0 {
                let paragraph = raw.lineRange(for: selection)
                let nearby = lines.filter { NSLocationInRange($0.location, paragraph) }
                hit = nearby.first { NSMaxRange($0) >= selection.location } ?? nearby.last
            }
            guard let line = hit, line.intact(in: body) != nil else { throw invalid }
            guard line.length <= 400 else { throw FWError("这句话超过 400 个字符，请换一句或选择整篇正文。") }
            range = line
        case .body:
            range = NSRange(location: 0, length: raw.length)
        }
        text = raw.substring(with: range)
        let check = scope == .body ? text.replacingOccurrences(of: "\n", with: "") : text
        guard Self.plain(check) else { throw FWError("这段文字包含特殊格式，请先检查原文。") }
    }

    static func plain(_ text: String) -> Bool {
        text.range(of: #"[\p{Cc}\p{Zl}\p{Zp}\uFFFC]"#, options: .regularExpression) == nil
    }

    func next(in body: String, delta: Int = 0) -> NSRange? {
        guard scope == .sentence else { return nil }
        return Self.sentences(body).first { $0.location >= NSMaxRange(range) + delta }
    }
}

struct JournalProofEdit {
    enum Kind: String, Decodable { case grammar, spelling, format, style }
    let kind: Kind
    let range: NSRange
    let original: String
    let replacement: String
    let reason: String
    func applying(to body: String) -> String? {
        guard let match = range.intact(in: body), body[match].utf16.elementsEqual(original.utf16) else { return nil }
        let result = (body as NSString).replacingCharacters(in: range, with: replacement)
        guard result.utf16.count <= 20_000, !result.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              NSRange(location: range.location, length: replacement.utf16.count).intact(in: result) != nil
        else { return nil }
        return result
    }
}

struct JournalProofReview {
    private struct Response: Decodable {
        struct Issue: Decodable {
            let start, end: Int
            let kind: JournalProofEdit.Kind
            let original, replacement, reason: String
            var delta: Int { replacement.utf16.count - original.utf16.count }
        }
        let issues: [Issue]
        let partial: Bool
    }

    let query: JournalProofQuery
    let partial: Bool
    private let issues: [Response.Issue]
    private var taken: [Int] = []
    private var pending: [Int]
    private(set) var index = 0
    var count: Int { pending.count }
    var accepted: Int { taken.count }
    var skipped: Int { issues.count - count - accepted }
    var current: JournalProofEdit? { pending.isEmpty ? nil : edit(pending[index]) }
    var ranges: [NSRange] { pending.map { edit($0).range } }

    init(_ data: J, query: JournalProofQuery) throws {
        let invalid = FWError("无法核对检查结果")
        guard JSONSerialization.isValidJSONObject(data.raw),
              let response = try? JSONDecoder().decode(Response.self, from: JSONSerialization.data(withJSONObject: data.raw)),
              response.issues.count <= 24 else { throw invalid }
        var last = 0
        for issue in response.issues.sorted(by: { $0.start < $1.start }) {
            guard issue.start >= last, issue.end > issue.start, issue.end <= query.range.length,
                  issue.end - issue.start <= 180, issue.replacement.utf16.count <= 180, issue.reason.utf16.count <= 180,
                  let match = NSRange(location: issue.start, length: issue.end - issue.start).intact(in: query.text),
                  query.text[match].utf16.elementsEqual(issue.original.utf16),
                  !issue.original.utf16.elementsEqual(issue.replacement.utf16),
                  [issue.original, issue.replacement, issue.reason].allSatisfy(JournalProofQuery.plain),
                  issue.reason.range(of: #"\p{script=Han}"#, options: .regularExpression) != nil,
                  [issue.reason, issue.replacement].allSatisfy({
                      $0.range(of: #"[<>\u202A-\u202E\u2066-\u2069]|https?://"#,
                               options: [.regularExpression, .caseInsensitive]) == nil
                  })
            else { throw invalid }
            last = issue.end
        }
        self.query = query
        issues = response.issues
        partial = response.partial
        pending = Array(issues.indices)
    }

    // Recompute offsets from accepted edits only. Never search by substring.
    private func edit(_ i: Int) -> JournalProofEdit {
        let issue = issues[i]
        let offset = taken.reduce(0) { $0 + (issues[$1].end <= issue.start ? issues[$1].delta : 0) }
        let range = NSRange(location: query.range.location + issue.start + offset, length: issue.end - issue.start)
        return JournalProofEdit(kind: issue.kind, range: range, original: issue.original,
                                replacement: issue.replacement, reason: issue.reason)
    }

    mutating func move(_ amount: Int) {
        if count > 0 { index = (index + count + amount) % count }
    }

    mutating func resolve(accept: Bool) {
        guard !pending.isEmpty else { return }
        let id = pending.remove(at: index)
        if accept { taken.append(id) }
        if index >= count { index = 0 }
    }

    mutating func undo() {
        guard let id = taken.popLast() else { return }
        index = pending.firstIndex(where: { $0 > id }) ?? count
        pending.insert(id, at: index)
    }

    func next(in body: String) -> NSRange? {
        query.next(in: body, delta: taken.reduce(0) { $0 + issues[$1].delta })
    }
}
