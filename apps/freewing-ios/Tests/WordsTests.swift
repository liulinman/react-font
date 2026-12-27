import XCTest
@testable import Freewing

final class WordsTests: XCTestCase {
    private let example = J(["id": 15, "englishWord": "make up", "englishChinese": "组成",
                             "englishPartSpeech": [1, 6], "englishLevel": 0, "englishType": 1])

    func testLibraryAndDetailUseTheSameCompactLabels() {
        XCTAssertEqual(VocabItem(example).shortLabel, "短语")
        XCTAssertEqual(VocabItem(J(["englishType": 2])).shortLabel, "句子")
        XCTAssertEqual(VocabItem(J(["englishType": 0, "englishPartSpeech": [2, 1, 2, 9]])).shortLabel, "v. / n.")
        XCTAssertEqual(VocabItem(J(["englishType": 0, "englishPartSpeech": [9]])).shortLabel, "")
    }

    func testRefreshingManyPagesKeepsExactOffsetsAndRespectsServerLimit() {
        for target in [1, 2, 12, 13, 17, 24, 75, 101] {
            var first = 1
            while first <= target {
                let batch = VocabQuery.batch(startingAt: first, through: target)
                XCTAssertLessThanOrEqual(batch.size, 500)
                XCTAssertEqual((batch.page - 1) * batch.size, (first - 1) * 40)
                first += batch.size / 40
            }
            XCTAssertEqual(first, target + 1)
        }
    }

    func testQueryKeepsZeroValuedFiltersAndChineseText() {
        let query = VocabQuery(text: " 组成 ", kind: 0, level: 0)
        let body = query.payload(page: 2)
        XCTAssertEqual(body["englishType"] as? Int, 0)
        XCTAssertEqual(body["englishLevel"] as? Int, 0)
        XCTAssertEqual(body["englishChinese"] as? String, "组成")
        XCTAssertNil(body["englishWord"])
        XCTAssertEqual(body["page"] as? Int, 2)
        let all = VocabQuery(text: " make up ").payload(page: 1)
        XCTAssertNil(all["englishType"])
        XCTAssertNil(all["englishChinese"])
        XCTAssertEqual(all["englishWord"] as? String, "make up")
        XCTAssertTrue(JSONSerialization.isValidJSONObject(all))
    }

    func testListMergeAndImportOnlySelectedItemsWithoutIdentity() {
        let second = J(["englishWord": "go", "id": 2])
        XCTAssertEqual(Vocab.append([example], [example, second, second, J([:])]).map(\.id), ["15", "2"])
        let payload = WordTools.importPayload(items: [second, example], selected: [1], overwrite: false)
        XCTAssertTrue(JSONSerialization.isValidJSONObject(payload))
        let rows = J(payload)["words"].array
        XCTAssertEqual(rows.count, 1)
        XCTAssertTrue(rows[0]["id"].isNull)
        XCTAssertEqual(rows[0]["englishPartSpeech"].array.map(\.int), [1, 6])
        XCTAssertEqual(rows[0]["englishWord"].string, "make up")
        XCTAssertEqual(payload["overwriteExisting"] as? Bool, false)
    }

    func testLookupPreservesPhrasesAndUsesCorrectPartIDs() {
        XCTAssertEqual(WordTools.terms(" make up，retain、 RETAIN;\n how much "), ["make up", "retain", "how much"])
        let item = VocabItem(lookup: J(["word": "of", "partOfSpeech": [6], "examples": [["en": "of course", "zh": "当然"]]]))
        XCTAssertEqual(item.labels, "介词")
        XCTAssertEqual(item.note, "of course\n当然")
        XCTAssertNil(item.payload["id"])
    }

    func testCardMustBeRevealedAndCannotBeCountedTwice() {
        var deck = StudyDeck(words: [VocabItem(example)])
        XCTAssertTrue(deck.valid)
        deck.record(remembered: true)
        XCTAssertEqual(deck.index, 0)
        deck.revealed = true
        deck.record(remembered: true)
        deck.record(remembered: true)
        XCTAssertEqual(deck.known, 1)
        XCTAssertNil(deck.current)
        XCTAssertTrue(deck.valid)
        deck.words.append(VocabItem(example))
        XCTAssertFalse(deck.valid)
    }

