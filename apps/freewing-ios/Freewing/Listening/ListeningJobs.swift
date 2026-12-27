import SwiftUI

enum ListeningRoutes {
    static let materials = "/ielts-listening/materials"
    static let attempts = "/ielts-listening/attempts"
    static func uid() -> String { UUID().uuidString.lowercased() }
    static let types = [
        ("mixed", "混合题型"), ("completion", "表单、笔记、表格、流程填空"),
        ("map", "地图与平面图"), ("sentence", "句子填空"), ("short", "简答"),
        ("single", "单选"), ("multiple", "多选"), ("matching", "配对")
    ]
    static let parts = ["整卷模拟", "生活对话", "场所介绍", "学习讨论", "学术独白"]
    static func modeName(_ value: String) -> String { value == "simulation" ? "考试模拟" : "专项训练" }

    static func isPreparing(_ m: J) -> Bool {
        m["status"].string == "preparing" && !m["canResume"].bool
    }

    static func canPrepare(_ m: J) -> Bool {
        ["draft","failed","preparing"].contains(m["status"].string) &&
        (m["owner"].isNull || m["owner"].bool) &&
        (m["canPrepare"].isNull || m["canPrepare"].bool) &&
        !m["generationExhausted"].bool && !isPreparing(m)
    }

    static func title(_ m: J) -> String {
        let title = m["title"].string.trimmingCharacters(in: .whitespacesAndNewlines)
        if !title.isEmpty { return title }
        return m["topic"].string.isEmpty ? "雅思听力练习" : m["topic"].string
    }

    static func status(_ m: J) -> String {
        if m["status"].string == "ready" { return m["completed"].bool ? "已练习" : "可作答" }
        if m["generationExhausted"].bool { return "已达生成次数上限" }
        if m["status"].string == "failed" { return m["error"].string.isEmpty ? "准备失败" : m["error"].string }
        let parts = m["requestedParts"].array, reviewed = m["reviewedParts"].int, complete = m["completedParts"].int
        if m["audioProgress"]["total"].int > 0 {
            let progress = m["audioProgress"]
            return "Part \(m["requestedParts"][complete].int) 配音 \(progress["completed"].int) / \(progress["total"].int) 段"
        }
        if reviewed < parts.count {
            return parts.count > 1 ? "出题与审核 · 已通过 \(reviewed) / \(parts.count) 部分" : "出题与审核"
        }
        return parts.count > 1 ? "录音合成 · 已完成 \(complete) / \(parts.count) 部分" : "录音合成"
    }

    static func summary(_ m: J) -> String {
        let sections = m["sections"].array
        let count = sections.flatMap { $0["groups"].array }.reduce(0) { $0 + $1["questions"].array.count }
        let seconds = Int(sections.reduce(0.0) { $0 + $1["audioSeconds"].double }.rounded())
        let partIDs = m["requestedParts"].array.map(\.int)
        var pieces: [String] = []
        if partIDs.count > 1 { pieces.append("整卷") }
        else if let n = partIDs.first ?? sections.first?["part"].int { pieces.append("Part \(n)") }
        if count > 0 { pieces.append("\(count) 题") }
        if seconds > 0 { pieces.append(String(format: "%d:%02d", seconds / 60, seconds % 60)) }
        if !m["source"].string.isEmpty { pieces.append(m["source"].string) }
        return pieces.joined(separator: " · ")
    }
}

/// Preparation survives navigation. Only a deliberate create/resume action starts billable work.
@MainActor
final class ListeningJobs: ObservableObject {
    @Published private(set) var materials: [J] = []
    @Published private(set) var activeIDs: Set<String> = []
    @Published private(set) var stopping: Set<String> = []
    @Published private(set) var failures: [String: String] = [:]
    @Published private(set) var waiting: [String: Date] = [:]
    @Published private var tracked: [String: String] = [:]
    private var work: [String: Task<Void, Never>] = [:]
    private var poll: Task<Void, Never>?
    private var owner: Int?
    private var token = UUID()
    private var version = 0

    var activeCount: Int {
        activeIDs.count + materials.filter { !activeIDs.contains($0.id) && ListeningRoutes.isPreparing($0) }.count
    }
    var tasks: [J] {
        let items = materials.filter {
            tracked[$0.id] != nil || activeIDs.contains($0.id) ||
            ($0["owner"].bool && $0["status"].string != "ready")
        }
        return items.filter { isRunning($0) } + items.filter { !isRunning($0) }
    }
    func isRunning(_ m: J) -> Bool { activeIDs.contains(m.id) || ListeningRoutes.isPreparing(m) }
    func mode(_ id: String) -> String { tracked[id] ?? "training" }

