import Foundation
import Security

/// The HTTP cookie jar writes to disk asynchronously. Save the expiring session in
/// Keychain before presenting the home screen so an immediate relaunch also works.
struct StoredSession {
    private struct Login: Codable {
        let token: String
        let expiry: Date
    }
    let host: String
    private var item: [String:Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "com.liulin.englishworld.native-session",
         kSecAttrAccount as String: host]
    }
    private var installedKey: String { "native-session-installed." + host }
    func remove() {
        UserDefaults.standard.removeObject(forKey:installedKey)
        SecItemDelete(item as CFDictionary)
    }
    func store(_ cookie: HTTPCookie) {
        remove()
        guard cookie.name == "token", cookie.domain == host,
              !cookie.value.isEmpty, let expiry = cookie.expiresDate, expiry > Date(),
              let data = try? JSONEncoder().encode(Login(token:cookie.value,expiry:expiry)) else { return }
        var input = item
        input[kSecValueData as String] = data
        input[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        if SecItemAdd(input as CFDictionary,nil) == errSecSuccess {
            UserDefaults.standard.set(true,forKey:installedKey)
        }
    }
    func load(secure: Bool) -> HTTPCookie? {
        guard UserDefaults.standard.bool(forKey:installedKey) else { return nil }
        var query = item
        query[kSecReturnData as String] = true
        var found:CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess,
              let data = found as? Data,
              let login = try? JSONDecoder().decode(Login.self,from:data) else { return nil }
        guard login.expiry > Date() else { remove(); return nil }
        var properties:[HTTPCookiePropertyKey:Any] = [
            .name:"token",.value:login.token,.domain:host,.path:"/",.expires:login.expiry,
            .init("HttpOnly"):"TRUE",.init("SameSite"):"Strict"
        ]
        if secure { properties[.secure] = "TRUE" }
        return HTTPCookie(properties:properties)
    }
}