    func testTargetedDictationKeepsOrderAndBlankAnswers() throws {
        let request = DictationRound.request(wordIDs: [15, 2], count: 40, level: 3, direction: 1)
        XCTAssertEqual(request["wordIds"] as? [Int], [15, 2])
        XCTAssertEqual(request["wordCount"] as? Int, 2)
        XCTAssertNil(request["proficiencyLevels"])
        let mixed = DictationRound.request(wordIDs: [], count: 10, level: 0, direction: 0, kind: 0)
        XCTAssertEqual(mixed["proficiencyLevels"] as? [Int], [0])
        XCTAssertEqual(mixed["types"] as? [Int], [0])
        var round = try DictationRound(J(["direction": 1, "questions": [["wordId": 15, "question": "make up"], ["wordId": 2, "question": "go"]]]))
        round.questions[0].answer = " 组成 "
        XCTAssertEqual(round.answered, 1)
        let payload = J(round.payload)
        XCTAssertEqual(payload["direction"].int, 1)
        XCTAssertEqual(payload["answers"].array.map { $0["wordId"].int }, [15, 2])
        XCTAssertEqual(payload["answers"].array.map { $0["userAnswer"].string }, ["组成", ""])
        XCTAssertThrowsError(try DictationRound(J(["direction": 1, "questions": []])))
        XCTAssertThrowsError(try DictationRound(J(["direction": 0, "questions": [["wordId": 2, "question": "去"], ["wordId": 2, "question": "去"]]])))
    }

    func testDraftAccountAndSelectionIsolation() throws {
        let scope = UUID().uuidString
        let a = WordDraft<StudyDeck>(owner: 1, scope: scope, ids: [15])
        let b = WordDraft<StudyDeck>(owner: 2, scope: scope, ids: [15])
        let c = WordDraft<StudyDeck>(owner: 1, scope: scope, ids: [2])
        XCTAssertNotEqual(a.url, b.url)
        XCTAssertNotEqual(a.url, c.url)
        let deck = StudyDeck(words: [VocabItem(example)], revealed: true)
        XCTAssertTrue(a.save(deck))
        defer { a.remove() }
        XCTAssertTrue(try XCTUnwrap(a.load()).revealed)
        XCTAssertNil(b.load())
        XCTAssertNil(c.load())
    }

    func testBookRejectsOverlappingOrMissingGroupsAndRestoresBookmark() throws {
        let group: [String: Any] = ["id": "a", "title": "短语", "wordIds": [15]]
        let raw: [String: Any] = ["words": [example.raw], "groups": [group], "progress": ["groupId": "a", "wordId": 15] as [String: Any]]
        let book = try WordBookData(J(raw))
        XCTAssertEqual(book.savedWord, 15)
        XCTAssertEqual(book.savedGroup, 0)
        XCTAssertTrue(JSONSerialization.isValidJSONObject(book.groups.map(\.payload)))
        XCTAssertThrowsError(try WordBookData(J(["words": [example.raw], "groups": [group, group]])))
        XCTAssertThrowsError(try WordBookData(J(["words": [example.raw], "groups": []])))
        let filtered = WordBookData.sourceParams(ids: [15], filter: VocabQuery(text: "make", kind: 1))
        XCTAssertTrue(J(filtered)["filters"]["page"].isNull)
        XCTAssertEqual(J(filtered)["filters"]["englishType"].int, 1)
    }
}

@MainActor private final class TestPronunciationOutput: PronunciationOutput {
    var onFinish: (() -> Void)?
    var events: [String] = []
    func play(_ data: Data, rate: Float) throws { events.append("play " + String(decoding: data, as: UTF8.self)) }
    func fallback(_ text: String) { events.append("fallback " + text) }
    func stop() { events.append("stop") }
}

final class WordPronunciationTests: XCTestCase {
    @MainActor func testLateResultCannotReplaceNewWordEvenWhenTheOldRowDisappears() async {
        let output = TestPronunciationOutput()
        let speaker = WordPronunciation(output: output)
        let old = UUID(), new = UUID()
        let first = speaker.toggle(owner: old, text: "old") {
            // Simulate a suspended loader that still returns data after a second tap.
            let second = speaker.toggle(owner: new, text: "new") { Data("new".utf8) }
            await second?.value
            return Data("old".utf8)
        }
        await first?.value
        speaker.stop(owner: old)
        XCTAssertEqual(output.events, ["stop", "play new"])
        XCTAssertEqual(speaker.phase(for: new), .playing)
        output.onFinish?()
        XCTAssertEqual(speaker.phase(for: new), .idle)
    }

    @MainActor func testRepeatTapStopsLoadingAndSystemSpeech() async {
        let output = TestPronunciationOutput()
        let speaker = WordPronunciation(output: output)
        let id = UUID()
        let first = speaker.toggle(owner: id, text: "stop") { Data() }
        XCTAssertEqual(speaker.phase(for: id), .loading)
        speaker.toggle(owner: id, text: "stop") { Data() }
        await first?.value
        XCTAssertEqual(speaker.phase(for: id), .idle)
        let fallback = speaker.toggle(owner: id, text: "again") { throw FWError("offline") }
        await fallback?.value
        XCTAssertEqual(speaker.phase(for: id), .fallback)
        speaker.toggle(owner: id, text: "again") { Data() }
        XCTAssertEqual(speaker.phase(for: id), .idle)
        XCTAssertEqual(output.events, ["stop", "fallback again", "stop"])
    }
}
