import SwiftUI

/// The material and finish board: what the surfaces are.
struct MaterialsView: View {
    @EnvironmentObject private var session: Session
    @State private var category = "All"

    var body: some View {
        let materials = session.payload?.materials ?? []
        let categories = ordered(materials.map { $0.category ?? "" }.filter { !$0.isEmpty })
        Page {
            SectionHeader(
                kicker: T("Explore"),
                title: T("Material & Finish Board"),
                blurb: T("The materials, finishes, and surfaces selected for your space.")
            )
            if materials.isEmpty {
                EmptyNote(icon: "square.stack.3d.up", title: T("Material board coming soon"), message: T("Selected materials and finishes will appear here."))
            } else {
                if categories.count > 1 {
                    FilterBar(options: ["All"] + categories, selection: $category)
                }
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 14) {
                    ForEach(materials.filter { category == "All" || $0.category == category }) { material in
                        NavigationLink {
                            MaterialDetail(material: material)
                        } label: {
                            VStack(alignment: .leading, spacing: 0) {
                                Color.clear
                                    .aspectRatio(1, contentMode: .fit)
                                    .overlay { RemoteImage(path: material.imageUrl, maxPixel: 600) }
                                    .clipped()
                                VStack(alignment: .leading, spacing: 4) {
                                    if let kind = material.category, !kind.isEmpty {
                                        Text(kind).kickerStyle()
                                    }
                                    Text(material.name)
                                        .font(.cardTitle)
                                        .foregroundStyle(Palette.ink)
                                        .multilineTextAlignment(.leading)
                                        .lineLimit(2)
                                    let line = [material.brand, material.color].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
                                    if !line.isEmpty {
                                        Text(line).font(.caption).foregroundStyle(Palette.inkDim).lineLimit(1)
                                    }
                                }
                                .padding(12)
                                .frame(maxWidth: .infinity, minHeight: 86, alignment: .topLeading)
                            }
                            .background(Palette.card)
                            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Palette.line, lineWidth: 1))
                            .shadow(color: Palette.bronzeDeep.opacity(0.07), radius: 12, y: 6)
                        }
                        .buttonStyle(PressStyle())
                    }
                }
            }
        }
    }
}

private struct MaterialDetail: View {
    let material: Material

    var body: some View {
        DetailPage(
            image: material.imageUrl,
            kicker: material.category,
            title: material.name,
            lead: material.specification
        ) {
            FactRow(label: T("Brand"), value: material.brand)
            FactRow(label: T("Model"), value: material.model)
            FactRow(label: T("Color"), value: material.color)
            FactRow(label: T("Finish"), value: material.finish)
            FactRow(label: T("Supplier"), value: material.supplier)
            FactRow(label: T("Reference"), value: material.reference)
            FactRow(label: T("Est. Quantity"), value: material.estimatedQty)
            FactRow(label: T("Price"), value: material.price.map { Format.money($0.value) })
            FactRow(label: T("Used in"), value: material.relatedSpaces)
        }
    }
}

/// Every piece specified for the project.
struct FurnitureView: View {
    @EnvironmentObject private var session: Session

    var body: some View {
        let pieces = session.payload?.furniture ?? []
        Page {
            SectionHeader(
                kicker: T("Explore"),
                title: T("Furniture & Product Schedule"),
                blurb: T("Every piece specified for your project, ready for procurement.")
            )
            if pieces.isEmpty {
                EmptyNote(icon: "sofa", title: T("Furniture schedule coming soon"), message: T("Selected furniture and products will appear here."))
            } else {
                ForEach(pieces) { piece in
                    NavigationLink {
                        FurnitureDetail(piece: piece)
                    } label: {
                        HStack(spacing: 14) {
                            RemoteImage(path: piece.imageUrl, maxPixel: 360)
                                .frame(width: 92, height: 92)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            VStack(alignment: .leading, spacing: 4) {
                                if let space = piece.space, !space.isEmpty {
                                    Text(space).kickerStyle()
                                }
                                Text(piece.name)
                                    .font(.cardTitle)
                                    .foregroundStyle(Palette.ink)
                                    .multilineTextAlignment(.leading)
                                let line = [piece.brand, piece.model].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
                                if !line.isEmpty {
                                    Text(line).font(.caption).foregroundStyle(Palette.inkDim).lineLimit(1)
                                }
                                if let dimensions = piece.dimensions, !dimensions.isEmpty {
                                    Text(dimensions).font(.caption).foregroundStyle(Palette.inkDim).lineLimit(1)
                                }
                            }
                            Spacer(minLength: 4)
                            if let quantity = piece.quantity?.value {
                                VStack(spacing: 0) {
                                    Text("×\(Format.number(quantity))")
                                        .font(.system(.title3, design: .serif).weight(.medium))
                                        .foregroundStyle(Palette.ink)
                                    Text(T("Qty")).font(.caption2).foregroundStyle(Palette.inkDim)
                                }
                                .environment(\.layoutDirection, .leftToRight)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .card(padding: 12, radius: 20)
                    }
                    .buttonStyle(PressStyle())
                }
            }
        }
    }
}

private struct FurnitureDetail: View {
    let piece: FurnitureItem

    var body: some View {
        DetailPage(image: piece.imageUrl, kicker: piece.space, title: piece.name, lead: nil) {
            FactRow(label: T("Brand"), value: piece.brand)
            FactRow(label: T("Model"), value: piece.model)
            FactRow(label: T("Dimensions"), value: piece.dimensions)
            FactRow(label: T("Finish"), value: piece.finish)
            FactRow(label: T("Qty"), value: piece.quantity.map { Format.number($0.value) })
            FactRow(label: T("Supplier"), value: piece.supplier)
            FactRow(label: T("Reference"), value: piece.reference)
            FactRow(label: T("Price"), value: piece.price.map { Format.money($0.value) })
        }
    }
}

/// One material or one piece, with its picture large and its facts under it.
private struct DetailPage<Facts: View>: View {
    @EnvironmentObject private var session: Session
    let image: String?
    let kicker: String?
    let title: String
    let lead: String?
    @ViewBuilder var facts: Facts

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                if image != nil {
                    Color.clear
                        .aspectRatio(1.1, contentMode: .fit)
                        .overlay { RemoteImage(path: image, maxPixel: 1400) }
                        .clipped()
                }
                VStack(alignment: .leading, spacing: 10) {
                    if let kicker, !kicker.isEmpty { Text(kicker).kickerStyle() }
                    Text(title)
                        .font(.display)
                        .foregroundStyle(Palette.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    if let lead, !lead.isEmpty {
                        Text(lead)
                            .font(.system(.body, design: .serif))
                            .foregroundStyle(Palette.inkDim)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    VStack(spacing: 0) { facts }
                        .padding(.top, 8)
                }
                .padding(.horizontal, 20)
                .padding(.vertical, 22)
            }
        }
        .background(Palette.paper.ignoresSafeArea())
        .navigationBarTitleDisplayMode(.inline)
    }
}
