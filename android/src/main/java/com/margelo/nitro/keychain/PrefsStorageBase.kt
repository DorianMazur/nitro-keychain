package com.margelo.nitro.keychain

import com.margelo.nitro.keychain.cipherStorage.CipherStorage.CipherResult
import com.margelo.nitro.keychain.cipherStorage.CipherStorage.EncryptionResult

internal interface PrefsStorageBase {
  class ResultSet(
    val cipherStorageName: String,
    usernameBytes: ByteArray?,
    passwordBytes: ByteArray?,
    val authenticators: Int? = null,
  ) : CipherResult<ByteArray?>(usernameBytes, passwordBytes)

  suspend fun getEncryptedEntry(service: String): ResultSet?

  suspend fun getAllServices(): Set<String>

  suspend fun getInternetServers(includeLegacy: Boolean): Set<String>

  suspend fun removeEntry(service: String)

  suspend fun storeEncryptedEntry(
    service: String,
    encryptionResult: EncryptionResult,
    authenticators: Int? = null,
    credentialKind: String? = null,
  )

  companion object {
    const val KEYCHAIN_DATA = "RN_KEYCHAIN"

    fun getKeyForUsername(service: String): String = "$service:u"

    fun getKeyForPassword(service: String): String = "$service:p"

    fun getKeyForCipherStorage(service: String): String = "$service:c"

    fun isKeyForCipherStorage(key: String): Boolean = key.endsWith(":c")
  }
}
