import SwiftUI
import AVFoundation

struct ListeningAnswers: Codable, Equatable {
    var answers: [String:String] = [:]
    var flags: Set<Int> = []

    init() {}
    init(_ record: J) {
        answers = record["answers"].object.mapValues(\.string)
        flags = Set(record["flags"].array.map(\.int))
    }
    var payload: [String:Any] { ["answers": answers, "flags": flags.sorted()] }
    var count: Int { answers.values.filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }.count }
    func answer(_ index: Int) -> String { answers[String(index)] ?? "" }

    // A multiple choice group persists each letter into its own numbered slot.
    // Preserve the other slots, including flags, when removing an answer.
    func multipleChange(_ value: String, ids: [Int]) -> (Int,String)? {
        if let occupied = ids.first(where: { answer($0) == value }) { return (occupied,"") }
        guard let empty = ids.first(where: { answer($0).isEmpty }) else { return nil }
        return (empty,value)
    }
}

struct ListeningDraft: Codable {
    let revision: Int
    let base: ListeningAnswers
    let sent: ListeningAnswers?
    let local: ListeningAnswers
    let pending: Bool

    func applies(to record: J, validIDs: Set<Int>) -> Bool {
        let snapshot = ListeningAnswers(record)
        return record["result"].isNull && record["status"].string != "ready" &&
            record["revision"].int >= revision && (snapshot == base || snapshot == sent || snapshot == local) &&
            local.flags.isSubset(of: validIDs) && local.answers.allSatisfy {
                guard let n = Int($0.key) else { return false }
                return validIDs.contains(n) && $0.value.utf16.count <= 200
            }
    }

    static func key(user: Int, attempt: String) -> String { "listening.draft.\(user).\(attempt)" }
    static func remove(user: Int, attempt: String) {
        UserDefaults.standard.removeObject(forKey: key(user: user, attempt: attempt))
    }
}

struct ListeningClip {
    let part: Int
    let volume: Float

    static func sequence(_ sections: [J]) -> [Self] {
        guard sections.allSatisfy({ (1...1000).contains($0["audioCount"].int) }) else { return [] }
        return sections.flatMap { section -> [Self] in
            (0..<section["audioCount"].int).map { n in
                let gain = section["audioVolumes"][n].double
                return Self(part: section["part"].int, volume: gain > 0 && gain <= 1 ? Float(gain) : 1)
            }
        }
    }
}

/// Each paper owns one serial revision stream and a bounded rolling window of audio.
/// Save requests and playback events must use the previous response's revision.
@MainActor
final class ListeningAttempt: NSObject, ObservableObject, AVAudioPlayerDelegate {
    let id: String
    private let api: API
    private let userID: Int
    private var initial: J?
    private var path: String { "\(ListeningRoutes.attempts)/\(id)" }
    private var key: String { ListeningDraft.key(user: userID, attempt: id) }
    @Published private(set) var record = J(NSNull())
    @Published private(set) var draft = ListeningAnswers()
    @Published private(set) var pending = false
    @Published private(set) var submitting = false
    @Published private(set) var saving = false
    @Published private(set) var loading = true
    @Published private(set) var audioBusy = false
    @Published private(set) var ready = false
    @Published private(set) var playing = false
    @Published private(set) var slow = false
    @Published private(set) var audioPart: Int?
    @Published private(set) var position = 0
    @Published private(set) var clock = Date()
    @Published var message = ""
    @Published var audioError = ""
    @Published var note = ""
    @Published var part = 0
    @Published var cursor = 0
    @Published var conflict = false

    private var active = true
    private var sent: ListeningAnswers?
    private var writer: Task<Void,Never>?
    private var autosave: Task<Void,Never>?
    private var clips: [ListeningClip] = []
    private var downloads: [Int:Task<Data,Error>] = [:]
    private var player: AVAudioPlayer?
    private var ownsAudioSession = false
    private var playbackID = UUID()
    private var end = 0
    private var pausedAt: TimeInterval = 0
    private var priming = false
    private var requestInFlight = false
    private var syncFailure = ""

    var sections: [J] { record["material"]["sections"].array }
    var current: J { sections.first { $0["part"].int == part } ?? J(NSNull()) }
    var ids: [Int] { sections.flatMap { Self.ids(in: $0) } }
    var currentIDs: [Int] { Self.ids(in: current) }
    var inputIDs: [Int] {
        current["groups"].array.filter { $0["options"].array.isEmpty }
            .flatMap { $0["questions"].array.map { $0["id"].int } }
    }
    static func ids(in section: J) -> [Int] {
        section["groups"].array.flatMap { $0["questions"].array.map { $0["id"].int } }
    }

