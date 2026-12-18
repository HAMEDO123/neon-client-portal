import SwiftUI

/// The project's own page: the cover, where the project stands, what is
/// waiting for the client, what the studio has made for them, and the studio
/// itself. Pictures first.
struct HomeView: View {
    @EnvironmentObject private var session: Session
    @EnvironmentObject private var presenter: Presenter
    @EnvironmentObject private var notices: Notices
    @State private var menuOpen = false
    @State private var coverBottom: CGFloat = 520
    @State private var studioUnderBar = false

    var body: some View {
        if let payload = session.payload {
            let crafted = Crafted.figures(in: payload)
            ScrollView {
                VStack(spacing: 0) {
                    Hero(project: payload.project, unread: notices.unread, bell: { presenter.inboxOpen = true }, menu: { menuOpen = true })

                    VStack(alignment: .leading, spacing: 28) {
                        JourneyCard(project: payload.project)
                            .padding(.top, -34)

                        if !payload.pendingApprovals.isEmpty {
                            WaitingCard(count: payload.pendingApprovals.count)
                                .revealed()
                        }
                        NotifyCard()
                        if let latest = payload.comments.last(where: \.isStudio) {
                            LatestMessage(comment: latest)
                                .revealed()
                        }
                        if payload.loyalty.points > 0 {
                            LoyaltyCard(loyalty: payload.loyalty)
                                .revealed()
                        }
                        if crafted.count >= 2 {
                            CraftedCard(figures: crafted)
                                .revealed()
                        }
                        if payload.spaces.contains(where: { !$0.images.isEmpty }) {
                            SpacesRail(spaces: payload.spaces.filter { !$0.images.isEmpty })
                                .revealed()
                        }
                        SectionsGrid(payload: payload)
                            .revealed()
                        StudioShowcase()
                            .padding(.horizontal, -20)
                            .revealed()
                        AboutCard(project: payload.project, spaces: payload.spaces.count)
                            .revealed()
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
            // The clock and battery are drawn light while something dark is
            // under them: the cover, or the studio's band as it passes.
            .onPreferenceChange(CoverBottom.self) { bottom in
                coverBottom = bottom
                tellStatusBar()
            }
            .onPreferenceChange(StudioBand.self) { band in
                studioUnderBar = band.minY < 30 && band.maxY > 30
                tellStatusBar()
            }
            .sheet(isPresented: $menuOpen) {
                MenuSheet()
                    .preferredColorScheme(.light)
                    .presentationDetents([.medium])
                    .presentationDragIndicator(.visible)
            }
            .sheet(isPresented: $presenter.inboxOpen) {
                NoticesView()
                    .preferredColorScheme(.light)
                    .presentationDetents([.large])
                    .presentationDragIndicator(.visible)
            }
        }
    }

    private func tellStatusBar() {
        let dark = coverBottom > 80 || studioUnderBar
        if dark != presenter.coverOnScreen { presenter.coverOnScreen = dark }
    }
}

// MARK: - Arriving

private struct RevealTop: PreferenceKey {
    static var defaultValue: CGFloat = .infinity
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = min(value, nextValue()) }
}

/// A section rises into place the first time it is scrolled to, once. With
/// Reduce Motion on, it is simply there.
private struct Reveal: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var shown = false

    func body(content: Content) -> some View {
        let here = shown || still
        content
            .environment(\.isRevealed, here)
            .opacity(here ? 1 : 0)
            .offset(y: here ? 0 : 28)
            .background(
                GeometryReader { box in
                    Color.clear.preference(key: RevealTop.self, value: box.frame(in: .global).minY)
                }
            )
            .onPreferenceChange(RevealTop.self) { top in
                guard !shown, top < UIScreen.main.bounds.height * 0.92 else { return }
                withAnimation(.spring(response: 0.75, dampingFraction: 0.88)) { shown = true }
            }
    }
}

private extension View {
    func revealed() -> some View { modifier(Reveal()) }
}

// MARK: - Cover

/// How far down the screen the cover still reaches.
private struct CoverBottom: PreferenceKey {
    static var defaultValue: CGFloat = 520
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
}

private struct Hero: View {
    let project: ProjectInfo
    /// Notifications not read yet, on the bell.
    let unread: Int
    let bell: () -> Void
    let menu: () -> Void

