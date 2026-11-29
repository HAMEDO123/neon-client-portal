import CryptoKit
import Foundation

/// Which side of the studio a token belongs to. The server decides it at
/// sign-in and the whole app follows: one build, two sets of screens.
enum Side: String, Codable {
    case admin = "ADMIN"
    case employee = "EMPLOYEE"
}

/// Who is signed in, as the server last said. Not a secret — the token is —
/// so it sits in UserDefaults as a plain cache of `/login` and `/me`.
struct Identity: Codable, Equatable {
    let side: Side
    let id: String?
    let name: String
}

enum APIError: LocalizedError {
    case invalidCredentials
    /// The server could not be reached at all.
    case network
    /// The token was refused: the person has been signed out.
    case unauthorized
    /// The server understood and said no, in a sentence worth showing.
    case refused(String)
    case server(Int)
    case decoding

    var errorDescription: String? {
        switch self {
        case .invalidCredentials: return L("Invalid email or password.")
        case .network: return L("Can't reach the studio server. Check the connection and try again.")
        case .unauthorized: return L("You have been signed out. Sign in again.")
        case .refused(let message): return message
        case .server(let code): return L("The server had a problem (%d). Try again.", code)
        case .decoding: return L("The server answered in a shape this app doesn't understand. Update the app.")
        }
    }
}

/// A value from the server, and — when the server could not be reached — the
/// time the copy being shown was saved. `cachedAt == nil` means it is live.
struct Loaded<T> {
    let value: T
    let cachedAt: Date?
}

/// One file in a multipart upload.
struct UploadFile {
    let field: String
    let filename: String
    let mimeType: String
    let data: Data
}

@MainActor
final class APIClient: ObservableObject {
    static let shared = APIClient()

    // The studio's own PC serves the platform, through a Cloudflare tunnel.
    private let baseURL = URL(string: "https://clients.neonjo.com/api/mobile")!
    private static let identityKey = "session_identity"

    @Published private(set) var token: String?
    @Published private(set) var identity: Identity?
    /// Set when a request was refused mid-session, so the sign-in screen can
    /// say why the person is looking at it instead of treating it as an error.
    @Published var signedOutNotice = false
    /// The signed-in person's own face, as the server stores it (a URL to go
    /// through `facePhotoURL`), or nil for their initials. From `/me`, and set
    /// the moment a new one is saved, so "My Story", the account button and
    /// the profile all change together without anybody pulling to refresh.
    @Published private(set) var myPhoto: String?
    /// False only for a manager whose studio has no `Employee` row for them —
    /// there is then nowhere to keep a photo, and the app says so instead of
    /// offering a button the server would refuse.
    @Published private(set) var canSetMyPhoto = true
    private static let photoKey = "session_photo"

    #if DEBUG
    // CI screenshot fixture only — see Models.swift's DashboardResponse.preview.
    // Never compiled into the Release build used for real installs. Nothing
    // but the dashboard has a fixture: every other call fails as offline.
    static let uiTestMode = ProcessInfo.processInfo.arguments.contains("-uiTestMode")
    #endif

    private init() {
        token = TokenStore.read()
        myPhoto = token == nil ? nil : UserDefaults.standard.string(forKey: Self.photoKey)
        if token != nil,
           let data = UserDefaults.standard.data(forKey: Self.identityKey),
           let saved = try? JSONDecoder().decode(Identity.self, from: data) {
            identity = saved
        } else if token != nil {
            // A token from before the app knew about sides was the manager's:
            // the admin app was the only thing that could have issued it.
            identity = Identity(side: .admin, id: nil, name: "Manager")
        }
        #if DEBUG
        // Screenshots from a fresh simulator: the manager's token handed in
        // through the launch environment (SIMCTL_CHILD_NEON_DEBUG_TOKEN), held
        // in memory only — never written to the Keychain or anywhere else.
        if let debugToken = ProcessInfo.processInfo.environment["NEON_DEBUG_TOKEN"], !debugToken.isEmpty {
            token = debugToken
            identity = Identity(side: .admin, id: nil, name: "Manager")
        }
        if Self.uiTestMode {
            token = "preview"
            identity = Identity(side: .admin, id: nil, name: "Manager")
        }
        #endif
    }

    var isLoggedIn: Bool { token != nil && identity != nil }
    var side: Side? { identity?.side }

    // MARK: - Signing in and out