    var status: String { record["status"].string }
    var simulation: Bool { record["mode"].string == "simulation" }
    var reviewed: Bool { !record["result"].isNull }
    var dirty: Bool { draft != ListeningAnswers(record) }
    var canEdit: Bool { !reviewed && !loading && !pending && !conflict && (status == "playing" || status == "checking") && !expired }
    var deadline: Date? {
        let ms = record["deadline"].double
        return ms > 0 ? Date(timeIntervalSince1970: ms / 1000) : nil
    }
    var expired: Bool { !reviewed && (deadline.map { $0 <= clock } ?? false) }
    var remaining: String {
        let seconds = max(0, Int(ceil(deadline?.timeIntervalSince(clock) ?? 0)))
        return String(format: "%d:%02d", seconds / 60, seconds % 60)
    }
    var clipCount: Int { clips.count }
    var invalidSimulation: Bool {
        simulation && (record["interrupted"].bool || record["assists"]["slow"].bool || record["assists"]["replays"].int > 0)
    }

    init(api: API, id: String, initial: J?) {
        self.api = api
        self.id = id
        self.initial = initial
        self.userID = api.user["id"].int
        super.init()
    }

    func load() async {
        guard !requestInFlight else { return }
        requestInFlight = true
        defer { requestInFlight = false }
        loading = true
        message = ""
        conflict = false
        stop(discard: true)
        autosave?.cancel()
        await writer?.value
        do {
            let next: J
            if let cached = initial, cached.id == id { next = cached; initial = nil }
            else { next = try await api.get(path) }
            guard active else { return }
            guard next.id == id, !next["material"]["sections"].array.isEmpty else { throw FWError("记录缺少题目，请返回查看其他材料") }
            record = next
            draft = ListeningAnswers(next)
            pending = false
            pausedAt = 0
            clock = Date()
            audioPart = nil
            audioError = ""
            note = ""
            clips = ListeningClip.sequence(sections)
            position = max(0, min(next["played"].int,clips.count - 1))
            part = clips.indices.contains(position) && !reviewed ? clips[position].part : (sections.first?["part"].int ?? 0)
            cursor = currentIDs.first ?? 0
            if status == "checking" && !simulation {
                position = clips.firstIndex(where: { $0.part == part }) ?? position
            }
            if let stored = UserDefaults.standard.data(forKey: key), let local = try? JSONDecoder().decode(ListeningDraft.self, from: stored), !reviewed {
                if local.applies(to: next, validIDs: Set(ids)) {
                    draft = local.local
                    pending = local.pending
                    note = pending ? "上次交卷尚未确认，请重新交卷" : "已恢复本机未同步的答案"
                } else {
                    note = "其他设备已更新记录，已使用服务器答案，请核对。"
                }
            }
            persist()
            loading = false
            if reviewed || pending { return }
            if expired { submit(); return }
            if status != "ready", !record["interrupted"].bool {
                do { _ = try await event("interrupt") }
                catch { report(error) }
            }
            if dirty { scheduleSave() }
            if status != "checking" || !simulation { await prime() }
        } catch {
            if !Task.isCancelled { message = error.localizedDescription; conflict = !record.isNull }
            loading = false
        }
    }

    private func persist() {
        guard !record.isNull else { return }
        if reviewed || (!pending && !dirty && sent == nil) {
            ListeningDraft.remove(user: userID, attempt: id)
            return
        }
        let local = ListeningDraft(revision: record["revision"].int, base: ListeningAnswers(record), sent: sent, local: draft, pending: pending)
        if let data = try? JSONEncoder().encode(local) { UserDefaults.standard.set(data, forKey: key) }
    }

    @discardableResult private func event(_ name: String, _ extra: [String:Any] = [:], snapshot: ListeningAnswers? = nil) async throws -> J {
        let last = writer
        let transaction = Task<J,Error> { [self] in
            await last?.value
            guard api.user["id"].int == userID, !record.isNull, !conflict else { throw FWError("请刷新作答记录") }
            guard active || ["submit","save","interrupt","segment-ended"].contains(name) else { throw CancellationError() }
            if reviewed && name != "reflect" { return record }
            if name == "save" && pending { return record }
            var payload = extra
            if let snapshot {
                sent = snapshot
                persist()
                payload.merge(snapshot.payload) { _, value in value }
            }
            payload["event"] = name
            payload["revision"] = record["revision"].int
            let result = try await api.post(path,payload)
            guard result.id == id, result["revision"].int >= record["revision"].int else { throw FWError("记录版本异常，请重新读取") }
            record = result
            if snapshot != nil { sent = nil }
            if reviewed {
                pending = false
                draft = ListeningAnswers(result)
                if name != "reflect" {
                    stop(discard: true)
                    cursor = currentIDs.first ?? 0
                    slow = false
                    message = ""; note = ""
                }
            }
            persist()
            return result
        }
        writer = Task { _ = try? await transaction.value }
        return try await transaction.value
    }

