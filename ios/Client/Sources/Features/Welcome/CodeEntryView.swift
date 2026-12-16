import SwiftUI
import UIKit

/// The first screen: the code the studio sent, and nothing else. A client is
/// a guest here — no account to make, no password to choose.
struct CodeEntryView: View {
    @EnvironmentObject private var session: Session
    @EnvironmentObject private var lang: Lang
    @EnvironmentObject private var work: WorkStore

    @State private var code = ""
    @State private var working = false
    @State private var problem: String?
    @State private var shake = 0
    @FocusState private var typing: Bool

    private var ready: Bool { code.count == 8 }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                HStack {
                    Spacer()
                    Button {
                        Haptic.tap()
                        lang.toggle()
                    } label: {
                        Label(lang.isArabic ? "English" : "العربية", systemImage: "globe")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(Palette.ink)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 9)
                            .background(Palette.card, in: Capsule())
                            .overlay(Capsule().strokeBorder(Palette.line, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                }
                .padding(.top, 8)

                LogoMark(width: 148)
                    .padding(.top, 36)

                VStack(spacing: 12) {
                    Text(T("Welcome to your project"))
                        .font(.hero)
                        .foregroundStyle(Palette.ink)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(T("Enter the code NEON sent you to open your designs, drawings and approvals."))
                        .font(.body)
                        .foregroundStyle(Palette.inkDim)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(.top, 34)

                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Text(T("Project code")).kickerStyle(Palette.inkDim)
                        Spacer()
                        if UIPasteboard.general.hasStrings {
                            Button(T("Paste")) { paste() }
                                .font(.footnote.weight(.semibold))
                                .foregroundStyle(Palette.bronze)
                        }
                    }
                    codeBoxes
                        .modifier(ShakeEffect(travel: CGFloat(shake)))
                }
                .padding(.top, 36)

                if let problem = problem ?? session.signedOutMessage {
                    Label(T(problem), systemImage: "exclamationmark.circle")
                        .font(.subheadline)
                        .foregroundStyle(Palette.terracotta)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.top, 14)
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
                        Text(T("Open my project"))
                    }
                }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(!ready || working)
                .padding(.top, 22)

                Text(T("Your code is in the message NEON sent you, beside the project link."))
                    .font(.footnote)
                    .foregroundStyle(Palette.inkDim)
                    .multilineTextAlignment(.center)
                    .padding(.top, 18)

                // For somebody who has the app and no code yet: the studio's
                // work, and how to reach it.
                WorkTeaser()
                    .padding(.top, 34)

                if let link = work.work?.whatsapp.flatMap(URL.init(string:)) {
                    HStack(spacing: 6) {
                        Text(T("No code yet?"))
                            .foregroundStyle(Palette.inkDim)
                        Link(T("Message NEON"), destination: link)
                            .fontWeight(.semibold)
                            .foregroundStyle(Palette.bronze)
                    }
                    .font(.footnote)
                    .padding(.top, 16)
                }
            }
            .padding(.horizontal, 26)
            .padding(.bottom, 30)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(
            ZStack {
                Palette.paper
                // A warm light from the top, the way the web page's cover glows.
                RadialGradient(
                    colors: [Palette.onDark.opacity(0.28), .clear],
                    center: .init(x: 0.5, y: 0.02), startRadius: 10, endRadius: 420
                )
            }
            .ignoresSafeArea()
        )
        .animation(.easeOut(duration: 0.2), value: problem)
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
                        .frame(maxWidth: .infinity, minHeight: 56)
                        .background(Palette.card, in: RoundedRectangle(cornerRadius: 13, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 13, style: .continuous)
                                .strokeBorder(current ? Palette.bronze : (filled ? Palette.ink.opacity(0.28) : Palette.line), lineWidth: current ? 1.8 : 1)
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
