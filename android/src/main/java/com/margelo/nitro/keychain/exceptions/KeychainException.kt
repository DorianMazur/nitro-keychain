package com.margelo.nitro.keychain.exceptions

import android.security.keystore.KeyPermanentlyInvalidatedException
import com.margelo.nitro.keychain.KeychainErrors
import java.security.GeneralSecurityException

internal class KeychainException : GeneralSecurityException {
  val errorCode: String

  constructor(message: String?) : super(message) {
    this.errorCode = KeychainErrors.E_INTERNAL_ERROR
  }

  constructor(message: String?, errorCode: String) : super(message) {
    this.errorCode = errorCode
  }

  constructor(message: String?, t: Throwable?) : super(message, t) {
    this.errorCode = when (t) {
      is KeyPermanentlyInvalidatedException -> KeychainErrors.E_AUTH_INVALIDATED
      is KeychainException -> t.errorCode
      else -> KeychainErrors.E_INTERNAL_ERROR
    }
  }
}
