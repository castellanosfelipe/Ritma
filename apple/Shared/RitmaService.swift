import Foundation
import Security

enum RitmaError: LocalizedError {
    case unlinked, expired, invalidCode, throttled, unavailable, keychain

    var errorDescription: String? {
        switch self {
        case .unlinked: return "Vincula este dispositivo desde tu cuenta de Ritma."
        case .expired: return "La conexión ha caducado o se ha revocado. Genera un código nuevo."
        case .invalidCode: return "El código no es válido o ha caducado. Solicita otro en Ritma."
        case .throttled: return "Se alcanzó el límite de intentos. Vuelve a intentarlo en unos minutos."
        case .unavailable: return "No pudimos conectar con Ritma. Revisa tu conexión y vuelve a intentarlo."
        case .keychain: return "No se pudo acceder al llavero. Desbloquea el dispositivo y revisa la firma de la app y su extensión."
        }
    }
}

// La app y la extensión usan el mismo grupo de acceso firmado. La credencial no se sincroniza
// entre dispositivos ni se incluye en preferencias, enlaces o entradas de WidgetKit.
private enum WidgetKeychain {
    private static func query() throws -> [String: Any] {
        guard let group = Bundle.main.object(forInfoDictionaryKey: "RitmaAccessGroup") as? String,
              !group.isEmpty, !group.contains("$(") else { throw RitmaError.keychain }
        var items: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "ritma.felipepena.co/widgets",
            kSecAttrAccount as String: "lectura",
            kSecAttrAccessGroup as String: group
        ]
        #if os(macOS)
        items[kSecUseDataProtectionKeychain as String] = true
        #endif
        return items
    }

    static func read() throws -> String {
        var request = try query()
        request[kSecReturnData as String] = true
        request[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(request as CFDictionary, &result)
        if status == errSecItemNotFound { throw RitmaError.unlinked }
        guard status == errSecSuccess, let data = result as? Data,
              let token = String(data: data, encoding: .utf8), !token.isEmpty else {
            throw RitmaError.keychain
        }
        return token
    }

    #if !RITMA_EXTENSION
    static func save(_ token: String) throws {
        var item = try query()
        item[kSecValueData as String] = Data(token.utf8)
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        guard SecItemAdd(item as CFDictionary, nil) == errSecSuccess else { throw RitmaError.keychain }
    }

    static func clear() throws {
        let status = SecItemDelete(try query() as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw RitmaError.keychain }
    }
    #endif
}

private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

enum RitmaService {
    private static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.urlCache = nil
        config.timeoutIntervalForRequest = 12
        config.timeoutIntervalForResource = 18
        return URLSession(configuration: config, delegate: NoRedirects(), delegateQueue: nil)
    }()

    private static func send(_ route: String, method: String, token: String? = nil,
                             code: String? = nil) async throws -> Data {
        let base = URL(string: "https://ritma.felipepena.co/api/widgets/")!
        var request = URLRequest(url: base.appendingPathComponent(route))
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let code {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONEncoder().encode(["code": code])
        }
        let result: (Data, URLResponse)
        do {
            result = try await session.data(for: request)
        } catch {
            throw RitmaError.unavailable
        }
        switch (result.1 as? HTTPURLResponse)?.statusCode {
        case 200: return result.0
        case 400 where code != nil: throw RitmaError.invalidCode
        case 401: throw RitmaError.expired
        case 429: throw RitmaError.throttled
        default: throw RitmaError.unavailable
        }
    }

    static func today() async throws -> RitmaSnapshot {
        let token = try WidgetKeychain.read()
        let data = try await send("today", method: "GET", token: token)
        // Una petición en curso no debe restaurar un perfil que ya se desvinculó.
        guard try WidgetKeychain.read() == token else { throw RitmaError.unlinked }
        guard let snapshot = try? JSONDecoder().decode(RitmaSnapshot.self, from: data) else {
            throw RitmaError.unavailable
        }
        return snapshot
    }

    #if !RITMA_EXTENSION
    static func clearExpired() throws {
        try WidgetKeychain.clear()
    }

    static func connect(code: String) async throws {
        struct Grant: Decodable { let token: String }
        let data = try await send("exchange", method: "POST", code: code)
        guard let grant = try? JSONDecoder().decode(Grant.self, from: data), !grant.token.isEmpty else {
            throw RitmaError.unavailable
        }
        do {
            try WidgetKeychain.save(grant.token)
        } catch {
            _ = try? await send("current", method: "DELETE", token: grant.token)
            throw error
        }
    }

    static func disconnect() async throws {
        do {
            let token = try WidgetKeychain.read()
            _ = try await send("current", method: "DELETE", token: token)
        } catch RitmaError.expired {
            // La web ya retiró esta conexión.
        } catch RitmaError.unlinked {
            return
        }
        try WidgetKeychain.clear()
    }
    #endif
}
