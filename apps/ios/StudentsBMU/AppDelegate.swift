import AVFoundation
import UIKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // The radio plays on with the screen locked. Nothing else in the site makes sound by itself.
        try? AVAudioSession.sharedInstance().setCategory(.playback)
        return true
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private let portal = PortalViewController()
    private let cover = CoverView()
    private var leftAt: Date?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        #if targetEnvironment(macCatalyst)
        scene.title = "Students' BMU"
        scene.titlebar?.titleVisibility = .hidden
        scene.sizeRestrictions?.minimumSize = CGSize(width: 420, height: 560)
        #endif
        let window = UIWindow(windowScene: scene)
        window.rootViewController = portal
        window.makeKeyAndVisible()
        self.window = window
    }

    /// iOS photographs the screen for the app switcher here, so messages are covered first.
    func sceneDidEnterBackground(_ scene: UIScene) {
        leftAt = Date()
        guard let window else { return }
        cover.frame = window.bounds
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        window.addSubview(cover)
    }

    func sceneWillEnterForeground(_ scene: UIScene) {
        cover.removeFromSuperview()
        // A page left open since yesterday would show yesterday's site.
        if let leftAt, Date().timeIntervalSince(leftAt) > 6 * 60 * 60 { portal.reload() }
        leftAt = nil
    }
}

private final class CoverView: UIView {
    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .white
        let crest = UIImageView(image: UIImage(named: "Crest"))
        crest.contentMode = .scaleAspectFit
        crest.translatesAutoresizingMaskIntoConstraints = false
        addSubview(crest)
        NSLayoutConstraint.activate([
            crest.centerXAnchor.constraint(equalTo: centerXAnchor),
            crest.centerYAnchor.constraint(equalTo: centerYAnchor),
            crest.heightAnchor.constraint(equalToConstant: 120),
        ])
    }

    required init?(coder: NSCoder) { fatalError("made in code only") }
}
