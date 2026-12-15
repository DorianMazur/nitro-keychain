package com.margelo.nitro.app.keychaintesthooks

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import com.margelo.nitro.core.Promise
import com.margelo.nitro.keychain.KeychainActivityInitializer
import com.margelo.nitro.keychain.keychainDataStore
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.util.Collections
import javax.crypto.KeyGenerator
import kotlinx.coroutines.flow.first

/**
 * Reproduces damaged and legacy credential state for the native harness. NitroUI compiles app
 * modules with nitro-keychain, so these hooks share its single `RN_KEYCHAIN` DataStore instance.
 */
class HybridKeychainTestHooks : HybridKeychainTestHooksSpec() {
  private fun keyStore(): KeyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

  private val dataStore
    get() = KeychainActivityInitializer.requireAppContext().keychainDataStore

  override fun keystoreAliases(): Array<String> =
    Collections.list(keyStore().aliases()).sorted().toTypedArray()

  override fun deleteKeystoreAlias(alias: String) {
    val keyStore = keyStore()
    if (keyStore.containsAlias(alias)) keyStore.deleteEntry(alias)
  }

  override fun generateAesKey(alias: String, blockMode: String) {
    val padding = when (blockMode) {
      KeyProperties.BLOCK_MODE_CBC -> KeyProperties.ENCRYPTION_PADDING_PKCS7
      KeyProperties.BLOCK_MODE_GCM -> KeyProperties.ENCRYPTION_PADDING_NONE
      else -> throw IllegalArgumentException("Unsupported block mode: $blockMode")
    }
    val spec = KeyGenParameterSpec.Builder(
      alias,
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
    )
      .setBlockModes(blockMode)
      .setEncryptionPaddings(padding)
      .setKeySize(256)
      .build()
    KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
      init(spec)
      generateKey()
    }
  }

  @Suppress("deprecation")
  override fun generateRsaKey(alias: String, canDecrypt: Boolean) {
    val purposes = if (canDecrypt) {
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
    } else {
      KeyProperties.PURPOSE_ENCRYPT
    }
    val builder = KeyGenParameterSpec.Builder(alias, purposes)
      .setBlockModes(KeyProperties.BLOCK_MODE_ECB)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_RSA_PKCS1)
      .setKeySize(2048)
      .setUserAuthenticationRequired(true)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      builder.setUserAuthenticationParameters(
        5,
        KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL
      )
    } else {
      builder.setUserAuthenticationValidityDurationSeconds(5)
    }
    KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, "AndroidKeyStore").apply {
      initialize(builder.build())
      generateKeyPair()
    }
  }

  override fun storeCertificateEntry(alias: String) {
    val tempAlias = "$alias.tmp-cert"
    val spec = KeyGenParameterSpec.Builder(tempAlias, KeyProperties.PURPOSE_SIGN)
      .setDigests(KeyProperties.DIGEST_SHA256)
      .build()
    KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore").apply {
      initialize(spec)
      generateKeyPair()
    }
    val keyStore = keyStore()
    val cert = try {
      requireNotNull(keyStore.getCertificate(tempAlias))
    } finally {
      if (keyStore.containsAlias(tempAlias)) keyStore.deleteEntry(tempAlias)
    }
    keyStore.setCertificateEntry(alias, cert)
  }

  override fun readRecord(service: String): Promise<RawKeychainRecord> = Promise.async {
    val snapshot = dataStore.data.first()
    RawKeychainRecord(
      username = snapshot[stringPreferencesKey("$service:u")],
      password = snapshot[stringPreferencesKey("$service:p")],
      cipher = snapshot[stringPreferencesKey("$service:c")]
    )
  }

  override fun writeRecord(service: String, record: RawKeychainRecord): Promise<Unit> =
    Promise.async {
      dataStore.edit { prefs ->
        mapOf("u" to record.username, "p" to record.password, "c" to record.cipher)
          .forEach { (suffix, value) ->
            val key = stringPreferencesKey("$service:$suffix")
            if (value == null) prefs.remove(key) else prefs[key] = value
          }
      }
      Unit
    }

  companion object : HybridKeychainTestHooksSpec.Companion {
    override fun constructor() = HybridKeychainTestHooks()
  }
}
