import SwiftUI

/// Where the signed-out screens can go.
enum WorkRoute: Hashable { case all }

/// NEON's work: open to anybody with the app, before and without a code. It
/// is the studio's own portfolio — the one its website shows — so nothing here
/// is a client's and nothing here is protected.
struct WorkView: View {
    @EnvironmentObject private var store: WorkStore
    @State private var kind = "All"
    /// Inside a project the screens are pushed by name (`SectionRoute`), so
    /// the project's page says how a piece of work opens. Signed out, a link.
    var onOpen: ((WorkProject) -> Void)? = nil

    var body: some View {
        let projects = store.work?.projects ?? []
        let kinds = Self.kinds(in: projects)
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                SectionHeader(
                    kicker: "NEON",
                    title: T("Selected work"),
                    blurb: T("We design homes, cafés and workplaces that feel as good as they look — from the first sketch to the last detail.")
                )

                if projects.isEmpty {
                    if store.loading {
                        ForEach(0..<2, id: \.self) { _ in
                            Shimmer()
                                .aspectRatio(4.0 / 3.6, contentMode: .fit)
                                .clipShape(RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
                        }
                    } else {
                        EmptyNote(
                            icon: "photo.on.rectangle.angled",
                            title: T("Our work is on its way"),
                            message: T(store.problem ?? "NEON's projects will appear here.")
                        )
                        Button(T("Try again")) { Task { await store.load(force: true) } }
                            .buttonStyle(QuietButtonStyle())
                    }
                } else {
                    if kinds.count > 1 {
                        FilterBar(options: ["All"] + kinds, selection: $kind)
                    }
                    ForEach(projects.filter { kind == "All" || $0.categoryLabel.map({ T($0) }) == kind }) { project in
                        if let onOpen {
                            Button { onOpen(project) } label: { WorkCard(project: project) }
                                .buttonStyle(PressStyle())
                        } else {
                            NavigationLink(value: project) {
                                WorkCard(project: project)
                            }
                            .buttonStyle(PressStyle())
                        }
                    }
                }

                ContactCard(whatsapp: store.work?.whatsapp)
                    .padding(.top, 8)
            }
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 36)
        }
        .background(Palette.paper.ignoresSafeArea())
        .refreshable { await store.load(force: true) }
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Palette.paper.opacity(0.9), for: .navigationBar)
        .task { await store.load() }
    }

    /// The kinds of project actually shown, in the order they first appear.
    private static func kinds(in projects: [WorkProject]) -> [String] {
        var seen: [String] = []
        for label in projects.compactMap(\.categoryLabel).map({ T($0) }) where !seen.contains(label) {
            seen.append(label)
        }
        return seen
    }
}

private struct WorkCard: View {
    let project: WorkProject

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Color.clear
                .aspectRatio(4.0 / 3.0, contentMode: .fit)
                .overlay { RemoteImage(path: project.cover, maxPixel: 1300) }
                .clipped()

            HStack(alignment: .bottom, spacing: 12) {
                VStack(alignment: .leading, spacing: 6) {
                    if !project.byline.isEmpty {
                        Text(project.byline).kickerStyle()
                    }
                    Text(project.title)
                        .font(.title)
                        .foregroundStyle(Palette.ink)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(T("{n} photos", ["n": "\(project.photos.count)"]))
                        .font(.footnote)
                        .foregroundStyle(Palette.inkDim)
                }
                Spacer(minLength: 0)
                Image(systemName: "arrow.forward")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Palette.ink)
                    .frame(width: 40, height: 40)
                    .background(Palette.tint, in: Circle())
            }
            .padding(18)
        }
        .background(Palette.card)
        .clipShape(RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Radius.card, style: .continuous).strokeBorder(Palette.line, lineWidth: 1))
        .shadow(color: Palette.bronzeDeep.opacity(0.08), radius: 18, x: 0, y: 8)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
    }
}

/// One project: what it is, then its photos — a wide one, two side by side,
/// and again, the way the website lays them out.
struct WorkProjectView: View {
    @EnvironmentObject private var store: WorkStore
    @EnvironmentObject private var presenter: Presenter
    let project: WorkProject

