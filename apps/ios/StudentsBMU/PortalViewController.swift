import UIKit
import WebKit

/// Shows the live site, so changes to the site reach the app without a new install.
final class PortalViewController: UIViewController {
    private(set) var web: WKWebView!
    private let offline = OfflineView()
    private var downloads: [ObjectIdentifier: URL] = [:]
    private var topIsDark = true

    override var preferredStatusBarStyle: UIStatusBarStyle { topIsDark ? .lightContent : .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        let settings = WKWebViewConfiguration()
        settings.allowsInlineMediaPlayback = true
        settings.userContentController.addUserScript(
            WKUserScript(source: Site.pageScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        settings.userContentController.add(TopColour { [weak self] in self?.setTop($0) }, name: TopColour.name)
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
        setTop(UIColor(red: 7 / 255, green: 26 / 255, blue: 51 / 255, alpha: 1))
        web.load(URLRequest(url: Site.home))
    }

    func reload() {
        offline.isHidden = true
        web.load(URLRequest(url: web.url ?? Site.home, cachePolicy: .reloadRevalidatingCacheData))
    }

    private func setTop(_ colour: UIColor) {
        view.backgroundColor = colour
        var white: CGFloat = 0
        colour.getWhite(&white, alpha: nil)
        topIsDark = white < 0.5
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

/// A saved file goes to the share sheet, where the person chooses where to keep it.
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
        show(UIActivityViewController(activityItems: [file], applicationActivities: nil))
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads.removeValue(forKey: ObjectIdentifier(download))
    }
}

/// Hears from the page which colour it has at its top, written as "rgb(7, 26, 51)".
final class TopColour: NSObject, WKScriptMessageHandler {
    static let name = "topColour"
    private let use: (UIColor) -> Void

    init(use: @escaping (UIColor) -> Void) { self.use = use }

    static func colour(from css: String) -> UIColor? {
        let parts = css.split { !"0123456789.".contains($0) }.compactMap { Double($0) }
        guard css.hasPrefix("rgb"), parts.count >= 3, parts.count == 3 || parts[3] == 1 else { return nil }
        return UIColor(red: parts[0] / 255, green: parts[1] / 255, blue: parts[2] / 255, alpha: 1)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        if let css = message.body as? String, let colour = Self.colour(from: css) { use(colour) }
    }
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