    private func report(_ error: Error) {
        guard active, !(error is CancellationError) else { return }
        message = error.localizedDescription
        if message.contains("检查时间已结束") { submit(); return }
        if (error as? FWError)?.status == 409 || message.contains("记录已更新") {
            conflict = true
            stop(discard: true)
        }
    }

    func answer(_ n: Int, _ text: String) {
        guard canEdit, text.utf16.count <= 200, draft.answer(n) != text else { return }
        cursor = n
        draft.answers[String(n)] = text
        scheduleSave()
    }

    func flag(_ n: Int) {
        guard canEdit else { return }
        if draft.flags.contains(n) { draft.flags.remove(n) } else { draft.flags.insert(n) }
        scheduleSave()
    }

    private func scheduleSave() {
        persist()
        autosave?.cancel()
        autosave = Task { [weak self] in
            do { try await Task.sleep(for: .milliseconds(650)) } catch { return }
            await self?.flush()
        }
    }

    func flush() async {
        guard dirty, !pending, !reviewed, !conflict, !expired, !saving else { return }
        saving = true
        let snapshot = draft
        do {
            try await event("save", snapshot: snapshot)
            if draft != snapshot && active { scheduleSave() }
            if !syncFailure.isEmpty && message == syncFailure { message = "" }
            syncFailure = ""
            if !pending { note = "" }
        } catch {
            syncFailure = error.localizedDescription
            report(error)
        }
        saving = false
    }

    func tick() {
        if deadline != nil && !reviewed {
            clock = Date()
            if expired && !pending && !conflict && !loading { submit() }
        }
    }

    func submit() {
        guard active, !submitting, !reviewed, !loading, !conflict, status != "ready" else { return }
        pending = true
        submitting = true
        message = ""
        autosave?.cancel()
        stop(discard: true)
        persist()
        Task {
            defer { submitting = false }
            do {
                let response = try await event("submit", snapshot: draft)
                guard !response["result"].isNull else { throw FWError("未收到成绩，请重试交卷") }
            } catch { report(error) }
        }
    }

    func reflect(_ id: Int, cause: String) {
        guard reviewed else { return }
        Task {
            do {
                try await event("reflect", ["questionId": id, "cause": cause])
                note = "第 \(id) 题错因已保存"
            } catch { report(error) }
        }
    }

    func selectPart(_ index: Int) {
        guard sections.contains(where: { $0["part"].int == index }) else { return }
        if reviewed && part != index { stop(discard: true) }
        part = index
        cursor = currentIDs.first ?? 0
    }

    private func download(_ index: Int) -> Task<Data, Error> {
        if let cached = downloads[index] { return cached }
        let link = "\(path)/audio/\(index)"
        let task = Task { [api] in try await api.audio(link) }
        downloads[index] = task
        return task
    }

    private func prefetch(from index: Int, to limit: Int) {
        let upper = min(index + 4, limit)
        for n in Array(downloads.keys) where n < index - 1 || n >= upper {
            downloads.removeValue(forKey: n)?.cancel()
        }
        if index + 1 < upper {
            for n in (index + 1)..<upper { _ = download(n) }
        }
    }

    func prime() async {
        guard active, !pending, !reviewed, !priming else { return }
        guard !clips.isEmpty else { audioError = "材料缺少录音"; return }
        priming = true
        defer { priming = false }
        let token = playbackID
        audioError = ""; ready = false
        do {
            let data = try await download(position).value
            guard token == playbackID, active else { return }
            let probe = try AVAudioPlayer(data: data)
            guard probe.duration > 0 else { throw FWError("录音无法解码") }
            ready = true
            prefetch(from: position, to: clips.count)
        } catch {
            guard token == playbackID else { return }
            downloads[position] = nil
            audioError = "录音未就绪，请重新加载"
        }
    }

