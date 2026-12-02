internal import Foundation
internal import LocalAuthentication
internal import NitroModules
internal import Security

enum KeychainErrorCode: String {
  case passcodeNotSet = "E_PASSCODE_NOT_SET"
  case biometricNotEnrolled = "E_BIOMETRIC_NOT_ENROLLED"
  case biometricUnavailable = "E_BIOMETRIC_UNAVAILABLE"
  case biometricLockout = "E_BIOMETRIC_LOCKOUT"
  case authInteractionNotAllowed = "E_AUTH_INTERACTION_NOT_ALLOWED"
  case authCanceled = "E_AUTH_CANCELED"
  case authError = "E_AUTH_ERROR"
  case invalidParameters = "E_INVALID_PARAMETERS"
  case storageAccessError = "E_STORAGE_ACCESS_ERROR"
  case internalError = "E_INTERNAL_ERROR"
}

enum KeychainErrors {
  static func runtimeError(_ code: KeychainErrorCode, _ message: String) -> RuntimeError {
    return RuntimeError("[\(code.rawValue)] \(message)")
  }

  static func from(osStatus: OSStatus) -> RuntimeError {
    let (code, message) = secErrorInfo(osStatus)
    return runtimeError(code, message)
  }

  static func from(error: Error) -> RuntimeError {
    let nsError = error as NSError

    #if os(iOS) || os(visionOS) || os(macOS)
    if nsError.domain == LAErrorDomain {
      let code = laErrorCode(nsError.code)
      return runtimeError(code, nsError.localizedDescription)
    }
    #endif

    if nsError.domain == NSOSStatusErrorDomain {
      return from(osStatus: OSStatus(nsError.code))
    }

    return runtimeError(.internalError, nsError.localizedDescription)
  }

  private static func laErrorCode(_ code: Int) -> KeychainErrorCode {
    switch LAError.Code(rawValue: code) {
    case .passcodeNotSet:
      return .passcodeNotSet
    case .biometryNotAvailable:
      return .biometricUnavailable
    case .biometryNotEnrolled:
      return .biometricNotEnrolled
    case .userCancel, .systemCancel, .appCancel:
      return .authCanceled
    case .biometryLockout:
      return .biometricLockout
    case .notInteractive:
      return .authInteractionNotAllowed
    case .authenticationFailed:
      return .authError
    default:
      return .internalError
    }
  }

  private static func secErrorInfo(_ status: OSStatus) -> (KeychainErrorCode, String) {
    switch status {
    case errSecUnimplemented:
      return (.storageAccessError, "Function or operation not implemented.")
    case errSecIO:
      return (.storageAccessError, "I/O error.")
    case errSecOpWr:
      return (.storageAccessError, "File already open with write permission.")
    case errSecAllocate:
      return (.storageAccessError, "Failed to allocate memory.")
    case errSecNotAvailable:
      return (.storageAccessError, "No keychain is available.")
    case errSecDecode:
      return (.storageAccessError, "Unable to decode the provided data.")
    case errSecParam:
      return (.invalidParameters, "One or more parameters passed to a function were not valid.")
    case errSecBadReq:
      return (.invalidParameters, "Bad parameter or invalid state for operation.")
    case errSecMissingEntitlement:
      return (.invalidParameters, "Internal error when a required entitlement isn't present.")
    case errSecUserCanceled:
      return (.authCanceled, "User canceled the operation.")
    case errSecAuthFailed:
      return (.authError, "Authentication failed.")
    case errSecInteractionNotAllowed:
      return (.authInteractionNotAllowed, "User interaction is not allowed.")
    default:
      let fallback = SecCopyErrorMessageString(status, nil) as String? ?? "Keychain error (\(status))."
      return (.internalError, fallback)
    }
  }
}
