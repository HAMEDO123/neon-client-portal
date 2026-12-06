import SwiftUI

/// The day as the person working it needs it, at the top of Today for
/// everybody: when the fingerprint saw them in, and when they have to clock
/// out by — which moves with how late they were and with every step-out
/// typed for them (src/lib/clock-day.ts, the website home's clock card).
/// Asked for on 2026-12-06: "بدي تبينلي عالصفحة الرئيسية للكل اي ساعه بصم
/// ومتى لازم يبصم خروج".
///
/// From `GET /api/mobile/today` → `clock`; missing from a server before then,
/// and the card is simply not drawn.
struct TodayClock: Decodable {
    /// A day the studio works at all. Nothing is shown on the others.
    let working: Bool
    let startsAt: String?
    /// When the day ends for everybody else.
    let usualEnd: String?
    let arrivedAt: String?
    let departedAt: String?
    /// When this person has to clock out by. Null until the device has seen them.
    let endsAt: String?
    /// Their end is later than the studio's.
    let moved: Bool
    let lateMinutes: Double
    let lateHours: Double
    let awayMinutes: Double
    let awayHours: Double
    let openHours: Bool
    /// The studio's, for reading the instants as its wall clock.
    let timeZone: String
}

struct DayClockCard: View {
    let clock: TodayClock

    var body: some View {
        if clock.arrivedAt == nil {
            SectionCard(L("Not clocked in yet"), subtitle: startLine, symbol: "touchid", hue: .orange) {
                EmptyView()
            } trailing: { EmptyView() }
        } else {
            SectionCard(L("Your day"), symbol: "clock.fill", hue: .indigo) {
                VStack(alignment: .leading, spacing: NeonSpace.md) {
                    HStack(alignment: .top, spacing: NeonSpace.lg) {
                        fact(L("Clocked in"), time(clock.arrivedAt), tint: Color.neonSuccessStrong)
                        if clock.departedAt != nil {
                            fact(L("Clocked out"), time(clock.departedAt), tint: Color.neonInk)
                        } else {
                            fact(L("Clock out by"), time(clock.endsAt), tint: clock.moved ? Color.neonIndigoStrong : Color.neonInk)
                        }
                        Spacer(minLength: 0)
                    }
                    if clock.departedAt == nil, clock.moved, let why = movedLine {
                        Text(why)
                            .font(.neonFootnote)
                            .foregroundStyle(Color.neonTextSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            } trailing: { EmptyView() }
        }
    }

    private var startLine: String {
        L("The day starts at %@. Clock in on the fingerprint.", time(clock.startsAt))
    }

    /// Why their end is not everybody else's — without it the time reads as a mistake.
    private var movedLine: String? {
        var parts: [String] = []
        if clock.lateHours > 0 {
            parts.append(L("You clocked in %@ after the start", spell(clock.lateMinutes)))
        }
        if clock.awayHours > 0 {
            parts.append(L("you stepped out %@", spell(clock.awayMinutes)))
        }
        guard !parts.isEmpty else { return nil }
        return L("%@, so your day ends at %@ instead of %@.", parts.joined(separator: L(" and ")), time(clock.endsAt), time(clock.usualEnd))
    }

    private func fact(_ label: String, _ value: String, tint: Color) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label)
                .font(.neonCaption)
                .foregroundStyle(Color.neonTextSecondary)
            Text(value)
                .font(.system(.title2, weight: .semibold))
                .monospacedDigit()
                .foregroundStyle(tint)
        }
    }

    private func spell(_ minutes: Double) -> String {
        let whole = Int(minutes.rounded())
        let hours = whole / 60, rest = whole % 60
        if hours == 0 { return L("%d min", rest) }
        if rest == 0 { return L("%d h", hours) }
        return L("%d h %d min", hours, rest)
    }

    private func time(_ iso: String?) -> String {
        guard let iso, let date = Self.instant(iso) else { return "—" }
        let formatter = DateFormatter()
        formatter.locale = AppLanguage.current.locale
        formatter.timeZone = TimeZone(identifier: clock.timeZone) ?? .current
        formatter.timeStyle = .short
        formatter.dateStyle = .none
        return formatter.string(from: date)
    }

    private static func instant(_ iso: String) -> Date? {
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return withFraction.date(from: iso) ?? ISO8601DateFormatter().date(from: iso)
    }
}
