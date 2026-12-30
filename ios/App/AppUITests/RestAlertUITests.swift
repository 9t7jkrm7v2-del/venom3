import XCTest

/// Starts a short timer, leaves the app, and checks that the phone itself shows the alert.
final class RestAlertUITests: XCTestCase {
    private func shot(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        a.name = name
        a.lifetime = .keepAlways
        add(a)
    }

    func testAlertArrivesAfterLeavingTheApp() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        app.launch()
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout: 120))

        let personal = web.buttons.matching(NSPredicate(format: "label CONTAINS %@", "שימוש אישי בלי מאמן")).firstMatch
        XCTAssertTrue(personal.waitForExistence(timeout: 120), "the app must be usable without an account")
        shot("0-sign-in")
        personal.tap()

        let tools = web.buttons["כל הכלים ←"]
        XCTAssertTrue(tools.waitForExistence(timeout: 120))
        shot("1-home")
        tools.tap()
        let timersTile = web.buttons.matching(NSPredicate(format: "label CONTAINS %@", "טיימרים")).firstMatch
        XCTAssertTrue(timersTile.waitForExistence(timeout: 60))
        timersTile.tap()

        let start = web.buttons["התחל"].firstMatch
        XCTAssertTrue(start.waitForExistence(timeout: 60))
        start.tap() // 1:30 by default
        let allow = springboard.alerts.buttons.element(boundBy: 1)
        XCTAssertTrue(allow.waitForExistence(timeout: 60), "the app must ask for notification permission")
        shot("2-permission")
        allow.tap()

        // Paused time doesn't run out, so a slow machine can't end the timer before we leave the app.
        web.buttons["⏸ השהה"].firstMatch.tap()
        let plus30 = web.buttons["+30s"].firstMatch
        XCTAssertTrue(plus30.waitForExistence(timeout: 30))
        for _ in 0..<3 { plus30.tap() } // the pending alert has to move with the timer
        web.buttons["▶ המשך"].firstMatch.tap()
        shot("3-running")

        XCUIDevice.shared.press(.home)
        let alert = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "המנוחה נגמרה")).firstMatch
        if !alert.waitForExistence(timeout: 200) {
            // the banner only stays for a few seconds; the alert itself is kept in Notification Center
            let top = springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0))
            top.press(forDuration: 0.1, thenDragTo: springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.9)))
            let kept = alert.waitForExistence(timeout: 60)
            shot("4-notification-center")
            XCTAssertTrue(kept, "no alert appeared after leaving the app")
        }
        shot("4-alert")
    }
}
