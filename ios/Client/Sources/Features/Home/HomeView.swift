import SwiftUI

/// The project's own page: the cover, where the project stands, what is
/// waiting for the client, and a way into everything else. Pictures first.
struct HomeView: View {
    @EnvironmentObject private var session: Session
    @EnvironmentObject private var presenter: Presenter
    @State private var menuOpen = false

    var body: some View {
        if let payload = session.payload {
            ScrollView {
                VStack(spacing: 0) {
                    Hero(project: payload.project, menu: { menuOpen = true })

                    VStack(alignment: .leading, spacing: 26) {
                        JourneyCard(project: payload.project)
                            .padding(.top, -34)

                        if !payload.pendingApprovals.isEmpty {
                            WaitingCard(count: payload.pendingApprovals.count)
                        }
                        if payload.spaces.contains(where: { !$0.images.isEmpty }) {
                            SpacesRail(spaces: payload.spaces.filter { !$0.images.isEmpty })
                        }
                        SectionsGrid(payload: payload)
                        AboutCard(project: payload.project, spaces: payload.spaces.count)
                        if let latest = payload.comments.last(where: \.isStudio) {
                            LatestMessage(comment: latest)
                        }
                        Footer(secured: payload.project.isSecured)
                    }
                    .padding(.horizontal, 20)
                    .padding(.bottom, 30)
                }
            }
            .ignoresSafeArea(edges: .top)
            .background(Palette.paper.ignoresSafeArea())
            .refreshable { await session.refresh() }
            .toolbar(.hidden, for: .navigationBar)
            .onPreferenceChange(CoverBottom.self) { bottom in
                let showing = bottom > 80
                if showing != presenter.coverOnScreen { presenter.coverOnScreen = showing }
            }
            .sheet(isPresented: $menuOpen) {
                MenuSheet()
                    .preferredColorScheme(.light)
                    .presentationDetents([.medium])
                    .presentationDragIndicator(.visible)
            }
        }
    }
}

// MARK: - Cover

/// How far down the screen the cover still reaches.
private struct CoverBottom: PreferenceKey {
    static var defaultValue: CGFloat = 520
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
}

private struct Hero: View {
    let project: ProjectInfo
    let menu: () -> Void

    private var firstName: String {
        project.clientName.split(separator: " ").first.map(String.init) ?? project.clientName
    }

    var body: some View {
        GeometryReader { box in
            // Pulled down, the cover stretches instead of leaving a gap.
            let pull = max(0, box.frame(in: .global).minY)
            ZStack(alignment: .bottomLeading) {
                RemoteImage(path: project.coverImageUrl, maxPixel: 1800)
                    .frame(width: box.size.width, height: 520 + pull)
                    .clipped()
                    .overlay(
                        LinearGradient(
                            stops: [
                                .init(color: .black.opacity(0.42), location: 0),
                                .init(color: .black.opacity(0.05), location: 0.3),
                                .init(color: Palette.night.opacity(0.45), location: 0.52),
                                .init(color: Palette.night.opacity(0.82), location: 0.72),
                                .init(color: Palette.night.opacity(0.96), location: 1),
                            ],
                            startPoint: .top, endPoint: .bottom
                        )
                    )

                VStack(alignment: .leading, spacing: 10) {
                    Text(T("Welcome, {name}", ["name": firstName]))
                        .kickerStyle(Palette.onDark)
                    Text(project.name)
                        .font(.system(size: 40, weight: .medium, design: .serif))
                        .foregroundStyle(.white)
                        .minimumScaleFactor(0.6)
                        .lineLimit(3)
                        .fixedSize(horizontal: false, vertical: true)
                    if let type = project.projectType, !type.isEmpty {
                        Text(type)
                            .font(.subheadline)
                            .foregroundStyle(.white.opacity(0.82))
                    }
                    HStack(spacing: 8) {
                        if let status = Pipeline.label(project.status) {
                            HeroChip(icon: "circle.fill", text: T(status), dot: true)
                        }
                        if let location = project.location, !location.isEmpty {
                            HeroChip(icon: "mappin", text: location.components(separatedBy: ",").first ?? location)
                        }
                        if let area = project.area, !area.isEmpty {
                            HeroChip(icon: "square.dashed", text: area)
                        }
                    }
                    .padding(.top, 6)
                }
                .padding(.horizontal, 22)
                .padding(.bottom, 62)
            }
            .offset(y: -pull)
            .preference(key: CoverBottom.self, value: box.frame(in: .global).maxY)
        }
        .frame(height: 520)
        .overlay(alignment: .top) {
            HStack {
                Text("NEON")
                    .font(.system(size: 15, weight: .semibold))
                    .tracking(5)
                    .foregroundStyle(.white)
                    .environment(\.layoutDirection, .leftToRight)
                if project.isSecured {
                    Label(T("Protected"), systemImage: "lock.fill")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(Palette.onDark)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 5)
                        .background(.black.opacity(0.35), in: Capsule())
                        .overlay(Capsule().strokeBorder(Palette.onDark.opacity(0.35), lineWidth: 1))
                }
                Spacer()
                Button(action: menu) {
                    Image(systemName: "ellipsis")
                        .font(.body.weight(.semibold))
                        .foregroundStyle(.white)
                        .frame(width: 40, height: 40)
                        .background(.ultraThinMaterial.opacity(0.9), in: Circle())
                        .environment(\.colorScheme, .dark)
                }
                .accessibilityLabel(T("Menu"))
            }
            .padding(.horizontal, 20)
            .padding(.top, 58)
        }
    }
}

