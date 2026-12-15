package com.margelo.nitro.keychain.cipherStorage

import android.annotation.SuppressLint
import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.UserNotAuthenticatedException
import android.util.Log
import com.margelo.nitro.keychain.DeviceAvailability
import com.margelo.nitro.keychain.KeychainErrors
import com.margelo.nitro.keychain.SecurityLevel
import com.margelo.nitro.keychain.cipherStorage.CipherStorage.KeyForWrite
import com.margelo.nitro.keychain.exceptions.KeyStoreAccessException
import com.margelo.nitro.keychain.exceptions.KeychainException
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.nio.charset.Charset
import java.security.GeneralSecurityException
import java.security.Key
import java.security.KeyStore
import java.security.KeyStoreException
import java.security.NoSuchAlgorithmException
import java.security.ProviderException
import java.util.Collections
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.CipherOutputStream
import javax.crypto.NoSuchPaddingException

internal abstract class CipherStorageBase(protected val applicationContext: Context) : CipherStorage {
  protected val LOG_TAG: String = this::class.java.simpleName

  companion object {
    const val KEYSTORE_TYPE = "AndroidKeyStore"
    val UTF8: Charset = Charset.forName("UTF-8")

    fun getDefaultAliasIfEmpty(service: String?, fallback: String): String {
      return if (service.isNullOrEmpty()) fallback else service
    }
  }

  @Volatile
  protected var cachedKeyStore: KeyStore? = null

  override fun securityLevel(): SecurityLevel = SecurityLevel.SECURE_HARDWARE

  override fun getCapabilityLevel(): Int {
    return (1000 * if (isAuthSupported()) 1 else 0) + getMinSupportedApiLevel()
  }

  override fun getDefaultAliasServiceName(): String = getCipherStorageName()

  override fun removeKey(alias: String) {
    val safeAlias = getDefaultAliasIfEmpty(alias, getDefaultAliasServiceName())
    val ks = getKeyStoreAndLoad()
    try {
      if (ks.containsAlias(safeAlias)) {
        ks.deleteEntry(safeAlias)
      }
    } catch (_: GeneralSecurityException) {
      // KeyStore not loaded
    }
  }

  override fun getAllKeys(): Set<String> {
    val ks = getKeyStoreAndLoad()
    try {
      return HashSet(Collections.list(ks.aliases()))
    } catch (e: KeyStoreException) {
      throw KeyStoreAccessException("Error accessing aliases in keystore", e)
    }
  }

  @Throws(GeneralSecurityException::class)
  protected abstract fun getKeyGenSpecBuilder(alias: String): KeyGenParameterSpec.Builder

  @Throws(GeneralSecurityException::class)
  protected abstract fun getKeyInfo(key: Key): KeyInfo

  @Throws(GeneralSecurityException::class)
  protected abstract fun generateKey(spec: KeyGenParameterSpec): Key

  protected abstract fun getEncryptionAlgorithm(): String

  protected abstract fun getEncryptionTransformation(): String

  @Throws(NoSuchAlgorithmException::class, NoSuchPaddingException::class)
  fun getCachedInstance(): Cipher = CipherCache.getCipher(getEncryptionTransformation())

  @Throws(KeychainException::class)
  protected fun throwIfInsufficientLevel(level: SecurityLevel) {
    if (!securityLevel().satisfiesSafetyThreshold(level)) {
      throw KeychainException(
        "Insufficient security level (wants $level; got ${securityLevel()})",
        KeychainErrors.E_INVALID_PARAMETERS
      )
    }
  }

  private fun hasAlias(alias: String): Boolean {
    val keyStore = getKeyStoreAndLoad()
    return try {
      keyStore.containsAlias(alias)
    } catch (e: GeneralSecurityException) {
      throw KeyStoreAccessException("Could not check Keystore alias", e)
    } catch (e: ProviderException) {
      throw KeyStoreAccessException("Could not check Keystore alias", e)
    }
  }

  private fun lookupKey(alias: String): Key? {
    val keyStore = getKeyStoreAndLoad()
    return try {
      keyStore.getKey(alias, null)
    } catch (e: GeneralSecurityException) {
      // Android can report a temporary provider failure as UnrecoverableKeyException or
      // KeyStoreException. Neither shows that the key is gone.
      throw KeyStoreAccessException("Could not retrieve the Keystore key", e)
    } catch (e: ProviderException) {
      throw KeyStoreAccessException("Could not retrieve the Keystore key", e)
    }
  }

