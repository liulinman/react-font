import SwiftUI
import CryptoKit

enum Vocab {
    static let levels = ["不会", "一般", "熟练", "精通"]
    static let kinds = ["单词", "短语", "句子"]
    static let parts = ["动词", "名词", "形容词", "副词", "代词", "介词", "连词", "感叹词", "未分类"]
    static let directions = ["看中文写英文", "看英文写中文"]
    static func level(_ n: Int) -> String { levels.indices.contains(n) ? levels[n] : "未设置" }
    static func kind(_ n: Int) -> String { kinds.indices.contains(n) ? kinds[n] : "其他" }
    static func color(_ n: Int) -> Color {
        switch n { case 0: return .orange; case 2: return .teal; case 3: return .green; default: return .blue }
    }
    static func date(_ value: String) -> String {
        guard !value.isEmpty else { return "暂无记录" }
        let format = ISO8601DateFormatter()
        format.formatOptions.insert(.withFractionalSeconds)
        if let date = format.date(from: value) ?? ISO8601DateFormatter().date(from: value) {
            return date.formatted(date: .abbreviated, time: .shortened)
        }
        return String(value.prefix(16)).replacingOccurrences(of: "T", with: " ")
    }
    static func append(_ existing: [J], _ incoming: [J]) -> [J] {
        var ids = Set(existing.map(\.id))
        return existing + incoming.filter { !$0.id.isEmpty && ids.insert($0.id).inserted }
    }
}

struct VocabQuery: Equatable {
    var text = ""
    var phonetic = ""
    var kind = -1
    var level = -1
    var dates = false
    var start = Calendar.current.date(byAdding: .day, value: -30, to: Date()) ?? Date()
    var end = Date()

    var filtered: Bool { !phonetic.isEmpty || kind != -1 || level != -1 || dates }
    var term: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
    static let pageSize = 40

    // Use the largest aligned page size without losing rows or changing the offset.
    static func batch(startingAt first: Int, through last: Int) -> (page: Int, size: Int) {
        let offset = first - 1
        let maximum = min(500 / pageSize, last - offset)
        let pages = (1...maximum).last { offset.isMultiple(of: $0) } ?? 1
        return (1 + offset / pages, pages * pageSize)
    }

    func payload(page: Int, pageSize: Int = Self.pageSize) -> [String: Any] {
        var data: [String: Any] = ["page": page, "pageSize": pageSize]
        if !term.isEmpty {
            data[term.range(of: #"\p{Han}"#, options: .regularExpression) == nil ? "englishWord" : "englishChinese"] = term
        }
        if kind >= 0 { data["englishType"] = kind }
        if level >= 0 { data["englishLevel"] = level }
        if !phonetic.isEmpty { data["englishPhonetic"] = phonetic }
        if dates {
            let cal = Calendar.current
            let format = ISO8601DateFormatter()
            format.formatOptions.insert(.withFractionalSeconds)
            data["startTime"] = format.string(from: cal.startOfDay(for: start))
            let last = cal.date(byAdding: .day, value: 1, to: cal.startOfDay(for: end)) ?? end
            data["endTime"] = format.string(from: last.addingTimeInterval(-0.001))
        }
        return data
    }
}

struct VocabItem: Identifiable, Codable, Equatable {
    var id: Int
    var spelling: String
    var meaning: String
    var phonetic: String
    var kind: Int
    var level: Int
    var parts: Set<Int>
    var note: String
    var reference: String
    var image: String
    var edited: String
    var source: String

    init(_ entry: J) {
        id = entry["id"].int
        spelling = entry["englishWord"].string
        meaning = entry["englishChinese"].string
        phonetic = entry["englishPhonetic"].string
        kind = entry["englishType"].isNull ? (spelling.contains(" ") ? 1 : 0) : entry["englishType"].int
        level = entry["englishLevel"].int
        parts = Set(entry["englishPartSpeech"].array.map(\.int))
        note = entry["englishNote"].string
        reference = entry["englishReference"].string
        image = entry["englishImg"].string
        edited = entry["englishUpdateTime"].string
        source = entry["sourceUrl"].string
    }

    init(lookup: J) {
        self.init(J(["englishWord": lookup["word"].string]))
        meaning = lookup["meaning"].string
        phonetic = lookup["phonetic"].string
        parts = Set(lookup["partOfSpeech"].array.map(\.int))
        note = lookup["examples"].array.map { [$0["en"].string, $0["zh"].string].joined(separator: "\n") }.joined(separator: "\n\n")
    }

    var text: String { spelling.trimmingCharacters(in: .whitespacesAndNewlines) }
    var shortLabel: String {
        guard kind == 0 else { return Vocab.kind(kind) }
        let labels = ["v.", "n.", "adj.", "adv.", "pron.", "prep.", "conj.", "interj."]
        return parts.sorted().compactMap { labels.indices.contains($0 - 1) ? labels[$0 - 1] : nil }
            .joined(separator: " / ")
    }

    var labels: String {
        parts.sorted().compactMap { n in
            (1...Vocab.parts.count).contains(n) ? Vocab.parts[n - 1] : nil
        }.joined(separator: " · ")
    }
    var payload: [String: Any] {
        var data: [String: Any] = [
            "englishWord": text, "englishChinese": meaning,
            "englishPhonetic": phonetic, "englishType": kind, "englishLevel": level,
            "englishPartSpeech": parts.sorted(), "englishNote": note,
            "englishReference": reference, "englishImg": image
        ]
        if id > 0 { data["id"] = id }
        return data
    }
}

// Separate the owner, task and explicit word selection. Local drafts never enter iCloud backups.
struct WordDraft<Value: Codable> {
    let url: URL
    init(owner: Int, scope: String, ids: [Int] = []) {
        let suffix = ids.map(String.init).joined(separator: "-")
        let digest = SHA256.hash(data: Data("\(owner):\(scope):\(suffix)".utf8))
        url = URL.applicationSupportDirectory.appending(path: "WordDrafts")
            .appending(path: digest.map { String(format: "%02x", $0) }.joined() + ".json")
    }
    func load() -> Value? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(Value.self, from: data)
    }
    @discardableResult func save(_ value: Value) -> Bool {
        do {
            var dir = url.deletingLastPathComponent()
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            var flags = URLResourceValues()
            flags.isExcludedFromBackup = true
            try dir.setResourceValues(flags)
            try JSONEncoder().encode(value).write(to: url, options: [.atomic, .completeFileProtection])
            return true
        } catch { return false }
    }
    func remove() { try? FileManager.default.removeItem(at: url) }
}

struct VocabError: View {
    let message: String
    var retry: (() -> Void)?
    init(_ message: String, retry: (() -> Void)? = nil) {
        self.message = message
        self.retry = retry
    }
    var body: some View {
        if !message.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                Label(message, systemImage: "exclamationmark.circle")
                    .foregroundStyle(.red).font(.callout).fixedSize(horizontal: false, vertical: true)
                if let retry { Button("重新加载", action: retry).buttonStyle(.borderless) }
            }
        }
    }
}

