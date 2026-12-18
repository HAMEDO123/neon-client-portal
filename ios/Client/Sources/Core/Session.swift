import Foundation
import SwiftUI

/// Who is holding the phone, as far as the app knows: nobody, or the client of
/// one project. The server is the record; what is kept here is the token and
/// the last answer it gave, so the project opens at once and on a bad signal.
@MainActor
final class Session: ObservableObject {
    enum Phase: Equatable { case launching, signedOut, signedIn }

    @Published private(set) var phase: Phase = .launching
    @Published private(set) var payload: ProjectPayload?
    @Published private(set) var isRefreshing = false
    /// Why the project cannot be shown right now (not published, archived…),
    /// in the server's words. The token is kept: it may open again tomorrow.
    @Published private(set) var refusal: String?
    /// A quiet problem while there is still something to show.
    @Published var notice: String?
    /// Said on the code screen after the studio withdraws a code.
    @Published var signedOutMessage: String?

    private(set) var token: String?

    var project: ProjectInfo? { payload?.project }
    var isSecured: Bool { payload?.project.isSecured ?? false }

    func start() async {
        guard phase == .launching else { return }
        #if DEBUG
        if DebugRoute.freshStart { Keychain.clear(); Self.dropCache() }
        #endif
        guard let saved = Keychain.read() else {
            #if DEBUG
            if let code = DebugRoute.code, (try? await signIn(code: code)) != nil { return }
            #endif
            phase = .signedOut
            return
        }
        token = saved
        if let cached = Self.readCache() { payload = cached }
        phase = .signedIn
        Notices.shared.attach(token: saved)
        await refresh()
    }

    func signIn(code: String) async throws {
        let answer = try await API.login(code: code)
        let fetched = try await API.project(token: answer.token)
        Keychain.write(answer.token)
        token = answer.token
        payload = fetched.payload
        Self.writeCache(fetched.raw)
        refusal = nil
        signedOutMessage = nil
        phase = .signedIn
        Notices.shared.attach(token: answer.token)
        Notices.shared.count(fetched.payload.unreadNotices)
    }

    func refresh() async {
        guard let token, !isRefreshing else { return }
        isRefreshing = true
        defer { isRefreshing = false }
        do {
            let fetched = try await API.project(token: token)
            payload = fetched.payload
            Self.writeCache(fetched.raw)
            refusal = nil
            notice = nil
            Notices.shared.count(fetched.payload.unreadNotices)
        } catch let error as APIError {
            switch error.status {
            case 401:
                // The studio regenerated the link or the code: this phone is
                // no longer the client of anything.
                signOut(message: error.message)
            case 403:
                // Not published right now. Nothing of it is shown meanwhile.
                payload = nil
                Self.dropCache()
                refusal = error.message
            default:
                if payload == nil { refusal = error.message } else { notice = error.message }
            }
        } catch {
            if payload == nil { refusal = APIError.offline.message }
        }
    }

    func signOut(message: String? = nil) {
        // Before the token is forgotten: it is what takes this phone off the project.
        Notices.shared.detach()
        Keychain.clear()
        Self.dropCache()
        ImagePipeline.shared.forgetEverything()
        token = nil
        payload = nil
        refusal = nil
        notice = nil
        signedOutMessage = message
        phase = .signedOut
    }

    // MARK: - The last answer, kept for a fast and an offline start

    private static var cacheURL: URL? {
        guard let folder = try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true) else { return nil }
        return folder.appendingPathComponent("project.json")
    }

    private static func readCache() -> ProjectPayload? {
        guard let url = cacheURL, let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(ProjectPayload.self, from: data)
    }

    private static func writeCache(_ data: Data) {
        guard var url = cacheURL else { return }
        try? data.write(to: url, options: [.atomic, .completeFileProtection])
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? url.setResourceValues(values)
    }

    private static func dropCache() {
        guard let url = cacheURL else { return }
        try? FileManager.default.removeItem(at: url)
    }
}
