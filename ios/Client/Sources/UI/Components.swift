import SwiftUI

/// The top of a section's screen, as the web page heads each section: small
/// capitals, a serif title, a line of explanation.
struct SectionHeader: View {
    let kicker: String
    let title: String
    var blurb: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(kicker).kickerStyle()
            Text(title)
                .font(.display)
                .foregroundStyle(Palette.ink)
                .fixedSize(horizontal: false, vertical: true)
            if let blurb {
                Text(blurb)
                    .font(.subheadline)
                    .foregroundStyle(Palette.inkDim)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

/// A section with nothing in it yet, said plainly so it does not read as a
/// broken app.
struct EmptyNote: View {
    let icon: String
    let title: String
    let message: String

    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: icon)
                .font(.system(size: 30, weight: .light))
                .foregroundStyle(Palette.bronzeMid)
                .frame(width: 76, height: 76)
                .background(Palette.tint, in: Circle())
            Text(title)
                .font(.heading)
                .foregroundStyle(Palette.ink)
                .multilineTextAlignment(.center)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(Palette.inkDim)
                .multilineTextAlignment(.center)
        }
        .padding(.horizontal, 28)
        .padding(.vertical, 44)
        .frame(maxWidth: .infinity)
    }
}

struct Chip: View {
    let text: String
    var tone: Color = Palette.bronze
    var filled = false

    var body: some View {
        Text(text)
            .font(.caption.weight(.semibold))
            .foregroundStyle(filled ? Palette.paper : tone)
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(filled ? tone : tone.opacity(0.12), in: Capsule())
    }
}

/// A row of choices that scrolls sideways: the gallery's rooms, the drawings'
/// disciplines.
struct FilterBar: View {
    let options: [String]
    @Binding var selection: String

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(options, id: \.self) { option in
                    let on = option == selection
                    Button {
                        Haptic.tap()
                        withAnimation(.easeOut(duration: 0.2)) { selection = option }
                    } label: {
                        Text(option == "All" ? T("All") : option)
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(on ? Palette.paper : Palette.ink)
                            .padding(.horizontal, 16)
                            .padding(.vertical, 9)
                            .background(on ? Palette.ink : Palette.card, in: Capsule())
                            .overlay(Capsule().strokeBorder(on ? Color.clear : Palette.line, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .padding(.horizontal, 20)
        }
        .padding(.horizontal, -20)
    }
}

/// One fact on a detail sheet: a quiet label and what it is.
struct FactRow: View {
    let label: String
    let value: String?

    var body: some View {
        if let value, !value.isEmpty {
            HStack(alignment: .firstTextBaseline, spacing: 16) {
                Text(label)
                    .font(.subheadline)
                    .foregroundStyle(Palette.inkDim)
                Spacer(minLength: 12)
                Text(value)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(Palette.ink)
                    .multilineTextAlignment(.trailing)
            }
            .padding(.vertical, 11)
            .overlay(alignment: .bottom) { Palette.line.frame(height: 1) }
        }
    }
}

/// The screen every section scrolls in: paper behind, comfortable margins,
/// pull to refresh.
struct Page<Content: View>: View {
    @EnvironmentObject private var session: Session
    @ViewBuilder var content: Content

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                content
            }
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 36)
        }
        .background(Palette.paper.ignoresSafeArea())
        .refreshable { await session.refresh() }
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Palette.paper.opacity(0.9), for: .navigationBar)
    }
}

struct LogoMark: View {
    var width: CGFloat = 120

    var body: some View {
        Image("Logo")
            .resizable()
            .interpolation(.high)
            .scaledToFit()
            .frame(width: width)
            // The logo's own file is on white: multiplied, the white becomes
            // whatever paper it sits on.
            .blendMode(.multiply)
            .accessibilityLabel("NEON")
    }
}
