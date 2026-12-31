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
        // The timer is already counting when the app opens. GitHub's simulator is far too slow to
        // walk through a whole web page by accessibility, so the test only touches the phone's own screens.
        app.launchEnvironment["REST_TEST_SECONDS"] = "300"
        app.launch()

        let allow = springboard.alerts.buttons.element(boundBy: 1)
        XCTAssertTrue(allow.waitForExistence(timeout: 200), "the app must ask for notification permission")
        shot("1-permission")
        allow.tap()
        sleep(20)
        shot("2-running")

        XCUIDevice.shared.press(.home)
        let alert = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "המנוחה נגמרה")).firstMatch
        if !alert.waitForExistence(timeout: 400) {
            // the banner only stays for a few seconds; the alert itself is kept in Notification Center
            let top = springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0))
            top.press(forDuration: 0.1, thenDragTo: springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.9)))
            let kept = alert.waitForExistence(timeout: 60)
            shot("4-notification-center")
            app.activate(); sleep(15) // lets the app write down what the phone has planned or delivered
            XCTAssertTrue(kept, "no alert appeared after leaving the app")
        }
        shot("4-alert")
    }
}