    @Environment(\.accessibilityReduceMotion) private var still
    @State private var arrived = false
    @State private var drifting = false

    private var firstName: String {
        project.clientName.split(separator: " ").first.map(String.init) ?? project.clientName
    }

    /// The hour's own greeting, in the studio's time zone as everything else is.
    private var greeting: String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Amman") ?? .current
        let hour = calendar.component(.hour, from: Date())
        let key = hour < 5 ? "Good evening, {name}" : hour < 12 ? "Good morning, {name}" : hour < 17 ? "Good afternoon, {name}" : "Good evening, {name}"
        return T(key, ["name": firstName])
    }

    var body: some View {
        GeometryReader { box in
            let top = box.frame(in: .global).minY
            // Pulled down, the cover stretches instead of leaving a gap.
            let pull = max(0, top)
            // Scrolled away, the picture lags behind and the words let go.
            let gone = min(1, max(0, -top / 320))
            ZStack(alignment: .bottomLeading) {
                RemoteImage(path: project.coverImageUrl, maxPixel: 1800)
                    .frame(width: box.size.width, height: 520 + pull)
                    // A slow drift, so the cover is a view and not a poster.
                    .scaleEffect(drifting ? 1.09 : 1.0)
                    .offset(y: gone * 46)
                    .frame(width: box.size.width, height: 520 + pull)
                    .clipped()
                    .overlay(
                        LinearGradient(
                            stops: [
                                .init(color: .black.opacity(0.46), location: 0),
                                .init(color: .black.opacity(0.05), location: 0.3),
                                .init(color: Palette.night.opacity(0.45), location: 0.5),
                                .init(color: Palette.night.opacity(0.84), location: 0.72),
                                .init(color: Palette.night.opacity(0.97), location: 1),
                            ],
                            startPoint: .top, endPoint: .bottom
                        )
                    )

                VStack(alignment: .leading, spacing: 10) {
                    HStack(spacing: 10) {
                        Palette.onDark
                            .frame(width: arrived ? 34 : 0, height: 1.5)
                            .animation(still ? nil : .easeOut(duration: 0.9).delay(0.2), value: arrived)
                        Text(greeting)
                            .kickerStyle(Palette.onDark)
                    }
                    .arriving(arrived, step: 0, still: still)
                    Text(project.name)
                        .font(.system(size: 42, weight: .medium, design: .serif))
                        .foregroundStyle(.white)
                        .minimumScaleFactor(0.6)
                        .lineLimit(3)
                        .fixedSize(horizontal: false, vertical: true)
                        .shadow(color: .black.opacity(0.35), radius: 14, y: 4)
                        .arriving(arrived, step: 1, still: still)
                    if let type = project.projectType, !type.isEmpty {
                        Text(type)
                            .font(.subheadline)
                            .foregroundStyle(.white.opacity(0.82))
                            .arriving(arrived, step: 2, still: still)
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
                    .arriving(arrived, step: 3, still: still)
                }
                .padding(.horizontal, 22)
                .padding(.bottom, 62)
                .opacity(1 - gone * 1.15)
            }
            .offset(y: -pull)
            .preference(key: CoverBottom.self, value: box.frame(in: .global).maxY)
        }
        .frame(height: 520)
        .onAppear {
            arrived = true
            guard !still else { return }
            withAnimation(.easeInOut(duration: 17).repeatForever(autoreverses: true)) { drifting = true }
        }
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
                Button(action: bell) {
                    Image(systemName: unread > 0 ? "bell.fill" : "bell")
                        .font(.body.weight(.semibold))
                        .foregroundStyle(.white)
                        .frame(width: 40, height: 40)
                        .background(.ultraThinMaterial.opacity(0.9), in: Circle())
                        .environment(\.colorScheme, .dark)
                        .overlay(alignment: .topTrailing) {
                            if unread > 0 {
                                Text(verbatim: unread > 9 ? "9+" : "\(unread)")
                                    .font(.system(size: 11, weight: .bold))
                                    .foregroundStyle(.white)
                                    .padding(.horizontal, 5)
                                    .frame(minWidth: 18, minHeight: 18)
                                    .background(Palette.terracotta, in: Capsule())
                                    .offset(x: 4, y: -4)
                            }
                        }
                }
                .accessibilityLabel(unread > 0 ? T("Notifications, {n} new", ["n": "\(unread)"]) : T("Notifications"))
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
                    ForEach(Array(spaces.enumerated()), id: \.element.id) { index, space in
                        Button {
                            if let first = space.images.first { presenter.show(space.images, at: first) }
                        } label: {
                            ZStack(alignment: .bottomLeading) {
                                RemoteImage(path: space.images.first?.imageUrl, maxPixel: 800)
                                    .frame(width: 176, height: 232)
                                    .clipped()
                                LinearGradient(colors: [.clear, .black.opacity(0.78)], startPoint: .center, endPoint: .bottom)
                                Text(String(format: "%02d", index + 1))
                                    .font(.caption2.monospacedDigit().weight(.semibold))
                                    .foregroundStyle(.white.opacity(0.92))
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 4)
                                    .background(.black.opacity(0.32), in: Capsule())
                                    .padding(10)
                                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                                    .accessibilityHidden(true)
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
                            .frame(width: 176, height: 232)
                            .clipShape(RoundedRectangle(cornerRadius: Radius.tile + 2, style: .continuous))
                            .shadow(color: Palette.bronzeDeep.opacity(0.16), radius: 12, y: 7)
                        }
                        .buttonStyle(PressStyle())
                    }
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 14)
            }
            .padding(.horizontal, -20)
            .padding(.bottom, -14)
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
        let all = [
            Tile(route: .drawings, icon: "ruler", title: T("Drawings"), detail: count(payload.drawings.count, "{n} files")),
            Tile(route: .documents, icon: "doc.text", title: T("Documents"), detail: count(payload.documents.count, "{n} files")),
            Tile(route: .materials, icon: "square.stack.3d.up", title: T("Materials"), detail: count(payload.materials.count, "{n} items")),
            Tile(route: .furniture, icon: "sofa", title: T("Furniture"), detail: count(payload.furniture.count, "{n} items")),
            Tile(route: .boq, icon: "list.bullet.rectangle", title: T("BOQ"), detail: count(payload.boq.count, "{n} items")),
            Tile(route: .pricing, icon: "banknote", title: T("Pricing"), detail: price),
        ]
        // What has something in it comes first; what is still to come, after.
        return all.filter { $0.detail != nil } + all.filter { $0.detail == nil }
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
                        .opacity(tile.detail == nil ? 0.66 : 1)
                    }
                    .buttonStyle(PressStyle())
                }
            }
        }
    }
}

