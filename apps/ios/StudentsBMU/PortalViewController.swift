import UIKit
import WebKit

/// Shows the live site, so changes to the site reach the app without a new install.
final class PortalViewController: UIViewController {
    private(set) var web: WKWebView!
    private let offline = OfflineView()
    private let blue = BlueView()
    private let waiting = UIActivityIndicatorView(style: .large)
    private var downloads: [ObjectIdentifier: URL] = [:]
    private var topIsDark = true

    override var preferredStatusBarStyle: UIStatusBarStyle { topIsDark ? .lightContent : .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        let settings = WKWebViewConfiguration()
        settings.allowsInlineMediaPlayback = true
        settings.userContentController.addUserScript(
            WKUserScript(source: Site.pageScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        settings.userContentController.add(PageTop { [weak self] in self?.setTop($0) }, name: PageTop.name)
        settings.userContentController.addScriptMessageHandler(PhoneKey(), contentWorld: .page, name: PhoneKey.name)

        web = WKWebView(frame: .zero, configuration: settings)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.isOpaque = false
        web.backgroundColor = .clear
        #if DEBUG
        if #available(iOS 16.4, *) { web.isInspectable = true }
        #endif

        blue.frame = view.bounds
        blue.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(blue)
        waiting.color = .white
        waiting.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(waiting)
        waiting.centerXAnchor.constraint(equalTo: view.centerXAnchor).isActive = true
        waiting.centerYAnchor.constraint(equalTo: view.centerYAnchor).isActive = true

        offline.isHidden = true
        offline.retry = { [weak self] in self?.reload() }
        for part in [web!, offline] {
            part.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(part)
            NSLayoutConstraint.activate([
                part.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
                part.bottomAnchor.constraint(equalTo: view.bottomAnchor),
                part.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
                part.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
            ])
        }
        waiting.startAnimating()
        web.load(URLRequest(url: Site.home))
    }

    func reload() {
        offline.isHidden = true
        waiting.startAnimating()
        web.load(URLRequest(url: web.url ?? Site.home, cachePolicy: .reloadRevalidatingCacheData))
    }

    /// The page speaks as soon as it can be seen, so this also ends the wait.
    private func setTop(_ top: PageTop.Kind) {
        waiting.stopAnimating()
        switch top {
        case .signIn:
            blue.isHidden = false
            topIsDark = true
        case .colour(let colour):
            blue.isHidden = true
            view.backgroundColor = colour
            var white: CGFloat = 0
            colour.getWhite(&white, alpha: nil)
            topIsDark = white < 0.5
        }
        setNeedsStatusBarAppearanceUpdate()
    }

    private func show(_ controller: UIViewController) {
        var top: UIViewController = self
        while let next = top.presentedViewController { top = next }
        controller.popoverPresentationController?.sourceView = view
        controller.popoverPresentationController?.sourceRect =
            CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 0, height: 0)
        top.present(controller, animated: true)
    }
}

extension PortalViewController: WKNavigationDelegate {
    enum Decision { case stay, download, openOutside }

    /// Other sites, mail and phone links open in the apps made for them.
    static func decision(for url: URL, mainPage: Bool, download: Bool) -> Decision {
        if download { return .download }
        guard mainPage, !["about", "blob", "data"].contains(url.scheme ?? "") else { return .stay }
        return Site.contains(url) ? .stay : .openOutside
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        switch Self.decision(for: url, mainPage: action.targetFrame?.isMainFrame ?? true,
                             download: action.shouldPerformDownload) {
        case .stay: decisionHandler(.allow)
        case .download: decisionHandler(.download)
        case .openOutside:
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let connection: [URLError.Code] = [.notConnectedToInternet, .timedOut, .networkConnectionLost,
                                           .cannotFindHost, .cannotConnectToHost, .dnsLookupFailed]
        waiting.stopAnimating()
        if let code = (error as? URLError)?.code, connection.contains(code) { offline.isHidden = false }
    }

    /// iOS can stop the page while the app is in the background, which would leave it blank.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { reload() }
}

extension PortalViewController: WKUIDelegate {
    /// Links that ask for a new tab.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, ["http", "https", "mailto", "tel"].contains(url.scheme ?? "") {
            UIApplication.shared.open(url)
        }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        show(alert)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        show(alert)
    }
}

/// A saved file goes to the share sheet, or to the Save window on a Mac, where the person chooses where to keep it.
extension PortalViewController: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appendingPathComponent(suggestedFilename)
        downloads[ObjectIdentifier(download)] = file
        completionHandler(file)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        #if targetEnvironment(macCatalyst)
        show(UIDocumentPickerViewController(forExporting: [file]))
        #else
        show(UIActivityViewController(activityItems: [file], applicationActivities: nil))
        #endif
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads.removeValue(forKey: ObjectIdentifier(download))
    }
}

/// Hears from the page what it has at its top: "sign-in", or a colour written as "rgb(24, 36, 79)".
final class PageTop: NSObject, WKScriptMessageHandler {
    enum Kind: Equatable { case signIn, colour(UIColor) }

    static let name = "pageTop"
    private let use: (Kind) -> Void

    init(use: @escaping (Kind) -> Void) { self.use = use }

    static func kind(from text: String) -> Kind? {
        if text == "sign-in" { return .signIn }
        let parts = text.split { !"0123456789.".contains($0) }.compactMap { Double($0) }
        guard text.hasPrefix("rgb"), parts.count >= 3, parts.count == 3 || parts[3] == 1 else { return nil }
        return .colour(UIColor(red: parts[0] / 255, green: parts[1] / 255, blue: parts[2] / 255, alpha: 1))
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        if let text = message.body as? String, let kind = Self.kind(from: text) { use(kind) }
    }
}

/// The blue of the site's sign-in page (.login-screen in app.css, colours in look.css), under the clock and the Home bar too.
private final class BlueView: UIView {
    override class var layerClass: AnyClass { CAGradientLayer.self }

    override init(frame: CGRect) {
        super.init(frame: frame)
        let gradient = layer as! CAGradientLayer
        gradient.colors = [(24, 36, 79), (60, 80, 160), (59, 90, 143)].map { (r, g, b) in
            UIColor(red: r / 255.0, green: g / 255.0, blue: b / 255.0, alpha: 1).cgColor
        }
        gradient.locations = [0, 0.55, 1]
        gradient.startPoint = CGPoint(x: 0, y: 0)
        gradient.endPoint = CGPoint(x: 1, y: 1)
    }

    required init?(coder: NSCoder) { fatalError("made in code only") }
}

private final class OfflineView: UIView {
    var retry: () -> Void = {}

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .systemBackground
        let title = UILabel(), text = UILabel()
        title.text = "No connection"
        title.font = .preferredFont(forTextStyle: .title2)
        text.text = "Check your internet and try again."
        text.textColor = .secondaryLabel
        let button = UIButton(configuration: .borderedProminent(), primaryAction:
            UIAction(title: "Try again") { [weak self] _ in self?.retry() })
        let stack = UIStackView(arrangedSubviews: [title, text, button])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: centerYAnchor),
        ])
    }

    required init?(coder: NSCoder) { fatalError("made in code only") }
}
