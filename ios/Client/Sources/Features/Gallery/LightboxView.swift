import SwiftUI
import AVFoundation

/// A room's pictures, full screen: swipe between them, pinch into one, compare
/// it with how the room was, and tap the marked pieces to read what they are.
struct LightboxView: View {
    @EnvironmentObject private var session: Session
    @EnvironmentObject private var presenter: Presenter
    let request: LightboxRequest

    @State private var index: Int
    @State private var chrome = true
    @State private var comparing = false
    @State private var details = false
    @State private var picked: Hotspot?
    @State private var zoomed = false

    init(request: LightboxRequest) {
        self.request = request
        _index = State(initialValue: request.index)
        _comparing = State(initialValue: request.comparing)
        _details = State(initialValue: request.details)
    }

    private var image: GalleryImage { request.images[min(index, request.images.count - 1)] }
    private var hotspots: [Hotspot] { image.hotspots ?? [] }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()

            TabView(selection: $index) {
                ForEach(Array(request.images.enumerated()), id: \.element.id) { offset, item in
                    LightboxPage(
                        image: item,
                        comparing: comparing && offset == index && item.hasBefore,
                        hotspots: details && offset == index ? (item.hotspots ?? []) : [],
                        picked: picked,
                        onTap: { withAnimation(.easeOut(duration: 0.2)) { chrome.toggle() } },
                        onZoom: { zoomed = $0 },
                        onPick: { spot in withAnimation(.spring(response: 0.35, dampingFraction: 0.85)) { picked = spot } }
                    )
                    .tag(offset)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .ignoresSafeArea()

            if session.project?.isWatermarked ?? false {
                Watermark(label: watermarkLabel)
                    .ignoresSafeArea()
            }

            if chrome {
                VStack(spacing: 0) {
                    topBar
                    Spacer()
                    bottomBar
                }
                .transition(.opacity)
            }
        }
        .environment(\.colorScheme, .dark)
        .onChange(of: index) { _ in
            comparing = false
            picked = nil
        }
        .onAppear { Orientation.allowLandscape(true) }
        .onDisappear { Orientation.allowLandscape(false) }
    }

    private var watermarkLabel: String {
        let project = session.project
        if project?.isSecured ?? false {
            return "\(project?.clientName ?? "")  ·  \(Format.watermarkDay())  ·  NEON  ·  CONFIDENTIAL"
        }
        return "NEON  ·  APPS & INTERIOR DESIGN"
    }

    private var topBar: some View {
        HStack {
            Button {
                withAnimation(.easeIn(duration: 0.22)) { presenter.lightbox = nil }
            } label: {
                Image(systemName: "xmark")
                    .font(.body.weight(.semibold))
                    .foregroundStyle(.white)
                    .frame(width: 42, height: 42)
                    .background(.ultraThinMaterial, in: Circle())
            }
            .accessibilityLabel(T("Close"))
            Spacer()
            Text(T("{a} of {b}", ["a": "\(index + 1)", "b": "\(request.images.count)"]))
                .font(.footnote.weight(.semibold).monospacedDigit())
                .foregroundStyle(.white)
                .padding(.horizontal, 14)
                .padding(.vertical, 9)
                .background(.ultraThinMaterial, in: Capsule())
        }
        .padding(.horizontal, 16)
        .padding(.top, 6)
    }