  /** Reads key metadata, reporting a failed inspection as a Keystore access failure. */
  @Throws(KeyStoreAccessException::class)
  private fun inspectKey(key: Key): KeyInfo {
    return try {
      getKeyInfo(key)
    } catch (e: GeneralSecurityException) {
      throw KeyStoreAccessException("Could not inspect Keystore key configuration", e)
    } catch (e: ProviderException) {
      throw KeyStoreAccessException("Could not inspect Keystore key configuration", e)
    }
  }

  /** Returns the key of a stored credential. Reads never create, replace or delete keys. */
  @Throws(GeneralSecurityException::class)
  protected fun getExistingKey(safeAlias: String): Key {
    val key = lookupKey(safeAlias)
      ?: throw KeyStoreAccessException("No Keystore key for the stored credential")
    if (!isKeyAlgorithmSupported(key, getEncryptionAlgorithm())) {
      throw KeyStoreAccessException("Keystore key does not match the stored credential")
    }
    return key
  }

  override fun selectKeyForWrite(
    alias: String,
    previousCipher: String?,
    level: SecurityLevel
  ): KeyForWrite {
    if (previousCipher == null || previousCipher == getCipherStorageName()) {
      val safeAlias = getDefaultAliasIfEmpty(alias, getDefaultAliasServiceName())
      try {
        if (previousCipher == null) {
          // Check alias presence, not only getKey(), so non-key entries (such as certificates)
          // are never overwritten.
          if (!hasAlias(safeAlias)) return KeyForWrite(alias)
        } else {
          val key = lookupKey(safeAlias)
          if (key != null && matchesWriteOptions(key, level)) {
            return KeyForWrite(alias, key)
          }
        }
      } catch (_: GeneralSecurityException) {
        // An explicit save can stage a new key even when Android cannot classify the old one.
      } catch (_: ProviderException) {
        // Some Keystore providers report the same lookup or metadata failure at runtime.
      }
    }
    // A different cipher, a missing or unsuitable saved key, or an alias that no entry of this
    // service owns all require a separate key until the new credential is committed.
    return KeyForWrite.replacement()
  }

  private fun matchesWriteOptions(key: Key, level: SecurityLevel): Boolean =
    isKeyAlgorithmSupported(key, getEncryptionAlgorithm()) &&
      (level != SecurityLevel.SECURE_HARDWARE || validateKeySecurityLevel(level, key))

  /** Returns the selected key, or generates it. Never replaces or adopts an existing entry. */
  @Throws(GeneralSecurityException::class)
  protected fun getOrCreateKey(selected: KeyForWrite, safeAlias: String, level: SecurityLevel): Key {
    selected.existing?.let { return it }
    if (hasAlias(safeAlias)) {
      throw KeyStoreAccessException("Existing Keystore entry already occupies the target alias")
    }
    return generateKeyAndStoreUnderAlias(safeAlias, level, selected)
  }

  @Throws(GeneralSecurityException::class)
  protected fun validateKeySecurityLevel(level: SecurityLevel, key: Key): Boolean {
    return getSecurityLevel(key).satisfiesSafetyThreshold(level)
  }

