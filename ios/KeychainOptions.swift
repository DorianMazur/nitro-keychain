internal import Foundation
internal import LocalAuthentication
internal import Security

enum KeychainOptions {
  static func serviceValue(_ service: String?) -> String {
    if let service = service {
      return service
    }
    return Bundle.main.bundleIdentifier ?? ""
  }

  static func serverValue(_ server: String?) -> String {
    return server ?? ""
  }

  static func cloudSyncValue(_ cloudSync: Bool?) -> CFBoolean {
    return (cloudSync == true) ? kCFBooleanTrue : kCFBooleanFalse
  }

  static func accessibleValue(_ accessible: String?) -> CFString {
    switch accessible {
    case "AccessibleWhenUnlocked":
      return kSecAttrAccessibleWhenUnlocked
    case "AccessibleAfterFirstUnlock":
      return kSecAttrAccessibleAfterFirstUnlock
    case "AccessibleAlways":
      return kSecAttrAccessibleAfterFirstUnlock
    case "AccessibleWhenPasscodeSetThisDeviceOnly":
      return kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly
    case "AccessibleWhenUnlockedThisDeviceOnly":
      return kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    case "AccessibleAfterFirstUnlockThisDeviceOnly":
      return kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    default:
      return kSecAttrAccessibleAfterFirstUnlock
    }
  }

  static func accessControlFlags(_ accessControl: String?) -> SecAccessControlCreateFlags? {
    guard let accessControl = accessControl else { return nil }
    switch accessControl {
    case "UserPresence":
      return .userPresence
    case "BiometryAny":
      return .biometryAny
    case "BiometryCurrentSet":
      return .biometryCurrentSet
    case "DevicePasscode":
      return .devicePasscode
    case "ApplicationPassword":
      return .applicationPassword
    case "BiometryAnyOrDevicePasscode":
      return [.biometryAny, .or, .devicePasscode]
    case "BiometryCurrentSetOrDevicePasscode":
      return [.biometryCurrentSet, .or, .devicePasscode]
    default:
      return nil
    }
  }

  static func authPolicy(_ authenticationType: String?) -> LAPolicy {
    if authenticationType == "AuthenticationWithBiometrics" {
      return .deviceOwnerAuthenticationWithBiometrics
    }
    return .deviceOwnerAuthentication
  }
}