// MARK: - NEON points

/// The client's points: how many, how far to the next fifty metres, and what
/// has been earned. Tapped, it says the rule in full.
private struct LoyaltyCard: View {
    let loyalty: Loyalty
    @Environment(\.isRevealed) private var revealed
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var rulesOpen = false
    @State private var filled: CGFloat = 0

    private var share: CGFloat { CGFloat(loyalty.towardsNext) / CGFloat(max(loyalty.goal, 1)) }

    var body: some View {
        Button {
            Haptic.tap()
            rulesOpen = true
        } label: {
            VStack(alignment: .leading, spacing: 16) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(T("NEON Points")).kickerStyle(Palette.onDark)
                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                            RollingNumber(target: loyalty.points)
                                .font(.system(size: 46, weight: .medium, design: .serif))
                                .foregroundStyle(
                                    LinearGradient(colors: [Color(hex: 0xF0DDBF), Palette.onDark, Palette.bronzeMid], startPoint: .top, endPoint: .bottom)
                                )
                            Text(T("points"))
                                .font(.subheadline)
                                .foregroundStyle(.white.opacity(0.66))
                        }
                    }
                    Spacer(minLength: 8)
                    Image(systemName: "gift.fill")
                        .font(.title3)
                        .foregroundStyle(Palette.onDark)
                        .frame(width: 48, height: 48)
                        .background(.white.opacity(0.08), in: Circle())
                        .overlay(Circle().strokeBorder(Palette.onDark.opacity(0.3), lineWidth: 1))
                }

                VStack(alignment: .leading, spacing: 8) {
                    GeometryReader { box in
                        ZStack(alignment: .leading) {
                            Capsule().fill(.white.opacity(0.12))
                            Capsule()
                                .fill(LinearGradient(colors: [Palette.bronzeMid, Color(hex: 0xF0DDBF)], startPoint: .leading, endPoint: .trailing))
                                .frame(width: max(8, box.size.width * filled))
                        }
                    }
                    .frame(height: 8)
                    HStack {
                        Text(verbatim: "\(loyalty.towardsNext) / \(loyalty.goal)")
                            .font(.caption.monospacedDigit())
                            .foregroundStyle(.white.opacity(0.6))
                            .environment(\.layoutDirection, .leftToRight)
                        Spacer()
                        Text(T("{n} m² free", ["n": "\(loyalty.rewardMetres)"]))
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Palette.onDark)
                    }
                }

                Text(T("{n} more points and {m} m² are on NEON.", ["n": "\(loyalty.toNext)", "m": "\(loyalty.rewardMetres)"]))
                    .font(.subheadline)
                    .foregroundStyle(.white.opacity(0.82))
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)

                if loyalty.freeMetres > 0 {
                    Label(T("You have earned {n} m² free", ["n": "\(loyalty.freeMetres)"]), systemImage: "checkmark.seal.fill")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(Palette.night)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(
                            LinearGradient(colors: [Color(hex: 0xF0DDBF), Palette.onDark], startPoint: .top, endPoint: .bottom),
                            in: Capsule()
                        )
                }
            }
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
                LinearGradient(colors: [Color(hex: 0x3A2E24), Palette.night], startPoint: .topLeading, endPoint: .bottomTrailing),
                in: RoundedRectangle(cornerRadius: Radius.card, style: .continuous)
            )
            .overlay(RoundedRectangle(cornerRadius: Radius.card, style: .continuous).strokeBorder(Palette.onDark.opacity(0.25), lineWidth: 1))
            .shadow(color: Palette.night.opacity(0.25), radius: 16, y: 8)
        }
        .buttonStyle(PressStyle())
        .onAppear { if revealed { fill() } }
        .onChange(of: revealed) { if $0 { fill() } }
        .onChange(of: loyalty) { _ in if revealed { fill() } }
        .sheet(isPresented: $rulesOpen) {
            LoyaltyRules(loyalty: loyalty)
                .preferredColorScheme(.light)
                .presentationDetents([.medium])
                .presentationDragIndicator(.visible)
        }
    }

    private func fill() {
        if still { filled = share; return }
        withAnimation(.easeOut(duration: 1.4).delay(0.3)) { filled = share }
    }
}

