import Foundation

/// What the server said no to, in its own words: every refusal of the client
/// API is a sentence written for the client (src/lib/client-auth.ts).
struct APIError: LocalizedError {
    let status: Int
    let message: String
    var errorDescription: String? { message }

    static let offline = APIError(status: 0, message: "You're offline. Check your connection and try again.")
}

struct LoginAnswer: Decodable {
    let token: String
    let name: String?
    let clientName: String?
}

/// The four calls a client's app makes. There is no session: the token rides
/// on every request, and a 401 means the studio has withdrawn it.
enum API {
    /// The live site; a debug build may be pointed at a developer's machine
    /// with `-neonBaseURL http://localhost:3020`.
    static let baseURL: URL = {
        #if DEBUG
        // Kept, so that opening the app from its icon afterwards talks to the
        // same machine the build was launched against.
        let defaults = UserDefaults.standard
        if let override = defaults.string(forKey: "neonBaseURL"), let url = URL(string: override) {
            defaults.set(override, forKey: "neonBaseURLKept")
            return url
        }
        if let kept = defaults.string(forKey: "neonBaseURLKept"), let url = URL(string: kept) {
            return url
        }
        #endif
        return URL(string: "https://clients.neonjo.com")!
    }()

    private static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 25
        config.waitsForConnectivity = false
        return URLSession(configuration: config)
    }()

    /// A file's address: the server sends some as paths on itself
    /// (`/seed-images/…`, `/api/media/…`) and some whole (R2).
    static func url(_ path: String?) -> URL? {
        guard let path, !path.isEmpty else { return nil }
        if path.hasPrefix("http://") || path.hasPrefix("https://") { return URL(string: path) }
        return URL(string: path, relativeTo: baseURL)?.absoluteURL
    }

    static func login(code: String) async throws -> LoginAnswer {
        try await send("POST", "/api/client/login", token: nil, body: ["code": code])
    }

    static func project(token: String) async throws -> (payload: ProjectPayload, raw: Data) {
        let data = try await raw("GET", "/api/client/project", token: token, body: nil)
        do {
            return (try JSONDecoder().decode(ProjectPayload.self, from: data), data)
        } catch {
            throw APIError(status: -1, message: "The project couldn't be read. Please update the app.")
        }
    }

    /// The studio's public work. No code is asked for: nothing of a client's is in it.
    static func work() async throws -> (work: Work, raw: Data) {
        let data = try await raw("GET", "/api/client/portfolio", token: nil, body: nil)
        do {
            return (try JSONDecoder().decode(Work.self, from: data), data)
        } catch {
            throw APIError(status: -1, message: "The server's answer couldn't be read. Please try again.")
        }
    }

    static func comment(token: String, message: String, authorName: String, refLabel: String) async throws {
        let _: Acknowledged = try await send(
            "POST", "/api/client/comments", token: token,
            body: ["message": message, "authorName": authorName, "refLabel": refLabel]
        )
    }

    static func answer(token: String, approval id: String, status: String, clientName: String, note: String) async throws {
        let _: Acknowledged = try await send(
            "POST", "/api/client/approvals/\(id)", token: token,
            body: ["status": status, "clientName": clientName, "note": note]
        )
    }

    /// A secured proposal noticed a screenshot or a recording. Best effort.
    static func secureAttempt(token: String, kind: String) async {
        _ = try? await raw("POST", "/api/client/secure-attempt", token: token, body: ["kind": kind])
    }

    // MARK: Notifications (src/app/api/client/device, …/notifications)

    /// This phone holds the app for this project. A debug build's token is
    /// Apple's sandbox's; a build from TestFlight or the App Store is not.
    static func registerDevice(token: String, deviceToken: String, language: String) async {
        #if DEBUG
        let sandbox = true
        #else
        let sandbox = false
        #endif
        _ = try? await raw("POST", "/api/client/device", token: token, body: [
            "token": deviceToken,
            "bundleId": Bundle.main.bundleIdentifier ?? "com.neonjo.client",
            "sandbox": sandbox,
            "language": language,
            "appVersion": Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "",
        ])
    }

    static func forgetDevice(token: String, deviceToken: String) async {
        _ = try? await raw("DELETE", "/api/client/device", token: token, body: ["token": deviceToken])
    }

    static func notices(token: String) async throws -> Inbox {
        let data = try await raw("GET", "/api/client/notifications", token: token, body: nil)
        do {
            return try JSONDecoder().decode(Inbox.self, from: data)
        } catch {
            throw APIError(status: -1, message: "The server's answer couldn't be read. Please try again.")
        }
    }

    /// Marks the named notifications read, or with none named, all of them.
    static func readNotices(token: String, ids: [String]?) async {
        let body: [String: Any] = ids.map { ["ids": $0] } ?? ["all": true]
        _ = try? await raw("POST", "/api/client/notifications", token: token, body: body)
    }

    private struct Acknowledged: Decodable { let ok: Bool? }
    private struct Refusal: Decodable { let error: String? }

    private static func send<Answer: Decodable>(_ method: String, _ path: String, token: String?, body: [String: String]?) async throws -> Answer {
        let data = try await raw(method, path, token: token, body: body)
        do {
            return try JSONDecoder().decode(Answer.self, from: data)
        } catch {
            throw APIError(status: -1, message: "The server's answer couldn't be read. Please try again.")
        }
    }

    private static func raw(_ method: String, _ path: String, token: String?, body: [String: Any]?) async throws -> Data {
        guard let url = URL(string: path, relativeTo: baseURL) else { throw APIError.offline }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
        }

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            throw APIError.offline
        }
        guard let http = response as? HTTPURLResponse else { throw APIError.offline }
        guard (200..<300).contains(http.statusCode) else {
            let said = (try? JSONDecoder().decode(Refusal.self, from: data))?.error
            throw APIError(status: http.statusCode, message: said ?? "Something went wrong (\(http.statusCode)). Please try again.")
        }
        return data
    }
}
