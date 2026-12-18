import Foundation

#if DEBUG
/// Launch arguments for a developer's build and its screenshots. Nothing here
/// exists in a release build, and nothing is ever written into the source: a
/// code is typed on the command line that starts the app.
///
///   -neonBaseURL http://localhost:3020   the server to talk to (see API)
///   -neonCode XXXX-XXXX                  sign in with this code at launch
///   -neonFresh YES                       forget the saved project first
///   -neonLang ar|en                      start in this language
///   -neonScreen <name>                   open on a screen (see RootView)
///   -neonArea "640 m²"                   count NEON points as if this were the project's area
enum DebugRoute {
    private static let defaults = UserDefaults.standard

    static var code: String? { defaults.string(forKey: "neonCode") }
    static var freshStart: Bool { defaults.bool(forKey: "neonFresh") }
    static var language: String? {
        guard let value = defaults.string(forKey: "neonLang"), value == "ar" || value == "en" else { return nil }
        return value
    }
    static var screen: String? { defaults.string(forKey: "neonScreen") }
    static var area: String? { defaults.string(forKey: "neonArea") }
}
#endif
