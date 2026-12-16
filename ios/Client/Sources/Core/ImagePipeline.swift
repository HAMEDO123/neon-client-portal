import SwiftUI
import UIKit
import ImageIO

/// Pictures from the server, fetched once and kept: in memory at the size a
/// screen asked for, and on disk through the URL cache. The studio never
/// writes a new file over an old address (README, "Uploads"), so an address
/// is good for as long as it exists.
final class ImagePipeline: @unchecked Sendable {
    static let shared = ImagePipeline()

    private let memory = NSCache<NSString, UIImage>()
    private let session: URLSession
    private let cache: URLCache
    private let lock = NSLock()
    private var running: [String: Task<UIImage, Error>] = [:]

    private init() {
        memory.totalCostLimit = 160 * 1024 * 1024
        cache = URLCache(memoryCapacity: 16 * 1024 * 1024, diskCapacity: 500 * 1024 * 1024, diskPath: "neon-images")
        let config = URLSessionConfiguration.default
        config.urlCache = cache
        config.requestCachePolicy = .returnCacheDataElseLoad
        config.timeoutIntervalForRequest = 40
        session = URLSession(configuration: config)
    }

    func cached(_ url: URL, maxPixel: CGFloat) -> UIImage? {
        memory.object(forKey: key(url, maxPixel) as NSString)
    }

    func image(_ url: URL, maxPixel: CGFloat) async throws -> UIImage {
        let name = key(url, maxPixel)
        if let hit = memory.object(forKey: name as NSString) { return hit }

        let task = claim(name) { [session] in
            let (data, response) = try await session.data(from: url)
            if let http = response as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
                throw URLError(.badServerResponse)
            }
            guard let image = Self.downsample(data, maxPixel: maxPixel) else { throw URLError(.cannotDecodeContentData) }
            return image
        }
        defer { release(name) }
        let image = try await task.value
        let cost = Int(image.size.width * image.scale * image.size.height * image.scale * 4)
        memory.setObject(image, forKey: name as NSString, cost: cost)
        return image
    }

    /// The fetch already under way for this picture, or a new one: two tiles
    /// asking for the same render make one request.
    private func claim(_ name: String, _ work: @escaping @Sendable () async throws -> UIImage) -> Task<UIImage, Error> {
        lock.lock()
        defer { lock.unlock() }
        if let task = running[name] { return task }
        let task = Task(operation: work)
        running[name] = task
        return task
    }

    private func release(_ name: String) {
        lock.lock()
        running[name] = nil
        lock.unlock()
    }

    /// A file that is not a picture (a PDF), through the same disk cache.
    func data(_ url: URL) async throws -> Data {
        let (data, response) = try await session.data(from: url)
        if let http = response as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
            throw URLError(.badServerResponse)
        }
        return data
    }

    /// Signing out leaves nothing of the project on the phone.
    func forgetEverything() {
        memory.removeAllObjects()
        cache.removeAllCachedResponses()
    }

    private func key(_ url: URL, _ maxPixel: CGFloat) -> String {
        "\(Int(maxPixel))|\(url.absoluteString)"
    }

    /// Decoded straight to the size it will be drawn at: a 2400 px render in
    /// a 180 pt tile would otherwise cost 20 MB of memory each.
    private static func downsample(_ data: Data, maxPixel: CGFloat) -> UIImage? {
        let options = [kCGImageSourceShouldCache: false] as CFDictionary
        guard let source = CGImageSourceCreateWithData(data as CFData, options) else { return nil }
        let thumb = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: max(64, maxPixel),
        ] as CFDictionary
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, thumb) else { return nil }
        return UIImage(cgImage: image)
    }
}

/// A picture from the server, filling its frame. While it loads the frame is
/// the paper's own tint with a slow shimmer, so a grid never jumps.
struct RemoteImage: View {
    let path: String?
    var maxPixel: CGFloat = 1100
    var contentMode: ContentMode = .fill

    @State private var image: UIImage?
    @State private var failed = false

    var body: some View {
        ZStack {
            if let image {
                Image(uiImage: image)
                    .resizable()
                    .aspectRatio(contentMode: contentMode)
                    .transition(.opacity)
            } else {
                Palette.tint
                    .overlay {
                        if failed {
                            Image(systemName: "photo")
                                .font(.title3)
                                .foregroundStyle(Palette.inkDim.opacity(0.5))
                        } else {
                            Shimmer()
                        }
                    }
            }
        }
        .task(id: path) { await load() }
    }

    private func load() async {
        guard let url = API.url(path) else { failed = true; return }
        if let hit = ImagePipeline.shared.cached(url, maxPixel: maxPixel) {
            image = hit
            return
        }
        image = nil
        failed = false
        do {
            let loaded = try await ImagePipeline.shared.image(url, maxPixel: maxPixel)
            withAnimation(.easeOut(duration: 0.35)) { image = loaded }
        } catch {
            if !Task.isCancelled { failed = true }
        }
    }
}

struct Shimmer: View {
    @State private var moving = false
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        GeometryReader { box in
            LinearGradient(
                colors: [.clear, Color.white.opacity(0.55), .clear],
                startPoint: .leading, endPoint: .trailing
            )
            .frame(width: box.size.width * 0.6)
            .offset(x: moving ? box.size.width * 1.2 : -box.size.width * 0.8)
        }
        .clipped()
        .onAppear {
            guard !still else { return }
            withAnimation(.linear(duration: 1.5).repeatForever(autoreverses: false)) { moving = true }
        }
    }
}
