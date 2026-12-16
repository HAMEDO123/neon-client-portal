import SwiftUI

/// The technical drawings, by discipline.
struct DrawingsView: View {
    @EnvironmentObject private var session: Session
    @EnvironmentObject private var presenter: Presenter
    @State private var discipline = "All"

    var body: some View {
        let drawings = session.payload?.drawings ?? []
        let disciplines = ordered(drawings.map { $0.category ?? "" }.filter { !$0.isEmpty })
        Page {
            SectionHeader(
                kicker: T("Review"),
                title: T("Technical Drawings"),
                blurb: T("Architectural, ceiling, electrical, HVAC, plumbing, and joinery documentation — organized and ready to review.")
            )
            if drawings.isEmpty {
                EmptyNote(
                    icon: "ruler",
                    title: T("Drawings in progress"),
                    message: T("Technical drawings will appear here once released by the design team.")
                )
            } else {
                if disciplines.count > 1 {
                    FilterBar(options: ["All"] + disciplines, selection: $discipline)
                }
                ForEach(disciplines.filter { discipline == "All" || $0 == discipline }, id: \.self) { name in
                    VStack(alignment: .leading, spacing: 10) {
                        Text(name).kickerStyle(Palette.inkDim)
                        ForEach(drawings.filter { $0.category == name }) { drawing in
                            FileRow(
                                badge: drawing.drawingNumber,
                                title: drawing.name,
                                detail: [
                                    drawing.subCategory,
                                    drawing.revision.map { T("Rev {r}", ["r": $0.replacingOccurrences(of: "R", with: "")]) },
                                    Format.fileSize(drawing.fileSize?.value),
                                ],
                                thumbnail: drawing.thumbnailUrl,
                                fileType: drawing.fileType
                            ) {
                                presenter.open(FileRequest(title: drawing.name, subtitle: drawing.drawingNumber, path: drawing.fileUrl, fileType: drawing.fileType))
                            }
                        }
                    }
                }
                let loose = drawings.filter { ($0.category ?? "").isEmpty }
                ForEach(loose) { drawing in
                    FileRow(badge: drawing.drawingNumber, title: drawing.name, detail: [Format.fileSize(drawing.fileSize?.value)], thumbnail: drawing.thumbnailUrl, fileType: drawing.fileType) {
                        presenter.open(FileRequest(title: drawing.name, subtitle: drawing.drawingNumber, path: drawing.fileUrl, fileType: drawing.fileType))
                    }
                }
            }
        }
    }
}

/// Contracts, reports and specifications.
struct DocumentsView: View {
    @EnvironmentObject private var session: Session
    @EnvironmentObject private var presenter: Presenter

    var body: some View {
        let documents = session.payload?.documents ?? []
        let groups = ordered(documents.map { $0.category ?? "" })
        Page {
            SectionHeader(
                kicker: T("Reference"),
                title: T("Document Center"),
                blurb: T("Contracts, specifications, reports, and every reference file in one place.")
            )
            if documents.isEmpty {
                EmptyNote(
                    icon: "doc.text",
                    title: T("No documents yet"),
                    message: T("Reference documents will appear here as they become available.")
                )
            } else {
                ForEach(groups, id: \.self) { name in
                    VStack(alignment: .leading, spacing: 10) {
                        if !name.isEmpty { Text(name).kickerStyle(Palette.inkDim) }
                        ForEach(documents.filter { ($0.category ?? "") == name }) { document in
                            FileRow(
                                badge: document.version,
                                title: document.title,
                                detail: [Format.fileSize(document.fileSize?.value)],
                                thumbnail: nil,
                                fileType: document.fileType
                            ) {
                                presenter.open(FileRequest(title: document.title, subtitle: document.category, path: document.fileUrl, fileType: document.fileType))
                            }
                        }
                    }
                }
            }
        }
    }
}

/// Names in the order they first appear, each once.
func ordered(_ names: [String]) -> [String] {
    var seen = Set<String>()
    return names.filter { seen.insert($0).inserted }
}

private struct FileRow: View {
    let badge: String?
    let title: String
    let detail: [String?]
    let thumbnail: String?
    let fileType: String?
    let open: () -> Void

    var body: some View {
        Button(action: open) {
            HStack(spacing: 14) {
                ZStack {
                    RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Palette.tint)
                    if let thumbnail {
                        RemoteImage(path: thumbnail, maxPixel: 240)
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    } else {
                        VStack(spacing: 3) {
                            Image(systemName: "doc")
                                .font(.system(size: 20, weight: .light))
                            Text((fileType ?? "file").uppercased())
                                .font(.system(size: 9, weight: .bold))
                                .tracking(0.8)
                        }
                        .foregroundStyle(Palette.bronze)
                    }
                }
                .frame(width: 58, height: 68)

                VStack(alignment: .leading, spacing: 5) {
                    if let badge, !badge.isEmpty {
                        Text(badge)
                            .font(.caption2.weight(.semibold).monospacedDigit())
                            .foregroundStyle(Palette.bronze)
                    }
                    Text(title)
                        .font(.cardTitle)
                        .foregroundStyle(Palette.ink)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    let line = detail.compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: "  ·  ")
                    if !line.isEmpty {
                        Text(line)
                            .font(.caption)
                            .foregroundStyle(Palette.inkDim)
                    }
                }
                Spacer(minLength: 4)
                Image(systemName: "chevron.forward")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Palette.inkDim.opacity(0.5))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .card(padding: 12, radius: 18)
        }
        .buttonStyle(PressStyle())
    }
}
