import XCTest

@MainActor
final class FreewingUITests: XCTestCase {
    private let app = XCUIApplication()
    private func element(_ id:String) -> XCUIElement {
        app.descendants(matching:.any).matching(identifier:id).firstMatch
    }
    private func press(_ item: XCUIElement) {
        if !item.exists { XCTAssertTrue(item.waitForExistence(timeout:7)) }
        if !item.isEnabled { XCTAssertTrue(item.wait(for:\.isEnabled, toEqual:true, timeout:5)) }
        item.tap()
    }
    private func enter(_ id:String, _ value:String) {
        let item = element(id)
        press(item)
        item.typeText(value)
    }
    private func capture(_ title:String) {
        let shot = XCTAttachment(screenshot:app.screenshot())
        shot.name = title
        shot.lifetime = .keepAlways
        add(shot)
    }
    private func launch(extraArguments: [String] = []) {
        continueAfterFailure = false
        app.launchArguments = ["-LocalTesting","-AppleLanguages","(zh-Hans)","-AppleLocale","zh_CN"] + extraArguments
        app.launch()
        if element("access.user").waitForExistence(timeout:2) {
            capture("login")
            enter("access.user","ios-fixture")
            enter("access.password","fixture-only")
            enter("access.code","ABCDE")
            press(element("access.submit"))
        }
        XCTAssertTrue(element("home.messages").waitForExistence(timeout:7))
    }
    private func journalStatus(reset: Bool = false, readOnly: Bool = false, leadingWord: Bool = false, proof: String = "") async throws -> [String: Int] {
        let query = proof.isEmpty ? (readOnly ? "?readonly" : leadingWord ? "?leadingWord" : "") : "?proof=" + proof
        var request = URLRequest(url: URL(string: "http://127.0.0.1:48197/__test/journal" + query)!)
        if reset { request.httpMethod = "POST" }
        let (data, _) = try await URLSession.shared.data(for: request)
        let response = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        return try XCTUnwrap(response["data"] as? [String: Int])
    }

