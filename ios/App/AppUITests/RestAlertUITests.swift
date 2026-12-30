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

        let minus30 = web.buttons["-30s"].firstMatch
        XCTAssertTrue(minus30.waitForExistence(timeout: 30))
        minus30.tap() // the pending alert has to move with the timer
        shot("3-running")

        XCUIDevice.shared.press(.home)
        let banner = springboard.otherElements.matching(NSPredicate(format: "label CONTAINS %@", "המנוחה נגמרה")).firstMatch
        XCTAssertTrue(banner.waitForExistence(timeout: 90), "no alert appeared after leaving the app")
        shot("4-alert")
    }
}
