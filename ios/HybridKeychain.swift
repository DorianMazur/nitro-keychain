internal import Foundation
internal import LocalAuthentication
internal import NitroModules
internal import Security

final class HybridKeychain: HybridKeychainSpec {
  private static let queue = DispatchQueue(label: "com.margelo.nitro.keychain.queue")

  // MARK: - Generic Passwords

  static func setGenericPassword(
    username: String,
    password: String,
    options: NativeSetOptions?
  ) throws -> any Promise<NativeResult?> {
    let promise: any Promise<NativeResult?> = .pending()
    queue.async {
      do {
        let service = KeychainOptions.serviceValue(options?.service)
        let cloudSync = KeychainOptions.cloudSyncValue(options?.cloudSync)
        let accessGroup = options?.accessGroup

        // Prepare and validate attributes (including accessControl) before deleting any existing item
        guard let passwordData = password.data(using: .utf8) else {
          throw KeychainErrors.runtimeError(.invalidParameters, "Failed to encode password as UTF-8.")
        }

        var attributes: [String: Any] = [
          kSecClass as String: kSecClassGenericPassword,
          kSecAttrService as String: service,
          kSecAttrAccount as String: username,
          kSecAttrSynchronizable as String: cloudSync,
          kSecValueData as String: passwordData,
          kSecUseDataProtectionKeychain as String: true,
        ]
        try applyWriteAttributes(&attributes, options: options)

        // Delete only matching scope before adding
        let deleteStatus = deleteGenericItem(
          service: service,
          cloudSync: cloudSync,
          accessGroup: accessGroup
        )
        if deleteStatus != errSecSuccess && deleteStatus != errSecItemNotFound {
          throw KeychainErrors.from(osStatus: deleteStatus)
        }

        let addStatus = SecItemAdd(attributes as CFDictionary, nil)
        if addStatus != errSecSuccess && addStatus != errSecItemNotFound {
          throw KeychainErrors.from(osStatus: addStatus)
        }

        promise.resolve(result: NativeResult(service: service, storage: "keychain"))
      } catch {
        promise.reject(error: error)
      }
    }
    return promise
  }

