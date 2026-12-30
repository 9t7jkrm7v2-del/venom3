import SwiftUI
import Capacitor
import WebKit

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
