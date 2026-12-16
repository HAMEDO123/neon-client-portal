import SwiftUI

/// The bill of quantities. What the studio switched off is simply not here:
/// the server leaves quantities and prices out rather than asking the app to
/// hide them.
struct BoqView: View {
    @EnvironmentObject private var session: Session
    @State private var query = ""
    @State private var open: Set<String> = []

    var body: some View {
        let items = session.payload?.boq ?? []
        let wanted = query.trimmingCharacters(in: .whitespaces).lowercased()
        let shown = wanted.isEmpty ? items : items.filter {
            [$0.name, $0.category, $0.specification, $0.description].compactMap { $0 }.joined(separator: " ").lowercased().contains(wanted)
        }
        let total = items.compactMap { $0.total?.value }.reduce(0, +)

        Page {
            SectionHeader(
                kicker: T("Review"),
                title: T("Quantities & BOQ"),
                blurb: T("A complete breakdown of quantities and specifications for execution.")
            )
            if items.isEmpty {
                EmptyNote(
                    icon: "list.bullet.rectangle",
                    title: T("BOQ will be available once finalized"),
                    message: T("Quantities and specifications will appear here once the take-off is complete.")
                )
            } else {
                HStack(spacing: 10) {
                    Image(systemName: "magnifyingglass").foregroundStyle(Palette.inkDim)
                    TextField(T("Search items…"), text: $query)
                        .autocorrectionDisabled()
                        .submitLabel(.search)
                    if !query.isEmpty {
                        Button { query = "" } label: {
                            Image(systemName: "xmark.circle.fill").foregroundStyle(Palette.inkDim.opacity(0.6))
                        }
                    }
                }
                .padding(.horizontal, 14)
                .frame(height: 48)
                .background(Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Palette.line, lineWidth: 1))

                if shown.isEmpty {
                    Text(T("Nothing matches “{q}”.", ["q": query]))
                        .font(.subheadline)
                        .foregroundStyle(Palette.inkDim)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 30)
                }

                ForEach(ordered(shown.map { $0.category ?? "" }), id: \.self) { category in
                    VStack(alignment: .leading, spacing: 0) {
                        if !category.isEmpty {
                            Text(category).kickerStyle().padding(.bottom, 6)
                        }
                        let rows = shown.filter { ($0.category ?? "") == category }
                        ForEach(rows) { item in
                            BoqRow(item: item, open: open.contains(item.id)) {
                                withAnimation(.easeOut(duration: 0.2)) {
                                    if open.contains(item.id) { open.remove(item.id) } else { open.insert(item.id) }
                                }
                            }
                            if item.id != rows.last?.id { Palette.line.frame(height: 1) }
                        }
                    }
                    .card(padding: 16)
                }

                if total > 0 {
                    TotalCard(label: T("Estimated Total"), amount: total, note: nil)
                }
            }
        }
    }
}

private struct BoqRow: View {
    let item: BoqItem
    let open: Bool
    let toggle: () -> Void

    private var more: [(String, String)] {
        [
            (T("Notes"), item.description),
            (T("Unit price"), item.unitPrice.map { Format.money($0.value) }),
            (T("Used in"), item.relatedSpace),
            (T("Drawing"), item.relatedDrawing),
            (T("Notes"), item.notes),
        ].compactMap { pair in
            guard let value = pair.1, !value.isEmpty else { return nil }
            return (pair.0, value)
        }
    }

    var body: some View {
        Button(action: toggle) {
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(item.name)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Palette.ink)
                            .multilineTextAlignment(.leading)
                        if let spec = item.specification, !spec.isEmpty {
                            Text(spec)
                                .font(.caption)
                                .foregroundStyle(Palette.inkDim)
                                .multilineTextAlignment(.leading)
                        }
                    }
                    Spacer(minLength: 8)
                    VStack(alignment: .trailing, spacing: 3) {
                        if let quantity = item.quantity?.value {
                            Text("\(Format.number(quantity)) \(item.unit ?? "")")
                                .font(.subheadline.weight(.medium).monospacedDigit())
                                .foregroundStyle(Palette.ink)
                        }
                        if let total = item.total?.value {
                            Text(Format.money(total))
                                .font(.caption.monospacedDigit())
                                .foregroundStyle(Palette.bronze)
                        }
                    }
                }
                if open {
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(Array(more.enumerated()), id: \.offset) { _, pair in
                            HStack(alignment: .firstTextBaseline, spacing: 6) {
                                Text(pair.0 + ":").foregroundStyle(Palette.inkDim)
                                Text(pair.1).foregroundStyle(Palette.ink)
                            }
                            .font(.caption)
                        }
                    }
                    .transition(.opacity)
                }
            }
            .padding(.vertical, 12)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(more.isEmpty)
    }
}