private struct HeroChip: View {
    let icon: String
    let text: String
    var dot = false

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: icon)
                .font(.system(size: dot ? 6 : 10, weight: .semibold))
                .foregroundStyle(dot ? Palette.onDark : .white.opacity(0.8))
            Text(text)
                .font(.caption.weight(.medium))
                .foregroundStyle(.white)
                .lineLimit(1)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 6)
        .background(.white.opacity(0.14), in: Capsule())
        .overlay(Capsule().strokeBorder(.white.opacity(0.18), lineWidth: 1))
    }
}

// MARK: - Where the project stands

private struct JourneyCard: View {
    let project: ProjectInfo

    private var current: Int { Journey.index(of: project.stage) }
    private var percent: Int { min(100, max(0, project.completionPercent ?? 0)) }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(spacing: 16) {
                ProgressRing(percent: percent)
                    .frame(width: 74, height: 74)
                VStack(alignment: .leading, spacing: 4) {
                    Text(T("Project Journey")).kickerStyle()
                    Text(T(Journey.label(project.stage)))
                        .font(.title)
                        .foregroundStyle(Palette.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(T("Stage {a} of {b}", ["a": "\(current + 1)", "b": "\(Journey.all.count)"]))
                        .font(.footnote)
                        .foregroundStyle(Palette.inkDim)
                }
                Spacer(minLength: 0)
            }

            HStack(spacing: 5) {
                ForEach(Journey.all.indices, id: \.self) { index in
                    Capsule()
                        .fill(index < current ? Palette.bronze : index == current ? Palette.ink : Palette.ink.opacity(0.10))
                        .frame(height: 5)
                }
            }
            .accessibilityHidden(true)

            ScrollViewReader { proxy in
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 18) {
                        ForEach(Array(Journey.all.enumerated()), id: \.offset) { index, stage in
                            HStack(spacing: 6) {
                                if index < current {
                                    Image(systemName: "checkmark")
                                        .font(.system(size: 9, weight: .bold))
                                        .foregroundStyle(Palette.bronze)
                                } else {
                                    Text(String(format: "%02d", index + 1))
                                        .font(.caption2.monospacedDigit())
                                        .foregroundStyle(index == current ? Palette.bronze : Palette.inkDim.opacity(0.6))
                                }
                                Text(T(stage.label))
                                    .font(.footnote.weight(index == current ? .semibold : .regular))
                                    .foregroundStyle(index == current ? Palette.ink : Palette.inkDim.opacity(index < current ? 1 : 0.65))
                            }
                            .id(index)
                        }
                    }
                    .padding(.horizontal, 18)
                }
                .padding(.horizontal, -18)
                .onAppear { proxy.scrollTo(current, anchor: .center) }
            }

            Palette.line.frame(height: 1)

            HStack(spacing: 12) {
                Image(systemName: "calendar")
                    .font(.body)
                    .foregroundStyle(Palette.bronze)
                    .frame(width: 38, height: 38)
                    .background(Palette.tint, in: Circle())
                VStack(alignment: .leading, spacing: 2) {
                    Text(T("Delivery")).font(.caption).foregroundStyle(Palette.inkDim)
                    Text(Format.day(project.deliveryDate) ?? T("To be confirmed"))
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Palette.ink)
                }
                Spacer()
            }
        }
        .card()
    }
}

