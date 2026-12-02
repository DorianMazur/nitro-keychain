/**
 * When a keychain item is accessible (iOS).
 */
export enum ACCESSIBLE {
  /** The data in the keychain item can be accessed only while the device is unlocked by the user. */
  WHEN_UNLOCKED = 'AccessibleWhenUnlocked',
  /** The data in the keychain item cannot be accessed after a restart until the device has been unlocked once by the user. */
  AFTER_FIRST_UNLOCK = 'AccessibleAfterFirstUnlock',
  /** The data in the keychain item can always be accessed regardless of whether the device is locked. */
  ALWAYS = 'AccessibleAlways',
  /** The data in the keychain can only be accessed when the device is unlocked. Only available if a passcode is set on the device. Items with this attribute never migrate to a new device. */
  WHEN_PASSCODE_SET_THIS_DEVICE_ONLY = 'AccessibleWhenPasscodeSetThisDeviceOnly',
  /** The data in the keychain item can be accessed only while the device is unlocked by the user. Items with this attribute do not migrate to a new device. */
  WHEN_UNLOCKED_THIS_DEVICE_ONLY = 'AccessibleWhenUnlockedThisDeviceOnly',
  /** The data in the keychain item cannot be accessed after a restart until the device has been unlocked once by the user. Items with this attribute do not migrate to a new device. */
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY = 'AccessibleAfterFirstUnlockThisDeviceOnly',
}

/**
 * Access control constraints for stored credentials.
 */
export enum ACCESS_CONTROL {
  /** Constraint to access an item with either biometry or passcode. */
  USER_PRESENCE = 'UserPresence',
  /** Constraint to access an item with biometry for any enrolled biometric. */
  BIOMETRY_ANY = 'BiometryAny',
  /** Constraint to access an item with biometry for currently enrolled biometrics. */
  BIOMETRY_CURRENT_SET = 'BiometryCurrentSet',
  /** Constraint to access an item with the device passcode. */
  DEVICE_PASSCODE = 'DevicePasscode',
  /** Constraint to use an application-provided password for data encryption key generation. */
  APPLICATION_PASSWORD = 'ApplicationPassword',
  /** Constraint to access an item with biometry for any enrolled biometric or device passcode. */
  BIOMETRY_ANY_OR_DEVICE_PASSCODE = 'BiometryAnyOrDevicePasscode',
  /** Constraint to access an item with biometry for currently enrolled biometrics or device passcode. */
  BIOMETRY_CURRENT_SET_OR_DEVICE_PASSCODE = 'BiometryCurrentSetOrDevicePasscode',
}

/**
 * Supported authentication types.
 */
export enum AUTHENTICATION_TYPE {
  /** Device owner is authenticated by biometry or device passcode. */
  DEVICE_PASSCODE_OR_BIOMETRICS = 'AuthenticationWithBiometricsDevicePasscode',
  /** Device owner is authenticated using a biometric method. */
  BIOMETRICS = 'AuthenticationWithBiometrics',
}

/**
 * Security levels for Android Keystore storage.
 */
export enum SECURITY_LEVEL {
  /** Requires the key to be stored in the Android Keystore, separate from the encrypted data. */
  SECURE_SOFTWARE = 'SECURE_SOFTWARE',
  /** Requires the key to be stored in secure hardware (TEE or StrongBox). */
  SECURE_HARDWARE = 'SECURE_HARDWARE',
  /** No security guarantees needed (default value). */
  ANY = 'ANY',
}

/**
 * Biometry types supported by the device.
 */
export enum BIOMETRY_TYPE {
  TOUCH_ID = 'TouchID',
  FACE_ID = 'FaceID',
  OPTIC_ID = 'OpticID',
  FINGERPRINT = 'Fingerprint',
  FACE = 'Face',
  IRIS = 'Iris',
}

/**
 * Cryptographic storage implementations on Android.
 */
export enum STORAGE_TYPE {
  /**
   * AES encryption in CBC mode (legacy/deprecated; kept for reading migrated entries).
   * @deprecated Use AES_GCM_NO_AUTH instead.
   */
  AES_CBC = 'KeystoreAESCBC',
  /** AES-GCM encryption without user authentication. */
  AES_GCM_NO_AUTH = 'KeystoreAESGCM_NoAuth',
  /** AES-GCM encryption requiring user authentication. */
  AES_GCM = 'KeystoreAESGCM',
  /** RSA-ECB encryption requiring user authentication. */
  RSA = 'KeystoreRSAECB',
}

/**
 * Standardized, language-independent keychain error codes returned on `error.code`.
 */
export enum ERROR_CODE {
  PASSCODE_NOT_SET = 'E_PASSCODE_NOT_SET',
  BIOMETRIC_NOT_ENROLLED = 'E_BIOMETRIC_NOT_ENROLLED',
  BIOMETRIC_TIMEOUT = 'E_BIOMETRIC_TIMEOUT',
  BIOMETRIC_LOCKOUT = 'E_BIOMETRIC_LOCKOUT',
  BIOMETRIC_LOCKOUT_PERMANENT = 'E_BIOMETRIC_LOCKOUT_PERMANENT',
  BIOMETRIC_TEMPORARILY_UNAVAILABLE = 'E_BIOMETRIC_TEMPORARILY_UNAVAILABLE',
  BIOMETRIC_UNAVAILABLE = 'E_BIOMETRIC_UNAVAILABLE',
  BIOMETRIC_VENDOR_ERROR = 'E_BIOMETRIC_VENDOR_ERROR',
  AUTH_INTERACTION_NOT_ALLOWED = 'E_AUTH_INTERACTION_NOT_ALLOWED',
  AUTH_INVALIDATED = 'E_AUTH_INVALIDATED',
  AUTH_CANCELED = 'E_AUTH_CANCELED',
  AUTH_ERROR = 'E_AUTH_ERROR',
  INVALID_PARAMETERS = 'E_INVALID_PARAMETERS',
  STORAGE_ACCESS_ERROR = 'E_STORAGE_ACCESS_ERROR',
  INTERNAL_ERROR = 'E_INTERNAL_ERROR',
}