/// The figure, on the one dark card of its screen.
private struct TotalCard: View {
    let label: String
    let amount: Double
    let note: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(label).kickerStyle(Palette.onDark)
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(Format.number(amount))
                    .font(.system(size: 42, weight: .medium, design: .serif))
                    .foregroundStyle(.white)
                    .minimumScaleFactor(0.5)
                    .lineLimit(1)
                Text(T("JOD"))
                    .font(.headline)
                    .foregroundStyle(Palette.onDark)
            }
            if let note {
                Text(note)
                    .font(.footnote)
                    .foregroundStyle(.white.opacity(0.7))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(22)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            LinearGradient(colors: [Palette.ink, Palette.night], startPoint: .topLeading, endPoint: .bottomTrailing),
            in: RoundedRectangle(cornerRadius: Radius.card, style: .continuous)
        )
        .shadow(color: Palette.night.opacity(0.25), radius: 18, y: 10)
        .accessibilityElement(children: .combine)
    }
}

/// The execution proposal: the total, and what it is made of.
struct PricingView: View {
    @EnvironmentObject private var session: Session

    var body: some View {
        let pricing = session.payload?.pricing
        let shares = session.project?.showsPricing ?? false
        Page {
            SectionHeader(
                kicker: T("Approve"),
                title: T("Execution Proposal"),
                blurb: T("A transparent breakdown of the investment required to bring this project to life.")
            )
            if let pricing, let total = pricing.total?.value {
                TotalCard(
                    label: T("Total Project Cost"),
                    amount: total,
                    note: T("Execution scope, materials, labor & installation")
                )

                let items = pricing.items ?? []
                let included = items.filter { !($0.isOptional ?? false) }.sorted { ($0.amount?.value ?? 0) > ($1.amount?.value ?? 0) }
                let optional = items.filter { $0.isOptional ?? false }

                if !included.isEmpty {
                    VStack(alignment: .leading, spacing: 0) {
                        ForEach(included) { item in
                            PricingRow(item: item, total: total)
                            if item.id != included.last?.id { Palette.line.frame(height: 1) }
                        }
                    }
                    .card(padding: 16)
                } else if pricing.itemsShown == false {
                    Label(T("A detailed cost breakdown is available on request."), systemImage: "info.circle")
                        .font(.subheadline)
                        .foregroundStyle(Palette.inkDim)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .card()
                }

                if !optional.isEmpty {
                    VStack(alignment: .leading, spacing: 0) {
                        HStack(alignment: .firstTextBaseline) {
                            Text(T("Optional Items")).kickerStyle()
                            Spacer()
                            Text(T("Not included in the total")).font(.caption).foregroundStyle(Palette.inkDim)
                        }
                        .padding(.bottom, 6)
                        ForEach(optional) { item in
                            PricingRow(item: item, total: nil)
                            if item.id != optional.last?.id { Palette.line.frame(height: 1) }
                        }
                    }
                    .card(padding: 16)
                }
            } else {
                EmptyNote(
                    icon: "banknote",
                    title: T("Pricing"),
                    message: shares ? T("Pricing will appear here when it is ready.") : T("NEON hasn't shared pricing for this project yet.")
                )
            }
        }
    }
}

private struct PricingRow: View {
    let item: PricingItem
    /// The whole, when this line is part of it: draws the line's share.
    let total: Double?

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(item.label)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Palette.ink)
                    .multilineTextAlignment(.leading)
                Spacer(minLength: 8)
                if let amount = item.amount?.value {
                    Text(Format.money(amount))
                        .font(.subheadline.weight(.medium).monospacedDigit())
                        .foregroundStyle(Palette.ink)
                }
            }
            if let description = item.description, !description.isEmpty {
                Text(description)
                    .font(.caption)
                    .foregroundStyle(Palette.inkDim)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let total, total > 0, let amount = item.amount?.value {
                GeometryReader { box in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Palette.ink.opacity(0.07))
                        Capsule().fill(Palette.bronzeMid).frame(width: max(4, box.size.width * min(1, amount / total)))
                    }
                }
                .frame(height: 4)
                .accessibilityHidden(true)
            }
        }
        .padding(.vertical, 12)
    }
}
