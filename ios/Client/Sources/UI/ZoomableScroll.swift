import SwiftUI
import UIKit

/// Pinch to zoom, drag to move, double tap to zoom in and back: what a
/// picture or a drawing is expected to do under a thumb.
struct ZoomableScroll<Content: View>: UIViewRepresentable {
    var maxZoom: CGFloat = 5
    var onTap: () -> Void = {}
    var onZoom: (Bool) -> Void = { _ in }
    @ViewBuilder var content: Content

    func makeCoordinator() -> Coordinator {
        Coordinator(host: UIHostingController(rootView: content), onTap: onTap, onZoom: onZoom)
    }

    func makeUIView(context: Context) -> FittingScrollView {
        let scroll = FittingScrollView()
        scroll.delegate = context.coordinator
        scroll.minimumZoomScale = 1
        scroll.maximumZoomScale = maxZoom
        scroll.bouncesZoom = true
        scroll.showsVerticalScrollIndicator = false
        scroll.showsHorizontalScrollIndicator = false
        scroll.contentInsetAdjustmentBehavior = .never
        scroll.backgroundColor = .clear
        scroll.decelerationRate = .fast

        let host = context.coordinator.host
        host.view.backgroundColor = .clear
        if #available(iOS 16.4, *) { host.safeAreaRegions = [] }
        scroll.addSubview(host.view)
        scroll.zoomed = host.view

        let double = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.doubleTap(_:)))
        double.numberOfTapsRequired = 2
        let single = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.singleTap))
        single.require(toFail: double)
        scroll.addGestureRecognizer(double)
        scroll.addGestureRecognizer(single)
        return scroll
    }

    func updateUIView(_ scroll: FittingScrollView, context: Context) {
        context.coordinator.host.rootView = content
        context.coordinator.onTap = onTap
        context.coordinator.onZoom = onZoom
    }

    final class Coordinator: NSObject, UIScrollViewDelegate {
        let host: UIHostingController<Content>
        var onTap: () -> Void
        var onZoom: (Bool) -> Void
        private var wasZoomed = false

        init(host: UIHostingController<Content>, onTap: @escaping () -> Void, onZoom: @escaping (Bool) -> Void) {
            self.host = host
            self.onTap = onTap
            self.onZoom = onZoom
        }

        func viewForZooming(in scrollView: UIScrollView) -> UIView? { host.view }

        func scrollViewDidZoom(_ scrollView: UIScrollView) {
            let zoomed = scrollView.zoomScale > 1.02
            if zoomed != wasZoomed {
                wasZoomed = zoomed
                onZoom(zoomed)
            }
        }

        @objc func singleTap() { onTap() }

        @objc func doubleTap(_ gesture: UITapGestureRecognizer) {
            guard let scroll = gesture.view as? UIScrollView else { return }
            if scroll.zoomScale > 1.02 {
                scroll.setZoomScale(1, animated: true)
            } else {
                let point = gesture.location(in: host.view)
                let scale: CGFloat = 2.6
                let size = CGSize(width: scroll.bounds.width / scale, height: scroll.bounds.height / scale)
                scroll.zoom(to: CGRect(x: point.x - size.width / 2, y: point.y - size.height / 2, width: size.width, height: size.height), animated: true)
            }
        }
    }
}

/// A scroll view whose content is exactly its own size until it is zoomed.
final class FittingScrollView: UIScrollView {
    weak var zoomed: UIView?
    private var fitted: CGSize = .zero

    override func layoutSubviews() {
        super.layoutSubviews()
        guard let zoomed, bounds.size != fitted, zoomScale == 1 else { return }
        fitted = bounds.size
        zoomed.frame = CGRect(origin: .zero, size: bounds.size)
        contentSize = bounds.size
    }
}