    /// With an email, somebody on the team; without one, the manager's shared password.
    func login(email: String?, password: String) async throws {
        var request = URLRequest(url: baseURL.appendingPathComponent("login"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        var body = ["password": password]
        if let email, !email.isEmpty { body["email"] = email }
        request.httpBody = try JSONEncoder().encode(body)

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: request)
        } catch {
            throw APIError.network
        }
        guard let http = response as? HTTPURLResponse else { throw APIError.network }
        if http.statusCode == 401 { throw APIError.invalidCredentials }
        guard http.statusCode == 200 else { throw APIError.server(http.statusCode) }

        struct LoginResponse: Decodable {
            let token: String
            let side: Side?
            let id: String?
            let name: String?
        }
        guard let decoded = try? JSONDecoder().decode(LoginResponse.self, from: data) else { throw APIError.decoding }

        let side = decoded.side ?? .admin
        signedOutNotice = false
        ResponseCache.clear()
        setMyPhotoValue(nil)
        TokenStore.write(decoded.token)
        setIdentity(Identity(side: side, id: decoded.id, name: decoded.name ?? (side == .admin ? "Manager" : "")))
        token = decoded.token
    }

    func logout() {
        // This phone stops receiving the person's notifications — asked while
        // the token still works, then signed out without waiting on it.
        let bearer = token
        Task {
            await PushCenter.shared.unregister(bearer: bearer)
        }
        signOut(notice: false)
    }

    private func signOut(notice: Bool) {
        TokenStore.delete()
        UserDefaults.standard.removeObject(forKey: Self.identityKey)
        // What the last person's screens showed is theirs, not the next person's.
        ResponseCache.clear()
        setMyPhotoValue(nil)
        canSetMyPhoto = true
        token = nil
        identity = nil
        signedOutNotice = notice
    }

    /// Keeps my own face, in memory and across a relaunch (so the first
    /// paint already has it), never past a sign-out.
    private func setMyPhotoValue(_ value: String?) {
        myPhoto = value
        if let value {
            UserDefaults.standard.set(value, forKey: Self.photoKey)
        } else {
            UserDefaults.standard.removeObject(forKey: Self.photoKey)
        }
    }

    private func setIdentity(_ value: Identity) {
        identity = value
        if let data = try? JSONEncoder().encode(value) {
            UserDefaults.standard.set(data, forKey: Self.identityKey)
        }
    }

    // MARK: - The one path every request takes

