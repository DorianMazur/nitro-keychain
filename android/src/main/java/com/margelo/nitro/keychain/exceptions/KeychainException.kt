package com.margelo.nitro.keychain.exceptions

import android.security.keystore.KeyPermanentlyInvalidatedException
import com.margelo.nitro.keychain.KeychainErrors
import java.security.GeneralSecurityException

internal fun Throwable.isPermanentlyInvalidated(): Boolean =
  generateSequence(this) { it.cause }.any { it is KeyPermanentlyInvalidatedException }

/** The key of a committed credential failed verification while an explicit save was using it. */
internal class UnusableKeyException(message: String, cause: Throwable) :
  GeneralSecurityException(message, cause)

internal fun Throwable.hasUnusableKey(): Boolean =
  generateSequence(this) { it.cause }.any { it is UnusableKeyException }

internal class KeychainException : GeneralSecurityException {
  val errorCode: String

  constructor(message: String?) : super(message) {
    this.errorCode = KeychainErrors.E_INTERNAL_ERROR
  }

  constructor(message: String?, errorCode: String) : super(message) {
    this.errorCode = errorCode
  }

  constructor(message: String?, t: Throwable?) : super(message, t) {
    this.errorCode = when {
      t?.isPermanentlyInvalidated() == true -> KeychainErrors.E_AUTH_INVALIDATED
      t is KeyStoreAccessException -> KeychainErrors.E_STORAGE_ACCESS_ERROR
      t is KeychainException -> t.errorCode
      else -> KeychainErrors.E_INTERNAL_ERROR
    }
  }
}
