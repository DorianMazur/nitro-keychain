package com.margelo.nitro.keychain

internal object KeychainAccessControl {
  const val NONE = "None"
  const val USER_PRESENCE = "UserPresence"
  const val BIOMETRY_ANY = "BiometryAny"
  const val BIOMETRY_CURRENT_SET = "BiometryCurrentSet"
  const val DEVICE_PASSCODE = "DevicePasscode"
  const val APPLICATION_PASSWORD = "ApplicationPassword"
  const val BIOMETRY_ANY_OR_DEVICE_PASSCODE = "BiometryAnyOrDevicePasscode"
  const val BIOMETRY_CURRENT_SET_OR_DEVICE_PASSCODE = "BiometryCurrentSetOrDevicePasscode"
}

internal object KeychainErrors {
  // Authentication errors
  const val E_PASSCODE_NOT_SET = "E_PASSCODE_NOT_SET"
  const val E_BIOMETRIC_NOT_ENROLLED = "E_BIOMETRIC_NOT_ENROLLED"
  const val E_BIOMETRIC_TIMEOUT = "E_BIOMETRIC_TIMEOUT"
  const val E_BIOMETRIC_LOCKOUT = "E_BIOMETRIC_LOCKOUT"
  const val E_BIOMETRIC_LOCKOUT_PERMANENT = "E_BIOMETRIC_LOCKOUT_PERMANENT"
  const val E_BIOMETRIC_TEMPORARILY_UNAVAILABLE = "E_BIOMETRIC_TEMPORARILY_UNAVAILABLE"
  const val E_BIOMETRIC_UNAVAILABLE = "E_BIOMETRIC_UNAVAILABLE"
  const val E_BIOMETRIC_VENDOR_ERROR = "E_BIOMETRIC_VENDOR_ERROR"
  const val E_AUTH_INTERACTION_NOT_ALLOWED = "E_AUTH_INTERACTION_NOT_ALLOWED"
  const val E_AUTH_INVALIDATED = "E_AUTH_INVALIDATED"
  const val E_AUTH_CANCELED = "E_AUTH_CANCELED"
  const val E_AUTH_ERROR = "E_AUTH_ERROR"

  // Misc errors
  const val E_INVALID_PARAMETERS = "E_INVALID_PARAMETERS"
  const val E_STORAGE_ACCESS_ERROR = "E_STORAGE_ACCESS_ERROR"
  const val E_INTERNAL_ERROR = "E_INTERNAL_ERROR"

  fun format(code: String, message: String?): String {
    val clean = message?.takeIf { it.isNotBlank() } ?: code
    return "[$code] $clean"
  }
}

internal object KnownCiphers {
  const val AES_CBC = "KeystoreAESCBC"
  const val AES_GCM = "KeystoreAESGCM"
  const val AES_GCM_NO_AUTH = "KeystoreAESGCM_NoAuth"
  const val RSA = "KeystoreRSAECB"
}