    func reset() {
        token = UUID()
        for task in work.values { task.cancel() }
        work.removeAll()
        poll?.cancel()
        poll = nil
        owner = nil
        activeIDs = []
        tracked = [:]
        failures = [:]
        stopping = []
        waiting = [:]
        materials = []
    }

    private func bind(_ api: API) {
        let id = api.user["id"].int
        guard owner != id else { return }
        reset()
        owner = id
        tracked = UserDefaults.standard.dictionary(forKey: "listening.jobs.\(id)") as? [String:String] ?? [:]
    }

    private func persist() {
        if let owner { UserDefaults.standard.set(tracked, forKey: "listening.jobs.\(owner)") }
    }

    func refresh(_ api: API) async throws {
        bind(api)
        let life = token, stamp = version
        let result = try await api.get(ListeningRoutes.materials)
        guard life == token, version == stamp, !Task.isCancelled else { return }
        version += 1
        let live = materials.filter { activeIDs.contains($0.id) }
        materials = live + result.array.filter { !activeIDs.contains($0.id) }
        let ids = Set(materials.map(\.id))
        tracked = tracked.filter { ids.contains($0.key) }
        for entry in materials {
            if entry["status"].string == "ready" { failures[entry.id] = nil }
            if ListeningRoutes.isPreparing(entry), tracked[entry.id] == nil, entry["owner"].bool {
                tracked[entry.id] = "training"
            }
        }
        persist()
        observeRemoteTasks(api)
    }

    // Keep the home badge in sync if a prepare request was made by another device.
    // Only poll while the server is working. A draft waits for the user to resume.
    private var needsPoll: Bool {
        materials.contains { ListeningRoutes.isPreparing($0) && !activeIDs.contains($0.id) }
    }
    private func observeRemoteTasks(_ api: API) {
        guard poll == nil, needsPoll else { return }
        let life = token
        poll = Task { [weak self] in
            while self?.token == life, self?.needsPoll == true {
                do { try await Task.sleep(for: .seconds(4)) } catch { return }
                guard !Task.isCancelled, self?.token == life else { return }
                try? await self?.refresh(api)
            }
            if self?.token == life { self?.poll = nil }
        }
    }

    func dismiss(_ id: String) {
        guard !activeIDs.contains(id) else { return }
        tracked[id] = nil
        failures[id] = nil
        persist()
    }

    private func upsert(_ m: J) {
        version += 1
        if let index = materials.firstIndex(where: { $0.id == m.id }) { materials[index] = m }
        else { materials.insert(m, at: 0) }
    }

    func pause(_ id: String) {
        guard activeIDs.contains(id) else { return }
        stopping.insert(id)
        if waiting[id] != nil { work[id]?.cancel() }
    }

    func resume(_ m: J, mode: String, api: API) {
        bind(api)
        guard !m.id.isEmpty, work[m.id] == nil else { return }
        let id = m.id
        tracked[id] = mode
        upsert(m)
        persist()
        guard ListeningRoutes.canPrepare(m) else { return }
        let life = token
        activeIDs.insert(id)
        failures[id] = nil
        work[id] = Task { [weak self] in
            guard let self, self.token == life else { return }
            var current = m
            let retry: [String:Any] = m["status"].string == "failed" ? ["retryUid": ListeningRoutes.uid()] : [:]
            do {
                while self.token == life, !self.stopping.contains(id), ListeningRoutes.canPrepare(current) {
                    let text = current["status"].string == "draft" ? current["textRetryAfterMs"].double : 0
                    let delay = text > 0 ? text : current["audioProgress"]["retryAfterMs"].double
                    if delay > 0 {
                        self.waiting[id] = Date().addingTimeInterval(delay / 1000)
                        try await Task.sleep(for: .seconds(delay / 1000))
                        guard self.token == life else { return }
                        self.waiting[id] = nil
                    }
                    try Task.checkCancellation()
                    let next = try await api.post("\(ListeningRoutes.materials)/\(id)/prepare", retry)
                    guard self.token == life else { return }
                    guard next.id == id, !next["status"].string.isEmpty else { throw FWError("准备状态异常，请刷新材料") }
                    current = next
                    self.upsert(next)
                    if next["status"].string == "failed" { break }
                }
            } catch {
                if self.token == life && !Task.isCancelled { self.failures[id] = error.localizedDescription }
            }
            guard self.token == life else { return }
            self.activeIDs.remove(id)
            self.stopping.remove(id)
            self.waiting[id] = nil
            self.work[id] = nil
            try? await self.refresh(api)
        }
    }
}