  static func getGenericPassword(
    options: NativeGetOptions?
  ) throws -> any Promise<NativeUserCredentials?> {
    let promise: any Promise<NativeUserCredentials?> = .pending()
    queue.async {
      do {
        let service = KeychainOptions.serviceValue(options?.service)
        let cloudSync = KeychainOptions.cloudSyncValue(options?.cloudSync)
        let accessGroup = options?.accessGroup

        var query: [String: Any] = [
          kSecClass as String: kSecClassGenericPassword,
          kSecAttrService as String: service,
          kSecAttrSynchronizable as String: cloudSync,
          kSecReturnAttributes as String: true,
          kSecReturnData as String: true,
          kSecMatchLimit as String: kSecMatchLimitOne,
          kSecUseDataProtectionKeychain as String: true,
        ]

        if let accessGroup = accessGroup {
          query[kSecAttrAccessGroup as String] = accessGroup
        }
        applyReadAuthContext(&query, promptTitle: options?.authenticationPrompt?.title)

        var itemRef: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &itemRef)

        if status == errSecItemNotFound {
          promise.resolve(result: nil)
          return
        }
        if status != errSecSuccess {
          throw KeychainErrors.from(osStatus: status)
        }

        guard let found = itemRef as? [String: Any] else {
          promise.resolve(result: nil)
          return
        }

        let username = found[kSecAttrAccount as String] as? String ?? ""
        let passwordData = found[kSecValueData as String] as? Data
        let password = passwordData.flatMap { String(data: $0, encoding: .utf8) } ?? ""

        promise.resolve(
          result: NativeUserCredentials(
            service: service,
            username: username,
            password: password,
            storage: "keychain"
          )
        )
      } catch {
        promise.reject(error: error)
      }
    }
    return promise
  }

  static func hasGenericPassword(
    options: NativeBaseOptions?
  ) throws -> any Promise<Bool> {
    let promise: any Promise<Bool> = .pending()
    queue.async {
      do {
        let exists = try hasCredentials(
          secClass: kSecClassGenericPassword,
          service: options?.service,
          server: nil,
          cloudSync: options?.cloudSync,
          accessGroup: options?.accessGroup
        )
        promise.resolve(result: exists)
      } catch {
        promise.reject(error: error)
      }
    }
    return promise
  }

  static func resetGenericPassword(
    options: NativeBaseOptions?
  ) throws -> any Promise<Bool> {
    let promise: any Promise<Bool> = .pending()
    queue.async {
      let service = KeychainOptions.serviceValue(options?.service)
      let cloudSync = KeychainOptions.cloudSyncValue(options?.cloudSync)
      let status = deleteGenericItem(
        service: service,
        cloudSync: cloudSync,
        accessGroup: options?.accessGroup
      )
      if status != errSecSuccess && status != errSecItemNotFound {
        promise.reject(error: KeychainErrors.from(osStatus: status))
        return
      }
      promise.resolve(result: true)
    }
    return promise
  }

  static func getAllGenericPasswordServices(
    options: NativeGetAllOptions?
  ) throws -> any Promise<[String]> {
    let promise: any Promise<[String]> = .pending()
    queue.async {
      do {
        var query: [String: Any] = [
          kSecClass as String: kSecClassGenericPassword,
          kSecReturnAttributes as String: true,
          kSecMatchLimit as String: kSecMatchLimitAll,
          kSecUseDataProtectionKeychain as String: true,
        ]
        if options?.skipUIAuth == true {
          query[kSecUseAuthenticationUI as String] = kSecUseAuthenticationUISkip
        }

        var resultRef: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &resultRef)
        if status == errSecItemNotFound {
          promise.resolve(result: [])
          return
        }
        if status != errSecSuccess {
          throw KeychainErrors.from(osStatus: status)
        }

        var services: [String] = []
        if let items = resultRef as? [[String: Any]] {
          for item in items {
            if let service = item[kSecAttrService as String] as? String {
              services.append(service)
            }
          }
        }
        promise.resolve(result: services)
      } catch {
        promise.reject(error: error)
      }
    }
    return promise
  }

  // MARK: - Internet Credentials

  static func setInternetCredentials(
    server: String,
    username: String,
    password: String,
    options: NativeSetOptions?
  ) throws -> any Promise<NativeResult?> {
    let promise: any Promise<NativeResult?> = .pending()
    queue.async {
      do {
        let cloudSync = KeychainOptions.cloudSyncValue(options?.cloudSync)
        let accessGroup = options?.accessGroup

        guard let passwordData = password.data(using: .utf8) else {
          throw KeychainErrors.runtimeError(.invalidParameters, "Failed to encode password as UTF-8.")
        }

        var attributes: [String: Any] = [
          kSecClass as String: kSecClassInternetPassword,
          kSecAttrServer as String: server,
          kSecAttrAccount as String: username,
          kSecAttrSynchronizable as String: cloudSync,
          kSecValueData as String: passwordData,
          kSecUseDataProtectionKeychain as String: true,
        ]
        try applyWriteAttributes(&attributes, options: options)

        let deleteStatus = deleteInternetItem(
          server: server,
          cloudSync: cloudSync,
          accessGroup: accessGroup
        )
        if deleteStatus != errSecSuccess && deleteStatus != errSecItemNotFound {
          throw KeychainErrors.from(osStatus: deleteStatus)
        }

        let addStatus = SecItemAdd(attributes as CFDictionary, nil)
        if addStatus != errSecSuccess && addStatus != errSecItemNotFound {
          throw KeychainErrors.from(osStatus: addStatus)
        }

        let resultService = KeychainOptions.serviceValue(options?.service)
        promise.resolve(result: NativeResult(service: resultService, storage: "keychain"))
      } catch {
        promise.reject(error: error)
      }
    }
    return promise
  }

  static func getInternetCredentials(
    server: String,
    options: NativeGetOptions?
  ) throws -> any Promise<NativeInternetCredentials?> {
    let promise: any Promise<NativeInternetCredentials?> = .pending()
    queue.async {
      do {
        let cloudSync = KeychainOptions.cloudSyncValue(options?.cloudSync)
        let accessGroup = options?.accessGroup

        var query: [String: Any] = [
          kSecClass as String: kSecClassInternetPassword,
          kSecAttrServer as String: server,
          kSecAttrSynchronizable as String: cloudSync,
          kSecReturnAttributes as String: true,
          kSecReturnData as String: true,
          kSecMatchLimit as String: kSecMatchLimitOne,
          kSecUseDataProtectionKeychain as String: true,
        ]
        if let accessGroup = accessGroup {
          query[kSecAttrAccessGroup as String] = accessGroup
        }
        applyReadAuthContext(&query, promptTitle: options?.authenticationPrompt?.title)

        var itemRef: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &itemRef)

        if status == errSecItemNotFound {
          promise.resolve(result: nil)
          return
        }
        if status != errSecSuccess {
          throw KeychainErrors.from(osStatus: status)
        }

        guard let found = itemRef as? [String: Any] else {
          promise.resolve(result: nil)
          return
        }

        let username = found[kSecAttrAccount as String] as? String ?? ""
        let passwordData = found[kSecValueData as String] as? Data
        let password = passwordData.flatMap { String(data: $0, encoding: .utf8) } ?? ""

        promise.resolve(
          result: NativeInternetCredentials(
            server: server,
            service: nil,
            username: username,
            password: password,
            storage: "keychain"
          )
        )
      } catch {
        promise.reject(error: error)
      }
    }
    return promise
  }

  static func hasInternetCredentials(
    options: NativeBaseOptions
  ) throws -> any Promise<Bool> {
    let promise: any Promise<Bool> = .pending()
    queue.async {
      do {
        let exists = try hasCredentials(
          secClass: kSecClassInternetPassword,
          service: nil,
          server: options.server,
          cloudSync: options.cloudSync,
          accessGroup: options.accessGroup
        )
        promise.resolve(result: exists)
      } catch {
        promise.reject(error: error)
      }
    }
    return promise
  }

  static func resetInternetCredentials(
    options: NativeBaseOptions
  ) throws -> any Promise<Bool> {
    let promise: any Promise<Bool> = .pending()
    queue.async {
      let server = KeychainOptions.serverValue(options.server)
      let cloudSync = KeychainOptions.cloudSyncValue(options.cloudSync)
      let status = deleteInternetItem(
        server: server,
        cloudSync: cloudSync,
        accessGroup: options.accessGroup
      )
      if status != errSecSuccess && status != errSecItemNotFound {
        promise.reject(error: KeychainErrors.from(osStatus: status))
        return
      }
      promise.resolve(result: true)
    }
    return promise
  }

  static func getAllInternetCredentialServers(
    options: NativeGetAllInternetServersOptions?
  ) throws -> any Promise<[String]> {
    let promise: any Promise<[String]> = .pending()
    queue.async {
      do {
        var query: [String: Any] = [
          kSecClass as String: kSecClassInternetPassword,
          kSecReturnAttributes as String: true,
          kSecMatchLimit as String: kSecMatchLimitAll,
          kSecAttrSynchronizable as String: KeychainOptions.cloudSyncValue(options?.cloudSync),
          kSecUseDataProtectionKeychain as String: true,
        ]
        if let accessGroup = options?.accessGroup {
          query[kSecAttrAccessGroup as String] = accessGroup
        }
        if options?.skipUIAuth ?? true {
          query[kSecUseAuthenticationUI as String] = kSecUseAuthenticationUISkip
        }

        var resultRef: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &resultRef)
        if status == errSecItemNotFound {
          promise.resolve(result: [])
          return
        }
        if status != errSecSuccess {
          throw KeychainErrors.from(osStatus: status)
        }

        var seen = Set<String>()
        var servers: [String] = []
        if let items = resultRef as? [[String: Any]] {
          for item in items {
            if let server = item[kSecAttrServer as String] as? String, !seen.contains(server) {
              seen.insert(server)
              servers.append(server)
            }
          }
        }
        promise.resolve(result: servers)
      } catch {
        promise.reject(error: error)
      }
    }
    return promise
  }

  // MARK: - Device Capabilities

  static func getSupportedBiometryType() throws -> any Promise<String?> {
    let promise: any Promise<String?> = .pending()
    queue.async {
      let context = LAContext()
      var authError: NSError?
      let canEvaluate = context.canEvaluatePolicy(
        .deviceOwnerAuthenticationWithBiometrics,
        error: &authError
      )
      if authError == nil && canEvaluate {
        #if os(visionOS)
        if context.biometryType == .opticID {
          promise.resolve(result: "OpticID")
          return
        }
        #endif
        switch context.biometryType {
        case .faceID:
          promise.resolve(result: "FaceID")
          return
        case .touchID:
          promise.resolve(result: "TouchID")
          return
        default:
          break
        }
      }
      promise.resolve(result: nil)
    }
    return promise
  }

  static func canImplyAuthentication(
    options: NativeAuthTypeOptions?
  ) throws -> any Promise<Bool> {
    let promise: any Promise<Bool> = .pending()
    queue.async {
      let policy = KeychainOptions.authPolicy(options?.authenticationType)
      let context = LAContext()
      var authError: NSError?
      let canEvaluate = context.canEvaluatePolicy(policy, error: &authError)
      promise.resolve(result: authError == nil && canEvaluate)
    }
    return promise
  }

  static func getSecurityLevel(
    options: NativeAccessControlOptions?
  ) throws -> any Promise<String?> {
    let promise: any Promise<String?> = .pending()
    promise.resolve(result: nil)
    return promise
  }

  static func isPasscodeAuthAvailable() throws -> any Promise<Bool> {
    let promise: any Promise<Bool> = .pending()
    queue.async {
      let context = LAContext()
      var authError: NSError?
      let canEvaluate = context.canEvaluatePolicy(
        .deviceOwnerAuthentication,
        error: &authError
      )
      promise.resolve(result: authError == nil && canEvaluate)
    }
    return promise
  }

  // MARK: - Private Helpers

  private static func applyWriteAttributes(
    _ attributes: inout [String: Any],
    options: NativeSetOptions?
  ) throws {
    let accessible = KeychainOptions.accessibleValue(options?.accessible)

    if let rawAccessControl = options?.accessControl {
      guard let flags = KeychainOptions.accessControlFlags(rawAccessControl) else {
        throw KeychainErrors.runtimeError(
          .invalidParameters,
          "Unsupported accessControl value: \(rawAccessControl)"
        )
      }

      let context = LAContext()
      var authError: NSError?
      let policy = KeychainOptions.authPolicy(options?.authenticationType)
      let canAuthenticate = context.canEvaluatePolicy(
        policy,
        error: &authError
      )
      if let authError = authError {
        throw KeychainErrors.from(error: authError)
      }
      if !canAuthenticate {
        throw KeychainErrors.runtimeError(
          .internalError,
          "Authentication policy cannot be evaluated."
        )
      }

      var cfError: Unmanaged<CFError>?
      guard let sac = SecAccessControlCreateWithFlags(
        kCFAllocatorDefault,
        accessible,
        flags,
        &cfError
      ) else {
        if let err = cfError?.takeRetainedValue() {
          throw KeychainErrors.from(error: err as Error)
        }
        throw KeychainErrors.runtimeError(
          .invalidParameters,
          "Failed to create SecAccessControl."
        )
      }
      attributes[kSecAttrAccessControl as String] = sac
    } else {
      attributes[kSecAttrAccessible as String] = accessible
    }

    if let accessGroup = options?.accessGroup {
      attributes[kSecAttrAccessGroup as String] = accessGroup
    }
  }

  private static func applyReadAuthContext(
    _ query: inout [String: Any],
    promptTitle: String?
  ) {
    if let promptTitle = promptTitle, !promptTitle.isEmpty {
      let context = LAContext()
      context.localizedReason = promptTitle
      query[kSecUseAuthenticationContext as String] = context
    }
  }

  private static func hasCredentials(
    secClass: CFString,
    service: String?,
    server: String?,
    cloudSync: Bool?,
    accessGroup: String?
  ) throws -> Bool {
    let context = LAContext()
    context.interactionNotAllowed = true

    var query: [String: Any] = [
      kSecClass as String: secClass,
      kSecMatchLimit as String: kSecMatchLimitOne,
      kSecAttrSynchronizable as String: KeychainOptions.cloudSyncValue(cloudSync),
      kSecUseAuthenticationContext as String: context,
      kSecUseDataProtectionKeychain as String: true,
    ]

    if let accessGroup = accessGroup {
      query[kSecAttrAccessGroup as String] = accessGroup
    }

    if secClass == kSecClassInternetPassword {
      query[kSecAttrServer as String] = KeychainOptions.serverValue(server)
    } else {
      query[kSecAttrService as String] = KeychainOptions.serviceValue(service)
    }

    let status = SecItemCopyMatching(query as CFDictionary, nil)
    switch status {
    case errSecSuccess, errSecInteractionNotAllowed:
      return true
    case errSecItemNotFound:
      return false
    default:
      throw KeychainErrors.from(osStatus: status)
    }
  }

  private static func deleteGenericItem(
    service: String,
    cloudSync: CFBoolean,
    accessGroup: String?
  ) -> OSStatus {
    var query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrSynchronizable as String: cloudSync,
      kSecUseDataProtectionKeychain as String: true,
    ]
    if let accessGroup = accessGroup {
      query[kSecAttrAccessGroup as String] = accessGroup
    }
    return SecItemDelete(query as CFDictionary)
  }

  private static func deleteInternetItem(
    server: String,
    cloudSync: CFBoolean,
    accessGroup: String?
  ) -> OSStatus {
    var query: [String: Any] = [
      kSecClass as String: kSecClassInternetPassword,
      kSecAttrServer as String: server,
      kSecAttrSynchronizable as String: cloudSync,
      kSecUseDataProtectionKeychain as String: true,
    ]
    if let accessGroup = accessGroup {
      query[kSecAttrAccessGroup as String] = accessGroup
    }
    return SecItemDelete(query as CFDictionary)
  }
}
