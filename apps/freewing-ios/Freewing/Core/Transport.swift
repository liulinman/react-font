import Foundation
import Combine

/// The API returns the same envelope for multiple generations of exercise formats.
struct J: Equatable, Identifiable {
    let raw: Any
    init(_ value: Any) { raw = (value as? J)?.raw ?? value }
    subscript(_ key: String) -> J { J((raw as? [String: Any])?[key] ?? NSNull()) }
    subscript(_ index: Int) -> J {
        guard let values = raw as? [Any], values.indices.contains(index) else { return J(NSNull()) }
        return J(values[index])
    }
    var string: String { (raw as? String) ?? (raw as? NSNumber)?.stringValue ?? "" }
    var int: Int { (raw as? NSNumber)?.intValue ?? Int(string) ?? 0 }
    var double: Double { (raw as? NSNumber)?.doubleValue ?? Double(string) ?? 0 }
    var bool: Bool { (raw as? NSNumber)?.boolValue ?? ["true","1"].contains(string.lowercased()) }
    var isNull: Bool { raw is NSNull }
    var array: [J] { (raw as? [Any] ?? []).map(J.init) }
    var object: [String: J] { (raw as? [String: Any] ?? [:]).mapValues(J.init) }
    var id: String { self["id"].string }
    static func == (lhs: J, rhs: J) -> Bool { (lhs.raw as? NSObject)?.isEqual(rhs.raw) ?? false }
}

struct FWError: LocalizedError {
    let message: String
    let status: Int
    let code: Int
    init(_ message: String, status: Int = 0, code: Int = 0) {
        self.message = message; self.status = status; self.code = code
    }
    var errorDescription: String? { message }
}

