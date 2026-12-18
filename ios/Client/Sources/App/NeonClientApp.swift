import SwiftUI

@main
struct NeonClientApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var session = Session()
    @StateObject private var lang = Lang.shared
    @StateObject private var guardian = SecureGuard()
    @StateObject private var presenter = Presenter()
    @StateObject private var work = WorkStore()
    @StateObject private var notices = Notices.shared

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(session)
                .environmentObject(lang)
                .environmentObject(guardian)
                .environmentObject(presenter)
                .environmentObject(work)
                .environmentObject(notices)
                .task { await session.start() }
        }
    }
}

enum Tab: Hashable { case project, gallery, approvals, messages }

/// The sections reached from the project's own page.
enum SectionRoute: Hashable {
    case drawings, documents, materials, furniture, boq, pricing
    /// The studio's own portfolio, opened from the project's page.
    case work
    case workProject(WorkProject)
}

struct LightboxRequest: Identifiable {
    let id = UUID()
    let images: [GalleryImage]
    let index: Int
    /// A developer's screenshot may open straight into one of these.
    var comparing = false
    var details = false
}

struct FileRequest: Identifiable {
    let id = UUID()
    let title: String
    let subtitle: String?
    let path: String
    let fileType: String?
}

/// What is open over the whole app. The picture viewer and the file viewer
/// are drawn inside the root view rather than presented as sheets, so they
/// stay inside the one protected surface (SecureContainer).
@MainActor
final class Presenter: ObservableObject {
    @Published var tab: Tab = .project
    @Published var lightbox: LightboxRequest?
    @Published var file: FileRequest?
    @Published var path: [SectionRoute] = []
    /// The project's cover is under the status bar (HomeView says so as it
    /// scrolls): the clock and battery are drawn light over it.
    @Published var coverOnScreen = true
    /// A project is open (RootView keeps this). Signed out, only the picture
    /// viewer is dark.
    @Published var signedIn = false
    /// Signed out, the first screen's cover is under the status bar
    /// (CodeEntryView says so).
    @Published var welcomeCover = false
    /// The inbox of notifications, over the project's page (HomeView).
    @Published var inboxOpen = false

    var darkUnderStatusBar: Bool {
        if lightbox != nil { return true }
        if file != nil { return false }
        if !signedIn { return welcomeCover }
        return signedIn && tab == .project && path.isEmpty && coverOnScreen
    }

    func show(_ images: [GalleryImage], at image: GalleryImage) {
        guard let index = images.firstIndex(of: image) else { return }
        Haptic.tap()
        withAnimation(.easeOut(duration: 0.28)) { lightbox = LightboxRequest(images: images, index: index) }
    }

    func open(_ file: FileRequest) {
        Haptic.tap()
        withAnimation(.spring(response: 0.42, dampingFraction: 0.9)) { self.file = file }
    }

    func closeAll() {
        lightbox = nil
        file = nil
    }

    /// Where a notification leads (the server's names, src/lib/client-notices.ts).
    /// One that leads nowhere in particular opens the inbox, where its words are.
    func go(to section: String?) {
        closeAll()
        inboxOpen = false
        switch section {
        case "approvals": tab = .approvals
        case "messages": tab = .messages
        case "gallery": tab = .gallery
        case "drawings": tab = .project; path = [.drawings]
        case "documents": tab = .project; path = [.documents]
        default:
            tab = .project
            path = []
            inboxOpen = true
        }
    }
}
