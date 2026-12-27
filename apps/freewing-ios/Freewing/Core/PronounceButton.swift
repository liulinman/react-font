import SwiftUI
import AVFoundation

@MainActor protocol PronunciationOutput: AnyObject {
    var onFinish: (() -> Void)? { get set }
    func play(_ data: Data, rate: Float) throws
    func fallback(_ text: String)
    func stop()
}

@MainActor final class ShortAudio: NSObject, ObservableObject, PronunciationOutput, AVAudioPlayerDelegate, AVSpeechSynthesizerDelegate {
    @Published private(set) var playing = false
    var onFinish: (() -> Void)?
    private var player: AVAudioPlayer?
    private var voice: AVSpeechSynthesizer?
    private var utterance: AVSpeechUtterance?

    func play(_ data: Data, rate: Float = 1) throws {
        stop()
        try AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio)
        try AVAudioSession.sharedInstance().setActive(true)
        let audio = try AVAudioPlayer(data: data)
        audio.enableRate = true
        audio.rate = rate
        audio.delegate = self
        guard audio.play() else { throw FWError("无法播放，请重试") }
        player = audio
        playing = true
    }

    func stop() {
        player?.stop()
        player = nil
        utterance = nil
        voice?.stopSpeaking(at: .immediate)
        playing = false
    }

    func fallback(_ text: String) {
        stop()
        let synthesizer = voice ?? AVSpeechSynthesizer()
        voice = synthesizer
        synthesizer.delegate = self
        let speech = AVSpeechUtterance(string: text)
        speech.voice = AVSpeechSynthesisVoice(language: "en-GB")
        utterance = speech
        playing = true
        synthesizer.speak(speech)
    }

    // A callback queued before stop() must never interrupt a newer recording.
    private func finish(_ source: AnyObject) {
        guard player === source || utterance === source else { return }
        stop()
        onFinish?()
    }

    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        Task { @MainActor in self.finish(player) }
    }
    nonisolated func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) {
        Task { @MainActor in self.finish(player) }
    }
    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor in self.finish(utterance) }
    }
    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        Task { @MainActor in self.finish(utterance) }
    }
}

@MainActor final class WordPronunciation: ObservableObject {
    static let shared = WordPronunciation(output: ShortAudio())
    enum Phase { case idle, loading, playing, fallback }

    @Published private var active: (owner: UUID, phase: Phase)?
    private var request: Task<Void, Never>?
    private let output: PronunciationOutput

    init(output: PronunciationOutput) {
        self.output = output
        output.onFinish = { [weak self] in self?.active = nil }
    }

    func phase(for owner: UUID) -> Phase {
        guard let active, active.owner == owner else { return .idle }
        return active.phase
    }

    func stop(owner: UUID) {
        guard active?.owner == owner else { return }
        request?.cancel()
        request = nil
        output.stop()
        active = nil
    }

    @discardableResult
    func toggle(owner: UUID, text: String, load: @escaping @MainActor () async throws -> Data) -> Task<Void, Never>? {
        if let previous = active?.owner {
            stop(owner: previous)
            if previous == owner { return nil }
        }
        active = (owner, .loading)
        request = Task { [weak self] in
            guard !Task.isCancelled else { return }
            let data = try? await load()
            // A loader may return normally after cancellation, even for the same button.
            guard !Task.isCancelled, let self, self.active?.owner == owner else { return }
            self.request = nil
            if let data, (try? self.output.play(data, rate: 1)) != nil {
                self.active = (owner, .playing)
            } else {
                self.output.fallback(text)
                self.active = (owner, .fallback)
            }
        }
        return request
    }
}

struct PronounceButton: View {
    let text: String
    var wordID: Int? = nil
    @EnvironmentObject private var api: API
    @ObservedObject private var speaker = WordPronunciation.shared
    @State private var owner = UUID()

    var body: some View {
        let phase = speaker.phase(for: owner)
        Button {
            speaker.toggle(owner: owner, text: text) { [api, wordID, text] in
                let payload: [String: Any] = wordID.map { ["wordId": $0] } ?? ["text": text]
                return try await api.audio("/speech/word", payload)
            }
        } label: {
            VStack(spacing: 2) {
                if phase == .loading {
                    ProgressView()
                } else {
                    Image(systemName: phase == .idle ? "speaker.wave.2.fill" : "stop.circle.fill")
                }
                if phase == .fallback { Text("系统发音").font(.caption2) }
            }.frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.borderless).disabled(text.isEmpty)
        .accessibilityLabel((phase == .idle ? "朗读 " : "停止朗读 ") + text)
        .onChange(of: text) { _, _ in speaker.stop(owner: owner) }
        .onChange(of: wordID) { _, _ in speaker.stop(owner: owner) }
        .onDisappear { speaker.stop(owner: owner) }
    }
}
