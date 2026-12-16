import XCTest

/// The path App Review takes through the app, end to end, against a
/// developer's server: the studio's work without a code, then a project with
/// one — pictures, an approval, a change request, a message, leaving.
///
/// It changes the project it signs in to (answers two approvals, sends a
/// message), so it is for a demo project only.
final class ReviewPathTests: XCTestCase {
    private let app = XCUIApplication()
    private var base: String { ProcessInfo.processInfo.environment["NEON_BASE"] ?? "http://localhost:3020" }
    private var code: String { ProcessInfo.processInfo.environment["NEON_CODE"] ?? "" }

    override func setUp() {
        continueAfterFailure = false
    }

    private func launch(fresh: Bool) {
        app.launchArguments = ["-neonBaseURL", base, "-neonLang", "en"] + (fresh ? ["-neonFresh", "YES"] : [])
        app.launch()
    }

    private func see(_ element: XCUIElement, _ what: String, timeout: TimeInterval = 15, line: UInt = #line) {
        XCTAssertTrue(element.waitForExistence(timeout: timeout), "\(what) did not appear", line: line)
    }

    private func labelled(_ text: String) -> NSPredicate { NSPredicate(format: "label CONTAINS[c] %@", text) }

    func testTheWholePath() throws {
        try XCTSkipIf(code.isEmpty, "Give the demo project's code: TEST_RUNNER_NEON_CODE=XXXX-XXXX")

        // 1 · Without a code: the studio's work.
        launch(fresh: true)
        let teaser = app.buttons.matching(labelled("See what NEON designs")).firstMatch
        see(teaser, "the way to NEON's work")
        teaser.tap()
        see(app.staticTexts["Selected work"], "the portfolio")
        let project = app.buttons.matching(labelled("photos")).firstMatch
        see(project, "a portfolio project")
        project.tap()
        see(app.staticTexts["Let's design your space."].firstMatch, "the project's page", timeout: 20)
        // The first picture, full screen and back.
        let picture = app.scrollViews.buttons.firstMatch
        see(picture, "a photo")
        picture.tap()
        let close = app.buttons["Close"].firstMatch
        see(close, "the picture viewer")
        close.tap()
        app.navigationBars.buttons.firstMatch.tap()
        see(app.staticTexts["Selected work"], "the portfolio again")
        app.navigationBars.buttons.firstMatch.tap()

        // 2 · The code.
        let field = app.textFields["Project code"]
        see(field, "the code field")
        field.tap()
        field.typeText(code.replacingOccurrences(of: "-", with: ""))
        app.buttons["Open my project"].tap()
        let tabs = app.tabBars.firstMatch
        see(tabs.buttons["Gallery"], "the project", timeout: 25)

        // 3 · Pictures, and the viewer turned on its side.
        tabs.buttons["Gallery"].tap()
        see(app.staticTexts["Design Gallery"], "the gallery")
        let render = app.scrollViews.buttons.matching(NSPredicate(format: "NOT (label IN %@)", ["All"])).element(boundBy: 6)
        see(render, "a render")
        render.tap()
        see(close, "the picture viewer")
        XCUIDevice.shared.orientation = .landscapeLeft
        sleep(2)
        XCTAssertTrue(close.exists || app.otherElements.firstMatch.exists)
        XCUIDevice.shared.orientation = .portrait
        sleep(2)
        if !close.exists { app.tap() }
        see(close, "the viewer's close button")
        close.tap()

        // 4 · Approve one design, ask for changes on another.
        // A tap made while the viewer is still sliding away is not delivered, so ask twice.
        tabs.buttons["Approvals"].tap()
        if !app.staticTexts["Design Approvals"].waitForExistence(timeout: 4) { tabs.buttons["Approvals"].tap() }
        see(app.staticTexts["Design Approvals"], "the approvals")
        let approve = app.buttons["Approve Design"].firstMatch
        see(approve, "a pending approval")
        let pendingBefore = app.buttons.matching(NSPredicate(format: "label == %@", "Approve Design")).count
        approve.tap()
        let confirm = app.buttons["Confirm Approval"]
        see(confirm, "the approval sheet")
        confirm.tap()
        XCTAssertTrue(confirm.waitForNonExistence(timeout: 20), "the approval was not accepted")
        sleep(1)
        XCTAssertEqual(app.buttons.matching(NSPredicate(format: "label == %@", "Approve Design")).count, pendingBefore - 1)

        let change = app.buttons["Request Changes"].firstMatch
        see(change, "a second pending approval")
        change.tap()
        let send = app.buttons["Send to NEON"].firstMatch
        see(send, "the change sheet")
        XCTAssertFalse(send.isEnabled, "a change request with nothing written must not be sendable")
        let note = app.textFields.element(boundBy: 1)
        note.tap()
        note.typeText("Please make the headboard wall lighter.")
        send.tap()
        XCTAssertTrue(send.waitForNonExistence(timeout: 20), "the change request was not accepted")
        see(app.staticTexts["Please make the headboard wall lighter."], "the note on the card")

        // 5 · A message to the studio.
        tabs.buttons["Messages"].tap()
        let box = app.textFields["Message NEON…"].firstMatch
        see(box, "the message box")
        box.tap()
        let words = "Review path \(Int(Date().timeIntervalSince1970) % 100000)"
        box.typeText(words)
        app.buttons["Send to NEON"].firstMatch.tap()
        see(app.staticTexts[words], "the sent message")

        // 6 · Closed and opened again: still the client's project, no code asked.
        app.terminate()
        launch(fresh: false)
        see(app.tabBars.firstMatch.buttons["Gallery"], "the project after reopening", timeout: 25)

        // 7 · The menu: Arabic and back, then leaving.
        app.buttons["Menu"].firstMatch.tap()
        let arabic = app.buttons["العربية"].firstMatch
        see(arabic, "the menu")
        arabic.tap()
        sleep(2)
        let english = app.buttons["English"].firstMatch
        if !english.exists { app.buttons["القائمة"].firstMatch.tap() }
        see(english, "the language buttons in Arabic")
        english.tap()
        sleep(2)
        if !app.buttons["Leave this project"].exists { app.buttons["Menu"].firstMatch.tap() }
        let leave = app.buttons["Leave this project"]
        see(leave, "the way out")
        leave.tap()
        let sure = app.buttons["Leave"].firstMatch
        see(sure, "the confirmation")
        sure.tap()
        see(app.buttons["Open my project"], "the code screen after leaving")
    }
}
