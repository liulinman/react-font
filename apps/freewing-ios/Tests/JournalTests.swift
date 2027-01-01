import XCTest
@testable import Freewing

final class JournalTests: XCTestCase {
    func testOnlySelectedSentenceWithUTF16Offsets() throws {
        let body = "私密。 🌊 We followed a 曲折 road. A second 曲折 road!"
        let target = try XCTUnwrap(JournalTarget(body, at: (body as NSString).range(of: "曲折")))
        XCTAssertEqual(target.sentence, "🌊 We followed a 曲折 road.")
        XCTAssertEqual(target.selection, NSRange(location: 17, length: 2))
        XCTAssertEqual(target.prefix + "winding" + target.suffix, "🌊 We followed a winding road.")
        XCTAssertEqual(Set(target.payload.keys), ["sentence", "start", "end"])
        XCTAssertFalse(target.whole)
    }

    func testSelectionTrimDecimalsAndWholeEntryWarning() throws {
        let body = "  It cost 3.50 and was very expensive.   "
        let target = try XCTUnwrap(JournalTarget(body, at: (body as NSString).range(of: " very expensive")))
        XCTAssertEqual(target.word, "very expensive")
        XCTAssertEqual(target.sentence, "It cost 3.50 and was very expensive.")
        XCTAssertTrue(target.whole)
        let duplicate = "One 曲折…Two 曲折!"
        XCTAssertEqual(JournalTarget(duplicate, at: NSRange(location: 11, length: 0))?.sentence, "Two 曲折!")
    }

    func testRejectInvalidAndCrossSentenceSelections() {
        for value in ["a. b", "a? b", "a。b", "a…b", "a\nb", "a\tb", "a\u{FFFC}b", "4.8", "123",
                      "   ", String(repeating: "a", count: 61)] {
            XCTAssertNil(JournalTarget(value, at: NSRange(location: 0, length: value.utf16.count)))
        }
        XCTAssertNil(JournalTarget("🙂text", at: NSRange(location: 1, length: 3)))
        XCTAssertNil(JournalTarget(String(repeating: "a", count: 401), at: NSRange(location: 0, length: 1)))
    }

    func testAlternateStopsAndControlCharactersStayPrivate() throws {
        for separator in "．｡﹒﹖﹗" {
            let text = "Private\(separator)A 曲折 road\(separator)Private"
            let target = try XCTUnwrap(JournalTarget(text, at: (text as NSString).range(of: "曲折")))
            XCTAssertEqual(target.sentence, "A 曲折 road\(separator)")
            XCTAssertNil(JournalTarget(text, at: NSRange(location: 0, length: text.utf16.count)))
        }
        for code in Array(0...31) + Array(127...159) {
            let text = "A 曲折\(UnicodeScalar(code)!)private"
            let target = JournalTarget(text, at: (text as NSString).range(of: "曲折"))
            // A hard line break may cut the context off. Other controls reject it.
            XCTAssertFalse(target?.sentence.contains("private") ?? false)
            XCTAssertFalse(target?.sentence.unicodeScalars.contains(UnicodeScalar(code)!) ?? false)
        }
    }

    private let day = "2026-05-02"
    private func fields(_ body: String, version: Int = 7) -> [String:Any] {
        ["date": day, "title": "A day", "body": body, "version": version, "exists": true,
         "format": JournalEntry.document(body)]
    }

    func testRoundTripAndReceiptGuards() throws {
        let body = "Day one\n\nNight two\n"
        let entry = try JournalEntry(J(fields(body)), date: day)
        XCTAssertFalse(entry.readOnly)
        let request = try entry.payload(body)
        XCTAssertEqual(request["title"] as? String, entry.title)
        XCTAssertEqual(J(request)["format"]["content"][1], J(["type":"paragraph"]))
        XCTAssertThrowsError(try entry.payload("  "))
        XCTAssertThrowsError(try entry.receipt(J(fields(body)), sent: body))
        XCTAssertThrowsError(try entry.receipt(J(fields("other", version: 8)), sent: body))
        XCTAssertThrowsError(try JournalEntry(J(fields(body)), date: "2026-05-03"))
        XCTAssertEqual(try entry.receipt(J(fields(body, version: 8)), sent: body).version, 8)
    }

    func testNoDowngradeForAttachmentsMarksOrUnknownFormat() throws {
        for extra: [String: Any] in [
            ["assets": [["id":"asset"]]],
            ["format": ["type":"doc","content":[["type":"heading"]]]],
            ["format": ["type":"doc","content":[["type":"paragraph","content":[
                ["type":"text", "text":"Body", "marks":[["type":"strong"]]]]]]]],
            ["format": JournalEntry.document("Other")]
        ] {
            let data = fields("Body").merging(extra) { _, value in value }
            let entry = try JournalEntry(J(data), date: day)
            XCTAssertTrue(entry.readOnly)
            XCTAssertThrowsError(try entry.payload("would erase format"))
        }
    }
}