    private func openProof(_ scenario: String) async throws {
        _ = try await journalStatus(reset: true, proof: scenario)
        launch()
        press(app.tabBars.buttons["工具"])
        press(element("tools.journal"))
        let editor = element("journal.body")
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        editor.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 46, dy: 23)).tap()
        press(element("journal.check"))
        XCTAssertTrue(element("proof.send").waitForExistence(timeout: 5))
        XCTAssertEqual(element("proof.preview").label, "Yesterday I go home.")
        XCTAssertTrue(element("proof.notice").label.contains("只发当前句"))
    }

    func testJournalProofWholePreviewDecisionsAndPersistence() async throws {
        try await openProof("review")
        capture("proof-current")
        let whole = "Yesterday I go home. We stoped,too.\n\nYesterday I go home. We returned back late."
        press(app.buttons["整篇正文"])
        XCTAssertEqual(element("proof.preview").label, whole)
        XCTAssertTrue(element("proof.notice").label.contains("将发送整篇正文"))
        capture("proof-whole")
        press(element("proof.close"))
        press(element("journal.check"))
        XCTAssertTrue(element("proof.send").waitForExistence(timeout: 5))
        XCTAssertEqual(element("proof.preview").label, "Yesterday I go home.")
        press(app.buttons["整篇正文"])
        let before = try await journalStatus()
        XCTAssertEqual(before["requests"], 0)
        press(element("proof.send"))
        XCTAssertTrue(element("proof.partial").waitForExistence(timeout: 5))
        XCTAssertTrue(element("proof.reason").label.contains("过去式"))
        XCTAssertEqual(element("proof.change").label, "Yesterday I went home.")
        capture("proof-result")
        press(element("proof.next"))
        XCTAssertTrue(element("proof.reason").label.contains("双写"))
        press(element("proof.prev"))
        press(element("proof.take"))
        press(element("proof.take"))
        XCTAssertTrue(element("proof.reason").label.contains("空格"))
        press(element("proof.undo"))
        XCTAssertTrue(element("proof.reason").label.contains("双写"))
        press(element("proof.skip"))
        press(element("proof.take"))
        XCTAssertTrue(app.staticTexts["表达 · 可以保留"].exists)
        capture("proof-style")
        press(element("proof.skip"))
        XCTAssertTrue(element("proof.done").exists)
        press(element("proof.back"))
        let after = "Yesterday I go home. We stoped, too.\n\nYesterday I went home. We returned back late."
        XCTAssertEqual(element("journal.body").value as? String, after)
        press(element("journal.undo"))
        XCTAssertEqual(element("journal.body").value as? String, after.replacingOccurrences(of: ", too", with: ",too"))
        press(element("journal.redo"))
        XCTAssertEqual(element("journal.body").value as? String, after)
        press(element("journal.back"))
        press(element("tools.journal"))
        XCTAssertTrue(element("journal.body").waitForExistence(timeout: 6))
        XCTAssertEqual(element("journal.body").value as? String, after)
        let status = try await journalStatus()
        XCTAssertEqual(status["requests"], 1)
        XCTAssertEqual(status["bodyChecks"], 1)
        XCTAssertGreaterThan(status["version"] ?? 0, 1)
    }

    func testJournalProofRetryOnlyOnConfirmAndAdvance() async throws {
        try await openProof("failure")
        press(element("proof.send"))
        XCTAssertTrue(element("proof.failure").waitForExistence(timeout: 4))
        capture("proof-error")
        press(element("proof.retry"))
        XCTAssertTrue(element("proof.send").exists)
        let first = try await journalStatus()
        XCTAssertEqual(first["requests"], 1)
        press(element("proof.send"))
        XCTAssertTrue(element("proof.done").waitForExistence(timeout: 4))
        XCTAssertEqual(element("proof.done").label, "没有发现明显问题")
        press(element("proof.advance"))
        XCTAssertEqual(element("proof.preview").label, "We stoped,too.")
        press(element("proof.close"))
        let status = try await journalStatus()
        XCTAssertEqual(status["requests"], 2)
        XCTAssertEqual(status["bodyChecks"], 0)
        XCTAssertEqual(status["version"], 1)
    }

    func testJournalProofCancelIgnoresLateResult() async throws {
        try await openProof("late")
        press(element("proof.send"))
        press(element("proof.cancel"))
        press(element("journal.check"))
        XCTAssertTrue(element("proof.send").waitForExistence(timeout: 4))
        XCTAssertFalse(element("proof.take").waitForExistence(timeout: 3.2))
        XCTAssertEqual(element("proof.preview").label, "Yesterday I go home.")
        let status = try await journalStatus()
        XCTAssertEqual(status["requests"], 1)
        XCTAssertEqual(status["version"], 1)
    }

    func testJournalProofConflictDismissesResults() async throws {
        try await openProof("conflict")
        press(element("proof.send"))
        press(element("proof.take"))
        XCTAssertTrue(element("proof.done").exists)
        XCTAssertTrue(element("proof.done").waitForNonExistence(timeout: 7))
        XCTAssertFalse(element("journal.check").isEnabled)
        XCTAssertTrue(app.staticTexts["其他设备已更新，当前文字尚未同步"].exists)
    }

    func testJournalProofSessionExpiry() async throws {
        try await openProof("expired")
        press(element("proof.send"))
        XCTAssertTrue(element("access.user").waitForExistence(timeout: 5))
        XCTAssertFalse(element("proof.preview").exists)
        XCTAssertFalse(element("journal.body").exists)
        XCTAssertFalse(element("proof.take").exists)
    }

    func testJournalConsentReplaceUndoAndReopen() async throws {
        _ = try await journalStatus(reset: true)
        launch()
        press(app.tabBars.buttons["工具"])
        press(element("tools.journal"))
        let editor = element("journal.body")
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        let before = "We followed a 曲折 road. We arrived at noon."
        let after = "We followed a winding road. We arrived at noon."
        XCTAssertEqual(editor.value as? String, before)
        press(element("journal.preview"))
        XCTAssertTrue(element("journal.request").waitForExistence(timeout: 4))
        capture("journal-preview")
        press(element("journal.close"))
        let status = try await journalStatus()
        XCTAssertEqual(status["requests"], 0)
        XCTAssertEqual(status["version"], 1)
        press(element("journal.preview"))
        press(element("journal.request"))
        XCTAssertTrue(element("journal.choice.0").waitForExistence(timeout: 6))
        capture("journal-suggestions")
        press(element("journal.choice.0"))
        let applied = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", after), object: editor)
        await fulfillment(of: [applied], timeout: 5)
        press(element("journal.undo"))
        XCTAssertEqual(editor.value as? String, before)
        press(element("journal.redo"))
        XCTAssertEqual(editor.value as? String, after)
        press(element("journal.back"))
        press(element("tools.journal"))
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        XCTAssertEqual(editor.value as? String, after)
        let end = try await journalStatus()
        XCTAssertEqual(end["requests"], 1)
        XCTAssertGreaterThan(end["version"] ?? 0, 1)
        capture("journal-reopened")
    }

    func testJournalTapChineseAndTypingNeverAutoSend() async throws {
        _ = try await journalStatus(reset: true, leadingWord: true)
        launch()
        press(app.tabBars.buttons["工具"])
        press(element("tools.journal"))
        let editor = element("journal.body")
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        // The first letter in this fixture sits inside a 20 pt text inset.
        editor.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 28, dy: 22)).tap()
        guard element("journal.request").waitForExistence(timeout: 4) else {
            XCTFail("点按中文标记后未打开句子预览")
            return
        }
        XCTAssertTrue(app.staticTexts["这篇日记只有一句，发送范围包括全部正文。"].exists)
        press(element("journal.close"))
        press(editor)
        editor.typeText(" I arrived at dusk.")
        let edited = try XCTUnwrap(editor.value as? String)
        XCTAssertTrue(edited.contains("arrived at dusk"))
        var status = try await journalStatus()
        for _ in 0..<10 where status["version"] == 1 {
            try await Task.sleep(for: .milliseconds(400))
            status = try await journalStatus()
        }
        XCTAssertEqual(status["requests"], 0)
        XCTAssertGreaterThan(status["version"] ?? 0, 1)
        press(element("journal.back"))
        press(element("tools.journal"))
        XCTAssertTrue(editor.waitForExistence(timeout: 6))
        XCTAssertEqual(editor.value as? String, edited)
    }

    func testJournalPreservesDesktopFormatting() async throws {
        _ = try await journalStatus(reset: true, readOnly: true)
        launch()
        press(app.tabBars.buttons["工具"])
        press(element("tools.journal"))
        XCTAssertTrue(element("journal.readonly").waitForExistence(timeout: 6))
        XCTAssertFalse(element("journal.body").exists)
        XCTAssertFalse(element("journal.save").exists)
        XCTAssertFalse(element("journal.preview").exists)
        XCTAssertFalse(element("journal.check").exists)
        press(element("journal.back"))
        let status = try await journalStatus()
        XCTAssertEqual(status["requests"], 0)
        XCTAssertEqual(status["version"], 1)
    }

    private func setUpInbox(_ scene: String) async throws {
        let url = URL(string: "http://127.0.0.1:48197/__test/inbox?scene=" + scene)!
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        let (_, response) = try await URLSession.shared.data(for: request)
        XCTAssertEqual((response as? HTTPURLResponse)?.statusCode, 200)
    }

    private func openInbox() {
        launch()
        press(app.tabBars.buttons["我的"])
        press(element("account.messages"))
        XCTAssertTrue(app.navigationBars["消息通知"].waitForExistence(timeout: 5))
    }

    private func assertHomeUnread(_ expected: String) {
        let bell = element("home.messages")
        XCTAssertTrue(bell.waitForExistence(timeout: 5))
        let match = app.buttons.matching(NSPredicate(format: "identifier == %@ AND value == %@", "home.messages", expected))
        XCTAssertTrue(match.firstMatch.waitForExistence(timeout: 5), "Expected \(expected), received \(bell.value ?? "nil")")
        XCTAssertGreaterThanOrEqual(bell.frame.width, 44)
        XCTAssertGreaterThanOrEqual(bell.frame.height, 44)
        XCTAssertTrue(bell.isHittable)
        XCTAssertTrue(element("home.notes").isHittable)
        XCTAssertFalse(bell.frame.intersects(element("home.notes").frame))
    }

    func testInboxHomeAndAccount() async throws {
        try await setUpInbox("populated")
        launch()
        assertHomeUnread("3 条未读")
        XCTAssertFalse(element("home.jobs").exists)
        XCTAssertNotEqual(app.tabBars.buttons["我的"].value as? String, "3")
        capture("home-unread")
        press(element("home.messages"))
        let first = element("inbox.row.51")
        XCTAssertTrue(first.waitForExistence(timeout: 5))
        capture("home-list")
        press(first)
        XCTAssertTrue(element("inbox.body").waitForExistence(timeout: 5))
        press(element("inbox.dismiss"))
        XCTAssertEqual(first.value as? String, "已读")
        press(app.navigationBars["消息通知"].buttons.firstMatch)
        assertHomeUnread("2 条未读")
        press(app.tabBars.buttons["我的"])
        XCTAssertTrue(element("account.messages").waitForExistence(timeout: 5))
        capture("profile-unread")
        press(element("account.messages"))
        XCTAssertTrue(first.waitForExistence(timeout: 5))
        XCTAssertEqual(first.value as? String, "已读")
        press(element("inbox.readAll"))
        XCTAssertTrue(element("inbox.readAll").waitForNonExistence(timeout: 5))
        press(app.navigationBars["消息通知"].buttons.firstMatch)
        press(app.tabBars.buttons["学习"])
        assertHomeUnread("没有未读消息")
        capture("home-read")
        try await setUpInbox("empty")
    }

    func testInboxHomeProgress() async throws {
        try await setUpInbox("pending")
        launch()
        assertHomeUnread("3 条未读")
        let progress = element("home.jobs")
        XCTAssertTrue(progress.waitForExistence(timeout: 5))
        XCTAssertTrue((progress.value as? String)?.contains("3 / 8") == true)
        capture("home-progress")
        press(progress)
        XCTAssertTrue(app.navigationBars["任务中心"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Campus tour"].waitForExistence(timeout: 5))
        try await setUpInbox("populated")
        press(app.navigationBars["任务中心"].buttons.firstMatch)
        XCTAssertTrue(progress.waitForNonExistence(timeout: 10))
        assertHomeUnread("3 条未读")
        try await setUpInbox("empty")
    }

    func testInboxManyPages() async throws {
        try await setUpInbox("many")
        launch()
        assertHomeUnread("47 条未读")
        capture("home-many")
        press(element("home.messages"))
        XCTAssertTrue(element("inbox.row.47").waitForExistence(timeout: 5))
        func scrollTo(_ row: XCUIElement) {
            for _ in 0..<7 {
                if row.exists && row.isHittable { return }
                app.swipeUp(velocity: .fast)
            }
            XCTAssertTrue(row.isHittable)
        }
        for boundary in [27, 7] {
            let more = element("inbox.more")
            scrollTo(more)
            press(more)
            XCTAssertTrue(element("inbox.row.\(boundary)").waitForExistence(timeout: 5))
        }
        let last = element("inbox.row.1")
        scrollTo(last)
        XCTAssertFalse(element("inbox.more").exists)
        capture("inbox-last")
        press(last)
        let body = element("inbox.body")
        XCTAssertTrue(body.waitForExistence(timeout: 5))
        XCTAssertEqual(body.label, "第 47 条练习内容")
        press(element("inbox.dismiss"))
        XCTAssertTrue(last.isHittable)
        XCTAssertEqual(last.value as? String, "已读")
        press(app.navigationBars["消息通知"].buttons.firstMatch)
        assertHomeUnread("46 条未读")
        try await setUpInbox("empty")
    }

    func testInboxBrowseAndRead() async throws {
        try await setUpInbox("populated")
        openInbox()
        let first = element("inbox.row.51")
        XCTAssertTrue(first.waitForExistence(timeout: 7))
        XCTAssertEqual(first.value as? String, "未读")
        XCTAssertTrue(first.label.contains("at an early stage"))
        XCTAssertTrue(element("inbox.readAll").exists)
        capture("inbox-list")
        press(first)
        let body = element("inbox.body")
        XCTAssertTrue(body.waitForExistence(timeout: 5))
        XCTAssertTrue(body.label.contains("时间关系相近"))
        capture("inbox-detail")
        press(element("inbox.dismiss"))
        XCTAssertEqual(first.value as? String, "已读")
        let filter = app.segmentedControls.firstMatch
        press(filter.buttons.element(boundBy: 1))
        XCTAssertTrue(element("inbox.row.50").waitForExistence(timeout: 5))
        XCTAssertFalse(first.exists)
        let older = element("inbox.row.45")
        XCTAssertTrue(older.waitForExistence(timeout: 5))
        XCTAssertFalse(element("inbox.more").exists)
        capture("inbox-unread")
        press(older)
        XCTAssertTrue(body.waitForExistence(timeout: 5))
        capture("inbox-long")
        press(element("inbox.dismiss"))
        press(element("inbox.readAll"))
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS '没有未读消息'")).firstMatch.waitForExistence(timeout: 5))
        XCTAssertFalse(element("inbox.readAll").exists)
        capture("inbox-done")
        press(filter.buttons.element(boundBy: 0))
        XCTAssertTrue(first.waitForExistence(timeout: 4))
        XCTAssertEqual(first.value as? String, "已读")
        app.swipeUp()
        XCTAssertTrue(older.waitForExistence(timeout: 5))
        XCTAssertFalse(element("inbox.more").exists)
        try await setUpInbox("empty")
    }

    func testInboxEmpty() async throws {
        try await setUpInbox("empty")
        openInbox()
        let empty = app.staticTexts.matching(NSPredicate(format: "label CONTAINS '暂无消息'")).firstMatch
        XCTAssertTrue(empty.waitForExistence(timeout: 5))
        XCTAssertFalse(element("inbox.readAll").exists)
        XCTAssertFalse(app.segmentedControls.firstMatch.exists)
        capture("inbox-empty")
    }

    func testInboxLargeText() async throws {
        try await setUpInbox("populated")
        launch(extraArguments: ["-UIPreferredContentSizeCategoryName","UICTContentSizeCategoryAccessibilityM"])
        assertHomeUnread("3 条未读")
        capture("home-large")
        press(element("home.messages"))
        let first = element("inbox.row.51")
        XCTAssertTrue(first.waitForExistence(timeout: 5))
        capture("inbox-large")
        press(first)
        XCTAssertTrue(element("inbox.body").waitForExistence(timeout: 5))
        capture("inbox-large-detail")
        press(element("inbox.dismiss"))
        try await setUpInbox("empty")
    }

    func testInboxRecovery() async throws {
        try await setUpInbox("offline")
        openInbox()
        let reload = app.buttons["重新加载"]
        XCTAssertTrue(reload.waitForExistence(timeout: 5))
        capture("inbox-retry")
        press(reload)
        let first = element("inbox.row.51")
        XCTAssertTrue(first.waitForExistence(timeout: 5))
        try await setUpInbox("readError")
        press(first)
        let retry = element("inbox.retry")
        XCTAssertTrue(retry.waitForExistence(timeout: 5))
        press(retry)
        XCTAssertTrue(retry.waitForNonExistence(timeout: 5))
        press(element("inbox.dismiss"))
        XCTAssertEqual(first.value as? String, "已读")
        try await setUpInbox("empty")
    }

    func testInboxReadAllRetry() async throws {
        try await setUpInbox("allError")
        openInbox()
        let first = element("inbox.row.51")
        XCTAssertTrue(first.waitForExistence(timeout: 5))
        press(element("inbox.readAll"))
        let retry = app.buttons["重试全部已读"]
        XCTAssertTrue(retry.waitForExistence(timeout: 5))
        XCTAssertEqual(first.value as? String, "未读")
        XCTAssertFalse(app.buttons["重新加载"].exists)
        press(retry)
        XCTAssertTrue(retry.waitForNonExistence(timeout: 5))
        XCTAssertTrue(element("inbox.readAll").waitForNonExistence(timeout: 5))
        XCTAssertEqual(first.value as? String, "已读")
        try await setUpInbox("empty")
    }

    func testABWalkthrough() {
        launch()
        capture("home")
        press(element("home.notes"))
        XCTAssertTrue(app.navigationBars["知识笔记"].waitForExistence(timeout:5))
        press(app.navigationBars["知识笔记"].buttons.firstMatch)
        press(app.tabBars.buttons["词库"])
        XCTAssertTrue(element("library.title").waitForExistence(timeout:5))
        capture("library")
        press(element("library.practice"))
        press(app.buttons["全选已加载"])
        XCTAssertTrue(app.staticTexts["已选 2"].waitForExistence(timeout:4))
        capture("selectedWords")
        press(app.buttons["取消全选"])
        XCTAssertTrue(app.staticTexts["已选 0"].waitForExistence(timeout:4))
        press(app.buttons["完成"])
        press(app.tabBars.buttons["我的"])
        XCTAssertTrue(element("account.logout").waitForExistence(timeout:5))
        capture("profile")
        press(element("account.profile"))
        XCTAssertTrue(element("profile.name").waitForExistence(timeout:5))
        capture("editProfile")
        press(app.navigationBars["个人资料"].buttons.firstMatch)
        press(element("account.messages"))
        XCTAssertTrue(app.navigationBars["消息通知"].waitForExistence(timeout:5))
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format:"label CONTAINS '暂无消息'")).firstMatch.waitForExistence(timeout:5))
        XCTAssertFalse(app.buttons["全部已读"].exists)
        capture("inbox")
        press(app.navigationBars["消息通知"].buttons.firstMatch)
        press(element("account.password"))
        XCTAssertTrue(app.navigationBars["修改密码"].waitForExistence(timeout:5))
        XCTAssertFalse(element("account.updatePassword").isEnabled)
        capture("password")
        press(app.tabBars.buttons["工具"])
        press(element("tools.reading"))
        XCTAssertTrue(app.navigationBars["阅读练习"].waitForExistence(timeout:5))
        capture("reading")
        press(app.tabBars.buttons["学习"])
        press(element("home.learn"))
        XCTAssertTrue(app.buttons["开始学习"].waitForExistence(timeout:5))
        capture("studySetup")
    }
    func testTools() {
        launch()
        press(app.tabBars.buttons["工具"])
        XCTAssertTrue(element("tools.listening").waitForExistence(timeout: 6))
        capture("tools")
        let ids = ["listening", "reading", "jobs", "lookup", "bulkImport", "review", "map",
                   "journal", "scenes", "intensive", "notes", "books", "history", "overwrites"]
        for id in ids {
            let button = element("tools." + id)
            if !button.exists { app.swipeUp() }
            XCTAssertTrue(button.exists, "Missing tool: " + id)
            XCTAssertGreaterThanOrEqual(button.frame.height, 44)
            XCTAssertGreaterThanOrEqual(button.frame.width, 44)
        }
        press(element("tools.reading"))
        XCTAssertTrue(app.navigationBars["阅读练习"].waitForExistence(timeout: 5))
        capture("reading")
        XCTAssertTrue(app.segmentedControls.buttons["自主练习"].exists)
        XCTAssertTrue(app.segmentedControls.buttons["雅思考试"].exists)
        press(app.tabBars.buttons["学习"])
        press(element("home.tools"))
        press(element("tools.jobs"))
        XCTAssertTrue(app.navigationBars["任务中心"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Campus tour"].waitForExistence(timeout: 5))
    }
    func testToolDestinations() {
        // Match the app's Settings > Appearance choice for this launch only.
        launch(extraArguments: ["-appearance", "2"])
        press(element("home.tools"))
        XCTAssertTrue(element("tools.listening").waitForExistence(timeout: 5))
        capture("toolsDark")
        let destinations = [
            ("listening","雅思听力"), ("lookup","AI 查词"), ("bulkImport","批量导入"),
            ("review","默写复习"), ("map","记忆地图"), ("scenes","场景听力"),
            ("intensive","文章精读"), ("notes","知识笔记"), ("books","复习手册"),
            ("history","默写记录"), ("overwrites","覆盖统计")
        ]
        for (id, title) in destinations {
            let button = element("tools." + id)
            if !button.exists || !button.isHittable { app.swipeUp() }
            press(button)
            XCTAssertTrue(app.navigationBars[title].waitForExistence(timeout: 5), "Destination: " + id)
            capture("page-" + id)
            press(app.navigationBars[title].buttons.firstMatch)
        }
    }
    func testToolsLargeText() {
        launch(extraArguments: ["-UIPreferredContentSizeCategoryName","UICTContentSizeCategoryAccessibilityM"])
        press(app.tabBars.buttons["工具"])
        let primary = element("tools.listening")
        XCTAssertTrue(primary.waitForExistence(timeout: 5))
        XCTAssertGreaterThanOrEqual(element("tools.reading").frame.minY, primary.frame.maxY)
        capture("toolsLarge")
        let last = element("tools.overwrites")
        for _ in 0..<6 {
            if last.exists && last.isHittable { break }
            app.swipeUp()
        }
        XCTAssertTrue(last.isHittable)
        capture("toolsBottom")
        press(last)
        XCTAssertTrue(app.navigationBars["覆盖统计"].waitForExistence(timeout: 5))
    }
    func testHistory() {
        launch(extraArguments: ["-appearance","2"])
        press(element("home.review"))
        XCTAssertTrue(app.buttons["开始默写"].waitForExistence(timeout:6))
        capture("page-review")
        press(app.buttons["默写记录"])
        let record = element("history.session.42")
        XCTAssertTrue(record.waitForExistence(timeout:6))
        capture("page-history")
        press(record)
        XCTAssertTrue(app.navigationBars["默写详情"].waitForExistence(timeout:5))
        XCTAssertTrue(app.staticTexts["serendipity"].waitForExistence(timeout:5))
        capture("historyDetail")
    }
    func testDictation() {
        launch()
        press(element("home.review"))
        XCTAssertTrue(app.buttons["开始默写"].waitForExistence(timeout:6))
        capture("reviewSetup")
        press(app.buttons["开始默写"])
        enter("words.dictation.answer","serendipity")
        XCTAssertFalse(app.tabBars.firstMatch.exists)
        capture("dictation")
        press(app.buttons["下一题"])
        enter("words.dictation.answer","wander")
        press(app.buttons["交卷"])
        press(app.buttons["确认交卷"])
        XCTAssertTrue(app.navigationBars["学习回顾"].waitForExistence(timeout:6))
        capture("review")
    }
    func testAccountAndRestore() {
        launch()
        capture("home")
        app.terminate()
        app.launch()
        XCTAssertTrue(element("home.messages").waitForExistence(timeout:7))
        XCTAssertFalse(element("home.jobs").exists)
        press(app.tabBars.buttons["我的"])
        press(app.buttons["任务中心"])
        XCTAssertTrue(app.navigationBars["任务中心"].waitForExistence(timeout:5))
        XCTAssertTrue(app.staticTexts["Campus tour"].waitForExistence(timeout:6))
        capture("tasks")
    }
    func testLogout() {
        launch()
        press(app.tabBars.buttons["我的"])
        press(element("account.logout"))
        press(app.buttons["确认退出"])
        XCTAssertTrue(element("access.user").waitForExistence(timeout:5))
        app.terminate()
        app.launch()
        XCTAssertTrue(element("access.user").waitForExistence(timeout:5))
        press(app.buttons["注册账号"])
        XCTAssertTrue(app.staticTexts["创建账号"].waitForExistence(timeout:4))
        capture("signup")
        press(app.buttons["已有账号，去登录"])
        press(app.buttons["忘记密码？"])
        XCTAssertTrue(app.staticTexts["找回密码"].waitForExistence(timeout:4))
        capture("recovery")
        press(app.buttons["返回登录"])
        XCTAssertTrue(element("access.user").waitForExistence(timeout:5))
    }
    private func showLibrary(_ arguments: [String] = []) {
        launch(extraArguments: arguments)
        press(app.tabBars.buttons["词库"])
        XCTAssertTrue(element("library.entry.1").waitForExistence(timeout:7))
    }
    private func openAddWord() {
        press(element("library.add"))
        XCTAssertTrue(app.buttons["批量导入"].waitForExistence(timeout:5))
        press(app.buttons["添加词条"])
        XCTAssertTrue(app.navigationBars["添加词条"].waitForExistence(timeout:5))
    }
    func testLibraryChanges() {
        showLibrary()
        let term = "afterglow"
        let row = app.buttons.matching(NSPredicate(format:"label CONTAINS[c] %@ AND identifier BEGINSWITH 'library.entry.'", term)).firstMatch
        openAddWord()
        XCTAssertTrue(element("editor.spelling").waitForExistence(timeout:5))
        XCTAssertFalse(app.buttons["editor.save"].isEnabled)
        enter("editor.spelling",term)
        enter("editor.meaning","glow after sunset")
        capture("filled")
        press(app.buttons["editor.save"])
        XCTAssertTrue(row.waitForExistence(timeout:7))
        press(row)
        XCTAssertTrue(app.navigationBars["词条详情"].waitForExistence(timeout:5))
        press(element("word.level.2"))
        XCTAssertTrue(element("word.level.2").wait(for:\.isSelected, toEqual:true,timeout:5))
        press(app.buttons["编辑"])
        enter("editor.phonetic","/test/")
        press(app.buttons["editor.save"])
        XCTAssertTrue(app.staticTexts["/test/"].waitForExistence(timeout:6))
        press(app.navigationBars["词条详情"].buttons.firstMatch)
        XCTAssertTrue(row.waitForExistence(timeout:5))
        press(element("library.level.0"))
        XCTAssertTrue(row.waitForNonExistence(timeout:4))
        press(element("library.level.2"))
        XCTAssertTrue(row.waitForExistence(timeout:5))
        press(row)
        press(element("word.level.1"))
        XCTAssertTrue(element("word.level.1").wait(for:\.isSelected, toEqual:true, timeout:5))
        press(app.navigationBars["词条详情"].buttons.firstMatch)
        XCTAssertTrue(row.waitForNonExistence(timeout:5))
        press(element("library.level.-1"))
        enter("library.search",term)
        XCTAssertTrue(row.waitForExistence(timeout:7))
        capture("search")
        press(row)
        press(app.buttons["编辑"])
        XCTAssertTrue(app.navigationBars["编辑词条"].waitForExistence(timeout:5))
        let remove = element("word.detail.delete")
        for _ in 0..<3 where !remove.isHittable { app.swipeUp() }
        press(remove)
        press(app.buttons["删除"])
        XCTAssertTrue(element("library.search").waitForExistence(timeout:5))
        XCTAssertTrue(row.waitForNonExistence(timeout:5))
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format:"label CONTAINS '没有匹配的词条'")).firstMatch.waitForExistence(timeout:5))
        capture("empty")
    }
    private func reachSecondPage() throws {
        showLibrary()
        try XCTSkipUnless(element("library.count").label == "54", "仅在分页样例下运行")
        let next = app.buttons["加载更多"]
        for _ in 0..<10 where !next.exists || !next.isHittable {
            app.swipeUp(velocity: .fast)
        }
        press(next)
        let target = element("library.entry.54")
        for _ in 0..<3 where !target.exists || !target.isHittable { app.swipeUp(velocity: .fast) }
        XCTAssertTrue(target.isHittable)
    }
    func testLibraryPageRetention() throws {
        try reachSecondPage()
        let row = element("library.entry.54")
        capture("beforeDetail")
        press(row)
        XCTAssertTrue(app.navigationBars["词条详情"].waitForExistence(timeout: 5))
        capture("detail54")
        press(app.navigationBars["词条详情"].buttons.firstMatch)
        XCTAssertTrue(element("library.title").waitForExistence(timeout: 6))
        XCTAssertFalse(row.waitForNonExistence(timeout: 2), "返回词库时不应丢失第二页")
        XCTAssertTrue(row.isHittable)
        capture("afterDetail")
        XCTAssertLessThanOrEqual(row.frame.maxY, app.tabBars.firstMatch.frame.minY + 2)
    }

    func testLibraryContinuous() {
        showLibrary()
        press(element("library.entry.1"))
        XCTAssertTrue(element("word.next").waitForExistence(timeout: 5))
        XCTAssertFalse(element("word.previous").isEnabled)
        capture("wordDetail")
        press(element("word.next"))
        XCTAssertTrue(app.staticTexts["wander"].waitForExistence(timeout: 4))
        XCTAssertTrue(element("word.previous").isEnabled)
        capture("second")
        press(element("word.previous"))
        XCTAssertTrue(app.staticTexts["serendipity"].waitForExistence(timeout: 4))
        XCTAssertFalse(element("word.previous").isEnabled)
        press(app.navigationBars["词条详情"].buttons.firstMatch)
        XCTAssertTrue(element("library.entry.1").waitForExistence(timeout: 4))
    }

    func testLibraryRecall() {
        showLibrary()
        let first = element("library.entry.1"), second = element("library.entry.2")
        let definition = first.label
        XCTAssertTrue(definition.contains("意外"))
        press(element("library.conceal"))
        XCTAssertFalse(first.label.contains("意外"))
        XCTAssertTrue(first.label.contains("点按查看释义"))
        XCTAssertFalse(second.label.contains("漫步"))
        capture("conceal")
        press(first)
        XCTAssertEqual(first.label, definition)
        XCTAssertFalse(second.label.contains("漫步"))
        capture("reveal")
        press(first)
        XCTAssertTrue(app.navigationBars["词条详情"].waitForExistence(timeout: 5))
        press(app.navigationBars["词条详情"].buttons.firstMatch)
        press(element("library.conceal"))
        XCTAssertTrue(second.label.contains("漫步"))
        press(element("library.conceal"))
        XCTAssertFalse(first.label.contains("意外"))
    }

    func testLibraryBoundary() throws {
        showLibrary()
        try XCTSkipUnless(element("library.count").label == "54", "仅在分页样例下运行")
        let end = element("library.entry.40")
        for _ in 0..<10 where !end.exists || !end.isHittable {
            app.swipeUp(velocity: .fast)
        }
        press(end)
        XCTAssertTrue(app.staticTexts["conservation"].waitForExistence(timeout: 5))
        press(element("word.next"))
        XCTAssertTrue(app.staticTexts["biodiversity"].waitForExistence(timeout: 6))
        capture("boundary")
        press(app.navigationBars["词条详情"].buttons.firstMatch)
        XCTAssertTrue(element("library.title").waitForExistence(timeout: 5))
        XCTAssertTrue(element("library.entry.41").wait(for: \.isHittable, toEqual: true, timeout: 4))
        capture("returned")
    }

    func testLibraryFilteredBoundary() throws {
        showLibrary()
        try XCTSkipUnless(element("library.count").label == "54", "仅在分页样例下运行")
        press(element("library.level.0"))
        XCTAssertTrue(element("library.count").wait(for: \.label, toEqual: "41", timeout: 5))
        let end = element("library.entry.50")
        for _ in 0..<10 where !end.exists || !end.isHittable {
            app.swipeUp(velocity: .fast)
        }
        press(end)
        XCTAssertTrue(app.staticTexts["gradual"].waitForExistence(timeout: 5))
        press(element("word.level.1"))
        XCTAssertTrue(element("word.level.1").wait(for: \.isSelected, toEqual: true, timeout: 5))
        press(element("word.next"))
        XCTAssertTrue(app.staticTexts["recover"].waitForExistence(timeout: 6))
        XCTAssertFalse(element("word.next").isEnabled)
        press(app.navigationBars["词条详情"].buttons.firstMatch)
        XCTAssertTrue(element("library.count").wait(for: \.label, toEqual: "40", timeout: 6))
        XCTAssertTrue(element("library.entry.51").wait(for: \.isHittable, toEqual: true, timeout: 4))
        XCTAssertFalse(end.exists)
        capture("updatedFilter")
        XCTAssertLessThanOrEqual(element("library.entry.51").frame.maxY, app.tabBars.firstMatch.frame.minY + 2)
        // Put the fixture back for repeated, isolated runs.
        press(element("library.level.1"))
        XCTAssertTrue(end.waitForExistence(timeout: 5))
        press(end)
        press(element("word.level.0"))
        XCTAssertTrue(element("word.level.0").wait(for: \.isSelected, toEqual: true, timeout: 5))
    }

    func testLibraryOverview() {
        showLibrary()
        capture("library")
        if element("library.count").label.split(separator:" ").first == "14" {
            for _ in 0..<4 where !element("library.entry.14").isHittable { app.swipeUp() }
            XCTAssertTrue(element("library.entry.13").isHittable)
            capture("longEntries")
            for _ in 0..<4 where !element("library.speak.1").isHittable { app.swipeDown() }
        }
        press(element("library.speak.1"))
        XCTAssertTrue(element("library.title").exists)
        press(element("library.level.0"))
        XCTAssertTrue(element("library.entry.1").waitForExistence(timeout:5))
        XCTAssertFalse(element("library.entry.2").exists)
        capture("filter")
        press(element("library.level.-1"))
        XCTAssertTrue(element("library.entry.2").waitForExistence(timeout:5))
        press(element("library.practice"))
        press(element("library.pick.1"))
        press(element("library.pick.2"))
        XCTAssertTrue(app.staticTexts["已选 2"].waitForExistence(timeout:5))
        capture("selectedWords")
        press(element("library.start"))
        XCTAssertTrue(app.buttons["词卡学习"].waitForExistence(timeout:5))
        capture("practice")
        press(app.buttons["词卡学习"])
        XCTAssertTrue(app.navigationBars["词汇学习"].waitForExistence(timeout:6))
    }
    func testLibraryDark() {
        showLibrary(["-appearance","2"])
        capture("libraryDark")
        press(element("library.entry.1"))
        XCTAssertTrue(app.navigationBars["词条详情"].waitForExistence(timeout:5))
        capture("wordDetailDark")
        press(app.buttons["编辑"])
        XCTAssertTrue(element("editor.spelling").waitForExistence(timeout:5))
        capture("wordEditDark")
        app.swipeUp()
        capture("wordNotesDark")
    }
    func testLibraryLarge() {
        showLibrary(["-UIPreferredContentSizeCategoryName","UICTContentSizeCategoryAccessibilityM"])
        capture("large")
        press(element("library.entry.1"))
        XCTAssertTrue(app.navigationBars["词条详情"].waitForExistence(timeout:5))
        capture("wordDetailLarge")
        press(app.buttons["编辑"])
        XCTAssertTrue(element("editor.meaning").waitForExistence(timeout:5))
        capture("wordEditLarge")
    }
    func testLibraryActions() {
        showLibrary()
        press(element("library.add"))
        XCTAssertTrue(app.buttons["批量导入"].waitForExistence(timeout: 5))
        capture("addMenu")
        press(app.buttons["批量导入"])
        XCTAssertTrue(app.navigationBars["批量导入"].waitForExistence(timeout: 5))
        press(app.navigationBars["批量导入"].buttons.firstMatch)
        enter("library.search", "wander")
        XCTAssertTrue(element("library.entry.2").waitForExistence(timeout: 5))
        XCTAssertFalse(element("library.entry.1").exists)
        capture("highlight")
        press(element("library.entry.2"))
        XCTAssertTrue(app.navigationBars["词条详情"].waitForExistence(timeout: 5))
        XCTAssertFalse(element("word.next").exists)
        press(app.navigationBars["词条详情"].buttons.firstMatch)
        press(element("library.lookup"))
        XCTAssertTrue(app.navigationBars["AI 查词"].waitForExistence(timeout: 5))
        let search = app.textFields.matching(NSPredicate(format: "value == %@", "wander")).firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 5))
        press(app.navigationBars["AI 查词"].buttons.firstMatch)
        press(app.buttons["筛选"])
        XCTAssertTrue(app.navigationBars["筛选词库"].waitForExistence(timeout: 5))
        let books = app.buttons["制作复习手册"]
        if !books.isHittable { app.swipeUp() }
        press(books)
        XCTAssertTrue(app.navigationBars["复习手册"].waitForExistence(timeout: 6))
    }

    func testLibrarySheets() {
        showLibrary()
        press(app.buttons["筛选"])
        XCTAssertTrue(app.navigationBars["筛选词库"].waitForExistence(timeout:5))
        capture("filterWords")
        press(app.buttons["取消"])
        openAddWord()
        capture("addWord")
        press(app.buttons["取消"])
        press(element("library.entry.1"))
        XCTAssertTrue(app.navigationBars["词条详情"].waitForExistence(timeout:5))
        capture("wordDetail")
        press(app.buttons["编辑"])
        XCTAssertTrue(app.navigationBars["编辑词条"].waitForExistence(timeout:5))
        capture("wordEdit")
        press(element("editor.classify"))
        XCTAssertTrue(app.navigationBars["词条设置"].waitForExistence(timeout:5))
        XCTAssertTrue(element("word.kind.0").isSelected)
        XCTAssertTrue(element("word.level.0").isSelected)
        capture("wordClassify")
        press(element("word.kind.1"))
        press(element("word.level.2"))
        XCTAssertTrue(element("word.kind.1").isSelected)
        XCTAssertTrue(element("word.level.2").isSelected)
        press(element("editor.classify.done"))
        XCTAssertTrue(element("editor.save").wait(for:\.isEnabled, toEqual:true, timeout:5))
        press(app.buttons["取消"])
        press(app.buttons["放弃更改"])
        XCTAssertTrue(app.navigationBars["词条详情"].waitForExistence(timeout:5))
        press(app.buttons["编辑"])
        press(element("editor.classify"))
        XCTAssertTrue(app.navigationBars["词条设置"].waitForExistence(timeout:5))
        XCTAssertTrue(element("word.kind.0").isSelected)
        XCTAssertTrue(element("word.level.0").isSelected)
        press(element("editor.classify.done"))
        press(app.buttons["取消"])
        XCTAssertTrue(app.navigationBars["词条详情"].waitForExistence(timeout:5))
    }
    func testListeningForm() {
        launch()
        press(element("home.listening"))
        press(app.buttons["新建材料"])
        XCTAssertTrue(app.navigationBars["新建材料"].waitForExistence(timeout:5))
        capture("newListening")
        press(app.buttons["取消"])
        XCTAssertTrue(element("listening.startAttempt").waitForExistence(timeout:5))
    }
    func testSceneSelection() {
        launch()
        press(element("home.scenes"))
        let quick = app.buttons["快选 2 个"]
        XCTAssertTrue(quick.waitForExistence(timeout:6))
        XCTAssertFalse(element("scene.create").isEnabled)
        press(quick)
        XCTAssertTrue(element("scene.create").isEnabled)
        capture("quickSelection")
        press(app.buttons["清空"])
        XCTAssertFalse(element("scene.create").isEnabled)
        press(app.segmentedControls.buttons["练习记录"])
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format:"label CONTAINS '暂无练习记录'")).firstMatch.waitForExistence(timeout:5))
        capture("sceneHistory")
    }
    private func assertVisiblePlan(above answer: XCUIElement) {
        let plan = app.images.matching(NSPredicate(format:"label BEGINSWITH '地图，地标'")).firstMatch
        XCTAssertTrue(plan.waitForExistence(timeout:3))
        XCTAssertTrue(answer.waitForExistence(timeout:3))
        let rect = app.frame.intersection(plan.frame)
        XCTAssertGreaterThan(rect.height, 135, "地图应在可见区域")
        XCTAssertGreaterThanOrEqual(rect.minY, app.navigationBars.firstMatch.frame.maxY - 3)
        XCTAssertLessThanOrEqual(rect.maxY, answer.frame.minY + 2)
        XCTAssertTrue(answer.isHittable)
    }

    private func openPark() {
        launch()
        press(element("home.listening"))
        let park = app.buttons.matching(identifier:"listening.startAttempt").element(boundBy:1)
        XCTAssertTrue(element("listening.startAttempt").waitForExistence(timeout:7))
        if !park.exists || !park.isHittable { app.swipeUp() }
        press(park)
        XCTAssertTrue(element("listening.play").waitForExistence(timeout:6))
    }

    func testListeningMap() {
        openPark()
        capture("map-top")
        press(element("listening.play"))
        press(app.buttons["第 16 题"])
        capture("map-jump")
        assertVisiblePlan(above:element("listening.answer.16"))
        press(element("listening.answer.16"))
        press(app.buttons["B"])
        press(app.buttons.matching(NSPredicate(format:"label == '上一道地图题'")).firstMatch)
        XCTAssertTrue(element("listening.answer.15").waitForExistence(timeout:3))
        press(app.buttons.matching(NSPredicate(format:"label == '下一道地图题'")).firstMatch)
        XCTAssertEqual(element("listening.answer.16").label, "B")
        press(app.buttons["第 18 题"])
        XCTAssertTrue(element("listening.answer.16").exists)
        press(app.buttons["第 16 题"])
        let plan = app.images.matching(NSPredicate(format:"label CONTAINS 'Fountain'")).firstMatch
        XCTAssertEqual(plan.value as? String, "当前标记 B")
        capture("map-answer")
        press(element("listening.expandMap"))
        XCTAssertTrue(app.buttons["完成"].waitForExistence(timeout:3))
        capture("map-sheet")
        press(element("listening.detail.zoom"))
        capture("map-zoomed")
        press(element("listening.detail.reset"))
        press(app.buttons["完成"])
        press(element("listening.submit"))
        press(element("listening.confirmSubmit"))
        XCTAssertTrue(element("listening.score").waitForExistence(timeout:6))
        press(app.buttons["第 16 题"])
        XCTAssertTrue(app.staticTexts["参考答案   C"].waitForExistence(timeout:3))
        XCTAssertEqual(plan.value as? String, "参考位置 C，选择位置 B")
        XCTAssertTrue(plan.isHittable)
        capture("map-review")
    }

    func testListeningNumberedPlan() {
        openPark()
        press(element("listening.play"))
        press(app.buttons["第 16 题"])
        press(app.buttons["第 18 题"])
        enter("listening.answer.18", "cafe")
        let plan = app.images["地图，地标 Entrance, North"]
        capture("number-input")
        XCTAssertTrue(plan.isHittable)
        XCTAssertEqual(plan.value as? String, "当前标记 18")
        XCTAssertGreaterThanOrEqual(plan.frame.minY, app.navigationBars.firstMatch.frame.maxY - 2)
        press(app.buttons["下一空"])
        XCTAssertTrue(element("listening.answer.19").waitForExistence(timeout:3))
        XCTAssertTrue(app.keyboards.firstMatch.exists)
        app.typeText("shop")
        XCTAssertEqual(element("listening.answer.19").value as? String, "shop")
        press(app.buttons["完成"])
        press(app.buttons["第 20 题"])
        XCTAssertTrue(element("listening.answer.20").isHittable)
        press(app.buttons["第 18 题"])
        XCTAssertEqual(element("listening.answer.18").value as? String, "cafe")
        capture("number-return")
        let detail = app.buttons.matching(identifier:"listening.expandMap").element(boundBy:1)
        press(detail)
        XCTAssertTrue(app.buttons["完成"].waitForExistence(timeout:3))
        let activeField = element("listening.map.answer.18")
        press(activeField)
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout:3))
        app.typeText("s")
        XCTAssertEqual(activeField.value as? String, "cafes")
        XCTAssertTrue(activeField.isHittable)
        XCTAssertLessThanOrEqual(activeField.frame.maxY, app.keyboards.firstMatch.frame.minY)
        capture("number-detail")
        let detailPlan = app.images.matching(identifier:"地图，地标 Entrance, North").allElementsBoundByIndex.first { $0.isHittable }
        XCTAssertNotNil(detailPlan)
        XCTAssertGreaterThanOrEqual(detailPlan?.frame.minY ?? 0, app.buttons["完成"].frame.maxY - 2)
    }

    func testListening() {
        launch()
        press(element("home.listening"))
        XCTAssertTrue(app.navigationBars["雅思听力"].waitForExistence(timeout:6))
        XCTAssertTrue(element("listening.startAttempt").waitForExistence(timeout:7))
        capture("listening")
        press(element("listening.startAttempt"))
        press(element("listening.play"))
        enter("listening.answer.1","Monday")
        capture("answer")
        press(element("listening.submit"))
        press(element("listening.confirmSubmit"))
        XCTAssertTrue(element("listening.score").waitForExistence(timeout:6))
        capture("listening-result")
    }
    func testReadingLargeText() {
        launch(extraArguments: ["-UIPreferredContentSizeCategoryName","UICTContentSizeCategoryAccessibilityM"])
        capture("homeLarge")
        press(app.tabBars.buttons["工具"])
        press(element("tools.reading"))
        let task = element("reading.task.9")
        if !task.waitForExistence(timeout:3) || !task.isHittable { app.swipeUp() }
        press(task)
        press(app.buttons["查看原文"])
        XCTAssertTrue(app.buttons["查看题目"].waitForExistence(timeout:5))
        capture("readingLargeArticle")
        press(app.buttons["查看题目"])
        XCTAssertTrue(element("reading.answer.q1.0").waitForExistence(timeout:5))
        capture("readingLarge")
    }
    func testReading() {
        launch()
        press(element("home.reading"))
        press(element("reading.task.9"))
        press(element("reading.answer.q1.0"))
        XCTAssertFalse(app.tabBars.firstMatch.exists)
        capture("readingPaper")
        press(element("reading.submit"))
        press(app.buttons["确认交卷"])
        XCTAssertTrue(element("reading.score").waitForExistence(timeout:6))
        XCTAssertFalse(app.switches["只看错题"].exists)
        capture("reading-result")
        press(app.navigationBars["作答复盘"].buttons.firstMatch)
        XCTAssertTrue(app.tabBars.buttons["学习"].waitForExistence(timeout:5))
    }
    func testScene() {
        launch()
        press(element("home.scenes"))
        press(element("scene.word.1"))
        press(element("scene.create"))
        capture("sceneReview")
        press(element("scene.ready"))
        press(element("scene.play"))
        enter("scene.answer","serendipity")
        let prompt = app.staticTexts["A case of ____."]
        XCTAssertTrue(prompt.wait(for:\.isHittable, toEqual:true, timeout:4))
        XCTAssertTrue(app.buttons["提交答案"].isHittable)
        capture("sceneTyping")
        press(app.buttons["提交答案"])
        XCTAssertTrue(app.buttons["再练一次"].waitForExistence(timeout:6))
        XCTAssertFalse(app.buttons["下一题"].exists)
        XCTAssertFalse(app.buttons["上一题"].exists)
        capture("scene")
    }
    func testWords() {
        launch()
        press(element("home.learn"))
        capture("studySetup")
        press(app.buttons["开始学习"])
        press(app.buttons.matching(NSPredicate(format:"label BEGINSWITH '朗读'")).firstMatch)
        press(app.buttons["查看释义"])
        XCTAssertFalse(app.tabBars.firstMatch.exists)
        capture("study")
        press(app.buttons["记住了"])
        XCTAssertTrue(app.buttons["查看释义"].waitForExistence(timeout:5))
    }
}