struct ProgressRing: View {
    let percent: Int
    @State private var shown: Double = 0

    var body: some View {
        ZStack {
            Circle().stroke(Palette.ink.opacity(0.08), lineWidth: 6)
            Circle()
                .trim(from: 0, to: shown)
                .stroke(
                    AngularGradient(colors: [Palette.bronzeMid, Palette.bronzeDeep], center: .center),
                    style: StrokeStyle(lineWidth: 6, lineCap: .round)
                )
                .rotationEffect(.degrees(-90))
            VStack(spacing: -2) {
                Text("\(percent)")
                    .font(.system(size: 22, weight: .medium, design: .serif))
                    .foregroundStyle(Palette.ink)
                Text("%").font(.caption2).foregroundStyle(Palette.inkDim)
            }
        }
        .onAppear {
            withAnimation(.easeOut(duration: 1.0).delay(0.25)) { shown = Double(percent) / 100 }
        }
        .accessibilityElement()
        .accessibilityLabel(T("{n}% Complete", ["n": "\(percent)"]))
    }
}

// MARK: - Waiting for the client

private struct WaitingCard: View {
    @EnvironmentObject private var presenter: Presenter
    let count: Int

    var body: some View {
        Button {
            Haptic.tap()
            presenter.tab = .approvals
        } label: {
            HStack(spacing: 14) {
                Image(systemName: "checkmark.seal.fill")
                    .font(.title2)
                    .foregroundStyle(Palette.onDark)
                    .frame(width: 50, height: 50)
                    .background(.white.opacity(0.08), in: Circle())
                VStack(alignment: .leading, spacing: 3) {
                    Text(T("Waiting for you")).kickerStyle(Palette.onDark)
                    Text(count == 1
                         ? T("One design is ready for your approval")
                         : T("{n} designs are ready for your approval", ["n": "\(count)"]))
                        .font(.cardTitle)
                        .foregroundStyle(.white)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 4)
                Image(systemName: "chevron.forward")
                    .font(.footnote.weight(.bold))
                    .foregroundStyle(Palette.onDark)
            }
            .padding(18)
            .background(
                LinearGradient(colors: [Palette.ink, Palette.night], startPoint: .topLeading, endPoint: .bottomTrailing),
                in: RoundedRectangle(cornerRadius: Radius.card, style: .continuous)
            )
            .shadow(color: Palette.night.opacity(0.25), radius: 16, y: 8)
        }
        .buttonStyle(PressStyle())
    }
}

// MARK: - Rooms

