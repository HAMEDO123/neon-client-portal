import SwiftUI

/// Every render, a room at a time. One wide picture opens each room, the rest
/// follow two to a row.
struct GalleryView: View {
    @EnvironmentObject private var session: Session
    @EnvironmentObject private var presenter: Presenter
    @State private var room = "All"

    var body: some View {
        let spaces = (session.payload?.spaces ?? []).filter { !$0.images.isEmpty }
        Page {
            SectionHeader(
                kicker: T("Explore"),
                title: T("Design Gallery"),
                blurb: T("Every space, rendered in detail. Tap any image to view it fullscreen.")
            )

            if spaces.isEmpty {
                EmptyNote(
                    icon: "photo.on.rectangle.angled",
                    title: T("Renders coming soon"),
                    message: T("The design gallery will appear here once NEON uploads the first renders.")
                )
            } else {
                if spaces.count > 1 {
                    FilterBar(options: ["All"] + spaces.map(\.name), selection: $room)
                }
                ForEach(spaces.filter { room == "All" || $0.name == room }) { space in
                    RoomSection(space: space, protected: session.project?.isWatermarked ?? false)
                }
            }
        }
        .toolbar(.hidden, for: .navigationBar)
    }
}

private struct RoomSection: View {
    @EnvironmentObject private var presenter: Presenter
    let space: Space
    let protected: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text(space.name)
                    .font(.title)
                    .foregroundStyle(Palette.ink)
                Spacer()
                Text(T("{n} photos", ["n": "\(space.images.count)"]))
                    .font(.footnote)
                    .foregroundStyle(Palette.inkDim)
            }

            if let lead = space.images.first {
                tile(lead, ratio: 16.0 / 10.5, pixels: 1300)
            }
            let rest = Array(space.images.dropFirst())
            if !rest.isEmpty {
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                    ForEach(rest) { image in
                        tile(image, ratio: 1, pixels: 700)
                    }
                }
            }
        }
    }

    private func tile(_ image: GalleryImage, ratio: CGFloat, pixels: CGFloat) -> some View {
        Button {
            presenter.show(space.images, at: image)
        } label: {
            Color.clear
                .aspectRatio(ratio, contentMode: .fit)
                .overlay { RemoteImage(path: image.imageUrl, maxPixel: pixels) }
                .overlay(alignment: .topLeading) {
                    if image.hasBefore {
                        Label(T("Before & After"), systemImage: "circle.lefthalf.filled")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 9)
                            .padding(.vertical, 5)
                            .background(.black.opacity(0.5), in: Capsule())
                            .padding(10)
                    }
                }
                .clipShape(RoundedRectangle(cornerRadius: Radius.tile, style: .continuous))
                .contentShape(RoundedRectangle(cornerRadius: Radius.tile, style: .continuous))
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel(image.caption ?? space.name)
    }
}
