import Foundation

/// Numbers, money and dates as the client reads them. Western digits in both
/// languages, as the studio's own quotations are written.
enum Format {
    private static let posix = Locale(identifier: "en_US_POSIX")

    static func number(_ value: Double, decimals: Int = 2) -> String {
        let formatter = NumberFormatter()
        formatter.locale = posix
        formatter.numberStyle = .decimal
        // POSIX has no grouping of its own, so say it: 114,500 not 114500.
        formatter.usesGroupingSeparator = true
        formatter.groupingSeparator = ","
        formatter.groupingSize = 3
        formatter.minimumFractionDigits = 0
        formatter.maximumFractionDigits = decimals
        return formatter.string(from: NSNumber(value: value)) ?? "\(value)"
    }

    static func money(_ value: Double) -> String {
        "\(number(value, decimals: 2)) \(T("JOD"))"
    }

    private static func parse(_ iso: String) -> Date? {
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = withFraction.date(from: iso) { return date }
        return ISO8601DateFormatter().date(from: iso)
    }

    private static let amman = TimeZone(identifier: "Asia/Amman") ?? .current

    /// "15 November 2026", in the language the app is in.
    static func day(_ iso: String?) -> String? {
        guard let iso, let date = parse(iso) else { return nil }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: Lang.shared.isArabic ? "ar_JO@numbers=latn" : "en_GB")
        formatter.timeZone = amman
        formatter.dateFormat = "d MMMM yyyy"
        return formatter.string(from: date)
    }

    /// "15 Dec, 14:37" for a message.
    static func moment(_ iso: String?) -> String? {
        guard let iso, let date = parse(iso) else { return nil }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: Lang.shared.isArabic ? "ar_JO@numbers=latn" : "en_GB")
        formatter.timeZone = amman
        formatter.dateFormat = Calendar.current.isDateInToday(date) ? "HH:mm" : "d MMM · HH:mm"
        return formatter.string(from: date)
    }

    static func fileSize(_ bytes: Double?) -> String? {
        guard let bytes, bytes > 0 else { return nil }
        if bytes < 1_000_000 { return "\(number((bytes / 1000).rounded(), decimals: 0)) KB" }
        return "\(number(bytes / 1_000_000, decimals: 1)) MB"
    }

    /// The day on a secured proposal's watermark: Amman's, as the website's is.
    static func watermarkDay() -> String {
        let formatter = DateFormatter()
        formatter.locale = posix
        formatter.timeZone = amman
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: Date())
    }
}
