import Foundation

// What `GET /api/client/project` answers (src/lib/client-payload.ts), field
// for field. The server enforces the studio's visibility switches by leaving
// things out, so nearly everything here is optional: a missing price is a
// price the client is not shown, never an error.

/// A number the server may send as a number or, from a decimal column, as text.
struct Num: Decodable, Hashable {
    let value: Double
    init(from decoder: Decoder) throws {
        let box = try decoder.singleValueContainer()
        if let number = try? box.decode(Double.self) { value = number; return }
        if let text = try? box.decode(String.self), let number = Double(text) { value = number; return }
        throw DecodingError.dataCorruptedError(in: box, debugDescription: "not a number")
    }
}

struct ProjectPayload: Decodable {
    let project: ProjectInfo
    let spaces: [Space]
    let drawings: [Drawing]
    let documents: [DocumentFile]
    let boq: [BoqItem]
    let pricing: Pricing?
    let materials: [Material]
    let furniture: [FurnitureItem]
    let approvals: [Approval]
    let comments: [Comment]
    /// The client's NEON points. A server from before them sends none, and
    /// the phone then counts this project alone (`Loyalty.counting`).
    let loyalty: Loyalty
    /// Notifications from the studio not read yet, for the bell (Core/Notices.swift).
    let unreadNotices: Int

    enum CodingKeys: String, CodingKey {
        case project, spaces, drawings, documents, boq, pricing, materials, furniture, approvals, comments, loyalty, unreadNotices
    }

    init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: CodingKeys.self)
        project = try box.decode(ProjectInfo.self, forKey: .project)
        // A section the server does not send is an empty section.
        spaces = (try? box.decode([Space].self, forKey: .spaces)) ?? []
        drawings = (try? box.decode([Drawing].self, forKey: .drawings)) ?? []
        documents = (try? box.decode([DocumentFile].self, forKey: .documents)) ?? []
        boq = (try? box.decode([BoqItem].self, forKey: .boq)) ?? []
        pricing = try? box.decodeIfPresent(Pricing.self, forKey: .pricing)
        materials = (try? box.decode([Material].self, forKey: .materials)) ?? []
        furniture = (try? box.decode([FurnitureItem].self, forKey: .furniture)) ?? []
        approvals = (try? box.decode([Approval].self, forKey: .approvals)) ?? []
        comments = (try? box.decode([Comment].self, forKey: .comments)) ?? []
        unreadNotices = (try? box.decodeIfPresent(Int.self, forKey: .unreadNotices)) ?? 0
        #if DEBUG
        if let area = DebugRoute.area {
            loyalty = Loyalty.counting(area: area)
            return
        }
        #endif
        loyalty = (try? box.decodeIfPresent(Loyalty.self, forKey: .loyalty)) ?? Loyalty.counting(area: project.area)
    }

    var allImages: [GalleryImage] { spaces.flatMap(\.images) }
    var pendingApprovals: [Approval] { approvals.filter { $0.status == "PENDING" } }
}

/// NEON points (src/lib/loyalty.ts): a point for every square metre of the
/// client's projects with the studio, and 50 m² free at every 1,000.
struct Loyalty: Decodable, Equatable {
    let points: Int
    let goal: Int
    let rewardMetres: Int
    let rewardsEarned: Int
    let freeMetres: Int
    let towardsNext: Int
    let toNext: Int

    /// The server's rule, for a server that does not send points yet: this
    /// project's area alone. The first number in the text is the area.
    static func counting(area: String?) -> Loyalty {
        let goal = 1000, reward = 50
        var metres = 0
        if let area {
            let latin = String(area.map { char -> Character in
                if let value = char.wholeNumberValue, !char.isASCII { return Character(String(value)) }
                return char
            })
            if let range = latin.range(of: #"\d[\d,]*(\.\d+)?"#, options: .regularExpression),
               let number = Double(latin[range].replacingOccurrences(of: ",", with: "")),
               number > 0, number <= 100_000 {
                metres = Int(number)
            }
        }
        return Loyalty(
            points: metres, goal: goal, rewardMetres: reward,
            rewardsEarned: metres / goal, freeMetres: (metres / goal) * reward,
            towardsNext: metres % goal, toNext: goal - metres % goal
        )
    }
}

struct ProjectInfo: Decodable {
    let id: String
    let name: String
    let clientName: String
    let location: String?
    let area: String?
    let projectType: String?
    let description: String?
    let coverImageUrl: String?
    let deliveryDate: String?
    let stage: String?
    let status: String?
    let completionPercent: Int?
    let allowDownloads: Bool?
    let watermarked: Bool?
    /// A secured proposal: no screenshots, no recording, nothing leaves the app.
    let secured: Bool?
    let showsPricing: Bool?
    let showsBoqQuantities: Bool?
    let showsBoqPrices: Bool?

    var isSecured: Bool { secured ?? false }
    var mayDownload: Bool { (allowDownloads ?? false) && !isSecured }
    var isWatermarked: Bool { (watermarked ?? false) || isSecured }
}

struct Space: Decodable, Identifiable, Hashable {
    let id: String
    let name: String
    let images: [GalleryImage]
}

struct GalleryImage: Decodable, Identifiable, Hashable {
    let id: String
    let imageUrl: String
    let caption: String?
    let isBeforeAfter: Bool?
    let beforeImageUrl: String?
    let hotspots: [Hotspot]?

