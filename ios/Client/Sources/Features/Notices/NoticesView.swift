import SwiftUI
import UIKit

/// The inbox: everything the studio has told this client, newest first.
/// Opened from the bell on the project's page, and by a notification that
/// leads nowhere more particular.
struct NoticesView: View {
    @EnvironmentObject private var notices: Notices
    @EnvironmentObject private var presenter: Presenter
    @EnvironmentObject private var lang: Lang
    @Environment(\.dismiss) private var dismiss
    /// The ones that were new when the inbox opened: they keep their mark
    /// while it is being looked at, though the server already has them read.
    @State private var fresh: Set<String> = []

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                SectionHeader(
                    kicker: T("From NEON"),
                    title: T("Notifications"),
                    blurb: T("Everything NEON has told you about your project.")
                )
                .padding(.top, 30)

                if !notices.isOn { PermissionNote() }

                if !notices.loaded {
                    ProgressView()
                        .tint(Palette.bronze)
                        .frame(maxWidth: .infinity)
                        .padding(.top, 50)
                } else if notices.items.isEmpty {
                    EmptyNote(
                        icon: "bell",
                        title: T("Nothing yet"),
                        message: T("When NEON has something for you, you'll find it here.")
                    )
                } else {
                    VStack(spacing: 12) {
                        ForEach(notices.items) { notice in
                            NoticeRow(notice: notice, isNew: fresh.contains(notice.id)) {
                                guard notice.section != nil else { return }
                                Haptic.tap()
                                dismiss()
                                presenter.go(to: notice.section)
                            }
                        }
                    }
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 30)
        }
        .background(Palette.paper.ignoresSafeArea())
        .environment(\.layoutDirection, lang.direction)
        .refreshable { await notices.load() }
        .task {
            await notices.load()
            fresh = Set(notices.items.filter { !$0.read }.map(\.id))
            await notices.readAll()
        }
    }
}

private struct NoticeRow: View {
    @EnvironmentObject private var lang: Lang
    let notice: Notice
    let isNew: Bool
    let open: () -> Void

    var body: some View {
        let words = notice.words(arabic: lang.isArabic)
        Button(action: open) {
            HStack(alignment: .top, spacing: 14) {
                Image(systemName: notice.icon)
                    .font(.body)
                    .foregroundStyle(isNew ? Palette.paper : Palette.bronze)
                    .frame(width: 42, height: 42)
                    .background(isNew ? Palette.bronze : Palette.tint, in: Circle())

                VStack(alignment: .leading, spacing: 4) {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(words.title)
                            .font(.cardTitle)
                            .foregroundStyle(Palette.ink)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                        if isNew {
                            Circle()
                                .fill(Palette.terracotta)
                                .frame(width: 8, height: 8)
                                .accessibilityLabel(T("New"))
                        }
                    }
                    Text(words.body)
                        .font(.subheadline)
                        .foregroundStyle(Palette.inkDim)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    if let when = Format.moment(notice.createdAt) {
                        Text(when)
                            .font(.caption)
                            .foregroundStyle(Palette.inkDim.opacity(0.75))
                            .padding(.top, 2)
                    }
                }
                Spacer(minLength: 0)
                if notice.section != nil {
                    Image(systemName: "chevron.forward")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(Palette.bronzeMid)
                        .padding(.top, 4)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .card(padding: 16)
        }
        .buttonStyle(PressStyle())
        .disabled(notice.section == nil)
        .accessibilityElement(children: .combine)
    }
}

/// Notifications are off on this phone: the inbox still fills, but nothing
/// rings. Asks the system the first time; afterwards only Settings can.
private struct PermissionNote: View {
    @EnvironmentObject private var notices: Notices

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: "bell.slash")
                .foregroundStyle(Palette.bronze)
            Text(T("Notifications are off on this phone."))
                .font(.footnote)
                .foregroundStyle(Palette.ink)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 4)
            Button(T("Turn on")) { NoticePermission.turnOn(notices) }
                .font(.footnote.weight(.semibold))
                .foregroundStyle(Palette.paper)
                .padding(.horizontal, 14)
                .padding(.vertical, 8)
                .background(Palette.ink, in: Capsule())
        }
        .padding(14)
        .background(Palette.tint, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
}

@MainActor
enum NoticePermission {
    /// The system's question while it can still be asked; the app's page in
    /// Settings once it has been answered no.
    static func turnOn(_ notices: Notices) {
        Haptic.tap()
        if notices.canAsk {
            Task { await notices.ask() }
        } else if let settings = URL(string: UIApplication.openSettingsURLString) {
            UIApplication.shared.open(settings)
        }
    }
}

/// On the project's page until it is answered: what notifications are for,
/// and the button that asks. Never the system's question out of nowhere.
struct NotifyCard: View {
    @EnvironmentObject private var notices: Notices
    @AppStorage("neon.notifyCardDismissed") private var dismissed = false

    var body: some View {
        if notices.canAsk && !dismissed {
            HStack(alignment: .top, spacing: 14) {
                Image(systemName: "bell.badge")
                    .font(.title3)
                    .foregroundStyle(Palette.bronze)
                    .frame(width: 46, height: 46)
                    .background(Palette.tint, in: Circle())
                VStack(alignment: .leading, spacing: 10) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(T("Know the moment it's ready"))
                            .font(.cardTitle)
                            .foregroundStyle(Palette.ink)
                        Text(T("NEON will tell you when a design, a drawing or a message arrives."))
                            .font(.subheadline)
                            .foregroundStyle(Palette.inkDim)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    HStack(spacing: 10) {
                        Button(T("Turn on notifications")) { NoticePermission.turnOn(notices) }
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(Palette.paper)
                            .padding(.horizontal, 16)
                            .padding(.vertical, 10)
                            .background(Palette.ink, in: Capsule())
                        Button(T("Not now")) {
                            withAnimation(.easeOut(duration: 0.25)) { dismissed = true }
                        }
                        .font(.footnote.weight(.medium))
                        .foregroundStyle(Palette.inkDim)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 10)
                    }
                }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .card(padding: 18)
        }
    }
}
