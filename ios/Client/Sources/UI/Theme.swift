import SwiftUI

/// The Studio look, as on the client's web page (README, "Every surface wears
/// the Studio look"): warm paper, warm ink, and bronze for what matters.
enum Palette {
    static let paper = Color(hex: 0xF6F2EC)
    static let card = Color(hex: 0xFFFDF9)
    static let tint = Color(hex: 0xEFE6D9)
    static let ink = Color(hex: 0x2C2722)
    static let inkDim = Color(hex: 0x6B6259)
    static let bronze = Color(hex: 0x846342)
    static let bronzeDeep = Color(hex: 0x6F5237)
    static let bronzeMid = Color(hex: 0xA9855F)
    static let onDark = Color(hex: 0xCDAE88)
    static let night = Color(hex: 0x1D1916)
    static let sage = Color(hex: 0x5E7355)
    static let terracotta = Color(hex: 0xA9553A)
    static let line = Color(hex: 0x2C2722).opacity(0.10)
}

extension Color {
    init(hex: UInt32) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: 1
        )
    }
}

/// Type. Titles are a serif (New York, the nearest the system has to the
/// website's Fraunces); reading text is San Francisco. Every size follows the
/// reader's own text-size setting.
extension Font {
    static let hero = Font.system(.largeTitle, design: .serif).weight(.medium)
    static let display = Font.system(.title, design: .serif).weight(.medium)
    static let title = Font.system(.title2, design: .serif).weight(.medium)
    static let heading = Font.system(.title3, design: .serif).weight(.medium)
    static let cardTitle = Font.system(.headline, design: .serif).weight(.medium)
    static let kicker = Font.system(.caption2).weight(.semibold)
    static let label = Font.system(.footnote).weight(.medium)
}

enum Radius {
    static let card: CGFloat = 22
    static let tile: CGFloat = 16
    static let chip: CGFloat = 10
}

extension View {
    /// A card: the paper's lighter face, a hairline, and a shadow in the
    /// paper's own colour rather than grey.
    func card(padding: CGFloat = 18, radius: CGFloat = Radius.card) -> some View {
        self
            .padding(padding)
            .background(Palette.card, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).strokeBorder(Palette.line, lineWidth: 1))
            .shadow(color: Palette.bronzeDeep.opacity(0.08), radius: 18, x: 0, y: 8)
    }

    /// Small capitals over a section: "EXPLORE", "REVIEW".
    func kickerStyle(_ color: Color = Palette.bronze) -> some View {
        self
            .font(.kicker)
            .textCase(.uppercase)
            .tracking(Lang.shared.isArabic ? 0 : 1.6)
            .foregroundStyle(color)
    }
}

/// The main button: ink on paper, the one dark thing on a screen.
struct PrimaryButtonStyle: ButtonStyle {
    var tone: Color = Palette.ink
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.semibold))
            .foregroundStyle(Palette.paper)
            .frame(maxWidth: .infinity, minHeight: 54)
            .background(tone.opacity(enabled ? 1 : 0.35), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

struct QuietButtonStyle: ButtonStyle {
    var tone: Color = Palette.ink

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.semibold))
            .foregroundStyle(tone)
            .frame(maxWidth: .infinity, minHeight: 54)
            .background(Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(tone.opacity(0.25), lineWidth: 1))
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

/// A press that gives a little, for cards and tiles.
struct PressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.975 : 1)
            .opacity(configuration.isPressed ? 0.92 : 1)
            .animation(.easeOut(duration: 0.18), value: configuration.isPressed)
    }
}

enum Haptic {
    static func tap() { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
    static func success() { UINotificationFeedbackGenerator().notificationOccurred(.success) }
    static func warning() { UINotificationFeedbackGenerator().notificationOccurred(.warning) }
}
