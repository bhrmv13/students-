import Foundation
import LocalAuthentication
import Security
import WebKit

/// Keeps one secret for the site's app lock (assets/js/lock.js). The Keychain gives it out only after
/// Face ID, Touch ID or the passcode, and never copies it to another device.
final class PhoneKey: NSObject, WKScriptMessageHandlerWithReply {
    static let name = "phoneKey"
    private let item: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "app-lock",
        kSecAttrAccount as String: "phone",
    ]

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == "https", origin.host == Site.home.host else {
            return replyHandler(nil, "not allowed")
        }
        switch message.body as? String {
        case "available":
            // On a Mac the Keychain refuses this to an app without a paid Apple signature, so the PIN is used alone.
            #if targetEnvironment(macCatalyst)
            replyHandler(false, nil)
            #else
            replyHandler(LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil), nil)
            #endif
        case "make":
            if let secret = make() { replyHandler(secret.base64EncodedString(), nil) } else { replyHandler(nil, "not saved") }
        case "read":
            // The Keychain waits for the person, so it must not hold up the screen.
            DispatchQueue.global(qos: .userInitiated).async {
                let secret = self.read()
                DispatchQueue.main.async {
                    if let secret { replyHandler(secret.base64EncodedString(), nil) } else { replyHandler(nil, "not opened") }
                }
            }
        default:
            replyHandler(nil, "unknown")
        }
    }

    private func make() -> Data? {
        var secret = Data(count: 32)
        let filled = secret.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, 32, $0.baseAddress!) }
        guard filled == errSecSuccess,
              let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly,
                                                           .userPresence, nil) else { return nil }
        SecItemDelete(item as CFDictionary)
        var new = item
        new[kSecAttrAccessControl as String] = access
        new[kSecValueData as String] = secret
        return SecItemAdd(new as CFDictionary, nil) == errSecSuccess ? secret : nil
    }

    private func read() -> Data? {
        let context = LAContext()
        context.localizedReason = "Open Students' BMU"
        var query = item
        query[kSecReturnData as String] = true
        query[kSecUseAuthenticationContext as String] = context
        var found: CFTypeRef?
        return SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess ? found as? Data : nil
    }
}