  @Suppress("deprecation")
  @Throws(GeneralSecurityException::class)
  protected fun getSecurityLevel(key: Key): SecurityLevel {
    val keyInfo = inspectKey(key)
    val insideSecureHardware = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      keyInfo.securityLevel == android.security.keystore.KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT ||
        keyInfo.securityLevel == android.security.keystore.KeyProperties.SECURITY_LEVEL_STRONGBOX
    } else {
      keyInfo.isInsideSecureHardware
    }
    return if (insideSecureHardware) SecurityLevel.SECURE_HARDWARE else SecurityLevel.SECURE_SOFTWARE
  }

  @Throws(KeyStoreAccessException::class)
  fun getKeyStoreAndLoad(): KeyStore {
    val existing = cachedKeyStore
    if (existing != null) return existing
    return synchronized(this) {
      cachedKeyStore ?: try {
        val keyStore = KeyStore.getInstance(KEYSTORE_TYPE)
        keyStore.load(null)
        cachedKeyStore = keyStore
        keyStore
      } catch (fail: Throwable) {
        throw KeyStoreAccessException("Could not access Keystore", fail)
      }
    }
  }

  @Throws(IOException::class, GeneralSecurityException::class)
  open fun encryptString(key: Key, value: String): ByteArray {
    return encryptString(key, value, Defaults.encrypt)
  }

  @Throws(IOException::class, GeneralSecurityException::class)
  open fun decryptBytes(key: Key, bytes: ByteArray): String {
    return decryptBytes(key, bytes, Defaults.decrypt)
  }

  @Throws(IOException::class, GeneralSecurityException::class)
  protected fun encryptString(
    key: Key,
    value: String,
    handler: EncryptStringHandler?
  ): ByteArray {
    val cipher = getCachedInstance()
    ByteArrayOutputStream().use { output ->
      if (handler != null) {
        handler.initialize(cipher, key, output)
        output.flush()
      }
      CipherOutputStream(output, cipher).use { encrypt ->
        encrypt.write(value.toByteArray(UTF8))
      }
      return output.toByteArray()
    }
  }

  @SuppressLint("NewApi")
  @Throws(GeneralSecurityException::class, IOException::class, KeychainException::class)
  protected open fun decryptBytes(
    key: Key,
    bytes: ByteArray,
    handler: DecryptBytesHandler?
  ): String {
    val cipher = getCachedInstance()
    ByteArrayInputStream(bytes).use { input ->
      ByteArrayOutputStream().use { output ->
        handler?.initialize(cipher, key, input)
        try {
          val decrypted = cipher.doFinal(input.readBytes())
          output.write(decrypted)
        } catch (e: Exception) {
          when {
            e is UserNotAuthenticatedException -> throw e
            e.cause is android.security.KeyStoreException &&
              e.cause?.message?.contains("Key user not authenticated") == true -> {
              throw UserNotAuthenticatedException()
            }
            e is AEADBadTagException -> {
              throw KeychainException(
                "Decryption failed: Authentication tag verification failed.",
                e
              )
            }
            else -> throw e
          }
        }
        return String(output.toByteArray(), UTF8)
      }
    }
  }

  @Throws(GeneralSecurityException::class)
  private fun generateKeyAndStoreUnderAlias(
    alias: String,
    requiredLevel: SecurityLevel,
    selected: KeyForWrite
  ): Key {
    var secretKey: Key? = null
    val supportsStrongBox = DeviceAvailability.isStrongboxAvailable(applicationContext)

    if (supportsStrongBox) {
      try {
        secretKey = tryGenerateStrongBoxSecurityKey(alias)
      } catch (ex: GeneralSecurityException) {
        Log.w(LOG_TAG, "StrongBox security storage is not available.", ex)
      } catch (ex: ProviderException) {
        Log.w(LOG_TAG, "StrongBox security storage is not available.", ex)
      }
    }

    if (secretKey == null) {
      secretKey = tryGenerateRegularSecurityKey(alias)
    }

    val generated = requireNotNull(secretKey)
    // The caller removes a generated key when the write does not commit.
    selected.generated = true
    if (!validateKeySecurityLevel(requiredLevel, generated)) {
      throw KeychainException(
        "Cannot generate keys with required security guarantees",
        KeychainErrors.E_INVALID_PARAMETERS
      )
    }
    return generated
  }

  @Throws(GeneralSecurityException::class)
  protected fun isKeyAlgorithmSupported(key: Key, expectedAlgorithm: String): Boolean {
    if (!key.algorithm.equals(expectedAlgorithm, ignoreCase = true)) {
      return false
    }
    // A failed inspection does not show that the key is unusable.
    val keyInfo = inspectKey(key)
    if (keyInfo.isUserAuthenticationRequired != isAuthSupported()) return false
    val expectedBlockMode = getEncryptionTransformation().split("/")[1]
    return keyInfo.blockModes.any { mode -> mode.equals(expectedBlockMode, ignoreCase = true) }
  }

  @Throws(GeneralSecurityException::class)
  protected fun tryGenerateRegularSecurityKey(alias: String): Key {
    return generateKey(getKeyGenSpecBuilder(alias).build())
  }

  @Throws(GeneralSecurityException::class)
  protected fun tryGenerateStrongBoxSecurityKey(alias: String): Key {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
      throw KeyStoreAccessException(
        "StrongBox security keystore requires Android 12 (API 31) or higher."
      )
    }
    return generateKey(getKeyGenSpecBuilder(alias).setIsStrongBoxBacked(true).build())
  }

  object Defaults {
    val encrypt = EncryptStringHandler { cipher, key, _ ->
      cipher.init(Cipher.ENCRYPT_MODE, key)
    }
    val decrypt = DecryptBytesHandler { cipher, key, _ ->
      cipher.init(Cipher.DECRYPT_MODE, key)
    }
  }

  fun interface EncryptStringHandler {
    @Throws(GeneralSecurityException::class, IOException::class)
    fun initialize(cipher: Cipher, key: Key, output: OutputStream)
  }

  fun interface DecryptBytesHandler {
    @Throws(GeneralSecurityException::class, IOException::class)
    fun initialize(cipher: Cipher, key: Key, input: InputStream)
  }
}