    private func url(_ path: String, _ query: [URLQueryItem]) -> URL {
        let url = baseURL.appendingPathComponent(path)
        guard !query.isEmpty, var components = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return url }
        components.queryItems = query
        return components.url ?? url
    }

    /// Sends one request and returns the body of a 2xx answer.
    ///
    /// A 401 on a signed-in session is the server saying this person no longer
    /// has access — disabled in the admin, or the token expired — so it signs
    /// out rather than retrying. Any other refusal carries the server's own
    /// sentence ("Only the manager marks work done, after reviewing it.").
    private func send(_ request: URLRequest) async throws -> Data {
        #if DEBUG
        if Self.uiTestMode { throw APIError.network }
        // A screen opened for a screenshot (-neonScreen) only looks: nothing
        // is sent that would change the live studio — not a read marker, not
        // a presence beat, not a device registration.
        if DebugScreens.requested != nil, (request.httpMethod ?? "GET") != "GET" {
            throw APIError.refused("Read-only: this build was opened for a screenshot.")
        }
        #endif
        guard let token else { throw APIError.unauthorized }
        var request = request
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        // Which build this is, so the server can tell an outdated phone to
        // update (AppUpdate).
        request.setValue(AppUpdate.build, forHTTPHeaderField: "X-Neon-Build")
        request.setValue(AppUpdate.channel, forHTTPHeaderField: "X-Neon-Channel")
        // Always the server's answer now, never a copy URLCache kept.
        request.cachePolicy = .reloadIgnoringLocalCacheData

        let data: Data
        let response: URLResponse
        do {
            // Run apart from the calling screen's task. When a screen goes
            // away mid-request (a tab switch, a refresh) SwiftUI cancels its
            // task; a cancelled request used to arrive here as "the network is
            // down", which put the offline banner over the whole app while the
            // server was perfectly fine. The answer is simply used or dropped.
            (data, response) = try await Task.detached(priority: .userInitiated) {
                try await URLSession.shared.data(for: request)
            }.value
        } catch {
            throw APIError.network
        }
        guard let http = response as? HTTPURLResponse else { throw APIError.network }
        AppUpdate.shared.note(http.value(forHTTPHeaderField: "X-Neon-Latest-Build"))

        switch http.statusCode {
        case 200..<300:
            return data
        case 401:
            // Only if the token that was refused is still the one we hold: a
            // late answer to an old session must not sign out a new one.
            if self.token == token { signOut(notice: true) }
            throw APIError.unauthorized
        default:
            struct ServerError: Decodable { let error: String }
            if let message = try? JSONDecoder().decode(ServerError.self, from: data).error {
                throw APIError.refused(message)
            }
            throw APIError.server(http.statusCode)
        }
    }

    private func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            #if DEBUG
            print("Decoding \(T.self) failed:", error)
            #endif
            throw APIError.decoding
        }
    }

    /// A GET whose answer is kept on disk, so a screen can still show what the
    /// server last said when the phone is offline — marked as such.
    func load<T: Decodable>(_ path: String, query: [URLQueryItem] = [], as type: T.Type = T.self) async throws -> Loaded<T> {
        let target = url(path, query)
        let key = cacheKey(for: target)
        do {
            let data: Data
            do {
                data = try await send(URLRequest(url: target))
            } catch APIError.network {
                // One quiet retry before calling anything "offline": a single
                // dropped request on a phone is common and means nothing.
                try? await Task.sleep(nanoseconds: 800_000_000)
                data = try await send(URLRequest(url: target))
            }
            let value = try decode(T.self, from: data)
            ResponseCache.save(data, for: key)
            return Loaded(value: value, cachedAt: nil)
        } catch APIError.network {
            if let cached = ResponseCache.read(key), let value = try? JSONDecoder().decode(T.self, from: cached.data) {
                return Loaded(value: value, cachedAt: cached.savedAt)
            }
            throw APIError.network
        }
    }

    func get<T: Decodable>(_ path: String, query: [URLQueryItem] = [], as type: T.Type = T.self) async throws -> T {
        try await load(path, query: query, as: type).value
    }

    @discardableResult
    func post(_ path: String, json: [String: Any]) async throws -> Data {
        var request = URLRequest(url: baseURL.appendingPathComponent(path))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: json)
        return try await send(request)
    }

    @discardableResult
    func postMultipart(_ path: String, fields: [String: String], files: [UploadFile]) async throws -> Data {
        let boundary = "neon-\(UUID().uuidString)"
        var request = URLRequest(url: baseURL.appendingPathComponent(path))
        request.httpMethod = "POST"
        request.timeoutInterval = 180
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")

        var body = Data()
        func append(_ string: String) { body.append(Data(string.utf8)) }
        for (key, value) in fields {
            append("--\(boundary)\r\n")
            append("Content-Disposition: form-data; name=\"\(key)\"\r\n\r\n")
            append("\(value)\r\n")
        }
        for file in files {
            // Quotes and line breaks in a name would end the header early.
            let safeName = file.filename.replacingOccurrences(of: "\"", with: "'").replacingOccurrences(of: "\r\n", with: " ")
            append("--\(boundary)\r\n")
            append("Content-Disposition: form-data; name=\"\(file.field)\"; filename=\"\(safeName)\"\r\n")
            append("Content-Type: \(file.mimeType)\r\n\r\n")
            body.append(file.data)
            append("\r\n")
        }
        append("--\(boundary)--\r\n")
        request.httpBody = body
        return try await send(request)
    }

    private func cacheKey(for url: URL) -> String {
        let who = identity.map { "\($0.side.rawValue)-\($0.id ?? "manager")" } ?? "nobody"
        return "\(who) \(url.absoluteString)"
    }

    // MARK: - Whoever is signed in

    /// Refreshes who this token belongs to. The app calls it on launch and on
    /// returning to the foreground — it is also how a disabled account finds
    /// out, on its next tap, that it no longer has access.
    func fetchMe() async throws -> Me {
        let me = try await get("me", as: Me.self)
        setIdentity(Identity(side: me.side, id: me.id ?? identity?.id, name: me.name))
        // A server from before faces sends neither field; nothing is known
        // then, and what was last known stays.
        if me.photoUrl != nil || me.canSetPhoto != nil { setMyPhotoValue(me.photoUrl) }
        if let canSet = me.canSetPhoto { canSetMyPhoto = canSet }
        return me
    }

    // MARK: - The manager's projects

    func fetchDashboard() async throws -> Loaded<DashboardResponse> {
        #if DEBUG
        // Screenshots from a fresh simulator: the manager's token handed in
        // through the launch environment (SIMCTL_CHILD_NEON_DEBUG_TOKEN), held
        // in memory only — never written to the Keychain or anywhere else.
        if let debugToken = ProcessInfo.processInfo.environment["NEON_DEBUG_TOKEN"], !debugToken.isEmpty {
            token = debugToken
            identity = Identity(side: .admin, id: nil, name: "Manager")
        }
        if Self.uiTestMode { return Loaded(value: .preview, cachedAt: nil) }
        #endif
        return try await load("dashboard", as: DashboardResponse.self)
    }

    func fetchProject(id: String) async throws -> ProjectDetail {
        try await get("projects/\(id)", as: ProjectDetail.self)
    }

    func postComment(projectId: String, message: String, refLabel: String? = nil) async throws -> ProjectDetail.CommentItem {
        var body: [String: Any] = ["message": message]
        if let refLabel { body["refLabel"] = refLabel }
        return try decode(ProjectDetail.CommentItem.self, from: try await post("projects/\(projectId)/comments", json: body))
    }

    func setCommentStatus(projectId: String, commentId: String, status: String) async throws {
        try await sendJSON("PATCH", "projects/\(projectId)/comments", ["commentId": commentId, "status": status])
    }

    // Full overview edit — pass every field; empty strings clear optional
    // columns server-side, matching the web admin form's semantics.
    func updateProject(id: String, fields: [String: Any]) async throws {
        try await sendJSON("PATCH", "projects/\(id)", fields)
    }

    func createProject(fields: [String: Any]) async throws -> ProjectSummary {
        try decode(ProjectSummary.self, from: try await post("projects", json: fields))
    }

    func uploadGalleryImages(
        projectId: String,
        spaceId: String?,
        spaceName: String?,
        caption: String?,
        images: [Data]
    ) async throws {
        var fields: [String: String] = [:]
        if let spaceId { fields["spaceId"] = spaceId }
        if let spaceName { fields["spaceName"] = spaceName }
        if let caption, !caption.isEmpty { fields["caption"] = caption }
        try await postMultipart(
            "projects/\(projectId)/gallery",
            fields: fields,
            files: images.map { UploadFile(field: "image", filename: "photo.jpg", mimeType: "image/jpeg", data: $0) }
        )
    }

    /// The signed-in person's own face — somebody on the team, or the
    /// manager, whose face lives on their own `Employee` row. `nil` takes it
    /// off again — the same thing the website's Remove button does, and the
    /// state everybody starts in, so there is no second call for it.
    ///
    /// Whose face it is comes from the token, never from anything sent here.
    /// Posts `.neonDataChanged` ("me/photo") so screens that draw it re-read.
    @discardableResult
    func setMyPhoto(_ file: UploadFile?) async throws -> String? {
        let data = try await postMultipart("me/photo", fields: [:], files: file.map { [$0] } ?? [])
        struct Answer: Decodable { let photoUrl: String? }
        let photo = (try? JSONDecoder().decode(Answer.self, from: data))?.photoUrl
        setMyPhotoValue(photo)
        NotificationCenter.default.post(name: .neonDataChanged, object: "me/photo")
        return photo
    }

    /// Somebody's face, set by the manager (`team/employees/photo`, behind
    /// the website's own `requireAdmin`). `nil` takes it off. Answers with the
    /// new URL; `performUpload` has already announced the change.
    @discardableResult
    func setEmployeePhoto(employeeId: String, _ file: UploadFile?) async throws -> String? {
        let outcome = try await performUpload("team/employees/photo", args: [employeeId], files: file.map { [$0] } ?? [])
        struct Answer: Decodable { let photoUrl: String? }
        return try outcome.result(Answer.self)?.photoUrl
    }

    /// Records that the manager changed their *own* row's face from the team
    /// screens (it is the same row `me/photo` writes), so "My Story" and the
    /// account button follow without waiting for the next `/me`.
    func noteOwnPhoto(_ photo: String?) {
        setMyPhotoValue(photo)
    }

    func uploadCover(projectId: String, image: Data) async throws {
        try await postMultipart(
            "projects/\(projectId)/cover",
            fields: [:],
            files: [UploadFile(field: "image", filename: "cover.jpg", mimeType: "image/jpeg", data: image)]
        )
    }

    @discardableResult
    func sendJSON(_ method: String, _ path: String, _ json: [String: Any], timeout: TimeInterval? = nil) async throws -> Data {
        var request = URLRequest(url: baseURL.appendingPathComponent(path))
        request.httpMethod = method
        if let timeout { request.timeoutInterval = timeout }
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: json)
        return try await send(request)
    }

    // MARK: - The registry routes (src/lib/mobile/rpc.ts)
    //
    // Everything beyond the original handful of routes goes through two:
    // `get/<area>/<name>` for reads and `do/<area>/<name>` for actions. An
    // action calls the website's own server action, so its rules, guard and
    // notifications are the website's.

    /// A read, e.g. `read("team/employees")` or `read("projects/detail", ["id": id])`.
    func read<T: Decodable>(_ name: String, _ params: [String: String?] = [:], as type: T.Type = T.self) async throws -> Loaded<T> {
        let query = params
            .compactMap { key, value in value.map { URLQueryItem(name: key, value: $0) } }
            .sorted { $0.name < $1.name }
        return try await load("get/\(name)", query: query, as: T.self)
    }

    /// A read that is never written to the on-disk cache — for an answer
    /// that must not sit in a file, such as the office's shared shop sign-in.
    /// No offline copy: it is the server's answer or an error.
    func readFresh<T: Decodable>(_ name: String, _ params: [String: String?] = [:], as type: T.Type = T.self) async throws -> T {
        let query = params
            .compactMap { key, value in value.map { URLQueryItem(name: key, value: $0) } }
            .sorted { $0.name < $1.name }
        let data = try await send(URLRequest(url: url("get/\(name)", query)))
        return try decode(T.self, from: data)
    }

    /// An action with JSON arguments (in the order the server action takes
    /// them) and/or the fields a website form would post. Use `NSNull()` for
    /// a null argument. Posts `.neonDataChanged` on success so open screens
    /// can re-read.
    @discardableResult
    func perform(_ name: String, args: [Any] = [], form: [String: Any] = [:]) async throws -> ActionOutcome {
        var body: [String: Any] = ["args": args]
        if !form.isEmpty { body["form"] = form }
        let data = try await post("do/\(name)", json: body)
        return finish(name, data)
    }

    /// An action that carries files: multipart, with the arguments as `__args`.
    @discardableResult
    func performUpload(_ name: String, args: [Any] = [], fields: [String: String] = [:], files: [UploadFile]) async throws -> ActionOutcome {
        var all = fields
        if !args.isEmpty, let encoded = try? JSONSerialization.data(withJSONObject: args) {
            all["__args"] = String(data: encoded, encoding: .utf8)
        }
        let data = try await postMultipart("do/\(name)", fields: all, files: files)
        return finish(name, data)
    }

    private func finish(_ name: String, _ data: Data) -> ActionOutcome {
        let outcome = ActionOutcome(data: data)
        NotificationCenter.default.post(name: .neonDataChanged, object: name)
        return outcome
    }

    // MARK: - The employee's own work

    func fetchToday() async throws -> Loaded<TodayResponse> {
        try await load("today", as: TodayResponse.self)
    }

    func fetchTasks(filter: TaskFilter) async throws -> Loaded<TasksResponse> {
        try await load("tasks", query: [URLQueryItem(name: "filter", value: filter.olderWord)], as: TasksResponse.self)
    }

    func fetchTask(id: String) async throws -> Loaded<StaffTask> {
        struct Wrapper: Decodable { let task: StaffTask }
        let loaded = try await load("tasks/\(id)", as: Wrapper.self)
        return Loaded(value: loaded.value.task, cachedAt: loaded.cachedAt)
    }

    /// Start a task, or put it back. Nothing else is offered: sending work for
    /// review is `submitProof`, and "done" is the manager's word.
    func setTaskState(id: String, state: String) async throws {
        try await post("tasks/\(id)/status", json: ["state": state])
    }

    /// Hands finished work in — a board cell or a job handed out by hand, the
    /// server finds which. One file or several; the server reads every `photo`.
    /// Answers SUBMITTED, never DONE.
    /// `extra` carries a client call's answer (`callOutcome`, `callReason`,
    /// `visitAt`, `visitPlace` — src/lib/client-calls.ts); empty for any other job.
    func submitProof(taskId: String, files: [UploadFile], note: String?, extra: [String: String] = [:]) async throws {
        var fields: [String: String] = extra
        if let note, !note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { fields["note"] = note }
        try await postMultipart("tasks/\(taskId)/proof", fields: fields, files: files)
    }

    /// Whether a job is a client call, and who to ring; nil for any other job.
    func fetchClientCall(taskId: String) async throws -> ClientCallInfo? {
        try await load("tasks/\(taskId)/client-call", as: ClientCallResponse.self).value.clientCall
    }

    func fetchNotifications() async throws -> Loaded<NotificationsResponse> {
        try await load("notifications", query: [URLQueryItem(name: "take", value: "100")], as: NotificationsResponse.self)
    }

    /// One by id, or every unread one when `id` is nil.
    func markNotificationsRead(id: String?) async throws {
        var body: [String: Any] = [:]
        if let id { body["id"] = id }
        try await post("notifications/read", json: body)
    }

    // MARK: - Chat

    func fetchConversations() async throws -> Loaded<ConversationsResponse> {
        try await load("chat/conversations", as: ConversationsResponse.self)
    }

    func fetchMessages(conversation: String, take: Int = 150) async throws -> Loaded<[ChatMessage]> {
        struct Wrapper: Decodable { let messages: [ChatMessage] }
        let loaded = try await load(
            "chat/messages",
            query: [URLQueryItem(name: "conversation", value: conversation), URLQueryItem(name: "take", value: String(take))],
            as: Wrapper.self
        )
        return Loaded(value: loaded.value.messages, cachedAt: loaded.cachedAt)
    }

    struct SentMessage: Decodable { let message: ChatMessage }

    func sendMessage(conversation: String, text: String) async throws -> ChatMessage {
        let data = try await post("chat/messages", json: ["conversation": conversation, "body": text])
        return try decode(SentMessage.self, from: data).message
    }

    /// A photo goes as `photo`, anything else as `document` — the names the
    /// web chat box posts, read by the same function on the server.
    func sendAttachment(conversation: String, text: String, file: UploadFile) async throws -> ChatMessage {
        var fields = ["conversation": conversation]
        if !text.isEmpty { fields["body"] = text }
        let data = try await postMultipart("chat/messages", fields: fields, files: [file])
        return try decode(SentMessage.self, from: data).message
    }

    func markConversationRead(_ conversation: String) async throws {
        try await post("chat/read", json: ["conversation": conversation])
    }
}

