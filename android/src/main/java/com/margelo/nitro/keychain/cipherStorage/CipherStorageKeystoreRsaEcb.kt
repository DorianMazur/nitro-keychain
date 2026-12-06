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
import com.margelo.nitro.keychain.cipherStorage.CipherStorage.KeyForWrite
import com.margelo.nitro.keychain.exceptions.KeyStoreAccessException
import com.margelo.nitro.keychain.exceptions.KeychainException
import com.margelo.nitro.keychain.exceptions.UnusableKeyException
import com.margelo.nitro.keychain.resultHandler.CryptoContext
import com.margelo.nitro.keychain.resultHandler.CryptoOperation
import com.margelo.nitro.keychain.resultHandler.ResultHandler
import java.io.IOException
import java.security.GeneralSecurityException
import java.security.InvalidKeyException
import java.security.Key
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStoreException
import java.security.NoSuchAlgorithmException
import java.security.ProviderException
import java.security.spec.InvalidKeySpecException
import java.security.spec.X509EncodedKeySpec
import javax.crypto.NoSuchPaddingException

internal class CipherStorageKeystoreRsaEcb(context: Context) : CipherStorageBase(context) {

  companion object {
    const val ALGORITHM_RSA: String = KeyProperties.KEY_ALGORITHM_RSA
    const val BLOCK_MODE_ECB: String = KeyProperties.BLOCK_MODE_ECB
    const val PADDING_PKCS1: String = KeyProperties.ENCRYPTION_PADDING_RSA_PKCS1
    const val TRANSFORMATION_RSA_ECB_PKCS1: String =
      "$ALGORITHM_RSA/$BLOCK_MODE_ECB/$PADDING_PKCS1"
    const val ENCRYPTION_KEY_SIZE = 2048
  }

  @Throws(KeychainException::class)
  override fun encrypt(
    handler: ResultHandler,
    keyForWrite: KeyForWrite,
    username: String,
    password: String,
    level: SecurityLevel
  ) {
    throwIfInsufficientLevel(level)

    val safeAlias = getDefaultAliasIfEmpty(keyForWrite.alias, getDefaultAliasServiceName())
    try {
      getOrCreateKey(keyForWrite, safeAlias, level)
      val result = innerEncryptedCredentials(safeAlias, password, username)
      // Public-key encryption can still succeed after Android invalidates the private key.
      // Exercise the private key before committing an overwrite under an existing key pair.
      keyForWrite.existing?.let { existing ->
        try {
          decryptBytes(existing, result.username)
        } catch (_: UserNotAuthenticatedException) {
          // A valid key outside its authentication window still supports a prompt-free save.
        } catch (e: GeneralSecurityException) {
          // The caller retries under a new key instead of committing under an unverified one.
          throw UnusableKeyException("The existing private key failed verification", e)
        } catch (e: ProviderException) {
          throw UnusableKeyException("The existing private key failed verification", e)
        }
      }
      handler.onEncrypt(result, null)
    } catch (fail: Throwable) {
      when (fail) {
        is KeychainException -> throw fail
        is NoSuchAlgorithmException,
        is InvalidKeySpecException,
        is NoSuchPaddingException,
        is InvalidKeyException -> {
          throw KeychainException("Could not encrypt data with alias $safeAlias: ${fail.message}", fail)
        }
        is KeyStoreException,
        is KeyStoreAccessException -> {
          throw KeychainException("Could not access Keystore with alias $safeAlias: ${fail.message}", fail)
        }
        is IOException -> {
          throw KeychainException("I/O error with alias $safeAlias: ${fail.message}", fail)
        }
        else -> {
          throw KeychainException("Unknown error encrypting data with alias $safeAlias: ${fail.message}", fail)
        }
      }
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
    var key: Key? = null

    try {
      key = getExistingKey(safeAlias)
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

  override fun getCipherStorageName(): String = KnownCiphers.RSA

  override fun getMinSupportedApiLevel(): Int = Build.VERSION_CODES.M

  override fun isAuthSupported(): Boolean = true

  override fun getEncryptionAlgorithm(): String = ALGORITHM_RSA

  override fun getEncryptionTransformation(): String = TRANSFORMATION_RSA_ECB_PKCS1

  @Throws(GeneralSecurityException::class, IOException::class)
  private fun innerEncryptedCredentials(
    alias: String,
    password: String,
    username: String
  ): CipherStorage.EncryptionResult {
    val keyStore = getKeyStoreAndLoad()
    val certificate = keyStore.getCertificate(alias)
      ?: throw GeneralSecurityException("Certificate is null for alias $alias")
    val publicKey = certificate.publicKey
    val kf = KeyFactory.getInstance(ALGORITHM_RSA)
    val keySpec = X509EncodedKeySpec(publicKey.encoded)
    val key = kf.generatePublic(keySpec)

    return CipherStorage.EncryptionResult(
      encryptString(key, username),
      encryptString(key, password),
      this
    )
  }

  @Suppress("deprecation")
  @Throws(GeneralSecurityException::class)
  override fun getKeyGenSpecBuilder(alias: String): KeyGenParameterSpec.Builder {
    val purposes = KeyProperties.PURPOSE_DECRYPT or KeyProperties.PURPOSE_ENCRYPT
    val validityDuration = 5
    val builder = KeyGenParameterSpec.Builder(alias, purposes)
      .setBlockModes(BLOCK_MODE_ECB)
      .setEncryptionPaddings(PADDING_PKCS1)
      .setRandomizedEncryptionRequired(true)
      .setUserAuthenticationRequired(true)
      .setKeySize(ENCRYPTION_KEY_SIZE)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      builder.setUserAuthenticationParameters(
        validityDuration,
        KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL
      )
    } else {
      builder.setUserAuthenticationValidityDurationSeconds(validityDuration)
    }

    return builder
  }

  @Throws(GeneralSecurityException::class)
  override fun getKeyInfo(key: Key): KeyInfo {
    val factory = KeyFactory.getInstance(key.algorithm, KEYSTORE_TYPE)
    return factory.getKeySpec(key, KeyInfo::class.java)
  }

  @Throws(GeneralSecurityException::class)
  override fun generateKey(spec: KeyGenParameterSpec): Key {
    val generator = KeyPairGenerator.getInstance(getEncryptionAlgorithm(), KEYSTORE_TYPE)
    generator.initialize(spec)
    return generator.generateKeyPair().private
  }
}
