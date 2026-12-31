import SwiftUI
import Capacitor
import WebKit
import UserNotifications

/// Registers the plugins that live in this app (npm plugins register themselves).
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(HealthStepsPlugin())
        #if DEBUG
        startTimerForTest()
        #endif
    }

    #if DEBUG
    /// Only in test builds: opens the timers screen with a rest already counting, as if it was started there.
    private func startTimerForTest() {
        guard let seconds = ProcessInfo.processInfo.environment["REST_TEST_SECONDS"].flatMap(Int.init) else { return }
        let js = """
        if (!sessionStorage.getItem('restTest')) {
          sessionStorage.setItem('restTest', '1');
          localStorage.setItem('venom.auth.skip', '1');
          const ms = \(seconds) * 1000;
          localStorage.setItem('venom.timers.v1', JSON.stringify({ manual: { mode: 'countdown', running: true, endAt: Date.now() + ms, duration: ms } }));
          location.hash = '#/more/timers';
        }
        """
        // What the phone itself has planned, written to a file the test run can print.
        let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("rest-alert.log")
        var lines = "", last = ""
        Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in
            let center = UNUserNotificationCenter.current(), front = UIApplication.shared.applicationState == .active
            center.getNotificationSettings { s in center.getPendingNotificationRequests { p in center.getDeliveredNotifications { d in
                let planned = p.map { "\($0.identifier) after \(Int(($0.trigger as? UNTimeIntervalNotificationTrigger)?.timeInterval ?? -1))s" }
                let now = "in front \(front) permission \(s.authorizationStatus.rawValue) planned \(planned) delivered \(d.map { $0.request.identifier })"
                guard now != last else { return } // only the changes
                last = now
                lines += "\(Date()) \(now)\n"
                try? lines.write(to: file, atomically: true, encoding: .utf8)
            } } }
        }
        webView?.configuration.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
    #endif

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        MainViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
