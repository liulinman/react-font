import XCTest
@testable import Freewing
final class CoreTests: XCTestCase {
    func testEnvelopeValuesAndAbsentFields() {
        let response = J(["id":27,"items":[["name":"5 pm","correct":true]],"count":"2"] as [String:Any])
        XCTAssertEqual(response.id, "27")
        XCTAssertEqual(response["count"].int, 2)
        XCTAssertEqual(response["items"][0]["name"].string, "5 pm")
        XCTAssertTrue(response["items"][0]["correct"].bool)
        XCTAssertTrue(response["items"][-1].isNull)
        XCTAssertTrue(response["noSuchKey"].array.isEmpty)
    }
    @MainActor func testForeignURLIsNotSentCredentials() async {
        let api = API()
        XCTAssertNil(api.mediaURL("https://third-party.invalid/track"))
        do { _ = try await api.get("//third-party.invalid"); XCTFail("accepted another host") }
        catch { XCTAssertTrue(error is FWError) }
    }
    func testSessionStorageAndRemoval() throws {
        let storage = StoredSession(host:"qa.invalid")
        defer { storage.remove() }
        let fields = ["Set-Cookie":"token=integration-example; Path=/; Secure; HttpOnly; Max-Age=3600; SameSite=Strict"]
        let address = try XCTUnwrap(URL(string:"https://qa.invalid/api/user/login"))
        let session = try XCTUnwrap(HTTPCookie.cookies(withResponseHeaderFields:fields,for:address).first)
        XCTAssertNotNil(session.expiresDate)
        storage.store(session)
        let copy = try XCTUnwrap(storage.load(secure:true))
        XCTAssertEqual(copy.value,session.value)
        XCTAssertEqual(copy.path,"/")
        XCTAssertTrue(copy.isSecure)
        storage.remove()
        XCTAssertNil(storage.load(secure:true))
    }
}

final class MessageInboxTests: XCTestCase {
    func testLocalDayBoundaryAndPreview() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try XCTUnwrap(TimeZone(secondsFromGMT: 8 * 3600))
        let now = try XCTUnwrap(InboxMessage.parse("2026-12-25T17:00:00Z"))
        let current = InboxMessage(J(["id": 7, "title": " 今日表达 ", "publishedAt": "2026-12-25T16:30:00.000Z",
                                    "body": "  at an early stage\n\n  在早期阶段  "] as [String: Any]))
        XCTAssertEqual(current.period(relativeTo: now, calendar: calendar), .today)
        XCTAssertEqual(current.summary, "at an early stage 在早期阶段")
        XCTAssertEqual(current.body, "at an early stage\n\n  在早期阶段")
        XCTAssertEqual(current.title, "今日表达")
        let previous = InboxMessage(J(["id":"8", "publishedAt":"invalid", "createTime":"2026-12-25T15:59:59Z"]))
        XCTAssertEqual(previous.period(relativeTo: now, calendar: calendar), .yesterday)
        XCTAssertEqual(InboxMessage(J(["id":"9"])).period(relativeTo: now, calendar: calendar), .earlier)
    }

    func testPaginationAndReadStatus() {
        var inbox = MessageInbox()
        inbox.merge(J(["list": [["id": 1], ["id": 2]], "nextCursor": "805"] as [String: Any]), replacing: true)
        inbox.markRead("1")
        inbox.merge(J(["list": [], "nextCursor": "790"] as [String: Any]), replacing: false)
        XCTAssertEqual(inbox.cursor, "790")
        inbox.merge(J(["list": [["id": 1], ["id": 4]]]), replacing: false)
        XCTAssertEqual(inbox.messages.map(\.id), ["1", "2", "4"])
        XCTAssertEqual(inbox.groups(unreadOnly: true, now: .now).flatMap(\.items).map(\.id), ["2", "4"])
        inbox.markRead()
        XCTAssertTrue(inbox.groups(unreadOnly: true, now: .now).isEmpty)
        XCTAssertEqual(inbox.messages.count, 3)
        inbox.merge(J(["list": [["id":1,"readAt":"2026-12-26"]]] as [String: Any]), replacing: true)
        XCTAssertEqual(inbox.messages.count, 1)
        XCTAssertTrue(inbox.messages[0].isRead)
    }
}