/// The rule, in three lines.
private struct LoyaltyRules: View {
    @EnvironmentObject private var lang: Lang
    let loyalty: Loyalty

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            VStack(alignment: .leading, spacing: 6) {
                Text(T("NEON Points")).kickerStyle()
                Text(T("Every metre counts"))
                    .font(.display)
                    .foregroundStyle(Palette.ink)
            }
            .padding(.top, 28)

            rule("square.dashed", T("Every square metre NEON designs for you is one point."))
            rule("gift", T("Every {g} points earn you {m} m² free.", ["g": "\(loyalty.goal)", "m": "\(loyalty.rewardMetres)"]))
            rule("square.stack.3d.up", T("Your points add up across all your projects with NEON."))

            Spacer(minLength: 0)
            Text(T("To use what you have earned, tell the NEON team."))
                .font(.footnote)
                .foregroundStyle(Palette.inkDim)
        }
        .padding(.horizontal, 24)
        .padding(.bottom, 16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(Palette.paper.ignoresSafeArea())
        .environment(\.layoutDirection, lang.direction)
    }

    private func rule(_ icon: String, _ text: String) -> some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: icon)
                .font(.body)
                .foregroundStyle(Palette.bronze)
                .frame(width: 40, height: 40)
                .background(Palette.tint, in: Circle())
            Text(text)
                .font(.body)
                .foregroundStyle(Palette.ink)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 8)
        }
    }
}

