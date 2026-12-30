import SwiftUI
import Capacitor

/// Registers the plugins that live in this app (npm plugins register themselves).
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(HealthStepsPlugin())
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        MainViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