final class JournalProofTests: XCTestCase {
    func testPreviewOnlyUsesSelectedSentenceAndExactBody() throws {
        let text = "  Private.\n\n🌊 It cost 3.50,again.  \nPrivate!"
        let selection = (text as NSString).range(of: "again")
        let sentence = try JournalProofQuery(text, selection: selection, scope: .sentence)
        XCTAssertEqual(sentence.text, "🌊 It cost 3.50,again.")
        XCTAssertFalse(sentence.onlySentence)
        XCTAssertEqual(sentence.payload, ["scope": "sentence", "text": sentence.text])
        let all = try JournalProofQuery(text, selection: selection, scope: .body)
        XCTAssertEqual(all.payload, ["scope": "body", "text": text])
        XCTAssertFalse(all.onlySentence)
        let next = try XCTUnwrap(sentence.next(in: text))
        XCTAssertEqual(try JournalProofQuery(text, selection: next, scope: .sentence).text, "Private!")
        let single = "  Yesterday I go home. "
        for scope in [JournalProofQuery.Scope.sentence, .body] {
            XCTAssertTrue(try JournalProofQuery(single, selection: NSRange(location: single.utf16.count, length: 0), scope: scope).onlySentence)
        }
    }

    func testNoGuessingTruncationOrBrokenGraphemes() throws {
        for body in ["", " ", "a\tb", "a\u{FFFC}b", String(repeating: "🌎", count: 10_001)] {
            XCTAssertThrowsError(try JournalProofQuery(body, selection: NSRange(), scope: .body))
        }
        let full = String(repeating: "🌎", count: 10_000)
        XCTAssertEqual(try JournalProofQuery(full, selection: NSRange(), scope: .body).text, full)
        let long = String(repeating: "a", count: 400)
        XCTAssertEqual(try JournalProofQuery(long, selection: NSRange(), scope: .sentence).text, long)
        for (text, selection) in [("a. b", NSRange(location: 0, length: 4)),
                                  ("🙂 hi", NSRange(location: 1, length: 1)),
                                  ("a.\n\nb.", NSRange(location: 3, length: 0)),
                                  (long + "a", NSRange()), ("", NSRange())] {
            XCTAssertThrowsError(try JournalProofQuery(text, selection: selection, scope: .sentence))
        }
    }

    private func issue(_ offset: Int, _ from: String, _ to: String, kind: String = "grammar") -> [String: Any] {
        ["start": offset, "end": offset + from.utf16.count, "original": from,
         "replacement": to, "kind": kind, "reason": "此处应用过去时。"]
    }

    func testPreciseOffsetsNavigationRebaseUndoAndSkip() throws {
        let body = "I go,I go.\n\n🙂 I go,I go."
        let query = try JournalProofQuery(body, selection: (body as NSString).range(of: "🙂"), scope: .sentence)
        let issues = [issue(10, "go", "went"), issue(7, ",", ", ", kind: "format"), issue(5, "go", "went")]
        var review = try JournalProofReview(J(["partial": true, "issues": issues]), query: query)
        XCTAssertTrue(review.partial)
        XCTAssertEqual(review.current?.range.location, (body as NSString).range(of: "go", options: .backwards).location)
        review.move(1)
        XCTAssertEqual(review.current?.replacement, ", ")
        let changed = try XCTUnwrap(review.current?.applying(to: body))
        XCTAssertEqual(changed, "I go,I go.\n\n🙂 I go, I go.")
        review.resolve(accept: true)
        review.resolve(accept: false)
        XCTAssertEqual(review.current?.applying(to: changed), "I go,I go.\n\n🙂 I go, I went.")
        review.resolve(accept: true)
        XCTAssertNil(review.current)
        XCTAssertEqual(review.skipped, 1)
        review.undo()
        XCTAssertEqual(review.current?.replacement, "went")
        XCTAssertEqual(review.accepted, 1)
        XCTAssertNil(review.current?.applying(to: body))
        XCTAssertEqual(review.next(in: changed), nil)
    }

    func testRejectInvalidRangesAndMalformedModelOutput() throws {
        let query = try JournalProofQuery("🌊go\ngo.", selection: NSRange(), scope: .body)
        let good = issue(2, "go", "went")
        for invalid in [[issue(1, "go", "went")], [issue(2, "Go", "went")],
                        [issue(2, "go\ng", "went")], [good, issue(3, "o", "x")],
                        [issue(2, "go", "go")], [issue(2, "go", "\n")], [issue(2, "go", "went", kind: "other")],
                        [issue(2, "go", "https://example.org")], [issue(2, "go", "\u{202E}went")],
                        [good.merging(["end": Int.max]) { _, value in value }],
                        [good.merging(["reason": "not Chinese"]) { _, value in value }]] {
            XCTAssertThrowsError(try JournalProofReview(J(["partial": false, "issues": invalid]), query: query))
        }
        XCTAssertThrowsError(try JournalProofReview(J(["issues": [good]]), query: query))
        let deletion = issue(5, "go", "", kind: "style")
        let check = try JournalProofReview(J(["partial": false, "issues": [deletion]]), query: query)
        XCTAssertEqual(check.current?.applying(to: query.text), "🌊go\n.")
    }
}
