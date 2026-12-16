import Foundation

/// NEON's public work, as `GET /api/client/portfolio` sends it: the studio's
/// own portfolio, the same one its website shows at /work. Nothing of any
/// client's is in it, which is why the app may show it before a code is typed.
struct Work: Decodable {
    let projects: [WorkProject]
    /// A WhatsApp link to the studio, when the studio has set its number.
    let whatsapp: String?
}

struct WorkProject: Decodable, Identifiable, Hashable {
    let id: String
    let title: String
    let category: String?
    let categoryLabel: String?
    let place: String?
    let area: String?
    let note: String?
    let cover: String
    let photos: [WorkPhoto]

    /// "Amman · Residential", from whichever of the two the studio wrote.
    var byline: String {
        [place, categoryLabel.map { T($0) }].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: "  ·  ")
    }

    /// The photos in the shape the picture viewer shows.
    var pictures: [GalleryImage] {
        photos.map {
            GalleryImage(id: $0.id, imageUrl: $0.url, caption: $0.caption, isBeforeAfter: nil, beforeImageUrl: nil, hotspots: nil)
        }
    }
}

struct WorkPhoto: Decodable, Identifiable, Hashable {
    let id: String
    let url: String
    let caption: String?
}
