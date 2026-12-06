package com.margelo.nitro.keychain

import com.margelo.nitro.keychain.cipherStorage.CipherStorage.CipherResult
import com.margelo.nitro.keychain.cipherStorage.CipherStorage.EncryptionResult

internal interface PrefsStorageBase {
  /**
   * The cipher and Keystore alias of a stored credential. A null [keyAlias] means the key uses the
   * service or server name, or the cipher's default alias for an empty service.
   */
  data class KeyReference(val cipherStorageName: String, val keyAlias: String?)

  class ResultSet(
    val cipherStorageName: String,
    usernameBytes: ByteArray?,
    passwordBytes: ByteArray?,
    val authenticators: Int? = null,
    val keyAlias: String? = null,
  ) : CipherResult<ByteArray?>(usernameBytes, passwordBytes)

  suspend fun getEncryptedEntry(service: String): ResultSet?

  /**
   * Reads the key reference of a complete record without decoding its ciphertext. Returns null
   * when the record is absent, incomplete or names an alias that is not a replacement alias.
   */
  suspend fun getKeyReference(service: String): KeyReference?

  /** Whether the `:u`, `:p` and `:c` fields are all stored, without validating them. */
  suspend fun hasEntry(service: String): Boolean

  suspend fun getAllServices(): Set<String>

  suspend fun getInternetServers(includeLegacy: Boolean): Set<String>

  suspend fun removeEntry(service: String)

  suspend fun storeEncryptedEntry(
    service: String,
    encryptionResult: EncryptionResult,
    authenticators: Int? = null,
    credentialKind: String? = null,
    keyAlias: String? = null,
  )

  companion object {
    const val KEYCHAIN_DATA = "RN_KEYCHAIN"

    fun getKeyForUsername(service: String): String = "$service:u"

    fun getKeyForPassword(service: String): String = "$service:p"

    fun getKeyForCipherStorage(service: String): String = "$service:c"

    fun isKeyForCipherStorage(key: String): Boolean = key.endsWith(":c")
  }
}
