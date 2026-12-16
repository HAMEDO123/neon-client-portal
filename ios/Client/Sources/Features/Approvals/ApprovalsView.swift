import SwiftUI

/// What the studio is waiting on the client for. An answer here is a decision
/// sent to the studio, not a draft: it says so before it is sent.
struct ApprovalsView: View {
    @EnvironmentObject private var session: Session
    @State private var answering: Answering?

    struct Answering: Identifiable {
        let approval: Approval
        let approving: Bool
        var id: String { approval.id + (approving ? "+" : "-") }
    }

    var body: some View {
        let approvals = session.payload?.approvals ?? []
        // What still needs an answer comes first.
        let sorted = approvals.filter { $0.status == "PENDING" } + approvals.filter { $0.status != "PENDING" }
        Page {
            SectionHeader(
                kicker: T("Approve"),
                title: T("Design Approvals"),
                blurb: T("Review each milestone and let NEON know if it’s ready to move forward.")
            )
            if approvals.isEmpty {
                EmptyNote(
                    icon: "checkmark.seal",
                    title: T("No approvals needed yet"),
                    message: T("Approval milestones will appear here as designs are ready for your review.")
                )
            } else {
                ForEach(sorted) { approval in
                    ApprovalCard(approval: approval) { approving in
                        Haptic.tap()
                        answering = Answering(approval: approval, approving: approving)
                    }
                }
            }
        }
        .toolbar(.hidden, for: .navigationBar)
        .sheet(item: $answering) { item in
            AnswerSheet(approval: item.approval, approving: item.approving)
                .preferredColorScheme(.light)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
        }
    }
}

private struct ApprovalCard: View {
    let approval: Approval
    let answer: (Bool) -> Void

    private var tone: Color {
        switch approval.status {
        case "APPROVED": return Palette.sage
        case "CHANGES_REQUESTED": return Palette.terracotta
        default: return Palette.bronze
        }
    }

    private var status: String {
        switch approval.status {
        case "APPROVED": return T("Approved")
        case "CHANGES_REQUESTED": return T("Changes Requested")
        default: return T("Pending Review")
        }
    }

    private var icon: String {
        switch approval.status {
        case "APPROVED": return "checkmark.circle.fill"
        case "CHANGES_REQUESTED": return "arrow.uturn.backward.circle.fill"
        default: return "clock.fill"
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 6) {
                Image(systemName: icon).font(.caption)
                Text(status).font(.caption.weight(.semibold))
            }
            .foregroundStyle(tone)
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(tone.opacity(0.12), in: Capsule())

            Text(approval.itemLabel)
                .font(.title)
                .foregroundStyle(Palette.ink)
                .fixedSize(horizontal: false, vertical: true)

            if approval.status == "PENDING" {
                HStack(spacing: 10) {
                    Button(T("Request Changes")) { answer(false) }
                        .buttonStyle(QuietButtonStyle())
                    Button(T("Approve Design")) { answer(true) }
                        .buttonStyle(PrimaryButtonStyle())
                }
            } else {
                if let note = approval.note, !note.isEmpty {
                    HStack(alignment: .top, spacing: 10) {
                        tone.frame(width: 2).clipShape(Capsule())
                        Text(note)
                            .font(.system(.subheadline, design: .serif))
                            .italic()
                            .foregroundStyle(Palette.ink)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .fixedSize(horizontal: false, vertical: true)
                }
                let by = [approval.clientName, Format.day(approval.respondedAt)].compactMap { $0 }.filter { !$0.isEmpty }.map { "\u{2068}\($0)\u{2069}" }.joined(separator: "  ·  ")
                if !by.isEmpty {
                    Text(by).font(.caption).foregroundStyle(Palette.inkDim)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .card()
    }
}

private struct AnswerSheet: View {
    @EnvironmentObject private var session: Session
    @EnvironmentObject private var lang: Lang
    @Environment(\.dismiss) private var dismiss
    let approval: Approval
    let approving: Bool

    @State private var name = ""
    @State private var note = ""
    @State private var sending = false
    @State private var problem: String?
    @FocusState private var writing: Bool

    private var mayNotSend: Bool {
        sending || (!approving && note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                VStack(alignment: .leading, spacing: 6) {
                    Text(approving ? T("Approve Design") : T("Request Changes"))
                        .kickerStyle(approving ? Palette.sage : Palette.terracotta)
                    Text(approval.itemLabel)
                        .font(.display)
                        .foregroundStyle(Palette.ink)
                    Text(approving
                         ? T("Are you sure you want to approve this design? This will be recorded with your name and today’s date.")
                         : T("Let NEON know what you’d like changed."))
                        .font(.subheadline)
                        .foregroundStyle(Palette.inkDim)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(.top, 26)

                field(T("Your Name")) {
                    TextField("", text: $name)
                        .textContentType(.name)
                        .padding(.horizontal, 14)
                        .frame(height: 50)
                }
                field(approving ? T("Your note") : T("What would you like changed?")) {
                    TextField("", text: $note, axis: .vertical)
                        .lineLimit(4...8)
                        .focused($writing)
                        .padding(14)
                }

                if let problem {
                    Label(T(problem), systemImage: "exclamationmark.circle")
                        .font(.subheadline)
                        .foregroundStyle(Palette.terracotta)
                }

                Button {
                    send()
                } label: {
                    if sending {
                        HStack(spacing: 10) { ProgressView().tint(Palette.paper); Text(T("Submitting…")) }
                    } else {
                        Text(approving ? T("Confirm Approval") : T("Send to NEON"))
                    }
                }
                .buttonStyle(PrimaryButtonStyle(tone: approving ? Palette.sage : Palette.ink))
                .disabled(mayNotSend)

                Text(T("Your answer goes to NEON as soon as you send it. It can't be edited afterwards."))
                    .font(.caption)
                    .foregroundStyle(Palette.inkDim)
                    .frame(maxWidth: .infinity)
                    .multilineTextAlignment(.center)
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 20)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Palette.paper.ignoresSafeArea())
        .environment(\.layoutDirection, lang.direction)
        .onAppear {
            name = session.project?.clientName ?? ""
            if !approving { writing = true }
        }
        .interactiveDismissDisabled(sending)
    }

    private func field<Input: View>(_ label: String, @ViewBuilder input: () -> Input) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            Text(label).font(.footnote.weight(.medium)).foregroundStyle(Palette.inkDim)
            input()
                .background(Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Palette.line, lineWidth: 1))
        }
    }

    private func send() {
        guard let token = session.token else { return }
        sending = true
        problem = nil
        Task {
            do {
                try await API.answer(
                    token: token, approval: approval.id,
                    status: approving ? "APPROVED" : "CHANGES_REQUESTED",
                    clientName: name.trimmingCharacters(in: .whitespaces),
                    note: note.trimmingCharacters(in: .whitespacesAndNewlines)
                )
                await session.refresh()
                Haptic.success()
                dismiss()
            } catch {
                problem = error.localizedDescription
                Haptic.warning()
            }
            sending = false
        }
    }
}
