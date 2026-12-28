import SwiftUI
import UIKit
import WebKit

/// Shows the live site, so changes to the site reach the app without a new install.
final class Portal: NSObject, ObservableObject {
    static let home = URL(string: "https://bhrmv13.github.io/students-/index.html")!

    @Published var isOffline = false
    private var downloads: [ObjectIdentifier: URL] = [:]

    lazy var web: WKWebView = {
        let settings = WKWebViewConfiguration()
        settings.allowsInlineMediaPlayback = true
        // The page about installing the app has no use inside it.
        settings.userContentController.addUserScript(WKUserScript(
            source: "document.documentElement.classList.add('in-app')",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let web = WKWebView(frame: .zero, configuration: settings)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.load(URLRequest(url: Self.home))
        return web
    }()

    func reload() {
        isOffline = false
        web.load(URLRequest(url: web.url ?? Self.home))
    }

    private func isPortal(_ url: URL) -> Bool {
        url.host == Self.home.host && url.path.hasPrefix("/students-/")
    }

    private func show(_ controller: UIViewController) {
        var top = web.window?.rootViewController
        while let next = top?.presentedViewController { top = next }
        controller.popoverPresentationController?.sourceView = web
        controller.popoverPresentationController?.sourceRect =
            CGRect(x: web.bounds.midX, y: web.bounds.midY, width: 0, height: 0)
        top?.present(controller, animated: true)
    }
}

extension Portal: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if action.shouldPerformDownload { return decisionHandler(.download) }
        let isMainPage = action.targetFrame?.isMainFrame ?? true
        let isWebPage = ["http", "https"].contains(url.scheme ?? "")
        // Other sites, mail and phone links open in the apps made for them.
        if isMainPage, isWebPage ? !isPortal(url) : !["about", "blob", "data"].contains(url.scheme ?? "") {
            UIApplication.shared.open(url)
            return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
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
        if let code = (error as? URLError)?.code, connection.contains(code) { isOffline = true }
    }

    /// iOS can stop the page while the app is in the background, which would leave it blank.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { reload() }
}

extension Portal: WKUIDelegate {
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
extension Portal: WKDownloadDelegate {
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

struct PortalView: UIViewRepresentable {
    let portal: Portal
    func makeUIView(context: Context) -> WKWebView { portal.web }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
