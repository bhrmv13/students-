import WebKit
import XCTest
@testable import StudentsBMU

@MainActor
final class PortalTests: XCTestCase {
    func testLinksGoWhereTheyShould() {
        func decide(_ s: String, main: Bool = true, download: Bool = false) -> PortalViewController.Decision {
            PortalViewController.decision(for: URL(string: s)!, mainPage: main, download: download)
        }
        XCTAssertEqual(decide("https://bhrmv13.github.io/students-/app.html#clubs"), .stay)
        XCTAssertEqual(decide("https://bhrmv13.github.io/other/"), .openOutside)
        XCTAssertEqual(decide("http://bhrmv13.github.io/students-/"), .openOutside)
        XCTAssertEqual(decide("https://t.me/bmustudentsunion"), .openOutside)
        XCTAssertEqual(decide("mailto:a@example.com"), .openOutside)
        XCTAssertEqual(decide("https://bhrmv13.github.io/students-/x.pdf", main: false), .stay)
        XCTAssertEqual(decide("blob:https://bhrmv13.github.io/1", download: true), .download)
    }

    func testPageTops() {
        XCTAssertEqual(PageTop.kind(from: "sign-in"), .signIn)
        XCTAssertEqual(PageTop.kind(from: "rgb(255, 0, 0)"), .colour(UIColor(red: 1, green: 0, blue: 0, alpha: 1)))
        XCTAssertNil(PageTop.kind(from: "rgba(0, 0, 0, 0)"))
        XCTAssertNil(PageTop.kind(from: "red"))
    }

    /// Needs the internet: opens the live site and speaks to the app from inside the page.
    func testLiveSiteOpensAndCanAskForThePhoneKey() async throws {
        let portal = PortalViewController()
        portal.loadViewIfNeeded()
        let web = portal.web!
        for _ in 0..<120 {
            if !web.isLoading, web.title?.contains("BMU") == true { break }
            try await Task.sleep(nanoseconds: 500_000_000)
        }
        XCTAssertEqual(web.title, "Sign in · Students' BMU")
        let inApp = await run("document.documentElement.classList.contains('in-app')", in: web) as? Bool
        XCTAssertEqual(inApp, true)
        let view = await run("document.querySelector('meta[name=viewport]').content", in: web) as? String
        XCTAssertTrue(view?.contains("viewport-fit=cover") == true)

        // The answer comes later, so the page notes it down and is asked again.
        _ = await run("webkit.messageHandlers.phoneKey.postMessage('available')"
            + ".then(a=>{window.answer=typeof a},e=>{window.answer=String(e)}); 0", in: web)
        var answer: String?
        for _ in 0..<20 where answer == nil {
            try await Task.sleep(nanoseconds: 250_000_000)
            answer = await run("window.answer||null", in: web) as? String
        }
        XCTAssertTrue(["boolean", "number"].contains(answer ?? ""), answer ?? "no answer")
    }

    /// The async forms in WebKit's Swift library are missing on iOS 18 and earlier, where these tests must run too.
    private func run(_ script: String, in web: WKWebView) async -> Any? {
        await withCheckedContinuation { done in
            web.evaluateJavaScript(script, completionHandler: { value, _ in done.resume(returning: value) })
        }
    }
}
