import SwiftUI
import UIKit

/// How far down the screen the first screen's cover still reaches.
private struct WelcomeCoverBottom: PreferenceKey {
    static var defaultValue: CGFloat = 400
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
}

/// The first screen: who the studio is — its work moving behind its name and
/// its numbers — and under that the code the studio sent. A client is a guest
/// here: no account to make, no password to choose.
struct CodeEntryView: View {
    @EnvironmentObject private var session: Session
    @EnvironmentObject private var lang: Lang
    @EnvironmentObject private var work: WorkStore
    @EnvironmentObject private var presenter: Presenter
    @Environment(\.accessibilityReduceMotion) private var still

    @State private var code = ""
    @State private var working = false
    @State private var problem: String?
    @State private var shake = 0
    @FocusState private var typing: Bool

    @State private var slide = 0
    @State private var arrived = false
    @State private var onScreen = false
    @State private var coverShowing = true

    private var ready: Bool { code.count == 8 }

    /// The cover takes a little over half the screen, whatever the phone, so
    /// the code is always in sight under it. Fixed, not measured: the
    /// keyboard coming up must not resize it.
    private var coverHeight: CGFloat {
        min(max(UIScreen.main.bounds.height * 0.56, 360), 580)
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                cover
                panel
                    .padding(.top, -30)
                    .offset(y: arrived || still ? 0 : 70)
                    .opacity(arrived ? 1 : 0)
                    .animation(still ? nil : .spring(response: 0.85, dampingFraction: 0.86).delay(0.3), value: arrived)
            }
        }
        .ignoresSafeArea(edges: .top)
        .scrollDismissesKeyboard(.interactively)
        .background(
            // Night above and paper below, so pulling either way shows more
            // of what is already there.
            VStack(spacing: 0) {
                Palette.night.frame(height: coverHeight)
                Palette.paper
            }
            .ignoresSafeArea()
        )
        .animation(.easeOut(duration: 0.2), value: problem)
        .onPreferenceChange(WelcomeCoverBottom.self) { bottom in
            coverShowing = bottom > 70
            tellStatusBar()
        }
        .onAppear {
            onScreen = true
            arrived = true
            tellStatusBar()
        }
        .onDisappear {
            onScreen = false
            tellStatusBar()
        }
        .task { await work.load() }
    }

    /// The clock and battery are drawn light while the cover is under them.
    private func tellStatusBar() {
        let dark = onScreen && coverShowing
        if dark != presenter.welcomeCover { presenter.welcomeCover = dark }
    }

    // MARK: The studio

    private var cover: some View {
        let projects = work.work?.projects ?? []
        let slides = Array(projects.prefix(6))
        // The pictures are laid over a box of a fixed height, never the other
        // way round: a photo's own size would push the words out.
        return Palette.night
            .frame(height: coverHeight)
            .overlay { WorkSlides(slides: slides, slide: $slide) }
            .clipped()
            .overlay(
                LinearGradient(
                    stops: [
                        .init(color: Palette.night.opacity(0.74), location: 0),
                        .init(color: Palette.night.opacity(0.3), location: 0.26),
                        .init(color: Palette.night.opacity(0.62), location: 0.5),
                        .init(color: Palette.night.opacity(0.93), location: 0.8),
                        .init(color: Palette.night.opacity(0.98), location: 1),
                    ],
                    startPoint: .top, endPoint: .bottom
                )
            )
            .overlay(alignment: .top) {
                HStack {
                    Text("NEON")
                        .font(.system(size: 17, weight: .semibold))
                        .tracking(6)
                        .foregroundStyle(.white)
                        .environment(\.layoutDirection, .leftToRight)
                        .accessibilityAddTraits(.isHeader)
                    Spacer()
                    Button {
                        Haptic.tap()
                        lang.toggle()
                    } label: {
                        Label(lang.isArabic ? "English" : "العربية", systemImage: "globe")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 9)
                            .background(.ultraThinMaterial.opacity(0.9), in: Capsule())
                            .overlay(Capsule().strokeBorder(.white.opacity(0.18), lineWidth: 1))
                            .environment(\.colorScheme, .dark)
                    }
                    .buttonStyle(.plain)
                }
                .padding(.horizontal, 24)
                .padding(.top, 60)
            }
            .overlay(alignment: .bottomLeading) {
                VStack(alignment: .leading, spacing: 14) {
                    HStack(spacing: 10) {
                        Palette.onDark
                            .frame(width: arrived ? 34 : 0, height: 1.5)
                            .animation(still ? nil : .easeOut(duration: 0.9).delay(0.2), value: arrived)
                        Text(T("Interior design studio · Amman"))
                            .kickerStyle(Color(hex: 0xE3C9A4))
                            .shadow(color: .black.opacity(0.55), radius: 6, y: 1)
                    }
                    .arriving(arrived, step: 0, still: still)

                    Text(T("One studio.\nEvery detail."))
                        .font(.system(size: 42, weight: .medium, design: .serif))
                        .foregroundStyle(.white)
                        .lineSpacing(2)
                        .minimumScaleFactor(0.7)
                        .fixedSize(horizontal: false, vertical: true)
                        .shadow(color: .black.opacity(0.4), radius: 14, y: 4)
                        .arriving(arrived, step: 1, still: still)

                    StudioFigures()
                        .padding(.top, 4)
                        .arriving(arrived, step: 2, still: still)

                    SlideCaption(slides: slides, slide: slide)
                        .arriving(arrived, step: 3, still: still)
                }
                .padding(.horizontal, 24)
                .padding(.bottom, 52)
            }
            .background(
                GeometryReader { box in
                    Color.clear.preference(key: WelcomeCoverBottom.self, value: box.frame(in: .global).maxY)
                }
            )
    }

    // MARK: The code

    private var panel: some View {
        VStack(alignment: .leading, spacing: 0) {
            // What this is, said in the middle of the page, over the one
            // card that asks for something.
            VStack(spacing: 8) {
                Text(T("Your project")).kickerStyle()
                Text(T("Welcome to your project"))
                    .font(.display)
                    .foregroundStyle(Palette.ink)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                Text(T("Enter the code NEON sent you to open your designs, drawings and approvals."))
                    .font(.subheadline)
                    .foregroundStyle(Palette.inkDim)
                    .multilineTextAlignment(.center)
                    .lineSpacing(2)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 6)
            }
            .frame(maxWidth: .infinity)

            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Label(T("Project code"), systemImage: "key.horizontal")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Palette.ink)
                    Spacer()
                    if UIPasteboard.general.hasStrings {
                        Button { paste() } label: {
                            Label(T("Paste"), systemImage: "doc.on.clipboard")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(Palette.bronze)
                                .padding(.horizontal, 11)
                                .padding(.vertical, 6)
                                .background(Palette.tint, in: Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                }
                codeBoxes
                    .modifier(ShakeEffect(travel: CGFloat(shake)))
                    .padding(.top, 14)

                if let problem = problem ?? session.signedOutMessage {
                    Label(T(problem), systemImage: "exclamationmark.circle")
                        .font(.subheadline)
                        .foregroundStyle(Palette.terracotta)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.top, 12)
                        .transition(.opacity)
                }

                Button {
                    submit()
                } label: {
                    if working {
                        HStack(spacing: 10) {
                            ProgressView().tint(Palette.paper)
                            Text(T("Opening…"))
                        }
                    } else {
                        HStack(spacing: 8) {
                            Text(T("Open my project"))
                            Image(systemName: "arrow.forward")
                                .font(.footnote.weight(.bold))
                                .accessibilityHidden(true)
                        }
                    }
                }
                .buttonStyle(GateButtonStyle())
                .disabled(!ready || working)
                .padding(.top, 16)

                Palette.line.frame(height: 1)
                    .padding(.top, 16)
                Label {
                    Text(T("Your code is in the message NEON sent you, beside the project link."))
                        .fixedSize(horizontal: false, vertical: true)
                } icon: {
                    Image(systemName: "envelope")
                        .foregroundStyle(Palette.bronze)
                }
                .font(.footnote)
                .foregroundStyle(Palette.inkDim)
                .padding(.top, 12)
            }
            .card(padding: 18, radius: 24)
            .padding(.top, 22)

            // The studio's loyalty rule, for clients and for whoever is
            // deciding whether to become one.
            HStack(spacing: 14) {
                Image(systemName: "gift.fill")
                    .font(.body)
                    .foregroundStyle(Palette.onDark)
                    .frame(width: 44, height: 44)
                    .background(.white.opacity(0.08), in: Circle())
                VStack(alignment: .leading, spacing: 3) {
                    Text(T("NEON Points")).kickerStyle(Palette.onDark)
                    Text(T("Every square metre is a point. 1,000 points earn you 50 m² free."))
                        .font(.subheadline)
                        .foregroundStyle(.white.opacity(0.9))
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
            }
            .padding(16)
            .background(
                LinearGradient(colors: [Color(hex: 0x3A2E24), Palette.night], startPoint: .topLeading, endPoint: .bottomTrailing),
                in: RoundedRectangle(cornerRadius: 20, style: .continuous)
            )
            .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(Palette.onDark.opacity(0.25), lineWidth: 1))
            .padding(.top, 16)
            .accessibilityElement(children: .combine)

            // For somebody who has the app and no code yet: the studio's
            // work, and how to reach it.
            ourWork
                .padding(.top, 32)

            if let link = work.work?.whatsapp.flatMap(URL.init(string:)) {
                HStack(spacing: 6) {
                    Text(T("No code yet?"))
                        .foregroundStyle(Palette.inkDim)
                    Link(T("Message NEON"), destination: link)
                        .fontWeight(.semibold)
                        .foregroundStyle(Palette.bronze)
                }
                .font(.footnote)
                .frame(maxWidth: .infinity)
                .padding(.top, 18)
            }

            VStack(spacing: 8) {
                LogoMark(width: 70).opacity(0.85)
                Text(T("Designed by NEON")).kickerStyle(Palette.inkDim)
            }
            .frame(maxWidth: .infinity)
            .padding(.top, 34)
        }
        .padding(.horizontal, 24)
        .padding(.top, 30)
        .padding(.bottom, 30)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            // Rounded where it rises over the cover; its foot (and the foot
            // of its shadow) is far below the end of the page.
            RoundedRectangle(cornerRadius: 30, style: .continuous)
                .fill(Palette.paper)
                .shadow(color: .black.opacity(0.28), radius: 26, y: -10)
                .padding(.bottom, -600)
        )
    }

    /// The portfolio from the first screen: the way in, and a few of its
    /// projects to open straight away.
    private var ourWork: some View {
        let projects = work.work?.projects ?? []
        return VStack(alignment: .leading, spacing: 14) {
            NavigationLink(value: WorkRoute.all) {
                HStack(alignment: .center, spacing: 12) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(T("Our work")).kickerStyle()
                        Text(T("See what NEON designs"))
                            .font(.title)
                            .foregroundStyle(Palette.ink)
                            .multilineTextAlignment(.leading)
                    }
                    Spacer(minLength: 0)
                    Image(systemName: "arrow.forward")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Palette.paper)
                        .frame(width: 40, height: 40)
                        .background(Palette.ink, in: Circle())
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(PressStyle())

            if !projects.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 12) {
                        ForEach(projects.prefix(8)) { project in
                            NavigationLink(value: project) {
                                ZStack(alignment: .bottomLeading) {
                                    RemoteImage(path: project.cover, maxPixel: 800)
                                        .frame(width: 186, height: 236)
                                        .clipped()
                                    LinearGradient(colors: [.clear, .black.opacity(0.8)], startPoint: .center, endPoint: .bottom)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(project.title)
                                            .font(.cardTitle)
                                            .foregroundStyle(.white)
                                            .lineLimit(2)
                                            .multilineTextAlignment(.leading)
                                        if !project.byline.isEmpty {
                                            Text(project.byline)
                                                .font(.caption2)
                                                .foregroundStyle(.white.opacity(0.72))
                                                .lineLimit(1)
                                        }
                                    }
                                    .padding(12)
                                }
                                .frame(width: 186, height: 236)
                                .clipShape(RoundedRectangle(cornerRadius: Radius.tile + 2, style: .continuous))
                                .shadow(color: Palette.bronzeDeep.opacity(0.16), radius: 12, y: 7)
                            }
                            .buttonStyle(PressStyle())
                        }
                    }
                    .padding(.horizontal, 24)
                    .padding(.bottom, 16)
                }
                .padding(.horizontal, -24)
                .padding(.bottom, -16)
            }
        }
    }

    /// Eight boxes in two fours — the shape the code is written in — over one
    /// real text field, so typing, pasting and the keyboard all behave.
    private var codeBoxes: some View {
        let letters = Array(code)
        return ZStack {
            TextField("", text: Binding(
                get: { code },
                set: { code = Self.clean($0); problem = nil; session.signedOutMessage = nil }
            ))
            .focused($typing)
            .keyboardType(.asciiCapable)
            .textInputAutocapitalization(.characters)
            .autocorrectionDisabled()
            .submitLabel(.go)
            .onSubmit { submit() }
            .opacity(0.02)
            .accessibilityLabel(T("Project code"))

            HStack(spacing: 7) {
                ForEach(0..<8, id: \.self) { index in
                    if index == 4 {
                        Capsule()
                            .fill(Palette.inkDim.opacity(0.5))
                            .frame(width: 10, height: 2)
                    }
                    let filled = index < letters.count
                    let current = typing && index == min(letters.count, 7) && !(letters.count == 8 && index < 7)
                    Text(filled ? String(letters[index]) : " ")
                        .font(.system(size: 24, weight: .medium, design: .serif))
                        .foregroundStyle(Palette.ink)
                        .frame(maxWidth: .infinity, minHeight: 58)
                        .background(Palette.paper, in: RoundedRectangle(cornerRadius: 13, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 13, style: .continuous)
                                .strokeBorder(current ? Palette.bronze : (filled ? Palette.ink.opacity(0.28) : Palette.ink.opacity(0.14)), lineWidth: current ? 1.8 : 1)
                        )
                }
            }
            // A code reads left to right in either language.
            .environment(\.layoutDirection, .leftToRight)
            .contentShape(Rectangle())
            .onTapGesture { typing = true }
            .accessibilityHidden(true)
        }
    }

    private static func clean(_ text: String) -> String {
        String(text.uppercased().filter { $0.isASCII && ($0.isLetter || $0.isNumber) }.prefix(8))
    }

    private func paste() {
        guard let text = UIPasteboard.general.string else { return }
        code = Self.clean(text)
        problem = nil
    }

    private func submit() {
        guard !working else { return }
        guard ready else {
            problem = "The code has eight characters."
            withAnimation(.linear(duration: 0.4)) { shake += 1 }
            return
        }
        working = true
        problem = nil
        typing = false
        Task {
            do {
                try await session.signIn(code: code)
                Haptic.success()
            } catch {
                problem = error.localizedDescription
                Haptic.warning()
                withAnimation(.linear(duration: 0.4)) { shake += 1 }
            }
            working = false
        }
    }
}

/// The first screen's one button. Waiting for the code it is warm and quiet
/// — the page's own tint, never a grey slab — and dark once the code is in.
private struct GateButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.semibold))
            .foregroundStyle(enabled ? Palette.paper : Palette.inkDim.opacity(0.75))
            .frame(maxWidth: .infinity, minHeight: 54)
            .background(enabled ? Palette.ink : Palette.tint, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .strokeBorder(enabled ? Color.clear : Palette.bronze.opacity(0.18), lineWidth: 1)
            )
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
            .animation(.easeOut(duration: 0.25), value: enabled)
    }
}

struct ShakeEffect: GeometryEffect {
    var travel: CGFloat
    var animatableData: CGFloat {
        get { travel }
        set { travel = newValue }
    }

    func effectValue(size: CGSize) -> ProjectionTransform {
        ProjectionTransform(CGAffineTransform(translationX: 9 * sin(travel * .pi * 4), y: 0))
    }
}
