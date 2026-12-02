package com.margelo.nitro.keychain.resultHandler

import com.margelo.nitro.keychain.KeychainErrors
import com.margelo.nitro.keychain.cipherStorage.CipherStorage.DecryptionResult
import com.margelo.nitro.keychain.cipherStorage.CipherStorage.EncryptionResult
import com.margelo.nitro.keychain.exceptions.KeychainException

internal class ResultHandlerNonInteractive : ResultHandler {
  override var decryptionResult: DecryptionResult? = null
  override var encryptionResult: EncryptionResult? = null
  override var error: Throwable? = null

  override fun askAccessPermissions(context: CryptoContext) {
    val failure = KeychainException(
      "Interactive authentication required but unavailable.",
      KeychainErrors.E_AUTH_INTERACTION_NOT_ALLOWED
    )
    when (context.operation) {
      CryptoOperation.ENCRYPT -> onEncrypt(null, failure)
      CryptoOperation.DECRYPT -> onDecrypt(null, failure)
    }
  }

  override fun onDecrypt(decryptionResult: DecryptionResult?, error: Throwable?) {
    this.decryptionResult = decryptionResult
    this.error = error
  }

  override fun onEncrypt(encryptionResult: EncryptionResult?, error: Throwable?) {
    this.encryptionResult = encryptionResult
    this.error = error
  }

  override fun waitResult() {
    // Synchronous non-interactive execution; no waiting needed.
  }
}