    private var rows: [[GalleryImage]] {
        let all = project.pictures
        var rows: [[GalleryImage]] = []
        var index = 0
        while index < all.count {
            // A photo that would sit alone in a row of two takes the whole row.
            if index % 3 == 0 || index == all.count - 1 {
                rows.append([all[index]])
                index += 1
            } else {
                rows.append([all[index], all[index + 1]])
                index += 2
            }
        }
        return rows
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                VStack(alignment: .leading, spacing: 10) {
                    if !project.byline.isEmpty {
                        Text(project.byline).kickerStyle()
                    }
                    Text(project.title)
                        .font(.display)
                        .foregroundStyle(Palette.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(project.note ?? T("A NEON interior, from the first idea to the last detail."))
                        .font(.body)
                        .foregroundStyle(Palette.inkDim)
                        .fixedSize(horizontal: false, vertical: true)
                    if let area = project.area, !area.isEmpty {
                        Chip(text: area)
                            .padding(.top, 2)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)

                VStack(spacing: 10) {
                    ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                        if row.count == 1 {
                            tile(row[0], ratio: 16.0 / 10.5, pixels: 1300)
                        } else {
                            HStack(spacing: 10) {
                                ForEach(row) { tile($0, ratio: 1, pixels: 700) }
                            }
                        }
                    }
                }

                ContactCard(whatsapp: store.work?.whatsapp)
                    .padding(.top, 8)
            }
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 36)
        }
        .background(Palette.paper.ignoresSafeArea())
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Palette.paper.opacity(0.9), for: .navigationBar)
    }

    private func tile(_ image: GalleryImage, ratio: CGFloat, pixels: CGFloat) -> some View {
        Button {
            presenter.show(project.pictures, at: image)
        } label: {
            Color.clear
                .aspectRatio(ratio, contentMode: .fit)
                .overlay { RemoteImage(path: image.imageUrl, maxPixel: pixels) }
                .clipShape(RoundedRectangle(cornerRadius: Radius.tile, style: .continuous))
                .contentShape(RoundedRectangle(cornerRadius: Radius.tile, style: .continuous))
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel(image.caption ?? project.title)
    }
}

/// How to reach the studio: the foot of the work screens. The button is drawn
/// only when the studio has set its number.
struct ContactCard: View {
    let whatsapp: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(T("Start a project")).kickerStyle(Palette.onDark)
            Text(T("Let's design your space."))
                .font(.display)
                .foregroundStyle(.white)
                .fixedSize(horizontal: false, vertical: true)
            Text(T("Tell us about your place and what you have in mind."))
                .font(.subheadline)
                .foregroundStyle(.white.opacity(0.7))
                .fixedSize(horizontal: false, vertical: true)

            if let link = whatsapp.flatMap(URL.init(string:)) {
                Link(destination: link) {
                    Label(T("Message us on WhatsApp"), systemImage: "message.fill")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Palette.night)
                        .padding(.horizontal, 20)
                        .frame(minHeight: 50)
                        .background(.white, in: Capsule())
                }
                .padding(.top, 8)
            }

            HStack {
                Text("NEON Interior Design")
                Spacer()
                Text(T("Amman, Jordan"))
            }
            .font(.caption)
            .foregroundStyle(.white.opacity(0.45))
            .padding(.top, 14)
            .overlay(alignment: .top) { Color.white.opacity(0.14).frame(height: 1) }
            .padding(.top, 10)
        }
        .padding(22)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Palette.night, in: RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
    }
}

/// On the code screen: a way to the studio's work for somebody who has not
/// been given a code, with a picture from it when one has loaded.
struct WorkTeaser: View {
    @EnvironmentObject private var store: WorkStore

    var body: some View {
        NavigationLink(value: WorkRoute.all) {
            // The picture is laid over a box of a fixed height, never the
            // other way round: a photo's own size would push the words out.
            Palette.night
                .frame(height: 168)
                .overlay {
                    if let cover = store.work?.projects.first?.cover {
                        RemoteImage(path: cover, maxPixel: 1100)
                            .overlay(
                                LinearGradient(
                                    colors: [.black.opacity(0.08), Palette.night.opacity(0.55), Palette.night.opacity(0.94)],
                                    startPoint: .top, endPoint: .bottom
                                )
                            )
                    }
                }
                .overlay(alignment: .bottomLeading) {
                    HStack(alignment: .bottom, spacing: 12) {
                        VStack(alignment: .leading, spacing: 5) {
                            Text(T("Our work")).kickerStyle(Palette.onDark)
                            Text(T("See what NEON designs"))
                                .font(.heading)
                                .foregroundStyle(.white)
                                .multilineTextAlignment(.leading)
                        }
                        Spacer(minLength: 0)
                        Image(systemName: "arrow.forward")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Palette.night)
                            .frame(width: 40, height: 40)
                            .background(.white, in: Circle())
                    }
                    .padding(18)
                }
            .clipShape(RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
            .contentShape(RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
        }
        .buttonStyle(PressStyle())
        .task { await store.load() }
    }
}