private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@MainActor final class API: ObservableObject {
    private let base: URL
    private let session: URLSession
    private let cookies: HTTPCookieStorage
    private var stored: StoredSession { StoredSession(host:base.host ?? "") }
    private var loginCookie: HTTPCookie? { cookies.cookies(for:base)?.first { $0.name == "token" } }
    @Published private(set) var user = J(NSNull())
    @Published private(set) var checking = true
    @Published private(set) var offline = false
    private var generation = UUID()
    var signedIn: Bool { !user.id.isEmpty }
    var displayName: String { user["displayName"].string.isEmpty ? user["username"].string : user["displayName"].string }

    init() {
        #if DEBUG && targetEnvironment(simulator)
        if ProcessInfo.processInfo.arguments.contains("-LocalTesting") || ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil {
            base = URL(string:"http://127.0.0.1:48197/api")!
        } else { base = Self.releaseURL }
        #else
        base = Self.releaseURL
        #endif
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        cookies = config.httpCookieStorage!
        config.httpCookieAcceptPolicy = .always
        config.httpShouldSetCookies = true
        config.timeoutIntervalForResource = 240
        session = URLSession(configuration:config, delegate:NoRedirect(), delegateQueue:nil)
    }
    private static let releaseURL = URL(string: "https://124.223.157.129/api")!

    func restore() async {
        checking = true
        defer { checking = false }
        do {
            // A new install has no stored session and goes straight to the login form.
            if loginCookie == nil, let saved = stored.load(secure:base.scheme == "https") {
                cookies.setCookie(saved)
            }
            if loginCookie != nil {
                let current = try await post("/user/getCurrentUser")
                if !current.id.isEmpty { user = current }
            }
            offline = false
        } catch { offline = error is URLError }
    }
    func authenticate(_ body: [String:Any]) async throws {
        let result = try await post("/user/login", body)
        guard !result["user"].id.isEmpty else { throw FWError("登录信息不完整，请重试") }
        guard let cookie = loginCookie else { throw FWError("登录未建立，请重新登录") }
        stored.store(cookie)
        generation = UUID()
        user = result["user"]
        offline = false
    }
    func refreshUser() async throws {
        let profile = try await post("/user/getCurrentUser")
        if profile.id == user.id { user = profile }
    }
    func logout() async throws {
        _ = try await post("/user/logout")
        forget()
    }
    func forget() {
        generation = UUID()
        stored.remove()
        if let cookie = loginCookie { cookies.deleteCookie(cookie) }
        user = J(NSNull())
    }
    func get(_ path: String, _ params: [String:Any] = [:]) async throws -> J { try await json("GET", path, params) }
    func post(_ path: String, _ params: [String:Any] = [:]) async throws -> J { try await json("POST", path, params) }
    func put(_ path: String, _ params: [String:Any] = [:]) async throws -> J { try await json("PUT", path, params) }
    func patch(_ path: String, _ params: [String:Any] = [:]) async throws -> J { try await json("PATCH", path, params) }
    func delete(_ path: String, _ params: [String:Any] = [:]) async throws -> J { try await json("DELETE", path, params) }
    private func request(_ method: String, _ path: String, _ params: [String:Any]) throws -> URLRequest {
        guard path.hasPrefix("/"), !path.hasPrefix("//"),
              var parts = URLComponents(string:base.absoluteString + path) else { throw FWError("无效的接口地址") }
        if method == "GET" && !params.isEmpty {
            var items = parts.queryItems ?? []
            for (key,value) in params.sorted(by: { $0.key < $1.key }) {
                if value is NSNull { continue }
                let values = value as? [Any] ?? [value]
                for item in values { items.append(URLQueryItem(name:key,value:String(describing:item))) }
            }
            parts.queryItems = items
            parts.percentEncodedQuery = parts.percentEncodedQuery?.replacingOccurrences(of:"+", with:"%2B")
        }
        guard let url = parts.url, url.host == base.host, url.scheme == base.scheme,
              url.standardized.path.hasPrefix("/api/") else { throw FWError("接口地址不正确") }
        var r = URLRequest(url:url)
        r.mainDocumentURL = base
        r.httpMethod = method
        r.timeoutInterval = path.hasPrefix("/user/") ? 20 : method == "GET" ? 60 : 180
        if method != "GET" {
            r.setValue("application/json", forHTTPHeaderField:"Content-Type")
            r.httpBody = try JSONSerialization.data(withJSONObject:params)
        }
        return r
    }
    private func perform(_ r: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let owner = generation
        let (data, response) = try await session.data(for:r)
        try Task.checkCancellation()
        guard owner == generation else { throw CancellationError() }
        guard let http = response as? HTTPURLResponse else { throw FWError("服务没有响应") }
        return (data,http)
    }
    private func unwrap(_ data: Data, _ http: HTTPURLResponse) throws -> J {
        let result = J((try? JSONSerialization.jsonObject(with:data)) ?? NSNull())
        let code = result["code"].int
        if http.statusCode == 401 && (signedIn || loginCookie != nil) {
            forget()
            throw FWError("登录已过期，请重新登录", status:http.statusCode, code:code)
        }
        guard (200...299).contains(http.statusCode), code == 200 else {
            let description = result["message"].string
            throw FWError(description.isEmpty ? "操作未完成，请稍后重试" : description, status:http.statusCode, code:code)
        }
        return result["data"]
    }
    private func json(_ method: String, _ path: String, _ params: [String:Any]) async throws -> J {
        let (data, response) = try await perform(request(method,path,params))
        return try unwrap(data,response)
    }
    // Use the same ephemeral, non-redirecting session as the login that opened the diary.
    func journal(_ method: String, path: String, owner: String, body: [String: Any] = [:]) async throws -> J {
        guard signedIn, owner == user.id, path.hasPrefix("/writing/journal/") else { throw CancellationError() }
        try Task.checkCancellation()
        var r = try request(method, path, body)
        r.setValue("journal/" + owner, forHTTPHeaderField: "X-Requested-With")
        r.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        r.timeoutInterval = path == "/writing/journal/proofread" ? 65 : 15
        let (data, response) = try await perform(r)
        do {
            return try unwrap(data, response)
        } catch let error as FWError {
            if error.code == 4001, signedIn { forget() }
            throw FWError("日记请求未完成", status: error.status, code: error.code)
        }
    }
    func sourceData(_ path: String) async throws -> Data {
        let (data, r) = try await perform(request("GET",path,[:]))
        let supported = ["application/pdf", "image/png", "image/jpeg", "image/webp"]
        guard (200...299).contains(r.statusCode), !data.isEmpty, supported.contains(r.mimeType ?? "") else {
            if r.mimeType?.contains("json") == true { _ = try unwrap(data,r) }
            throw FWError("原件暂时无法打开，请重试", status:r.statusCode)
        }
        return data
    }
    func audio(_ path: String, _ body: [String:Any]? = nil) async throws -> Data {
        let (data, r) = try await perform(request(body == nil ? "GET" : "POST",path,body ?? [:]))
        guard (200...299).contains(r.statusCode), !data.isEmpty, r.mimeType?.hasPrefix("audio/") == true else {
            if r.mimeType?.contains("json") == true { _ = try unwrap(data,r) }
            throw FWError("录音暂时无法播放，请重试", status:r.statusCode)
        }
        return data
    }
    func upload(_ path: String, data: Data, filename: String, mime: String, fields: [String:String] = [:]) async throws -> J {
        let boundary = "Freewing-" + UUID().uuidString
        var r = try request("POST",path,[:])
        r.setValue("multipart/form-data; boundary=" + boundary, forHTTPHeaderField:"Content-Type")
        var body = Data()
        func line(_ s:String) { body.append(Data((s+"\r\n").utf8)) }
        for (key,value) in fields {
            line("--"+boundary); line("Content-Disposition: form-data; name=\"\(key)\""); line(""); line(value)
        }
        let safe = filename.components(separatedBy: CharacterSet(charactersIn:"\"\r\n")).joined()
        line("--"+boundary); line("Content-Disposition: form-data; name=\"file\"; filename=\"\(safe)\"")
        line("Content-Type: "+mime); line(""); body.append(data); line(""); line("--"+boundary+"--")
        r.httpBody = body
        let (data,response) = try await perform(r)
        return try unwrap(data,response)
    }
    func mediaURL(_ path:String) -> URL? {
        guard !path.isEmpty, let url = URL(string:path,relativeTo:base)?.absoluteURL,
              url.scheme == "https", url.host == base.host else { return nil }
        return url
    }
}
