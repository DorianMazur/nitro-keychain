package com.margelo.nitro.keychain.resultHandler

import com.margelo.nitro.keychain.cipherStorage.CipherStorage.DecryptionResult
import com.margelo.nitro.keychain.cipherStorage.CipherStorage.EncryptionResult
import java.security.Key

internal interface ResultHandler {
  fun askAccessPermissions(context: CryptoContext)

  fun onDecrypt(decryptionResult: DecryptionResult?, error: Throwable?)

  fun onEncrypt(encryptionResult: EncryptionResult?, error: Throwable?)

  val encryptionResult: EncryptionResult?

  val decryptionResult: DecryptionResult?

  val error: Throwable?

  fun waitResult()
}

internal data class CryptoContext(
  val alias: String,
  val key: Key,
  val password: ByteArray,
  val username: ByteArray,
  val operation: CryptoOperation
)

internal enum class CryptoOperation {
  ENCRYPT,
  DECRYPT
}