// MARK: - What the studio has made for this project

/// The work in numbers: only what is really on the project, counted from it.
private enum Crafted {
    struct Figure: Identifiable {
        let count: Int
        let label: String
        var id: String { label }
    }

    static func figures(in payload: ProjectPayload) -> [Figure] {
        let all = [
            Figure(count: payload.allImages.count, label: "Design photos"),
            Figure(count: payload.drawings.count, label: "Drawings"),
            Figure(count: payload.materials.count, label: "Materials"),
            Figure(count: payload.furniture.count, label: "Furniture"),
            Figure(count: payload.documents.count, label: "Documents"),
            Figure(count: payload.spaces.filter { !$0.images.isEmpty }.count, label: "Spaces"),
        ]
        return Array(all.filter { $0.count > 0 }.prefix(4))
    }
}

private struct CraftedCard: View {
    let figures: [Crafted.Figure]

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 10) {
                Text(T("Crafted for your project")).kickerStyle()
                Palette.bronze.opacity(0.28).frame(height: 1)
            }
            HStack(alignment: .top, spacing: 0) {
                ForEach(Array(figures.enumerated()), id: \.element.id) { index, figure in
                    if index > 0 {
                        Palette.line.frame(width: 1, height: 44)
                    }
                    VStack(spacing: 4) {
                        RollingNumber(target: figure.count)
                            .font(.system(size: 30, weight: .medium, design: .serif))
                            .foregroundStyle(Palette.ink)
                            .lineLimit(1)
                            .minimumScaleFactor(0.6)
                        Text(T(figure.label))
                            .font(.caption)
                            .foregroundStyle(Palette.inkDim)
                            .lineLimit(1)
                            .minimumScaleFactor(0.7)
                    }
                    .frame(maxWidth: .infinity)
                    .accessibilityElement(children: .combine)
                }
            }
        }
        .card()
    }
}

// MARK: - The studio

/// Where the studio's band is on the screen, for the status bar's colour.
private struct StudioBand: PreferenceKey {
    static var defaultValue: CGRect = .zero
    static func reduce(value: inout CGRect, nextValue: () -> CGRect) { value = nextValue() }
}

/// Who is behind the project: NEON's own work, edge to edge and dark, with
/// its real figures. Everything here is the public portfolio (the website's
/// /work) — counted, never claimed.
private struct StudioShowcase: View {
    @EnvironmentObject private var work: WorkStore
    @EnvironmentObject private var presenter: Presenter
    @State private var slide = 0

