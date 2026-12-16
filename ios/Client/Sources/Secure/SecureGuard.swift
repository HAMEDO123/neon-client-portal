import SwiftUI
import UIKit
import Combine

/// What the phone is doing that a secured proposal cares about: being
/// recorded or mirrored, sitting in the app switcher, or having just had its
/// screenshot buttons pressed.
@MainActor
final class SecureGuard: ObservableObject {
    /// The screen is being recorded, mirrored or AirPlayed.
    @Published private(set) var isCaptured = false
    /// Counts screenshots taken, so a view can react to each one.
    @Published private(set) var screenshots = 0

    private var bag: Set<AnyCancellable> = []
    private var lastReport: [String: Date] = [:]

    init() {
        let center = NotificationCenter.default
        center.publisher(for: UIScreen.capturedDidChangeNotification)
            .merge(with: center.publisher(for: UIApplication.didBecomeActiveNotification))
            .sink { [weak self] _ in self?.readCapture() }
            .store(in: &bag)
        center.publisher(for: UIApplication.userDidTakeScreenshotNotification)
            .sink { [weak self] _ in self?.screenshots += 1 }
            .store(in: &bag)
        readCapture()
    }

    private func readCapture() {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        isCaptured = scenes.contains { $0.screen.isCaptured }
    }

    /// Tells the studio, once a minute at most for each kind: the project's
    /// activity is where the manager reads it.
    func report(_ kind: String, token: String?) {
        guard let token else { return }
        if let last = lastReport[kind], Date().timeIntervalSince(last) < 60 { return }
        lastReport[kind] = Date()
        Task.detached { await API.secureAttempt(token: token, kind: kind) }
    }
}

/// The line laid across a secured picture or drawing: whose copy this is, and
/// the day it was looked at. A photograph of the screen carries it.
struct Watermark: View {
    let label: String
    var tone: Color = .white

    var body: some View {
        Canvas { context, size in
            let text = context.resolve(
                Text(label)
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundColor(tone.opacity(0.13))
            )
            let shadow = context.resolve(
                Text(label)
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundColor(Color.black.opacity(0.10))
            )
            let measured = text.measure(in: CGSize(width: 2000, height: 100))
            let stepX = measured.width + 70
            let stepY: CGFloat = 120
            context.rotate(by: .degrees(-16))
            var row = 0
            var y = -size.height * 0.4
            while y < size.height * 1.6 {
                var x = -size.width - (row.isMultiple(of: 2) ? 0 : stepX / 2)
                while x < size.width * 1.6 {
                    context.draw(shadow, at: CGPoint(x: x + 1, y: y + 1), anchor: .topLeading)
                    context.draw(text, at: CGPoint(x: x, y: y), anchor: .topLeading)
                    x += stepX
                }
                y += stepY
                row += 1
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .environment(\.layoutDirection, .leftToRight)
    }
}

/// What is shown instead of the proposal while the screen is being recorded or
/// the app is in the switcher.
struct PrivacyCover: View {
    var recording: Bool

    var body: some View {
        ZStack {
            Palette.night.ignoresSafeArea()
            VStack(spacing: 18) {
                Image(systemName: recording ? "record.circle" : "lock.fill")
                    .font(.system(size: 30, weight: .light))
                    .foregroundStyle(Palette.onDark)
                    .frame(width: 80, height: 80)
                    .background(Color.white.opacity(0.06), in: Circle())
                Text(T("Protected content"))
                    .font(.title)
                    .foregroundStyle(.white)
                Text(recording
                     ? T("Screen recording is on. Stop recording or mirroring to keep viewing.")
                     : T("This proposal is shared with you privately by NEON."))
                    .font(.subheadline)
                    .foregroundStyle(.white.opacity(0.7))
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 44)
                Text("NEON")
                    .font(.kicker)
                    .tracking(4)
                    .foregroundStyle(Palette.onDark.opacity(0.8))
                    .padding(.top, 8)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
