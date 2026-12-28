import SwiftUI

@main
struct PortalApp: App {
    @StateObject private var portal = Portal()

    var body: some Scene {
        WindowGroup {
            ZStack {
                PortalView(portal: portal)
                if portal.isOffline {
                    OfflineView { portal.reload() }
                }
            }
        }
    }
}

private struct OfflineView: View {
    let retry: () -> Void

    var body: some View {
        VStack(spacing: 16) {
            Image("Crest").resizable().scaledToFit().frame(height: 96)
            Text("No connection").font(.title2.bold())
            Text("Check your internet and try again.").foregroundStyle(.secondary)
            Button("Try again", action: retry).buttonStyle(.borderedProminent)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.systemBackground))
    }
}
