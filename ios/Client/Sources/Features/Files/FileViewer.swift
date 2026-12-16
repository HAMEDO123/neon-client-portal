import SwiftUI
import PDFKit

/// A drawing or a document, opened inside the app: a PDF with its pages, a
/// picture with zoom. Nothing is handed to another app unless the studio
/// allows downloads — and never on a secured proposal.
struct FileViewer: View {
    @EnvironmentObject private var session: Session
    @EnvironmentObject private var presenter: Presenter
    let file: FileRequest

    private enum Loaded {
        case pdf(PDFDocument, Data)
        case image(UIImage, Data)
    }

    @State private var loaded: Loaded?
    @State private var problem: String?
    @State private var page = 1
    @State private var pages = 0

    private var kind: String {
        let type = (file.fileType ?? "").lowercased()
        if !type.isEmpty { return type }
        return (API.url(file.path)?.pathExtension ?? "").lowercased()
    }

    private var isPicture: Bool { ["jpg", "jpeg", "png", "webp", "heic", "gif"].contains(kind) }
    private var canShow: Bool { kind == "pdf" || isPicture }

    var body: some View {
        VStack(spacing: 0) {
            header
            ZStack {
                Palette.tint.opacity(0.6)
                content
                if session.project?.isWatermarked ?? false, loaded != nil {
                    Watermark(label: watermarkLabel, tone: Palette.ink)
                }
            }
            .clipped()
        }
        .background(Palette.paper.ignoresSafeArea())
        .task(id: file.id) { await load() }
    }

    private var watermarkLabel: String {
        let project = session.project
        if project?.isSecured ?? false {
            return "\(project?.clientName ?? "")  ·  \(Format.watermarkDay())  ·  NEON  ·  CONFIDENTIAL"
        }
        return "NEON  ·  APPS & INTERIOR DESIGN"
    }

    private var header: some View {
        HStack(spacing: 12) {
            Button {
                withAnimation(.easeIn(duration: 0.25)) { presenter.file = nil }
            } label: {
                Image(systemName: "chevron.down")
                    .font(.body.weight(.semibold))
                    .foregroundStyle(Palette.ink)
                    .frame(width: 42, height: 42)
                    .background(Palette.card, in: Circle())
                    .overlay(Circle().strokeBorder(Palette.line, lineWidth: 1))
            }
            .accessibilityLabel(T("Close"))

            VStack(alignment: .leading, spacing: 1) {
                Text(file.title)
                    .font(.cardTitle)
                    .foregroundStyle(Palette.ink)
                    .lineLimit(1)
                let under = [file.subtitle, pages > 1 ? T("Page {a} of {b}", ["a": "\(page)", "b": "\(pages)"]) : nil]
                    .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: "  ·  ")
                if !under.isEmpty {
                    Text(under)
                        .font(.caption.monospacedDigit())
                        .foregroundStyle(Palette.inkDim)
                        .lineLimit(1)
                }
            }
            Spacer(minLength: 0)

            if session.project?.isSecured ?? false {
                Image(systemName: "lock.fill")
                    .font(.footnote)
                    .foregroundStyle(Palette.bronze)
                    .frame(width: 42, height: 42)
                    .accessibilityLabel(T("Protected"))
            } else if session.project?.mayDownload ?? false, let shareable = shareURL {
                ShareLink(item: shareable) {
                    Image(systemName: "square.and.arrow.up")
                        .font(.body.weight(.medium))
                        .foregroundStyle(Palette.ink)
                        .frame(width: 42, height: 42)
                        .background(Palette.card, in: Circle())
                        .overlay(Circle().strokeBorder(Palette.line, lineWidth: 1))
                }
                .accessibilityLabel(T("Share"))
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .background(Palette.paper)
        .overlay(alignment: .bottom) { Palette.line.frame(height: 1) }
    }

    @ViewBuilder
    private var content: some View {
        if let loaded {
            switch loaded {
            case .pdf(let document, _):
                PDFPages(document: document, locked: session.project?.isSecured ?? false, page: $page)
            case .image(let image, _):
                ZoomableScroll {
                    Image(uiImage: image).resizable().scaledToFit().padding(8)
                }
            }
        } else if let problem {
            VStack(spacing: 16) {
                Image(systemName: canShow ? "wifi.exclamationmark" : "doc.questionmark")
                    .font(.system(size: 32, weight: .light))
                    .foregroundStyle(Palette.bronzeMid)
                Text(T(problem))
                    .font(.subheadline)
                    .foregroundStyle(Palette.inkDim)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 40)
                if canShow {
                    Button(T("Try again")) { Task { await load() } }
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Palette.bronze)
                }
            }
        } else {
            VStack(spacing: 14) {
                ProgressView().tint(Palette.bronze)
                Text(T("Opening the file…"))
                    .font(.footnote)
                    .foregroundStyle(Palette.inkDim)
            }
        }
    }

    /// A copy in the app's temporary folder, made only when sharing is allowed.
    private var shareURL: URL? {
        guard let loaded else { return nil }
        let data: Data
        switch loaded {
        case .pdf(_, let bytes), .image(_, let bytes): data = bytes
        }
        let safe = file.title.replacingOccurrences(of: "/", with: "-")
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(safe).\(kind.isEmpty ? "pdf" : kind)")
        try? data.write(to: url, options: .atomic)
        return url
    }

    private func load() async {
        problem = nil
        loaded = nil
        guard canShow else {
            problem = "This kind of file can't be shown in the app. Ask NEON for a PDF copy."
            return
        }
        guard let url = API.url(file.path) else {
            problem = "This file couldn't be opened. Check your connection and try again."
            return
        }
        do {
            let data = try await ImagePipeline.shared.data(url)
            if kind == "pdf", let document = PDFDocument(data: data) {
                pages = document.pageCount
                page = 1
                loaded = .pdf(document, data)
            } else if isPicture, let image = UIImage(data: data) {
                loaded = .image(image, data)
            } else {
                problem = "This file couldn't be opened. Check your connection and try again."
            }
        } catch {
            if !Task.isCancelled { problem = "This file couldn't be opened. Check your connection and try again." }
        }
    }
}

