import SwiftUI

/// The conversation with the studio about this project.
struct MessagesView: View {
    @EnvironmentObject private var session: Session
    @State private var draft = ""
    @State private var subject = ""
    @State private var subjectOpen = false
    @State private var sending = false
    @State private var problem: String?
    @FocusState private var writing: Bool

    private var comments: [Comment] {
        (session.payload?.comments ?? []).sorted { ($0.createdAt ?? "") < ($1.createdAt ?? "") }
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    SectionHeader(
                        kicker: T("Communicate"),
                        title: T("Review & Feedback"),
                        blurb: T("Have a note or a change request? Send it directly to NEON.")
                    )
                    .padding(.bottom, 4)

                    if comments.isEmpty {
                        EmptyNote(
                            icon: "bubble.left.and.bubble.right",
                            title: T("Messages"),
                            message: T("No messages yet — your feedback will appear here.")
                        )
                    } else {
                        ForEach(comments) { comment in
                            Bubble(comment: comment).id(comment.id)
                        }
                    }
                    Color.clear.frame(height: 1).id("end")
                }
                .padding(.horizontal, 20)
                .padding(.top, 8)
                .padding(.bottom, 16)
            }
            .scrollDismissesKeyboard(.interactively)
            .refreshable { await session.refresh() }
            .onChange(of: comments.count) { _ in
                withAnimation(.easeOut(duration: 0.3)) { proxy.scrollTo("end", anchor: .bottom) }
            }
            .onChange(of: writing) { on in
                if on {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                        withAnimation(.easeOut(duration: 0.25)) { proxy.scrollTo("end", anchor: .bottom) }
                    }
                }
            }
        }
        .background(Palette.paper.ignoresSafeArea())
        .safeAreaInset(edge: .bottom, spacing: 0) { composer }
        .toolbar(.hidden, for: .navigationBar)
    }

    private var composer: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let problem {
                Label(T(problem), systemImage: "exclamationmark.circle")
                    .font(.caption)
                    .foregroundStyle(Palette.terracotta)
            }
            if subjectOpen {
                HStack(spacing: 8) {
                    Image(systemName: "tag").font(.footnote).foregroundStyle(Palette.bronze)
                    TextField(T("e.g. Kitchen Render"), text: $subject)
                        .font(.subheadline)
                    Button {
                        withAnimation(.easeOut(duration: 0.2)) { subjectOpen = false; subject = "" }
                    } label: {
                        Image(systemName: "xmark.circle.fill").foregroundStyle(Palette.inkDim.opacity(0.5))
                    }
                    .accessibilityLabel(T("Close"))
                }
                .padding(.horizontal, 12)
                .frame(height: 40)
                .background(Palette.tint.opacity(0.7), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                .transition(.move(edge: .bottom).combined(with: .opacity))
            }
            HStack(alignment: .bottom, spacing: 10) {
                if !subjectOpen {
                    Button {
                        withAnimation(.easeOut(duration: 0.2)) { subjectOpen = true }
                    } label: {
                        Image(systemName: "tag")
                            .font(.body)
                            .foregroundStyle(Palette.bronze)
                            .frame(width: 44, height: 44)
                            .background(Palette.card, in: Circle())
                            .overlay(Circle().strokeBorder(Palette.line, lineWidth: 1))
                    }
                    .accessibilityLabel(T("Add a subject"))
                }
                TextField(T("Message NEON…"), text: $draft, axis: .vertical)
                    .lineLimit(1...5)
                    .focused($writing)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 11)
                    .background(Palette.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(Palette.line, lineWidth: 1))
                Button {
                    send()
                } label: {
                    Group {
                        if sending {
                            ProgressView().tint(Palette.paper)
                        } else {
                            Image(systemName: "arrow.up")
                                .font(.body.weight(.bold))
                                .foregroundStyle(Palette.paper)
                        }
                    }
                    .frame(width: 44, height: 44)
                    .background(empty ? Palette.ink.opacity(0.25) : Palette.bronze, in: Circle())
                }
                .disabled(empty || sending)
                .accessibilityLabel(T("Send to NEON"))
            }
        }
        .padding(.horizontal, 14)
        .padding(.top, 10)
        .padding(.bottom, 10)
        .background(.regularMaterial)
        .overlay(alignment: .top) { Palette.line.frame(height: 1) }
    }

    private var empty: Bool { draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    private func send() {
        guard let token = session.token, !empty else { return }
        sending = true
        problem = nil
        let message = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        let about = subject.trimmingCharacters(in: .whitespaces)
        Task {
            do {
                try await API.comment(token: token, message: message, authorName: session.project?.clientName ?? "", refLabel: about)
                draft = ""
                subject = ""
                subjectOpen = false
                Haptic.success()
                await session.refresh()
            } catch {
                problem = error.localizedDescription
                Haptic.warning()
            }
            sending = false
        }
    }
}

private struct Bubble: View {
    let comment: Comment

    var body: some View {
        let mine = !comment.isStudio
        VStack(alignment: mine ? .trailing : .leading, spacing: 5) {
            HStack(spacing: 6) {
                Text(mine ? T("You") : T("NEON Team"))
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(mine ? Palette.inkDim : Palette.bronze)
                if let when = Format.moment(comment.createdAt) {
                    Text(when).font(.caption2).foregroundStyle(Palette.inkDim.opacity(0.8))
                }
            }
            VStack(alignment: .leading, spacing: 6) {
                if let about = comment.refLabel, !about.isEmpty {
                    Label(about, systemImage: "tag")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(mine ? Palette.onDark : Palette.bronze)
                }
                Text(comment.message)
                    .font(.body)
                    .foregroundStyle(mine ? Palette.paper : Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.horizontal, 15)
            .padding(.vertical, 11)
            .background(mine ? Palette.ink : Palette.card, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(mine ? .clear : Palette.line, lineWidth: 1))
            if comment.status == "RESOLVED" && mine {
                Label(T("Resolved"), systemImage: "checkmark")
                    .font(.caption2.weight(.medium))
                    .foregroundStyle(Palette.sage)
            }
        }
        .frame(maxWidth: 310, alignment: mine ? .trailing : .leading)
        .frame(maxWidth: .infinity, alignment: mine ? .trailing : .leading)
    }
}
