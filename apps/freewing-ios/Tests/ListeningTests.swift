import XCTest
@testable import Freewing

final class ListeningTests: XCTestCase {
    func testCreationAndRepeatRetainScope() {
        let material = J(["requestedParts": [1,2,3,4], "kind": "matching", "topic": "  Lecture " ] as [String:Any])
        let repeatForm = ListeningForm(mode: "simulation", similar: material)
        XCTAssertEqual(repeatForm.payload["topic"] as? String, "Lecture")
        XCTAssertEqual(repeatForm.payload["kind"] as? String, "matching")
        XCTAssertEqual(repeatForm.payload["parts"] as? String, "full")
        XCTAssertEqual(repeatForm.payload["requestId"] as? String, repeatForm.requestID)
        let single = ListeningForm(mode: "training", similar: J(["requestedParts":[3]]))
        XCTAssertEqual(single.payload["part"] as? Int, 3)
        XCTAssertEqual(single.payload["parts"] as? String, "single")
        XCTAssertNotEqual(single.requestID, repeatForm.requestID)
    }

    func testOnlyEligibleDraftCanContinue() {
        XCTAssertFalse(ListeningRoutes.canPrepare(J(["status":"unknown"])))
        XCTAssertTrue(ListeningRoutes.canPrepare(J(["status":"draft"])))
        XCTAssertFalse(ListeningRoutes.canPrepare(J(["status":"ready"])))
        XCTAssertFalse(ListeningRoutes.canPrepare(J(["status":"draft","owner":false] as [String:Any])))
        XCTAssertFalse(ListeningRoutes.canPrepare(J(["status":"preparing"])))
        XCTAssertTrue(ListeningRoutes.canPrepare(J(["status":"preparing","canResume":true] as [String:Any])))
        XCTAssertFalse(ListeningRoutes.canPrepare(J(["status":"failed","generationExhausted":true] as [String:Any])))
    }

    func testMultiChoiceDoesNotRenumberRemainingLetters() {
        var draft = ListeningAnswers(J(["answers":["21":"D","22":"F"],"flags":[22,21,21]] as [String:Any]))
        let ids = [21,22]
        XCTAssertNil(draft.multipleChange("A",ids:ids))
        let removal = draft.multipleChange("D",ids:ids)
        XCTAssertEqual(removal?.0,21)
        XCTAssertEqual(removal?.1,"")
        draft.answers["21"] = removal?.1
        XCTAssertEqual(draft.multipleChange("E",ids:ids)?.0,21)
        XCTAssertEqual(draft.answer(22),"F")
        XCTAssertEqual(draft.payload["flags"] as? [Int],[21,22])
        XCTAssertEqual(draft.count,1)
        XCTAssertTrue(JSONSerialization.isValidJSONObject(draft.payload))
    }

    func testDraftRecoversLostAcknowledgementButRejectsConcurrentEdits() throws {
        let base = ListeningAnswers()
        var sending = base
        sending.answers["11"] = "4 pm"
        var latest = sending
        latest.answers["12"] = "Friday"
        let draft = ListeningDraft(revision: 5, base: base, sent: sending, local: latest, pending: true)
        let copy = try JSONDecoder().decode(ListeningDraft.self, from: JSONEncoder().encode(draft))
        func server(_ state: ListeningAnswers, _ rev: Int = 6, reviewed: Bool = false) -> J {
            var record = state.payload
            record["status"] = reviewed ? "submitted" : "checking"
            record["revision"] = rev
            if reviewed { record["result"] = ["total": 2] }
            return J(record)
        }
        XCTAssertTrue(copy.pending)
        XCTAssertEqual(copy.local,latest)
        XCTAssertTrue(copy.applies(to: server(base,5), validIDs:[11,12]))
        XCTAssertTrue(copy.applies(to: server(sending), validIDs:[11,12]))
        XCTAssertFalse(copy.applies(to: server(latest,reviewed:true), validIDs:[11,12]))
        XCTAssertFalse(copy.applies(to: server(base,4), validIDs:[11,12]))
        XCTAssertFalse(copy.applies(to: server(base), validIDs:[11]))
        var elsewhere = latest
        elsewhere.answers["11"] = "7 am"
        XCTAssertFalse(copy.applies(to: server(elsewhere), validIDs:[11,12]))
        XCTAssertNotEqual(ListeningDraft.key(user: 1, attempt: "x"), ListeningDraft.key(user: 2, attempt: "x"))
    }

