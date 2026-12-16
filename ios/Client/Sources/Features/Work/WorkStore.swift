import SwiftUI

/// The studio's portfolio, read once and kept while the app is open. The last
/// answer is also kept on the phone, so the first screen has pictures at once
/// and without a connection; the server's answer replaces it when it arrives.
@MainActor
final class WorkStore: ObservableObject {
    @Published private(set) var work: Work?
    @Published private(set) var loading = false
    @Published private(set) var problem: String?

    init() {
        work = Self.readCache()
    }

    func load(force: Bool = false) async {
        guard !loading, force || work == nil || !fresh else { return }
        loading = true
        defer { loading = false }
        do {
            let fetched = try await API.work()
            work = fetched.work
            problem = nil
            fresh = true
            Self.writeCache(fetched.raw)
        } catch let error as APIError {
            if work == nil { problem = error.message }
        } catch {
            if work == nil { problem = APIError.offline.message }
        }
    }

    /// Read from the server since the app opened.
    private var fresh = false

    private static var cacheURL: URL? {
        guard let folder = try? FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true) else { return nil }
        return folder.appendingPathComponent("work.json")
    }

    private static func readCache() -> Work? {
        guard let url = cacheURL, let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(Work.self, from: data)
    }

    private static func writeCache(_ data: Data) {
        guard let url = cacheURL else { return }
        try? data.write(to: url, options: .atomic)
    }
}
