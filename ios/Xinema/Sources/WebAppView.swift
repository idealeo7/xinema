import SwiftUI
import UIKit
import WebKit

/// Hosts the Xinema web app in a WKWebView, with ad-blocking rules and the same navigation limits as the desktop app.
struct WebAppView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.websiteDataStore = .default()

        if let web = Bundle.main.url(forResource: "Web", withExtension: nil) {
            config.setURLSchemeHandler(BundleSchemeHandler(root: web), forURLScheme: "xlunar")
        }

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.isOpaque = false
        webView.backgroundColor = .black
        webView.scrollView.backgroundColor = .black
        context.coordinator.attachBlocklist(to: webView.configuration.userContentController)

        if let url = URL(string: "xlunar://localhost/index.html") {
            webView.load(URLRequest(url: url))
        }
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        private let allowedHosts: [String] = {
            guard let url = Bundle.main.url(forResource: "adblock-allow", withExtension: "txt"),
                  let text = try? String(contentsOf: url, encoding: .utf8) else { return [] }
            return text.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces).lowercased() }
                .filter { !$0.isEmpty && !$0.hasPrefix("#") }
        }()

        /// Links the user may open in Safari (the same list the desktop app opens externally).
        private let externalPrefixes = [
            "https://github.com/idealeo7/x-lunar",
            "https://github.com/idealeo7/xinema",
            "https://www.instagram.com/haisam.munir",
        ]

        func attachBlocklist(to controller: WKUserContentController) {
            guard let url = Bundle.main.url(forResource: "blocklist", withExtension: "json"),
                  let json = try? String(contentsOf: url, encoding: .utf8) else { return }
            WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "xinema-ads", encodedContentRuleList: json) { list, _ in
                if let list { controller.add(list) }
            }
        }

        private func isAllowed(_ host: String?) -> Bool {
            guard let host = host?.lowercased() else { return false }
            return allowedHosts.contains { host == $0 || host.hasSuffix("." + $0) }
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { return decisionHandler(.cancel) }
            // Frames (the stream players) are limited by the ad-block rules, not by this check.
            if action.targetFrame?.isMainFrame == false { return decisionHandler(.allow) }
            switch url.scheme {
            case "xlunar", "about":
                decisionHandler(.allow)
            case "https", "http":
                if externalPrefixes.contains(where: { url.absoluteString.hasPrefix($0) }) {
                    UIApplication.shared.open(url)
                    decisionHandler(.cancel)
                } else {
                    decisionHandler(isAllowed(url.host) ? .allow : .cancel)
                }
            default:
                decisionHandler(.cancel)
            }
        }

        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                     for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            // No pop-up windows. External links open in Safari.
            if let url = navigationAction.request.url, externalPrefixes.contains(where: { url.absoluteString.hasPrefix($0) }) {
                UIApplication.shared.open(url)
            }
            return nil
        }
    }
}
