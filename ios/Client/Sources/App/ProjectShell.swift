import SwiftUI

/// The signed-in app: four places, the project's own page first.
struct ProjectShell: View {
    @EnvironmentObject private var session: Session
    @EnvironmentObject private var presenter: Presenter

    private var pending: Int { session.payload?.pendingApprovals.count ?? 0 }

    var body: some View {
        TabView(selection: $presenter.tab) {
            NavigationStack(path: $presenter.path) {
                HomeView()
                    .navigationDestination(for: SectionRoute.self) { route in
                        switch route {
                        case .drawings: DrawingsView()
                        case .documents: DocumentsView()
                        case .materials: MaterialsView()
                        case .furniture: FurnitureView()
                        case .boq: BoqView()
                        case .pricing: PricingView()
                        case .work: WorkView(onOpen: { presenter.path.append(.workProject($0)) })
                        case .workProject(let project): WorkProjectView(project: project)
                        }
                    }
            }
            .tabItem { Label(T("Project"), systemImage: "house") }
            .tag(Tab.project)

            NavigationStack { GalleryView() }
                .tabItem { Label(T("Gallery"), systemImage: "photo.on.rectangle.angled") }
                .tag(Tab.gallery)

            NavigationStack { ApprovalsView() }
                .tabItem { Label(T("Approvals"), systemImage: "checkmark.seal") }
                .badge(pending)
                .tag(Tab.approvals)

            NavigationStack { MessagesView() }
                .tabItem { Label(T("Messages"), systemImage: "bubble.left.and.bubble.right") }
                .tag(Tab.messages)
        }
        .tint(Palette.bronze)
    }
}