    private var bottomBar: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let spot = picked {
                HotspotCard(spot: spot) { withAnimation(.easeOut(duration: 0.2)) { picked = nil } }
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
            if let caption = image.caption, !caption.isEmpty, picked == nil {
                Text(caption)
                    .font(.system(.title3, design: .serif))
                    .foregroundStyle(.white)
                    .fixedSize(horizontal: false, vertical: true)
                    .shadow(color: .black.opacity(0.6), radius: 6, y: 1)
            }
            if image.hasBefore || !hotspots.isEmpty {
                HStack(spacing: 10) {
                    if image.hasBefore {
                        LightboxToggle(icon: "circle.lefthalf.filled", text: T("Before & After"), on: comparing) {
                            withAnimation(.easeInOut(duration: 0.25)) {
                                comparing.toggle()
                                if comparing { details = false; picked = nil }
                            }
                        }
                    }
                    if !hotspots.isEmpty {
                        LightboxToggle(icon: "smallcircle.filled.circle", text: T("Details"), on: details) {
                            withAnimation(.easeInOut(duration: 0.25)) {
                                details.toggle()
                                picked = nil
                                if details { comparing = false }
                            }
                        }
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 20)
        .padding(.top, 60)
        .padding(.bottom, 14)
        .background(
            LinearGradient(colors: [.clear, .black.opacity(0.78)], startPoint: .top, endPoint: .bottom)
                .ignoresSafeArea()
                .allowsHitTesting(false)
        )
    }
}

private struct LightboxToggle: View {
    let icon: String
    let text: String
    let on: Bool
    let action: () -> Void

    var body: some View {
        Button {
            Haptic.tap()
            action()
        } label: {
            Label(text, systemImage: icon)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(on ? Palette.night : .white)
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background {
                    if on { Capsule().fill(Palette.onDark) } else { Capsule().fill(.ultraThinMaterial) }
                }
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

private struct HotspotCard: View {
    let spot: Hotspot
    let close: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                if let category = spot.category, !category.isEmpty {
                    Text(category).kickerStyle(Palette.onDark)
                }
                Spacer()
                Button(action: close) {
                    Image(systemName: "xmark")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(.white.opacity(0.7))
                        .frame(width: 28, height: 28)
                        .background(.white.opacity(0.1), in: Circle())
                }
                .accessibilityLabel(T("Close"))
            }
            Text(spot.label)
                .font(.title)
                .foregroundStyle(.white)
            if let description = spot.description, !description.isEmpty {
                Text(description)
                    .font(.subheadline)
                    .foregroundStyle(.white.opacity(0.78))
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let link = spot.linkLabel, !link.isEmpty {
                Label(link, systemImage: "tag")
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(Palette.onDark)
                    .padding(.top, 2)
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Palette.night.opacity(0.94), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(.white.opacity(0.1), lineWidth: 1))
    }
}

/// One picture of the viewer.
private struct LightboxPage: View {
    let image: GalleryImage
    let comparing: Bool
    let hotspots: [Hotspot]
    let picked: Hotspot?
    let onTap: () -> Void
    let onZoom: (Bool) -> Void
    let onPick: (Hotspot) -> Void

    @State private var loaded: UIImage?
    @State private var before: UIImage?
    @State private var failed = false

    var body: some View {
        ZStack {
            if let loaded {
                if comparing, let before {
                    BeforeAfter(before: before, after: loaded)
                        .padding(.vertical, 110)
                        .transition(.opacity)
                } else {
                    ZoomableScroll(onTap: onTap, onZoom: onZoom) {
                        Fitted(image: loaded, hotspots: hotspots, picked: picked, onPick: onPick)
                    }
                    .ignoresSafeArea()
                    .transition(.opacity)
                }
            } else if failed {
                VStack(spacing: 12) {
                    Image(systemName: "wifi.exclamationmark").font(.title)
                    Button(T("Try again")) { Task { await load() } }
                        .font(.subheadline.weight(.semibold))
                }
                .foregroundStyle(.white.opacity(0.8))
            } else {
                ProgressView().tint(.white)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .contentShape(Rectangle())
        .task(id: image.id) { await load() }
        .task(id: comparing) {
            guard comparing, before == nil, let url = API.url(image.beforeImageUrl) else { return }
            before = try? await ImagePipeline.shared.image(url, maxPixel: 2400)
        }
    }

    private func load() async {
        guard let url = API.url(image.imageUrl) else { failed = true; return }
        failed = false
        // The gallery's own copy first, so the page is never blank; then the
        // full picture, which is what a pinch needs.
        for size in [700, 1300] as [CGFloat] {
            if loaded == nil, let small = ImagePipeline.shared.cached(url, maxPixel: size) { loaded = small }
        }
        do {
            let full = try await ImagePipeline.shared.image(url, maxPixel: 2600)
            withAnimation(.easeOut(duration: 0.2)) { loaded = full }
        } catch {
            if loaded == nil && !Task.isCancelled { failed = true }
        }
    }
}

/// The picture at the largest size that fits, with its marked pieces on it.
private struct Fitted: View {
    let image: UIImage
    let hotspots: [Hotspot]
    let picked: Hotspot?
    let onPick: (Hotspot) -> Void

    var body: some View {
        GeometryReader { box in
            let frame = AVMakeRect(aspectRatio: image.size, insideRect: CGRect(origin: .zero, size: box.size))
            ZStack(alignment: .topLeading) {
                Image(uiImage: image)
                    .resizable()
                    .frame(width: frame.width, height: frame.height)
                    .offset(x: frame.minX, y: frame.minY)
                ForEach(hotspots) { spot in
                    HotspotDot(on: picked?.id == spot.id)
                        .position(
                            x: frame.minX + frame.width * spot.xPercent.value / 100,
                            y: frame.minY + frame.height * spot.yPercent.value / 100
                        )
                        .onTapGesture {
                            Haptic.tap()
                            onPick(spot)
                        }
                        .accessibilityLabel(spot.label)
                        .accessibilityAddTraits(.isButton)
                }
            }
        }
        // A point on a picture is where it is, in either language.
        .environment(\.layoutDirection, .leftToRight)
        .ignoresSafeArea()
    }
}

private struct HotspotDot: View {
    let on: Bool
    @State private var pulsing = false
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        ZStack {
            Circle()
                .fill(.white.opacity(0.28))
                .frame(width: 34, height: 34)
                .scaleEffect(pulsing ? 1.35 : 0.85)
                .opacity(pulsing ? 0 : 1)
            Circle()
                .fill(on ? Palette.onDark : .white)
                .frame(width: 16, height: 16)
                .overlay(Circle().strokeBorder(.black.opacity(0.25), lineWidth: 1))
                .shadow(color: .black.opacity(0.5), radius: 4, y: 1)
        }
        .frame(width: 44, height: 44)
        .contentShape(Circle())
        .onAppear {
            guard !still else { return }
            withAnimation(.easeOut(duration: 1.5).repeatForever(autoreverses: false)) { pulsing = true }
        }
    }
}

/// How the room was against how it will be: drag the line across.
private struct BeforeAfter: View {
    let before: UIImage
    let after: UIImage
    @State private var split: CGFloat = 0.5

    var body: some View {
        GeometryReader { box in
            let frame = AVMakeRect(aspectRatio: after.size, insideRect: CGRect(origin: .zero, size: box.size))
            ZStack(alignment: .topLeading) {
                Image(uiImage: after)
                    .resizable()
                    .frame(width: frame.width, height: frame.height)
                Image(uiImage: before)
                    .resizable()
                    .aspectRatio(contentMode: .fill)
                    .frame(width: frame.width, height: frame.height)
                    .clipped()
                    .mask(alignment: .leading) {
                        Rectangle().frame(width: frame.width * split)
                    }

                tag(T("Before")).padding(10)
                    .opacity(split > 0.18 ? 1 : 0)
                tag(T("After")).padding(10)
                    .frame(width: frame.width, alignment: .trailing)
                    .opacity(split < 0.82 ? 1 : 0)

                Rectangle()
                    .fill(.white)
                    .frame(width: 2, height: frame.height)
                    .shadow(color: .black.opacity(0.5), radius: 3)
                    .overlay {
                        Image(systemName: "chevron.left.chevron.right")
                            .font(.footnote.weight(.bold))
                            .foregroundStyle(Palette.ink)
                            .frame(width: 44, height: 44)
                            .background(.white, in: Circle())
                            .shadow(color: .black.opacity(0.35), radius: 8, y: 2)
                    }
                    .offset(x: frame.width * split - 1)
            }
            .frame(width: frame.width, height: frame.height)
            .clipShape(RoundedRectangle(cornerRadius: 4))
            .offset(x: frame.minX, y: frame.minY)
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { value in
                        split = min(1, max(0, (value.location.x - frame.minX) / frame.width))
                    }
            )
            .accessibilityElement()
            .accessibilityLabel(T("Before & After"))
            .accessibilityAdjustableAction { direction in
                split = min(1, max(0, split + (direction == .increment ? 0.1 : -0.1)))
            }
        }
        .environment(\.layoutDirection, .leftToRight)
    }

    private func tag(_ text: String) -> some View {
        Text(text)
            .font(.caption2.weight(.bold))
            .textCase(.uppercase)
            .tracking(1)
            .foregroundStyle(.white)
            .padding(.horizontal, 9)
            .padding(.vertical, 5)
            .background(.black.opacity(0.55), in: Capsule())
    }
}
