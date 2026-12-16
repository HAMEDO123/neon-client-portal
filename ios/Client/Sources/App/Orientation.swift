import SwiftUI
import UIKit

/// The app is upright, except while a picture is open full screen: a render is
/// wide, and turning the phone is how anybody looks at a wide picture.
final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask {
        Orientation.allowsLandscape ? .allButUpsideDown : .portrait
    }
}

@MainActor
enum Orientation {
    private(set) static var allowsLandscape = false

    static func allowLandscape(_ allowed: Bool) {
        guard allowed != allowsLandscape else { return }
        allowsLandscape = allowed
        for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
            // Closing the viewer on its side turns the app upright again.
            if !allowed { scene.requestGeometryUpdate(.iOS(interfaceOrientations: .portrait)) { _ in } }
            scene.windows.forEach { $0.rootViewController?.setNeedsUpdateOfSupportedInterfaceOrientations() }
        }
    }
}
