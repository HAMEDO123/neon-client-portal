import SwiftUI

struct RootView: View {
    @EnvironmentObject private var session: Session
    @EnvironmentObject private var lang: Lang
    @EnvironmentObject private var guardian: SecureGuard
    @EnvironmentObject private var presenter: Presenter
    @EnvironmentObject private var work: WorkStore
    @EnvironmentObject private var notices: Notices
    @Environment(\.scenePhase) private var scenePhase

    @State private var screenshotNotice = false

    private var secured: Bool { session.isSecured }

    var body: some View {
        SecureContainer(secured: secured) {
            Surface()
                .environmentObject(session)
                .environmentObject(lang)
                .environmentObject(guardian)
                .environmentObject(presenter)
                .environmentObject(work)
                .environmentObject(notices)
                .environment(\.layoutDirection, lang.direction)
                .environment(\.locale, lang.locale)
                .id(lang.code)
        }
        .ignoresSafeArea()
        // The app is light throughout (the surface pins that); this only
        // tells iOS which colour to draw the clock and battery in.
        .preferredColorScheme(presenter.darkUnderStatusBar ? .dark : .light)
        .onChange(of: session.phase == .signedIn && session.payload != nil) { presenter.signedIn = $0 }
        .onAppear { presenter.signedIn = session.phase == .signedIn && session.payload != nil }
        // Outside the protected surface on purpose: this is what a recording,
        // a mirrored screen and the app switcher's picture show instead.
        .overlay {
            if secured && (guardian.isCaptured || scenePhase != .active) {
                PrivacyCover(recording: guardian.isCaptured)
                    .environment(\.layoutDirection, lang.direction)
                    .transition(.opacity)
            }
        }
        .overlay(alignment: .top) {
            if screenshotNotice {
                ScreenshotNotice()
                    .environment(\.layoutDirection, lang.direction)
                    .padding(.top, 8)
                    .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .animation(.easeInOut(duration: 0.2), value: guardian.isCaptured)
        .animation(.easeInOut(duration: 0.15), value: scenePhase)
        .onChange(of: guardian.screenshots) { _ in
            guard secured else { return }
            guardian.report("screenshot", token: session.token)
            Haptic.warning()
            withAnimation(.spring(response: 0.4, dampingFraction: 0.85)) { screenshotNotice = true }
            Task {
                try? await Task.sleep(nanoseconds: 4_000_000_000)
                withAnimation(.easeIn(duration: 0.25)) { screenshotNotice = false }
            }
        }
        .onChange(of: guardian.isCaptured) { captured in
            if captured && secured { guardian.report("recording", token: session.token) }
        }
        .onChange(of: scenePhase) { phase in
            if phase == .active {
                Task { await session.refresh() }
                // They may have changed the permission in Settings meanwhile.
                Task { await notices.checkPermission() }
            }
        }
        // A tapped notification opens where it leads, once the project is there.
        .onChange(of: notices.tapped) { _ in followNotification() }
        .onChange(of: presenter.signedIn) { _ in followNotification() }
        .onChange(of: lang.code) { _ in notices.languageChanged() }
        .onChange(of: session.phase) { phase in
            if phase == .signedOut { presenter.closeAll(); presenter.tab = .project; presenter.path = [] }
        }
    }
}

extension RootView {
    fileprivate func followNotification() {
        guard let tap = notices.tapped, presenter.signedIn else { return }
        notices.tapped = nil
        withAnimation(.easeInOut(duration: 0.25)) { presenter.go(to: tap.section) }
        if let id = tap.id { Task { await notices.read(id) } }
    }
}

/// Everything the client sees, in one place so one surface protects it all.
private struct Surface: View {
    @EnvironmentObject private var session: Session
    @EnvironmentObject private var presenter: Presenter

    var body: some View {
        ZStack {
            Palette.paper.ignoresSafeArea()

            switch session.phase {
            case .launching:
                SplashView()
            case .signedOut:
                WelcomeFlow()
                    .transition(.opacity)
            case .signedIn:
                if session.payload != nil {
                    ProjectShell()
                        .transition(.opacity)
                } else if let refusal = session.refusal {
                    UnavailableView(message: refusal)
                } else {
                    SplashView()
                }
            }

            if let request = presenter.lightbox {
                LightboxView(request: request)
                    .transition(.opacity)
                    .zIndex(10)
            }
            if let file = presenter.file {
                FileViewer(file: file)
                    .transition(.move(edge: .bottom))
                    .zIndex(11)
            }
        }
        .animation(.easeInOut(duration: 0.35), value: session.phase)
        #if DEBUG
        .task(id: session.payload?.project.id) { DebugScreens.open(session: session, presenter: presenter) }
        #endif
    }
}

/// Signed out: the code, and the studio's own work for somebody who has not
/// been given one yet.
private struct WelcomeFlow: View {
    @EnvironmentObject private var work: WorkStore
    @State private var path = NavigationPath()

    var body: some View {
        NavigationStack(path: $path) {
            CodeEntryView()
                .toolbar(.hidden, for: .navigationBar)
                .navigationDestination(for: WorkRoute.self) { _ in WorkView() }
                .navigationDestination(for: WorkProject.self) { WorkProjectView(project: $0) }
        }
        .tint(Palette.ink)
        #if DEBUG
        .task {
            // `-neonScreen work` and `work-project`, for a developer's screenshots.
            guard let name = DebugRoute.screen, name.hasPrefix("work") else { return }
            path.append(WorkRoute.all)
            if name == "work-project" {
                await work.load()
                if let first = work.work?.projects.first { path.append(first) }
            }
        }
        #endif
    }
}

struct SplashView: View {
    @State private var breathing = false

    var body: some View {
        ZStack {
            Palette.paper.ignoresSafeArea()
            LogoMark(width: 150)
                .opacity(breathing ? 1 : 0.55)
                .onAppear {
                    withAnimation(.easeInOut(duration: 1.1).repeatForever(autoreverses: true)) { breathing = true }
                }
        }
    }
}

/// The project exists and the code is right, but the studio is not showing it
/// at the moment. The server's own sentence says which.
struct UnavailableView: View {
    @EnvironmentObject private var session: Session
    let message: String

    var body: some View {
        VStack(spacing: 22) {
            Spacer()
            LogoMark(width: 110)
            Text(T("Not available right now"))
                .font(.display)
                .foregroundStyle(Palette.ink)
                .multilineTextAlignment(.center)
            Text(T(message))
                .font(.body)
                .foregroundStyle(Palette.inkDim)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 36)
            Spacer()
            VStack(spacing: 12) {
                Button {
                    Task { await session.refresh() }
                } label: {
                    if session.isRefreshing { ProgressView().tint(Palette.paper) } else { Text(T("Try again")) }
                }
                .buttonStyle(PrimaryButtonStyle())
                Button(T("Use another code")) { session.signOut() }
                    .buttonStyle(QuietButtonStyle())
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 24)
        }
        .background(Palette.paper.ignoresSafeArea())
    }
}

/// Said when the screenshot buttons are pressed on a secured proposal. The
/// picture iOS saved is blank where the proposal was.
struct ScreenshotNotice: View {
    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: "lock.shield.fill")
                .font(.title3)
                .foregroundStyle(Palette.onDark)
            VStack(alignment: .leading, spacing: 2) {
                Text(T("Screenshots are off for this proposal"))
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.white)
                Text(T("NEON shared it with you privately. The attempt was recorded."))
                    .font(.caption)
                    .foregroundStyle(.white.opacity(0.7))
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 13)
        .background(Palette.night, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .shadow(color: .black.opacity(0.25), radius: 18, y: 8)
        .padding(.horizontal, 14)
        .accessibilityElement(children: .combine)
    }
}

