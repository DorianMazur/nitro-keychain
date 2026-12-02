package com.margelo.nitro.keychain

import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import com.margelo.nitro.keychain.exceptions.KeychainException

internal object AuthenticationPolicy {
  private fun requested(accessControl: String?, sdk: Int): Int? = when (accessControl) {
    KeychainAccessControl.BIOMETRY_ANY,
    KeychainAccessControl.BIOMETRY_CURRENT_SET -> BIOMETRIC_STRONG
    KeychainAccessControl.DEVICE_PASSCODE -> DEVICE_CREDENTIAL
    KeychainAccessControl.USER_PRESENCE,
    KeychainAccessControl.BIOMETRY_ANY_OR_DEVICE_PASSCODE,
    KeychainAccessControl.BIOMETRY_CURRENT_SET_OR_DEVICE_PASSCODE ->
      if (sdk >= 30) BIOMETRIC_STRONG or DEVICE_CREDENTIAL else BIOMETRIC_STRONG
    else -> null
  }

  // Older entries do not record a prompt policy. Authenticated keys created by
  // this library allow both authenticators on API 30+. Earlier versions cannot
  // express that combination consistently, so retain strong biometric prompts.
  private fun legacy(sdk: Int): Int =
    if (sdk >= 30) BIOMETRIC_STRONG or DEVICE_CREDENTIAL else BIOMETRIC_STRONG

  fun forWrite(accessControl: String?, requiresAuth: Boolean, sdk: Int): Int? =
    if (requiresAuth) requested(accessControl, sdk) ?: legacy(sdk) else null

  fun forRead(accessControl: String?, stored: Int?, requiresAuth: Boolean, sdk: Int): Int? {
    if (!requiresAuth) return null
    val allowed = stored ?: legacy(sdk)
    val req = requested(accessControl, sdk) ?: return allowed
    // A read may narrow a saved policy, but cannot silently broaden it.
    val intersection = allowed and req
    if (intersection == 0) {
      throw KeychainException(
        "Requested authentication does not match the stored credential policy",
        KeychainErrors.E_INVALID_PARAMETERS
      )
    }
    return intersection
  }
}
