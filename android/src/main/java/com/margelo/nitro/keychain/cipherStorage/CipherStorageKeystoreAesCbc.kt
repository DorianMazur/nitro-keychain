package com.margelo.nitro.keychain.cipherStorage

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import com.margelo.nitro.keychain.KnownCiphers
import com.margelo.nitro.keychain.SecurityLevel
import com.margelo.nitro.keychain.exceptions.KeychainException
import com.margelo.nitro.keychain.resultHandler.ResultHandler
import java.io.IOException
import java.security.GeneralSecurityException
import java.security.Key
import java.security.spec.KeySpec
import java.util.concurrent.atomic.AtomicInteger
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.IvParameterSpec

/**
 * Legacy AES-CBC cipher storage retained for reading credentials migrated from older
 * `react-native-keychain` installations.
 */
internal class CipherStorageKeystoreAesCbc(context: Context) : CipherStorageBase(context) {

  companion object {
    const val ALGORITHM_AES = KeyProperties.KEY_ALGORITHM_AES
    const val BLOCK_MODE_CBC = KeyProperties.BLOCK_MODE_CBC
    const val PADDING_PKCS7 = KeyProperties.ENCRYPTION_PADDING_PKCS7
    const val ENCRYPTION_TRANSFORMATION = "$ALGORITHM_AES/$BLOCK_MODE_CBC/$PADDING_PKCS7"
    const val ENCRYPTION_KEY_SIZE = 256
    const val DEFAULT_SERVICE = "RN_KEYCHAIN_DEFAULT_ALIAS"
  }

  override fun getCipherStorageName(): String = KnownCiphers.AES_CBC

  override fun getMinSupportedApiLevel(): Int = Build.VERSION_CODES.M

  override fun securityLevel(): SecurityLevel = SecurityLevel.SECURE_HARDWARE

  override fun isAuthSupported(): Boolean = false

  override fun getEncryptionAlgorithm(): String = ALGORITHM_AES

  override fun getEncryptionTransformation(): String = ENCRYPTION_TRANSFORMATION

  override fun getDefaultAliasServiceName(): String = DEFAULT_SERVICE

  // Keep capability lower than AES_GCM_NO_AUTH so AES_CBC is never preferred for new writes
  override fun getCapabilityLevel(): Int = getMinSupportedApiLevel() - 1

  @Throws(KeychainException::class)
  override fun encrypt(
    handler: ResultHandler,
    alias: String,
    username: String,
    password: String,
    level: SecurityLevel
  ) {
    throwIfInsufficientLevel(level)

    val safeAlias = getDefaultAliasIfEmpty(alias, getDefaultAliasServiceName())
    val retries = AtomicInteger(1)

    try {
      val key = extractGeneratedKey(safeAlias, level, retries)
      val result = CipherStorage.EncryptionResult(
        encryptString(key, username),
        encryptString(key, password),
        this
      )
      handler.onEncrypt(result, null)
    } catch (fail: Throwable) {
      if (fail is KeychainException) throw fail
      throw KeychainException("Could not encrypt data with alias: $alias: ${fail.message}", fail)
    }
  }

  @Throws(KeychainException::class)
  override fun decrypt(
    handler: ResultHandler,
    alias: String,
    username: ByteArray,
    password: ByteArray,
    level: SecurityLevel
  ) {
    throwIfInsufficientLevel(level)

    val safeAlias = getDefaultAliasIfEmpty(alias, getDefaultAliasServiceName())
    val retries = AtomicInteger(1)

    try {
      val key = extractGeneratedKey(safeAlias, level, retries)
      val results = CipherStorage.DecryptionResult(
        decryptBytes(key, username),
        decryptBytes(key, password),
        getSecurityLevel(key)
      )
      handler.onDecrypt(results, null)
    } catch (e: GeneralSecurityException) {
      throw KeychainException("Could not decrypt data with alias: $alias: ${e.message}", e)
    } catch (fail: Throwable) {
      handler.onDecrypt(null, fail)
    }
  }

  @Throws(GeneralSecurityException::class)
  override fun getKeyGenSpecBuilder(alias: String): KeyGenParameterSpec.Builder {
    val purposes = KeyProperties.PURPOSE_DECRYPT or KeyProperties.PURPOSE_ENCRYPT
    return KeyGenParameterSpec.Builder(alias, purposes)
      .setBlockModes(BLOCK_MODE_CBC)
      .setEncryptionPaddings(PADDING_PKCS7)
      .setRandomizedEncryptionRequired(true)
      .setKeySize(ENCRYPTION_KEY_SIZE)
  }

  @Throws(GeneralSecurityException::class)
  override fun getKeyInfo(key: Key): KeyInfo {
    val factory = SecretKeyFactory.getInstance(key.algorithm, KEYSTORE_TYPE)
    val keySpec: KeySpec = factory.getKeySpec(key as SecretKey, KeyInfo::class.java)
    return keySpec as KeyInfo
  }

  @Throws(GeneralSecurityException::class)
  override fun generateKey(spec: KeyGenParameterSpec): Key {
    val generator = KeyGenerator.getInstance(getEncryptionAlgorithm(), KEYSTORE_TYPE)
    generator.init(spec)
    return generator.generateKey()
  }

  @Throws(GeneralSecurityException::class, IOException::class)
  override fun decryptBytes(
    key: Key,
    bytes: ByteArray,
    handler: DecryptBytesHandler?
  ): String {
    val cipher = getCachedInstance()
    val iv = ByteArray(IV.IV_LENGTH)
    if (IV.IV_LENGTH >= bytes.size) {
      throw IOException("Insufficient length of input data for IV extraction.")
    }
    System.arraycopy(bytes, 0, iv, 0, IV.IV_LENGTH)
    val spec = IvParameterSpec(iv)
    cipher.init(Cipher.DECRYPT_MODE, key, spec)
    val decryptedBytes = cipher.doFinal(bytes, IV.IV_LENGTH, bytes.size - IV.IV_LENGTH)
    return String(decryptedBytes, UTF8)
  }

  object IV {
    const val IV_LENGTH = 16

    val encrypt = EncryptStringHandler { cipher, key, output ->
      cipher.init(Cipher.ENCRYPT_MODE, key)
      val iv = cipher.iv
      output.write(iv, 0, iv.size)
    }

    val decrypt = DecryptBytesHandler { cipher, key, input ->
      val iv = ByteArray(IV_LENGTH)
      val result = input.read(iv, 0, IV_LENGTH)
      if (result != IV_LENGTH) throw IOException("Input stream has insufficient data.")
      val spec = IvParameterSpec(iv)
      cipher.init(Cipher.DECRYPT_MODE, key, spec)
    }
  }

  @Throws(GeneralSecurityException::class, IOException::class)
  override fun encryptString(key: Key, value: String): ByteArray =
    encryptString(key, value, IV.encrypt)

  @Throws(GeneralSecurityException::class, IOException::class)
  override fun decryptBytes(key: Key, bytes: ByteArray): String =
    decryptBytes(key, bytes, IV.decrypt)
}