struct WordHeadline: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    var word: J
    var level = true
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            let titleLayout = typeSize.isAccessibilitySize
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
                : AnyLayout(HStackLayout(spacing: 8))
            titleLayout {
                Text(word["englishWord"].string).font(.headline).fixedSize(horizontal: false, vertical: true)
                if level {
                    let n = word["englishLevel"].int
                    Text(Vocab.level(n)).font(.caption2.weight(.medium)).padding(.horizontal, 7)
                        .padding(.vertical, 3).foregroundStyle(Vocab.color(n))
                        .background(Vocab.color(n).opacity(0.12), in: Capsule()).fixedSize()
                }
            }
            if !word["englishPhonetic"].string.isEmpty {
                Text(word["englishPhonetic"].string).font(.caption).foregroundStyle(.secondary)
            }
            if !word["englishChinese"].string.isEmpty {
                Text(word["englishChinese"].string).font(.subheadline).foregroundStyle(.secondary).lineLimit(2)
            }
        }.frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 4)
    }
}

struct WordChoicePicker: View {
    let title: String
    let options: [String]
    @Binding var value: Int
    var all = true
    var body: some View {
        Picker(title, selection: $value) {
            if all { Text("全部").tag(-1) }
            ForEach(options.indices, id: \.self) { index in Text(options[index]).tag(index) }
        }
    }
}

struct WordPrimaryLabel: View {
    let title: String
    var busy = false
    init(_ title: String, _ busy: Bool = false) { self.title = title; self.busy = busy }
    var body: some View {
        HStack {
            if busy { ProgressView().controlSize(.small).tint(.white) }
            Text(title).font(.headline)
        }
        .frame(maxWidth: .infinity, minHeight: 35)
    }
}

struct VocabularyPalette {
    private let dark: Bool
    init(_ scheme: ColorScheme) { dark = scheme == .dark }
    var surface: Color { dark ? Color(rgb: 0x12151B) : .white }
    var background: Color { Color(rgb: dark ? 0x0E1118 : 0xF2F5FA) }
    var accent: Color { Color(rgb: dark ? 0x85BAFF : 0x1258D7) }
    var ink: Color { Color(rgb: dark ? 0xF4F7FF : 0x122036) }
    var secondary: Color { Color(rgb: dark ? 0xB5C0D0 : 0x52647A) }
    var control: Color { Color(rgb: dark ? 0x292F39 : 0xF1F4F8) }
}
