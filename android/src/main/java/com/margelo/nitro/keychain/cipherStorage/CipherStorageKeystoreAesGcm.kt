package com.margelo.nitro.keychain.cipherStorage

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.security.keystore.UserNotAuthenticatedException
import android.util.Log
import com.margelo.nitro.keychain.KnownCiphers
import com.margelo.nitro.keychain.SecurityLevel
import com.margelo.nitro.keychain.exceptions.KeychainException
import com.margelo.nitro.keychain.resultHandler.CryptoContext
import com.margelo.nitro.keychain.resultHandler.CryptoOperation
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
import javax.crypto.spec.GCMParameterSpec

internal class CipherStorageKeystoreAesGcm(
  context: Context,
  private val requiresAuth: Boolean
) : CipherStorageBase(context) {

  companion object {
    const val ALGORITHM_AES = KeyProperties.KEY_ALGORITHM_AES
    const val BLOCK_MODE_GCM = KeyProperties.BLOCK_MODE_GCM
    const val PADDING_NONE = KeyProperties.ENCRYPTION_PADDING_NONE
    const val ENCRYPTION_TRANSFORMATION = "$ALGORITHM_AES/$BLOCK_MODE_GCM/$PADDING_NONE"
    const val ENCRYPTION_KEY_SIZE = 256
  }

  override fun getCipherStorageName(): String = when (requiresAuth) {
    true -> KnownCiphers.AES_GCM
    false -> KnownCiphers.AES_GCM_NO_AUTH
  }

  override fun getMinSupportedApiLevel(): Int = Build.VERSION_CODES.M

  override fun securityLevel(): SecurityLevel = SecurityLevel.SECURE_HARDWARE

  override fun isAuthSupported(): Boolean = requiresAuth

  override fun getEncryptionAlgorithm(): String = ALGORITHM_AES

  override fun getEncryptionTransformation(): String = ENCRYPTION_TRANSFORMATION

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
    var key: Key? = null

    try {
      key = extractGeneratedKey(safeAlias, level, retries)
      val result = CipherStorage.EncryptionResult(
        encryptString(key, username),
        encryptString(key, password),
        this
      )
      handler.onEncrypt(result, null)
    } catch (ex: UserNotAuthenticatedException) {
      Log.d(LOG_TAG, "Unlock of keystore is needed.")
      val context = CryptoContext(
        safeAlias,
        key!!,
        password.toByteArray(UTF8),
        username.toByteArray(UTF8),
        CryptoOperation.ENCRYPT
      )
      handler.askAccessPermissions(context)
    } catch (fail: Throwable) {
      handler.onEncrypt(null, fail)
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
    var key: Key? = null

    try {
      key = extractGeneratedKey(safeAlias, level, retries)
      val results = CipherStorage.DecryptionResult(
        decryptBytes(key, username),
        decryptBytes(key, password)
      )
      handler.onDecrypt(results, null)
    } catch (ex: UserNotAuthenticatedException) {
      Log.d(LOG_TAG, "Unlock of keystore is needed.")
      val context = CryptoContext(safeAlias, key!!, password, username, CryptoOperation.DECRYPT)
      handler.askAccessPermissions(context)
    } catch (fail: Throwable) {
      handler.onDecrypt(null, fail)
    }
  }

  @Suppress("deprecation")
  @Throws(GeneralSecurityException::class)
  override fun getKeyGenSpecBuilder(alias: String): KeyGenParameterSpec.Builder {
    val purposes = KeyProperties.PURPOSE_DECRYPT or KeyProperties.PURPOSE_ENCRYPT
    val validityDuration = 5
    val builder = KeyGenParameterSpec.Builder(alias, purposes)
      .setBlockModes(BLOCK_MODE_GCM)
      .setEncryptionPaddings(PADDING_NONE)
      .setRandomizedEncryptionRequired(true)
      .setKeySize(ENCRYPTION_KEY_SIZE)

    if (requiresAuth) {
      builder.setUserAuthenticationRequired(true)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        builder.setUserAuthenticationParameters(
          validityDuration,
          KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL
        )
      } else {
        builder.setUserAuthenticationValidityDurationSeconds(validityDuration)
      }
    }

    return builder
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

  object IV {
    const val IV_LENGTH = 12
    const val TAG_LENGTH = 128

    val encrypt = EncryptStringHandler { cipher, key, output ->
      cipher.init(Cipher.ENCRYPT_MODE, key)
      val iv = cipher.iv
      output.write(iv, 0, iv.size)
    }

    val decrypt = DecryptBytesHandler { cipher, key, input ->
      val iv = ByteArray(IV_LENGTH)
      val result = input.read(iv, 0, IV_LENGTH)
      if (result != IV_LENGTH) throw IOException("Input stream has insufficient data.")
      val spec = GCMParameterSpec(TAG_LENGTH, iv)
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