/// The last answer the server gave for each GET, on disk in Caches — plainly a
/// cache of what the server said, never the authority. Wiped on every sign-in
/// and sign-out so one person never sees another's.
enum ResponseCache {
    private static var directory: URL {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("api", isDirectory: true)
    }

    private static func file(for key: String) -> URL {
        let name = SHA256.hash(data: Data(key.utf8)).map { String(format: "%02x", $0) }.joined()
        return directory.appendingPathComponent(name)
    }

    static func save(_ data: Data, for key: String) {
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try? data.write(to: file(for: key), options: [.atomic, .completeFileProtection])
    }

    static func read(_ key: String) -> (data: Data, savedAt: Date)? {
        let url = file(for: key)
        guard let data = try? Data(contentsOf: url) else { return nil }
        let savedAt = (try? FileManager.default.attributesOfItem(atPath: url.path)[.modificationDate] as? Date) ?? Date()
        return (data, savedAt)
    }

    static func clear() {
        try? FileManager.default.removeItem(at: directory)
    }
}

/// What an action answered: `{ ok, result, redirect }`.
struct ActionOutcome {
    let data: Data

    private struct Envelope<T: Decodable>: Decodable {
        let result: T?
        let redirect: String?
    }

    /// Where the website would go next after this, e.g. "/admin/projects/<id>".
    var redirect: String? {
        (try? JSONDecoder().decode(Envelope<IgnoredValue>.self, from: data))?.redirect
    }

    /// The action's return value, decoded.
    func result<T: Decodable>(_ type: T.Type = T.self) throws -> T? {
        do {
            return try JSONDecoder().decode(Envelope<T>.self, from: data).result
        } catch {
            throw APIError.decoding
        }
    }
}

/// Decodes anything and keeps nothing.
struct IgnoredValue: Decodable {
    init(from decoder: Decoder) throws {}
}

extension Notification.Name {
    /// Posted after any successful action; `object` is the action's name
    /// ("projects/update"). Screens re-read when something they show changed.
    static let neonDataChanged = Notification.Name("neonDataChanged")
}

/// Whether an action (the `object` of `.neonDataChanged`) changed somebody's
/// face: your own (`me/photo`), or the manager setting anybody's
/// (`team/employees/photo`). Every screen that draws people re-reads on it,
/// so a new photo shows without a restart — each upload has a URL of its own,
/// so the re-read simply loads it and the image cache never serves the old one.
func isFaceChange(_ actionName: String?) -> Bool {
    actionName == "me/photo" || actionName == "team/employees/photo"
}