    func play(replay: Bool = false) {
        guard active, !playing, !audioBusy, !loading, !pending, !conflict else { return }
        if !reviewed && (!ready || (status == "checking" && simulation)) { return }
        let token = UUID()
        playbackID = token
        audioBusy = true
        audioError = ""
        Task {
            var next = position
            do {
                if reviewed {
                    guard let first = clips.firstIndex(where: { $0.part == part }),
                          let last = clips.lastIndex(where: { $0.part == part }) else { throw FWError("本部分没有录音") }
                    next = first
                    end = last + 1
                    pausedAt = 0
                } else {
                    end = clips.count
                    if !simulation && (replay || status == "checking") {
                        try await event("assist", ["replay": true])
                        pausedAt = 0
                        if status == "checking" { next = clips.firstIndex(where: { $0.part == part }) ?? 0 }
                    } else {
                        let updated = try await event(status == "ready" ? "start" : "resume")
                        guard !reviewed, updated["status"].string == "playing" else { audioBusy = false; return }
                        next = updated["played"].int
                    }
                }
                try await playClip(next, token: token)
            } catch { failPlayback(error, token: token) }
        }
    }

    private func playClip(_ index: Int, token: UUID) async throws {
        guard token == playbackID, active else { return }
        guard clips.indices.contains(index) else { throw FWError("录音序号无效") }
        position = index
        let data = try await download(index).value
        guard token == playbackID, active else { return }
        prefetch(from: index, to: end)
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playback, mode: .spokenAudio)
        try session.setActive(true)
        ownsAudioSession = true
        let sound = try AVAudioPlayer(data: data)
        sound.delegate = self
        sound.enableRate = true
        sound.rate = slow && !simulation ? 0.8 : 1
        sound.volume = clips[index].volume
        if !simulation && pausedAt > 0 && pausedAt < sound.duration { sound.currentTime = pausedAt }
        pausedAt = 0
        guard sound.play() else { throw FWError("录音暂时无法播放") }
        player = sound
        audioBusy = false
        playing = true
        if !reviewed && audioPart != clips[index].part && (audioPart == nil || audioPart == part) { selectPart(clips[index].part) }
        audioPart = clips[index].part
    }

    nonisolated func audioPlayerDidFinishPlaying(_ sound: AVAudioPlayer, successfully success: Bool) {
        Task { @MainActor [weak self] in
            guard let self, self.player === sound else { return }
            if success { await self.finished() }
            else { self.failPlayback(FWError("录音播放中断"), token: self.playbackID) }
        }
    }

    nonisolated func audioPlayerDecodeErrorDidOccur(_ sound: AVAudioPlayer, error: Error?) {
        Task { @MainActor [weak self] in
            guard let self, self.player === sound else { return }
            self.failPlayback(FWError("录音解码失败，请重试"), token: self.playbackID)
        }
    }

    private func finished() async {
        guard playing, active else { return }
        let token = playbackID, index = position
        player = nil
        playing = false
        audioBusy = true
        do {
            if !reviewed, status == "playing", index == record["played"].int {
                try await event("segment-ended", ["index": index])
            }
            guard token == playbackID, active else { return }
            if index + 1 < end { try await playClip(index + 1, token: token) }
            else {
                stop()
                if !reviewed && simulation { note = "录音结束，请在倒计时内交卷" }
                tick()
            }
        } catch { failPlayback(error, token: token) }
    }

    func stop(discard: Bool = false) {
        playbackID = UUID()
        player?.stop()
        player = nil
        if ownsAudioSession {
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            ownsAudioSession = false
        }
        pausedAt = 0
        playing = false
        audioBusy = false
        if discard {
            downloads.values.forEach { $0.cancel() }
            downloads.removeAll()
            ready = false
        }
    }

    func pause() {
        guard !simulation || reviewed else { return }
        let time = player?.currentTime ?? 0
        stop()
        if !reviewed { pausedAt = time }
    }

    func replayCurrent() {
        guard !simulation && !reviewed && canEdit else { return }
        stop()
        play(replay: true)
    }

    func changeSpeed() {
        guard !simulation, !reviewed, canEdit else { return }
        let target = !slow
        Task {
            do {
                try await event("assist", ["slow": target])
                guard !reviewed else { return }
                slow = target
                player?.rate = target ? 0.8 : 1
            } catch { report(error) }
        }
    }

    private func failPlayback(_ error: Error, token: UUID) {
        guard playbackID == token, active else { return }
        stop()
        downloads[position] = nil
        if let e = error as? FWError, e.status == 409 { report(e); return }
        ready = false
        audioError = error.localizedDescription
        interrupt()
    }

    func interrupt() {
        guard active, (playing || audioBusy || status == "playing") else { return }
        let time = player?.currentTime ?? pausedAt
        stop()
        if !reviewed && !simulation { pausedAt = time }
        if !reviewed && !pending && !conflict {
            Task { try? await event("interrupt") }
        }
    }

    func leave() {
        guard active else { return }
        interrupt()
        stop(discard: true)
        active = false
        autosave?.cancel()
        Task { await flush() }
    }
}
