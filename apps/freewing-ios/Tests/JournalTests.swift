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
