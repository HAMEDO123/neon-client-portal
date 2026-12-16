import SwiftUI
import UIKit

/// Everything drawn inside this is left out of screenshots, screen recordings
/// and mirroring: the picture a capture gets is blank where the content was.
///
/// iOS draws a secure text field's contents on a layer the capture pipeline
/// skips — the reason a password never appears in a screen recording. A view
/// placed on that same layer is skipped with it. The app's whole interface is
/// placed there when a proposal is secured, which is what a banking or a
/// streaming app does.
///
/// It cannot stop a second phone photographing the screen; the watermark
/// (`Watermark`) is what names whose copy that was.
struct SecureContainer<Content: View>: UIViewControllerRepresentable {
    let secured: Bool
    @ViewBuilder var content: Content

    func makeUIViewController(context: Context) -> SecureHostController<Content> {
        SecureHostController(content: content, secured: secured)
    }

    func updateUIViewController(_ controller: SecureHostController<Content>, context: Context) {
        controller.host.rootView = content
        controller.secured = secured
    }
}

final class SecureHostController<Content: View>: UIViewController {
    let host: UIHostingController<Content>
    private let field = UITextField()

    var secured: Bool {
        didSet { if secured != oldValue { field.isSecureTextEntry = secured } }
    }

    /// Whether the protected layer was found on this version of iOS. When it
    /// was not, nothing here blocks a capture and `SecureGuard` covers the
    /// content the moment one is noticed instead.
    private(set) var isShielded = false

    init(content: Content, secured: Bool) {
        self.host = UIHostingController(rootView: content)
        self.secured = secured
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
        host.view.backgroundColor = .clear
        // Paper and ink whatever the phone is set to, and whatever the root
        // asks of the status bar (RootView).
        host.overrideUserInterfaceStyle = .light

        field.isSecureTextEntry = secured
        field.isUserInteractionEnabled = false

        // The field's own drawing surface. Its class is private and has been
        // renamed between versions, so it is found by what it is called.
        field.layoutIfNeeded()
        let canvas = field.subviews.first { String(describing: type(of: $0)).contains("CanvasView") }
        let surface = canvas ?? UIView()
        isShielded = canvas != nil
        SecureStatus.shielded = isShielded
        #if DEBUG
        print("NEON secure surface:", isShielded ? "found (\(type(of: surface)))" : "NOT FOUND on this iOS")
        #endif

        surface.subviews.forEach { $0.removeFromSuperview() }
        surface.isUserInteractionEnabled = true
        surface.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(surface)

        addChild(host)
        host.view.translatesAutoresizingMaskIntoConstraints = false
        surface.addSubview(host.view)
        NSLayoutConstraint.activate([
            surface.topAnchor.constraint(equalTo: view.topAnchor),
            surface.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            surface.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            surface.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            host.view.topAnchor.constraint(equalTo: surface.topAnchor),
            host.view.bottomAnchor.constraint(equalTo: surface.bottomAnchor),
            host.view.leadingAnchor.constraint(equalTo: surface.leadingAnchor),
            host.view.trailingAnchor.constraint(equalTo: surface.trailingAnchor),
        ])
        host.didMove(toParent: self)
    }
}

/// What the container found, for `SecureGuard` to read.
enum SecureStatus {
    static var shielded = false
}

extension View {
    /// A sheet is presented outside the view that presented it, so it is
    /// outside that view's protection too: each one wraps its own content.
    func secured(_ on: Bool) -> some View {
        SecureContainer(secured: on) { self }
            .ignoresSafeArea()
    }
}