private struct SpacesRail: View {
    @EnvironmentObject private var presenter: Presenter
    let spaces: [Space]

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .firstTextBaseline) {
                Text(T("Spaces")).font(.title).foregroundStyle(Palette.ink)
                Spacer()
                Button {
                    presenter.tab = .gallery
                } label: {
                    HStack(spacing: 4) {
                        Text(T("See all"))
                        Image(systemName: "chevron.forward").font(.caption2.weight(.bold))
                    }
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(Palette.bronze)
                }
            }
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 12) {
                    ForEach(spaces) { space in
                        Button {
                            if let first = space.images.first { presenter.show(space.images, at: first) }
                        } label: {
                            ZStack(alignment: .bottomLeading) {
                                RemoteImage(path: space.images.first?.imageUrl, maxPixel: 700)
                                    .frame(width: 158, height: 204)
                                    .clipped()
                                LinearGradient(colors: [.clear, .black.opacity(0.72)], startPoint: .center, endPoint: .bottom)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(space.name)
                                        .font(.cardTitle)
                                        .foregroundStyle(.white)
                                        .lineLimit(2)
                                        .multilineTextAlignment(.leading)
                                    Text(T("{n} photos", ["n": "\(space.images.count)"]))
                                        .font(.caption)
                                        .foregroundStyle(.white.opacity(0.75))
                                }
                                .padding(12)
                            }
                            .frame(width: 158, height: 204)
                            .clipShape(RoundedRectangle(cornerRadius: Radius.tile, style: .continuous))
                        }
                        .buttonStyle(PressStyle())
                    }
                }
                .padding(.horizontal, 20)
            }
            .padding(.horizontal, -20)
        }
    }
}

// MARK: - Everything else

private struct SectionsGrid: View {
    let payload: ProjectPayload

    private struct Tile: Identifiable {
        let route: SectionRoute
        let icon: String
        let title: String
        let detail: String?
        var id: SectionRoute { route }
    }

    private var tiles: [Tile] {
        func count(_ n: Int, _ key: String) -> String? { n > 0 ? T(key, ["n": "\(n)"]) : nil }
        let price: String? = {
            if let total = payload.pricing?.total?.value { return Format.money(total) }
            return nil
        }()
        return [
            Tile(route: .drawings, icon: "ruler", title: T("Drawings"), detail: count(payload.drawings.count, "{n} files")),
            Tile(route: .documents, icon: "doc.text", title: T("Documents"), detail: count(payload.documents.count, "{n} files")),
            Tile(route: .materials, icon: "square.stack.3d.up", title: T("Materials"), detail: count(payload.materials.count, "{n} items")),
            Tile(route: .furniture, icon: "sofa", title: T("Furniture"), detail: count(payload.furniture.count, "{n} items")),
            Tile(route: .boq, icon: "list.bullet.rectangle", title: T("BOQ"), detail: count(payload.boq.count, "{n} items")),
            Tile(route: .pricing, icon: "banknote", title: T("Pricing"), detail: price),
        ]
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(T("Project Sections")).font(.title).foregroundStyle(Palette.ink)
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                ForEach(tiles) { tile in
                    NavigationLink(value: tile.route) {
                        VStack(alignment: .leading, spacing: 14) {
                            HStack {
                                Image(systemName: tile.icon)
                                    .font(.system(size: 18, weight: .regular))
                                    .foregroundStyle(Palette.bronze)
                                    .frame(width: 42, height: 42)
                                    .background(Palette.tint, in: Circle())
                                Spacer()
                                Image(systemName: "arrow.up.forward")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(Palette.inkDim.opacity(0.6))
                                    .flipsForRightToLeftLayoutDirection(true)
                            }
                            VStack(alignment: .leading, spacing: 3) {
                                Text(tile.title)
                                    .font(.cardTitle)
                                    .foregroundStyle(Palette.ink)
                                Text(tile.detail ?? T("Soon"))
                                    .font(.footnote)
                                    .foregroundStyle(tile.detail == nil ? Palette.inkDim.opacity(0.6) : Palette.inkDim)
                                    .lineLimit(1)
                                    .minimumScaleFactor(0.8)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .card(padding: 16, radius: 20)
                    }
                    .buttonStyle(PressStyle())
                }
            }
        }
    }
}

private struct AboutCard: View {
    let project: ProjectInfo
    let spaces: Int

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(T("About the project")).kickerStyle()
            if let description = project.description, !description.isEmpty {
                Text(description)
                    .font(.system(.body, design: .serif))
                    .foregroundStyle(Palette.ink)
                    .lineSpacing(4)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.bottom, 4)
            }
            FactRow(label: T("Client"), value: project.clientName)
            FactRow(label: T("Location"), value: project.location)
            FactRow(label: T("Area"), value: project.area)
            FactRow(label: T("Design Scope"), value: project.projectType)
        }
        .card()
    }
}