/// PDFKit's own viewer: sharp at any zoom, as a drawing must be. On a secured
/// proposal its text cannot be selected, copied or dragged out.
private struct PDFPages: UIViewRepresentable {
    let document: PDFDocument
    let locked: Bool
    @Binding var page: Int

    func makeCoordinator() -> Coordinator { Coordinator(page: $page) }

    func makeUIView(context: Context) -> LockablePDFView {
        let view = LockablePDFView()
        view.locked = locked
        view.autoScales = true
        view.displayMode = .singlePageContinuous
        view.displayDirection = .vertical
        view.pageShadowsEnabled = true
        view.backgroundColor = .clear
        view.document = document
        view.pageBreakMargins = UIEdgeInsets(top: 10, left: 10, bottom: 10, right: 10)
        view.lock()
        NotificationCenter.default.addObserver(
            context.coordinator, selector: #selector(Coordinator.pageChanged(_:)),
            name: .PDFViewPageChanged, object: view
        )
        return view
    }

    func updateUIView(_ view: LockablePDFView, context: Context) {
        if view.document !== document { view.document = document }
        view.lock()
    }

    final class Coordinator: NSObject {
        @Binding var page: Int
        init(page: Binding<Int>) { _page = page }

        @objc func pageChanged(_ note: Notification) {
            guard let view = note.object as? PDFView, let current = view.currentPage, let document = view.document else { return }
            let number = document.index(for: current) + 1
            DispatchQueue.main.async { self.page = number }
        }
    }
}

final class LockablePDFView: PDFView {
    var locked = false

    override func canPerformAction(_ action: Selector, withSender sender: Any?) -> Bool {
        locked ? false : super.canPerformAction(action, withSender: sender)
    }

    override func addGestureRecognizer(_ recognizer: UIGestureRecognizer) {
        if locked, recognizer is UILongPressGestureRecognizer { recognizer.isEnabled = false }
        super.addGestureRecognizer(recognizer)
    }

    /// Selection starts with a long press, and a drag carries a page out as a
    /// file: both are switched off wherever PDFKit has put them.
    func lock() {
        guard locked else { return }
        func walk(_ view: UIView) {
            view.gestureRecognizers?.forEach { if $0 is UILongPressGestureRecognizer { $0.isEnabled = false } }
            view.interactions.filter { $0 is UIDragInteraction }.forEach { view.removeInteraction($0) }
            view.subviews.forEach(walk)
        }
        walk(self)
    }
}