    var hasBefore: Bool { (isBeforeAfter ?? false) && beforeImageUrl != nil }
}

struct Hotspot: Decodable, Identifiable, Hashable {
    let id: String
    let xPercent: Num
    let yPercent: Num
    let label: String
    let description: String?
    let category: String?
    let linkLabel: String?
}

struct Drawing: Decodable, Identifiable, Hashable {
    let id: String
    let category: String?
    let subCategory: String?
    let name: String
    let drawingNumber: String?
    let revision: String?
    let fileUrl: String
    let thumbnailUrl: String?
    let fileType: String?
    let fileSize: Num?
    let revisionCount: Int?
}

struct DocumentFile: Decodable, Identifiable, Hashable {
    let id: String
    let category: String?
    let title: String
    let fileUrl: String
    let fileType: String?
    let fileSize: Num?
    let version: String?
}

struct BoqItem: Decodable, Identifiable, Hashable {
    let id: String
    let category: String?
    let name: String
    let description: String?
    let specification: String?
    let unit: String?
    let quantity: Num?
    let unitPrice: Num?
    let total: Num?
    let imageUrl: String?
    let relatedDrawing: String?
    let relatedSpace: String?
    let notes: String?
}

struct Pricing: Decodable {
    let total: Num?
    let optionalTotal: Num?
    let items: [PricingItem]?
    let itemsShown: Bool?
}

struct PricingItem: Decodable, Identifiable, Hashable {
    let id: String
    let category: String?
    let label: String
    let description: String?
    let amount: Num?
    let isOptional: Bool?
}

struct Material: Decodable, Identifiable, Hashable {
    let id: String
    let category: String?
    let name: String
    let brand: String?
    let model: String?
    let color: String?
    let finish: String?
    let specification: String?
    let supplier: String?
    let reference: String?
    let imageUrl: String?
    let estimatedQty: String?
    let price: Num?
    let relatedSpaces: String?

    enum CodingKeys: String, CodingKey {
        case id, category, name, brand, model, color, finish, specification, supplier, reference, imageUrl, estimatedQty, price, relatedSpaces
    }

    init(from decoder: Decoder) throws {
        let box = try decoder.container(keyedBy: CodingKeys.self)
        id = try box.decode(String.self, forKey: .id)
        name = try box.decode(String.self, forKey: .name)
        category = try? box.decodeIfPresent(String.self, forKey: .category)
        brand = try? box.decodeIfPresent(String.self, forKey: .brand)
        model = try? box.decodeIfPresent(String.self, forKey: .model)
        color = try? box.decodeIfPresent(String.self, forKey: .color)
        finish = try? box.decodeIfPresent(String.self, forKey: .finish)
        specification = try? box.decodeIfPresent(String.self, forKey: .specification)
        supplier = try? box.decodeIfPresent(String.self, forKey: .supplier)
        reference = try? box.decodeIfPresent(String.self, forKey: .reference)
        imageUrl = try? box.decodeIfPresent(String.self, forKey: .imageUrl)
        price = try? box.decodeIfPresent(Num.self, forKey: .price)
        relatedSpaces = try? box.decodeIfPresent(String.self, forKey: .relatedSpaces)
        // Typed by hand in the admin: "45 m²" on one project, 45 on another.
        if let text = try? box.decodeIfPresent(String.self, forKey: .estimatedQty) {
            estimatedQty = text
        } else if let number = try? box.decodeIfPresent(Num.self, forKey: .estimatedQty) {
            estimatedQty = Format.number(number.value)
        } else {
            estimatedQty = nil
        }
    }
}

struct FurnitureItem: Decodable, Identifiable, Hashable {
    let id: String
    let name: String
    let brand: String?
    let model: String?
    let dimensions: String?
    let quantity: Num?
    let finish: String?
    let supplier: String?
    let reference: String?
    let imageUrl: String?
    let price: Num?
    let space: String?
}

struct Approval: Decodable, Identifiable, Hashable {
    let id: String
    let itemLabel: String
    let status: String
    let clientName: String?
    let note: String?
    let respondedAt: String?
}

struct Comment: Decodable, Identifiable, Hashable {
    let id: String
    let authorName: String?
    let authorType: String?
    let message: String
    let refLabel: String?
    let status: String?
    let createdAt: String?

    var isStudio: Bool { authorType == "ADMIN" }
}

/// The eight stages a project moves through, in order (src/lib/constants.ts).
enum Journey {
    static let all: [(value: String, label: String)] = [
        ("CONCEPT", "Concept"),
        ("DESIGN", "Design Development"),
        ("VISUALIZATION", "3D Visualization"),
        ("TECHNICAL_DRAWINGS", "Technical Drawings"),
        ("BOQ", "BOQ"),
        ("PRICING", "Execution Pricing"),
        ("APPROVAL", "Final Approval"),
        ("HANDOVER", "Handover"),
    ]

    static func index(of value: String?) -> Int {
        all.firstIndex { $0.value == value } ?? 0
    }

    static func label(_ value: String?) -> String {
        all.first { $0.value == value }?.label ?? "Concept"
    }
}

enum Pipeline {
    static let labels: [String: String] = [
        "DRAFT": "Draft",
        "INTERNAL_REVIEW": "Internal Review",
        "SENT_TO_CLIENT": "Sent to Client",
        "CLIENT_REVIEWING": "Client Reviewing",
        "CHANGES_REQUESTED": "Changes Requested",
        "APPROVED": "Approved",
        "EXECUTION": "Execution",
        "COMPLETED": "Completed",
        "ARCHIVED": "Archived",
    ]

    static func label(_ value: String?) -> String? {
        guard let value else { return nil }
        return labels[value]
    }
}