    func testClipOrderPreservesActualPartNumbersAndSpeakerGain() {
        let parts = [J(["part":2,"audioCount":2,"audioVolumes":[0.42,1]] as [String:Any]),
                     J(["part":4,"audioCount":1])]
        let clips = ListeningClip.sequence(parts)
        XCTAssertEqual(clips.map(\.part),[2,2,4])
        XCTAssertEqual(clips.map(\.volume),[0.42,1,1])
        XCTAssertTrue(ListeningClip.sequence(parts + [J(["part":3,"audioCount":0])]).isEmpty)
    }

    func testMapScrollAnchorUsesGroupAndRequiresAPresentPlan() {
        var group: [String:Any] = ["kind":"map", "questions":[["id":11],["id":12]]]
        XCTAssertNil(ListeningQuestion.mapAnchor(J(group)))
        group["map"] = ["nodes":[]]
        XCTAssertNil(ListeningQuestion.mapAnchor(J(group)))
        group["map"] = ["nodes":[["id":"A"],["id":"B"]]]
        XCTAssertEqual(ListeningQuestion.mapAnchor(J(group)), "plan-11")
        group["questions"] = [["id":18],["id":19]]
        XCTAssertEqual(ListeningQuestion.mapAnchor(J(group)), "plan-18")
        group["kind"] = "matching"
        XCTAssertNil(ListeningQuestion.mapAnchor(J(group)))
    }

    func testMapProjectionKeepsDiagonalPlansIntact() {
        let marker = ["x":50,"y":12]
        let horizontal = J(["paths":[["from":marker,"to":["x":25,"y":12]]]])
        let diagonal = J(["paths":[["from":marker,"to":["x":25,"y":8]]]])
        XCTAssertEqual(ListeningProjection(horizontal).point(J(marker)),CGPoint(x:79,y:14))
        XCTAssertEqual(ListeningProjection(diagonal).point(J(marker)),CGPoint(x:59,y:14))
    }

    func testCompletionAvoidsRepeatingPromptsAndDistinguishesWordBank() {
        let q = J(["prompt":"Bus","before":"leaves at","after":"in the morning"])
        XCTAssertEqual(ListeningQuestion.prompt(q,group:J(["kind":"completion","format":"table"])),
                       "Bus\nleaves at _____ in the morning")
        let option = ["id":"A","text":"garden"]
        let group = J(["kind":"completion","format":"flow","options":[option]] as [String:Any])
        XCTAssertTrue(ListeningQuestion.wordBank(group))
        XCTAssertEqual(ListeningQuestion.display(J(option),bank:true),"garden")
        XCTAssertEqual(ListeningQuestion.display(J(option)),"A · garden")
    }

    @MainActor func testSubmittedPartThreeOpensReviewWithoutNetworkOrAnswerEdits() async {
        let question = ["id":21,"prompt":"Name"] as [String:Any]
        let section = ["part":3,"audioCount":1,"groups":[["questions":[question]]]] as [String:Any]
        let id = UUID().uuidString
        let response = J(["id":id,"status":"submitted","revision":4,
                          "material":["sections":[section]],"answers":["21":"London"],
                          "result":["score":1,"total":1]] as [String:Any])
        let exam = ListeningAttempt(api:API(), id:id, initial:response)
        await exam.load()
        XCTAssertTrue(exam.reviewed)
        XCTAssertFalse(exam.canEdit)
        XCTAssertEqual(exam.part,3)
        XCTAssertEqual(exam.currentIDs,[21])
        exam.selectPart(1)
        XCTAssertEqual(exam.part,3)
        exam.answer(21,"Paris")
        XCTAssertEqual(exam.draft.answer(21),"London")
        exam.leave()
    }
}
