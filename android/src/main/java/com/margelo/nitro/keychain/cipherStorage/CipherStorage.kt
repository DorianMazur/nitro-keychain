package com.margelo.nitro.keychain.cipherStorage

import com.margelo.nitro.keychain.SecurityLevel
import com.margelo.nitro.keychain.exceptions.KeyStoreAccessException
import com.margelo.nitro.keychain.exceptions.KeychainException
import com.margelo.nitro.keychain.resultHandler.ResultHandler
import java.security.Key
import java.util.UUID

internal interface CipherStorage {
  abstract class CipherResult<T>(val username: T, val password: T)

  /**
   * The Keystore alias a write encrypts with. [existing] is a validated key that a committed
   * credential already uses. [generated] records whether this write created the key, so the
   * caller can remove it when the write does not commit.
   */
  class KeyForWrite(val alias: String, val existing: Key? = null) {
    var generated = false

    companion object {
      // The format of react-native-keychain's replacement aliases (oblador/react-native-keychain#837,
      // merged after 11.0.0). Released versions of both libraries do not create these aliases.
      private const val REPLACEMENT_PREFIX = "RNKeychain-replacement-"
      private val REPLACEMENT_ALIAS = Regex(
        "^$REPLACEMENT_PREFIX[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
      )

      fun replacement() = KeyForWrite("$REPLACEMENT_PREFIX${UUID.randomUUID()}")

      /** Only aliases in this format are owned by the record that names them. */
      fun isReplacementAlias(alias: String): Boolean = REPLACEMENT_ALIAS.matches(alias)
    }
  }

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
    keyForWrite: KeyForWrite,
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

  /** Selects a key for an explicit write without modifying a key that a committed credential uses. */
  fun selectKeyForWrite(alias: String, previousCipher: String?, level: SecurityLevel): KeyForWrite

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
