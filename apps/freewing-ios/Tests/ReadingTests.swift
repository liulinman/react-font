import XCTest

@testable import Freewing

final class ReadingTests: XCTestCase {
    func testTaskAndArticleExerciseHaveIndependentIDs() throws {
        let detail = J(["taskId": 9, "id": 22, "articleExerciseId": 41])
        XCTAssertEqual(detail.readingTaskID, 9)
        XCTAssertEqual(J(["id": 22]).readingTaskID, 22)
        let questions = [J(["id": "q1", "options": ["a", "b", "c"]]), J(["id": "q2", "options": ["a", "b"]])]
        let start = Date(timeIntervalSince1970: 100)
        let round = ReadingRound(
            answers: ["q1": 0, "q2": 5, "bogus": 0], flags: ["q2"], index: 1, start: start,
            end: start.addingTimeInterval(60), session: detail["articleExerciseId"].int)
        let restored = try JSONDecoder().decode(ReadingRound.self, from: JSONEncoder().encode(round))
        XCTAssertEqual(restored, round)
        let body = J(restored.submitBody(questions, now: start.addingTimeInterval(84)))
        XCTAssertEqual(body["sessionId"].int, 41)
        XCTAssertEqual(body["elapsedSeconds"].int, 60)
        XCTAssertEqual(body["answers"].array.count, 1)
        XCTAssertEqual(body["answers"][0]["questionId"].string, "q1")
        XCTAssertEqual(body["answers"][0]["selectedIndex"].int, 0)
        XCTAssertEqual(restored.remaining(at: start.addingTimeInterval(59.5)), 1)
        XCTAssertEqual(restored.remaining(at: start.addingTimeInterval(61)), 0)
    }

    func testClockFreezesForSubmissionRetries() {
        let start = Date(timeIntervalSince1970: 100)
        let round = ReadingRound(start: start, frozenAt: start.addingTimeInterval(13))
        XCTAssertEqual(round.elapsed(at: start.addingTimeInterval(122)), 13)
        let blank = ReadingRound(start: start)
        XCTAssertEqual(blank.elapsed(at: start.addingTimeInterval(-1)), 0)
        XCTAssertTrue(J(blank.submitBody([], now: start))["answers"].array.isEmpty)
    }

    func testArticleSplitsPreserveFirstSentence() {
        let article = ReadingArticle(J(["article": "**A Title**\r\n\r\nFirst.\r\n\r\nLast."]))
        XCTAssertEqual(article.title, "A Title")
        XCTAssertEqual(article.paragraphs, ["First.", "Last."])
        let untitled = ReadingArticle(
            J(["article": "First sentence.\n\nNext line.", "words": ["wide", "light"]] as [String: Any]))
        XCTAssertEqual(untitled.paragraphs, ["First sentence.", "Next line."])
        XCTAssertEqual(untitled.title, "wide · light")
    }

    func testCreationSourceSpecificFields() throws {
        var plan = ReadingPlan()
        plan.levels.removeAll()
        XCTAssertThrowsError(try plan.body())
        plan.source = "custom"
        plan.words = "a,A, a"
        XCTAssertThrowsError(try plan.body())
        plan.words = "cat，dog, CAT\nbird"
        XCTAssertEqual(try plan.body()["words"] as? [String], ["cat", "dog", "bird"])
        plan.source = "pasted-article"
        XCTAssertThrowsError(try plan.body())
        plan.passage = "A short passage."
        plan.types = ["paraphrase", "detail"]
        let body = try plan.body()
        XCTAssertEqual(body["questionTypes"] as? [String], ["detail", "paraphrase"])
        XCTAssertNil(body["words"])
        XCTAssertNil(body["proficiencyLevels"])
        XCTAssertEqual(body["questionCount"] as? Int, 8)
    }

    func testAnnotationOffsetsMatchJavaScriptUTF16AndVersion() throws {
        let line = "🦊 英语 world"
        let range = (line as NSString).range(of: "world")
        let selected = try XCTUnwrap(ReadingSelection(line, range))
        XCTAssertNil(ReadingSelection(line, NSRange(location: 0, length: 1)))
        XCTAssertEqual(selected.quote, "world")
        let m = J(["version": 13, "activeBodyVersionId": "release-1"] as [String: Any])
        let mark = IntensiveMark("p3", selected)
        let body = J(mark.params(m))
        XCTAssertEqual(body["start"].int, 6)
        XCTAssertEqual(body["end"].int, 11)
        XCTAssertEqual(body["expectedVersion"].int, 13)
        XCTAssertEqual(body["bodyVersionId"].string, "release-1")
        XCTAssertEqual(body["paragraphId"].string, "p3")
    }

    func testMaterialUpdatePreservesSourceReferencesAndParagraphIDs() {
        let material = J(["sources": [["id": "abc"]]])
        let mutation = material.intensiveResult(J(["version": 4]))
        XCTAssertEqual(mutation["version"].int, 4)
        XCTAssertEqual(mutation["sources"][0].id, "abc")
        let paragraph = IntensiveParagraph(J(["id": "original", "text": "Body text", "role": "instruction"]))
        XCTAssertEqual(paragraph.fields["id"], "original")
        XCTAssertEqual(paragraph.fields["role"], "instruction")
    }

    func testNoteValidationAndIdempotentRetries() throws {
        var note = NotePayload()
        XCTAssertThrowsError(try note.fields())
        note.title = " New "
        note.content = "Advice"
        note.words = [J(["id": 4]), J(["id": 4])]
        XCTAssertThrowsError(try note.fields())
        note.words = [J(["id": 4])]
        let input = try note.fields()
        XCTAssertEqual(input["title"] as? String, "New")
        XCTAssertTrue(input["folderId"] is NSNull)
        XCTAssertEqual(input["wordIds"] as? [Int], [4])
        var request = ReadingRequest()
        let first = try request.identify(input)["requestId"] as? String
        XCTAssertEqual(first?.count, 36)
        XCTAssertEqual(try request.identify(input)["requestId"] as? String, first)
        note.content += " updated"
        XCTAssertNotEqual(try request.identify(note.fields())["requestId"] as? String, first)
    }

    func testMeaningTargetsSelectedOccurrenceWithinServerLimit() throws {
        let line = "Before word then word. " + String(repeating: "字", count: 1500)
        let index = (line as NSString).range(of: "word", options: .backwards)
        let quote = try XCTUnwrap(ReadingSelection(line, index))
        let context = try XCTUnwrap(quote.targetContext)
        XCTAssertTrue(context.hasPrefix("Before word then <target>word</target>."))
        XCTAssertLessThanOrEqual(context.utf16.count, 1000)
        XCTAssertNil(ReadingSelection("two words", NSRange(location: 0, length: 9))?.targetContext)
    }
}