private struct LatestMessage: View {
    @EnvironmentObject private var presenter: Presenter
    let comment: Comment

    var body: some View {
        Button {
            presenter.tab = .messages
        } label: {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text(T("Latest from NEON")).kickerStyle()
                    Spacer()
                    if let when = Format.moment(comment.createdAt) {
                        Text(when).font(.caption).foregroundStyle(Palette.inkDim)
                    }
                }
                Text(comment.message)
                    .font(.body)
                    .foregroundStyle(Palette.ink)
                    .lineLimit(3)
                    .multilineTextAlignment(.leading)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .card()
        }
        .buttonStyle(PressStyle())
    }
}

private struct Footer: View {
    let secured: Bool

    var body: some View {
        VStack(spacing: 10) {
            LogoMark(width: 74).opacity(0.85)
            Text(T("Designed by NEON"))
                .kickerStyle(Palette.inkDim)
            if secured {
                Label(T("Screenshots and screen recording are off for this proposal."), systemImage: "lock.fill")
                    .font(.caption2)
                    .foregroundStyle(Palette.inkDim.opacity(0.8))
                    .multilineTextAlignment(.center)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 14)
    }
}

// MARK: - Language and leaving

struct MenuSheet: View {
    @EnvironmentObject private var session: Session
    @EnvironmentObject private var lang: Lang
    @Environment(\.dismiss) private var dismiss
    @State private var confirmLeave = false

    private var version: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 22) {
            HStack(spacing: 14) {
                LogoMark(width: 54)
                VStack(alignment: .leading, spacing: 2) {
                    Text(session.project?.name ?? "NEON")
                        .font(.heading)
                        .foregroundStyle(Palette.ink)
                    Text(session.project?.clientName ?? "")
                        .font(.footnote)
                        .foregroundStyle(Palette.inkDim)
                }
            }
            .padding(.top, 26)

            VStack(alignment: .leading, spacing: 10) {
                Text(T("Language")).kickerStyle(Palette.inkDim)
                HStack(spacing: 10) {
                    languageButton("English", code: "en")
                    languageButton("العربية", code: "ar")
                }
            }

            if let privacy = URL(string: "/privacy", relativeTo: API.baseURL) {
                Link(destination: privacy) {
                    HStack {
                        Label(T("Privacy"), systemImage: "hand.raised")
                        Spacer()
                        Image(systemName: "arrow.up.forward").font(.caption)
                    }
                    .font(.body)
                    .foregroundStyle(Palette.ink)
                    .padding(.vertical, 4)
                }
            }

            Button(role: .destructive) {
                confirmLeave = true
            } label: {
                Label(T("Leave this project"), systemImage: "rectangle.portrait.and.arrow.right")
                    .font(.body.weight(.medium))
                    .foregroundStyle(Palette.terracotta)
            }

            Spacer(minLength: 0)
            Text(T("Version {v}", ["v": version]))
                .font(.caption)
                .foregroundStyle(Palette.inkDim.opacity(0.7))
                .frame(maxWidth: .infinity)
        }
        .padding(.horizontal, 24)
        .padding(.bottom, 12)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(Palette.paper.ignoresSafeArea())
        .environment(\.layoutDirection, lang.direction)
        .confirmationDialog(T("You will need your code to open the project again."), isPresented: $confirmLeave, titleVisibility: .visible) {
            Button(T("Leave"), role: .destructive) {
                dismiss()
                session.signOut()
            }
            Button(T("Cancel"), role: .cancel) {}
        }
    }

    private func languageButton(_ name: String, code: String) -> some View {
        let on = lang.code == code
        return Button {
            Haptic.tap()
            lang.set(code)
        } label: {
            Text(name)
                .font(.body.weight(.medium))
                .foregroundStyle(on ? Palette.paper : Palette.ink)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(on ? Palette.ink : Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(on ? .clear : Palette.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }
}