    var body: some View {
        let projects = work.work?.projects ?? []
        let slides = Array(projects.prefix(6))
        let current = slides.indices.contains(slide) ? slides[slide] : slides.first

        VStack(alignment: .leading, spacing: 0) {
            // The pictures are laid over a box of a fixed height, never the
            // other way round: a photo's own size would push the words out.
            Palette.night
                .frame(height: slides.isEmpty ? 250 : 430)
                .overlay { WorkSlides(slides: slides, slide: $slide) }
                .clipped()
                .overlay(
                    LinearGradient(
                        stops: [
                            .init(color: Palette.night.opacity(0.72), location: 0),
                            .init(color: Palette.night.opacity(0.18), location: 0.34),
                            .init(color: Palette.night.opacity(0.62), location: 0.66),
                            .init(color: Palette.night, location: 1),
                        ],
                        startPoint: .top, endPoint: .bottom
                    )
                )
                .overlay(alignment: .topLeading) {
                    HStack(spacing: 10) {
                        Text("NEON")
                            .font(.system(size: 15, weight: .semibold))
                            .tracking(5)
                            .foregroundStyle(.white)
                            .environment(\.layoutDirection, .leftToRight)
                        Palette.onDark.opacity(0.6).frame(width: 1, height: 14)
                        Text(T("The studio behind your project"))
                            .kickerStyle(Palette.onDark)
                    }
                    .padding(.horizontal, 22)
                    .padding(.top, 24)
                }
                .overlay(alignment: .bottomLeading) {
                    VStack(alignment: .leading, spacing: 12) {
                        Text(T("One studio.\nEvery detail."))
                            .font(.system(size: 38, weight: .medium, design: .serif))
                            .foregroundStyle(.white)
                            .lineSpacing(2)
                            .fixedSize(horizontal: false, vertical: true)
                        SlideCaption(slides: slides, slide: slide)
                    }
                    .padding(.horizontal, 22)
                    .padding(.bottom, 6)
                }
                .contentShape(Rectangle())
                .onTapGesture {
                    guard let current else { return }
                    Haptic.tap()
                    presenter.path.append(.workProject(current))
                }

            VStack(alignment: .leading, spacing: 24) {
                Text(T("We design homes, cafés and workplaces that feel as good as they look — from the first sketch to the last detail."))
                    .font(.subheadline)
                    .foregroundStyle(.white.opacity(0.72))
                    .lineSpacing(3)
                    .fixedSize(horizontal: false, vertical: true)

                if !projects.isEmpty {
                    StudioFigures()
                    rail(of: projects)

                    Button {
                        Haptic.tap()
                        presenter.path.append(.work)
                    } label: {
                        HStack(spacing: 10) {
                            Text(T("Explore NEON's work"))
                                .font(.subheadline.weight(.semibold))
                            Image(systemName: "arrow.forward")
                                .font(.footnote.weight(.bold))
                        }
                        .foregroundStyle(Palette.night)
                        .frame(maxWidth: .infinity, minHeight: 54)
                        .background(
                            LinearGradient(colors: [.white, Color(hex: 0xEFE2D0)], startPoint: .top, endPoint: .bottom),
                            in: RoundedRectangle(cornerRadius: 16, style: .continuous)
                        )
                    }
                    .buttonStyle(PressStyle())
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
            }
            .padding(.horizontal, 22)
            .padding(.top, 18)
            .padding(.bottom, 24)
        }
        .background(Palette.night)
        .background(
            GeometryReader { box in
                Color.clear.preference(key: StudioBand.self, value: box.frame(in: .global))
            }
        )
        .task { await work.load() }
    }

    private func rail(of projects: [WorkProject]) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 12) {
                ForEach(projects.prefix(10)) { project in
                    Button {
                        Haptic.tap()
                        presenter.path.append(.workProject(project))
                    } label: {
                        ZStack(alignment: .bottomLeading) {
                            RemoteImage(path: project.cover, maxPixel: 800)
                                .frame(width: 214, height: 150)
                                .clipped()
                            LinearGradient(colors: [.clear, .black.opacity(0.8)], startPoint: .center, endPoint: .bottom)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(project.title)
                                    .font(.cardTitle)
                                    .foregroundStyle(.white)
                                    .lineLimit(1)
                                if !project.byline.isEmpty {
                                    Text(project.byline)
                                        .font(.caption2)
                                        .foregroundStyle(.white.opacity(0.72))
                                        .lineLimit(1)
                                }
                            }
                            .padding(12)
                        }
                        .frame(width: 214, height: 150)
                        .clipShape(RoundedRectangle(cornerRadius: Radius.tile, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: Radius.tile, style: .continuous).strokeBorder(.white.opacity(0.1), lineWidth: 1))
                    }
                    .buttonStyle(PressStyle())
                }
            }
            .padding(.horizontal, 22)
        }
        .padding(.horizontal, -22)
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
    @EnvironmentObject private var notices: Notices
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

            Button {
                NoticePermission.turnOn(notices)
            } label: {
                HStack {
                    Label(T("Notifications"), systemImage: notices.isOn ? "bell" : "bell.slash")
                    Spacer()
                    Text(notices.isOn ? T("On") : T("Off — turn on"))
                        .font(.footnote.weight(.medium))
                        .foregroundStyle(notices.isOn ? Palette.sage : Palette.bronze)
                }
                .font(.body)
                .foregroundStyle(Palette.ink)
                .padding(.vertical, 4)
            }
            .buttonStyle(.plain)
            .disabled(notices.isOn)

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
