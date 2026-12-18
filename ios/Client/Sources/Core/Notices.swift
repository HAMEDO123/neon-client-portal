import SwiftUI
import UIKit
import UserNotifications

/// One thing the studio told the client (src/lib/client-notices.ts): a line in
/// the inbox, and the push that announced it.
struct Notice: Decodable, Identifiable, Equatable {
    let id: String
    let kind: String
    let title: String
    let body: String
    let titleAr: String?
    let bodyAr: String?
    /// Where it leads: approvals, messages, gallery, drawings, documents.
    let section: String?
    let createdAt: String
    var read: Bool

    /// The platform's own are written in both languages; what the studio
    /// typed is shown as typed.
    func words(arabic: Bool) -> (title: String, body: String) {
        if arabic, let titleAr, let bodyAr { return (titleAr, bodyAr) }
        return (title, body)
    }

    var icon: String {
        switch kind {
        case "APPROVAL": return "checkmark.seal"
        case "MESSAGE": return "bubble.left.and.bubble.right"
        case "PHOTOS": return "photo.on.rectangle.angled"
        case "DRAWING": return "ruler"
        case "DOCUMENT": return "doc.text"
        case "STAGE": return "flag"
        default: return "bell"
        }
    }
}

struct Inbox: Decodable {
    let unread: Int
    let notices: [Notice]
}

/// Notifications, both halves: the phone's permission and Apple's token on one
/// side, the inbox the server keeps on the other.
///
/// The server is the record. A client with notifications off still finds
/// everything in the inbox, and the number on the bell is the server's count,
/// carried on the project's own answer so it costs no extra request.
@MainActor
final class Notices: ObservableObject {
    static let shared = Notices()

    @Published private(set) var items: [Notice] = []
    @Published private(set) var unread = 0
    @Published private(set) var loaded = false
    @Published private(set) var permission: UNAuthorizationStatus = .notDetermined
    /// A notification that was tapped, kept until the project is on screen
    /// (RootView takes it from here).
    @Published var tapped: Tapped?

    struct Tapped: Equatable {
        let id: String?
        let section: String?
    }

    private var sessionToken: String?
    /// Apple's token for this phone, as hex. Kept, because Apple hands it over
    /// once per launch and a sign-in can come long after.
    private var deviceToken: String? {
        get { UserDefaults.standard.string(forKey: "neon.pushToken") }
        set { UserDefaults.standard.set(newValue, forKey: "neon.pushToken") }
    }

    var canAsk: Bool { permission == .notDetermined }
    var isOn: Bool { permission == .authorized || permission == .provisional || permission == .ephemeral }

    // MARK: - Who is signed in

    /// A project is open on this phone: its notifications come here.
    func attach(token: String) {
        sessionToken = token
        Task {
            await checkPermission()
            await sendDevice()
        }
    }

    /// The project was left: this phone stops being rung for it.
    func detach() {
        let token = sessionToken
        sessionToken = nil
        items = []
        unread = 0
        loaded = false
        tapped = nil
        setBadge(0)
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
        if let token, let deviceToken {
            Task { await API.forgetDevice(token: token, deviceToken: deviceToken) }
        }
    }

    /// The server's count, from the project's own answer.
    func count(_ value: Int) {
        if value != unread {
            unread = value
            // Something arrived while the inbox was not being looked at.
            if loaded { Task { await load() } }
        }
        setBadge(value)
    }

    // MARK: - The phone's permission and Apple's token

    func checkPermission() async {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        permission = settings.authorizationStatus
        if isOn { UIApplication.shared.registerForRemoteNotifications() }
    }

    /// The system's own question. Asked when the client presses a button that
    /// says what it is for, never at launch.
    @discardableResult
    func ask() async -> Bool {
        let granted = (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound])) ?? false
        await checkPermission()
        return granted
    }

    func registered(_ data: Data) {
        let hex = data.map { String(format: "%02x", $0) }.joined()
        deviceToken = hex
        Task { await sendDevice() }
    }

    /// The app's language changed: notifications should arrive in it.
    func languageChanged() {
        Task { await sendDevice() }
    }

    private func sendDevice() async {
        guard isOn, let sessionToken, let deviceToken else { return }
        await API.registerDevice(token: sessionToken, deviceToken: deviceToken, language: Lang.shared.code)
    }

    // MARK: - The inbox

    func load() async {
        guard let sessionToken else { return }
        guard let inbox = try? await API.notices(token: sessionToken) else {
            // A server from before notifications has no inbox: that is an
            // empty one, not an error to show a client.
            loaded = true
            return
        }
        items = inbox.notices
        unread = inbox.unread
        loaded = true
        setBadge(inbox.unread)
    }

    /// Everything has been seen: the inbox was opened.
    func readAll() async {
        guard let sessionToken, unread > 0 else { return }
        unread = 0
        setBadge(0)
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
        await API.readNotices(token: sessionToken, ids: nil)
    }

    func read(_ id: String) async {
        guard let sessionToken else { return }
        if let index = items.firstIndex(where: { $0.id == id }), !items[index].read { items[index].read = true }
        if unread > 0 { unread -= 1 }
        setBadge(unread)
        await API.readNotices(token: sessionToken, ids: [id])
    }

    /// A push arrived while the app was open.
    func arrived() {
        unread += 1
        setBadge(unread)
        if loaded { Task { await load() } }
    }

    private func setBadge(_ value: Int) {
        if #available(iOS 17.0, *) {
            UNUserNotificationCenter.current().setBadgeCount(value) { _ in }
        } else {
            UIApplication.shared.applicationIconBadgeNumber = value
        }
    }
}
