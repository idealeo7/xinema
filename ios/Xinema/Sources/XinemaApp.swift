import SwiftUI

@main
struct XinemaApp: App {
    var body: some Scene {
        WindowGroup {
            WebAppView()
                .ignoresSafeArea()
                .preferredColorScheme(.dark)
        }
    }
}