#if DEBUG
/// `-neonScreen <name>`: opens on a screen, for a developer's screenshots.
@MainActor
enum DebugScreens {
    private static var done = false

    static func open(session: Session, presenter: Presenter) {
        guard !done, let name = DebugRoute.screen, let payload = session.payload else { return }
        done = true
        switch name {
        case "gallery": presenter.tab = .gallery
        case "approvals": presenter.tab = .approvals
        case "messages": presenter.tab = .messages
        case "drawings": presenter.path = [.drawings]
        case "documents": presenter.path = [.documents]
        case "materials": presenter.path = [.materials]
        case "furniture": presenter.path = [.furniture]
        case "boq": presenter.path = [.boq]
        case "pricing": presenter.path = [.pricing]
        case "notices": presenter.inboxOpen = true
        case "lightbox", "lightbox-before", "lightbox-details":
            let images = payload.allImages
            let wanted = name == "lightbox-before" ? images.first(where: \.hasBefore)
                : name == "lightbox-details" ? images.first(where: { !($0.hotspots ?? []).isEmpty })
                : images.dropFirst(2).first
            if let image = wanted ?? images.first, let index = images.firstIndex(of: image) {
                presenter.lightbox = LightboxRequest(images: images, index: index, comparing: name == "lightbox-before", details: name == "lightbox-details")
            }
        case "file":
            if let drawing = payload.drawings.first {
                presenter.open(FileRequest(title: drawing.name, subtitle: drawing.drawingNumber, path: drawing.fileUrl, fileType: drawing.fileType))
            }
        default: break
        }
    }
}
#endif
