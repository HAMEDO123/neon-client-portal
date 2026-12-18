import SwiftUI
import UIKit
import UserNotifications

/// The app is upright, except while a picture is open full screen: a render is
/// wide, and turning the phone is how anybody looks at a wide picture.
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask {
        Orientation.allowsLandscape ? .allButUpsideDown : .portrait
    }

    // MARK: - Notifications (Core/Notices.swift)

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Task { @MainActor in Notices.shared.registered(deviceToken) }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        // No token: the inbox still works, the phone just does not ring.
        #if DEBUG
        print("[notices] no device token:", error.localizedDescription)
        #endif
    }

    /// One arriving while the app is open is still shown, and counted.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        await MainActor.run { Notices.shared.arrived() }
        return [.banner, .list, .sound]
    }

    /// One was tapped: the app opens where it leads.
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let info = response.notification.request.content.userInfo
        let section = (info["url"] as? String).flatMap { $0.isEmpty ? nil : $0 }
        let id = info["notificationId"] as? String
        await MainActor.run { Notices.shared.tapped = Notices.Tapped(id: id, section: section) }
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
