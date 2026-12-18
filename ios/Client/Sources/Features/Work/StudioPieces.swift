import SwiftUI

/// What the studio says about itself, in one place.
enum Studio {
    /// The projects NEON has worked on, as the studio itself counts them (the
    /// owner's figure, 2026-12-18). It only grows, so it is shown with a plus.
    static let projects = 784
    /// The kinds of place NEON has designed for, by the studio's own count
    /// (the owner's figure, the same day). The portfolio groups what it shows
    /// into four broad kinds; this is the full list.
    static let sectors = 30
    /// The countries NEON's projects have reached (the owner's figure).
    static let countries = 6
}

// MARK: - Arriving

/// Whether the section a view sits in has come onto the screen yet. True
/// unless something above says otherwise (the project page's sections do).
private struct RevealedKey: EnvironmentKey {
    static let defaultValue = true
}

extension EnvironmentValues {
    var isRevealed: Bool {
        get { self[RevealedKey.self] }
        set { self[RevealedKey.self] = newValue }
    }
}

extension View {
    /// Words over a picture come in one after another, each a beat behind the last.
    func arriving(_ arrived: Bool, step: Int, still: Bool) -> some View {
        self
            .opacity(arrived ? 1 : 0)
            .offset(y: arrived || still ? 0 : 18)
            .animation(still ? nil : .easeOut(duration: 0.75).delay(0.12 + Double(step) * 0.13), value: arrived)
    }
}

/// A figure that counts up to itself when its section arrives.
struct RollingNumber: View {
    let target: Int
    var suffix = ""
    @Environment(\.isRevealed) private var revealed
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var value: Double = 0

    var body: some View {
        Digits(value: value, suffix: suffix)
            .onAppear { if revealed { roll() } }
            .onChange(of: revealed) { if $0 { roll() } }
            .onChange(of: target) { _ in if revealed { roll() } }
            .accessibilityLabel("\(target)\(suffix)")
    }

    private func roll() {
        if still { value = Double(target); return }
        withAnimation(.easeOut(duration: 1.6).delay(0.2)) { value = Double(target) }
    }

    private struct Digits: View, Animatable {
        var value: Double
        let suffix: String
        var animatableData: Double {
            get { value }
            set { value = newValue }
        }
        var body: some View {
            Text(verbatim: "\(Int(value.rounded()))\(suffix)").monospacedDigit()
        }
    }
}

// MARK: - The studio's work, moving

/// The portfolio's covers, one fading into the next, each drifting slowly
/// while it is shown. It fills whatever it is laid over.
struct WorkSlides: View {
    let slides: [WorkProject]
    @Binding var slide: Int
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var started = false

    private let beat = Timer.publish(every: 5.5, on: .main, in: .common).autoconnect()

    var body: some View {
        // Every picture is given the box's exact size and cut to it. Left to
        // size themselves, a wide photo and a tall one disagree about how big
        // the stack is, and the wide one ends up short of the top.
        GeometryReader { box in
            ZStack {
                ForEach(Array(slides.enumerated()), id: \.element.id) { index, project in
                    RemoteImage(path: project.cover, maxPixel: 1400)
                        .frame(width: box.size.width, height: box.size.height)
                        .scaleEffect(index == slide && started && !still ? 1.1 : 1)
                        .animation(.linear(duration: 7.5), value: slide)
                        .animation(.linear(duration: 7.5), value: started)
                        .frame(width: box.size.width, height: box.size.height)
                        .clipped()
                        .opacity(index == slide ? 1 : 0)
                        .animation(.easeInOut(duration: 1.3), value: slide)
                }
            }
        }
        .onAppear { started = true }
        .onReceive(beat) { _ in
            guard slides.count > 1 else { return }
            slide = (slide + 1) % slides.count
        }
        .accessibilityHidden(true)
    }
}

/// Which picture is showing, and whose it is.
struct SlideCaption: View {
    let slides: [WorkProject]
    let slide: Int

    var body: some View {
        if slides.count > 1, slides.indices.contains(slide) {
            HStack(spacing: 10) {
                HStack(spacing: 5) {
                    ForEach(slides.indices, id: \.self) { index in
                        Capsule()
                            .fill(index == slide ? Palette.onDark : .white.opacity(0.3))
                            .frame(width: index == slide ? 18 : 5, height: 5)
                    }
                }
                .animation(.easeInOut(duration: 0.5), value: slide)
                Text(slides[slide].title)
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.white.opacity(0.78))
                    .lineLimit(1)
                    .id(slide)
                    .transition(.opacity)
            }
            .animation(.easeInOut(duration: 0.6), value: slide)
            .accessibilityHidden(true)
        }
    }
}

/// The studio in numbers, for a dark ground: the projects it has worked on,
/// the kinds of place it has designed for and the countries its work has
/// reached. All three are the studio's own figures (`Studio`).
struct StudioFigures: View {

    private var figures: [(count: Int, suffix: String, label: String)] {
        [
            (count: Studio.projects, suffix: "+", label: "Projects"),
            (count: Studio.sectors, suffix: "", label: "Sectors"),
            (count: Studio.countries, suffix: "", label: "Countries"),
        ]
    }

    var body: some View {
        HStack(alignment: .center, spacing: 0) {
            ForEach(Array(figures.enumerated()), id: \.offset) { index, figure in
                if index > 0 {
                    Color.white.opacity(0.16).frame(width: 1, height: 40)
                }
                VStack(spacing: 3) {
                    RollingNumber(target: figure.count, suffix: figure.suffix)
                        .font(.system(size: index == 0 ? 36 : 30, weight: .medium, design: .serif))
                        .foregroundStyle(
                            LinearGradient(colors: [Color(hex: 0xF0DDBF), Palette.onDark, Palette.bronzeMid], startPoint: .top, endPoint: .bottom)
                        )
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                        .frame(height: 42, alignment: .bottom)
                    Text(T(figure.label))
                        .font(.caption)
                        .foregroundStyle(.white.opacity(0.66))
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
                .frame(maxWidth: .infinity)
                .accessibilityElement(children: .combine)
            }
        }
        .padding(.vertical, 14)
        .background(.black.opacity(0.28), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .background(.ultraThinMaterial.opacity(0.55), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Palette.onDark.opacity(0.28), lineWidth: 1))
        .environment(\.colorScheme, .dark)
    }
}
