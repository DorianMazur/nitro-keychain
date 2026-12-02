package com.margelo.nitro.keychain.cipherStorage

import com.margelo.nitro.keychain.SecurityLevel
import com.margelo.nitro.keychain.exceptions.KeyStoreAccessException
import com.margelo.nitro.keychain.exceptions.KeychainException
import com.margelo.nitro.keychain.resultHandler.ResultHandler

internal interface CipherStorage {
  abstract class CipherResult<T>(val username: T, val password: T)

  class EncryptionResult(
    username: ByteArray,
    password: ByteArray,
    val cipherName: String
  ) : CipherResult<ByteArray>(username, password) {
    constructor(
      username: ByteArray,
      password: ByteArray,
      cipherStorage: CipherStorage
    ) : this(username, password, cipherStorage.getCipherStorageName())
  }

  class DecryptionResult(
    username: String,
    password: String,
    private val securityLevel: SecurityLevel = SecurityLevel.ANY
  ) : CipherResult<String>(username, password) {
    fun getSecurityLevel(): SecurityLevel = securityLevel
  }

  @Throws(KeychainException::class)
  fun encrypt(
    handler: ResultHandler,
    alias: String,
    username: String,
    password: String,
    level: SecurityLevel
  )

  @Throws(KeychainException::class)
  fun decrypt(
    handler: ResultHandler,
    alias: String,
    username: ByteArray,
    password: ByteArray,
    level: SecurityLevel
  )

  @Throws(KeyStoreAccessException::class)
  fun removeKey(alias: String)

  @Throws(KeyStoreAccessException::class)
  fun getAllKeys(): Set<String>

  fun getCipherStorageName(): String

  fun getMinSupportedApiLevel(): Int

  fun securityLevel(): SecurityLevel

  fun isAuthSupported(): Boolean

  fun getCapabilityLevel(): Int

  fun getDefaultAliasServiceName(): String
}
