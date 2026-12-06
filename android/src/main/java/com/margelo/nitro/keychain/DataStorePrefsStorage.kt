package com.margelo.nitro.keychain

import android.content.Context
import android.util.Base64
import androidx.datastore.core.DataMigration
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.SharedPreferencesMigration
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.margelo.nitro.keychain.PrefsStorageBase.Companion.KEYCHAIN_DATA
import com.margelo.nitro.keychain.PrefsStorageBase.Companion.getKeyForCipherStorage
import com.margelo.nitro.keychain.PrefsStorageBase.Companion.getKeyForPassword
import com.margelo.nitro.keychain.PrefsStorageBase.Companion.getKeyForUsername
import com.margelo.nitro.keychain.PrefsStorageBase.KeyReference
import com.margelo.nitro.keychain.PrefsStorageBase.ResultSet
import com.margelo.nitro.keychain.cipherStorage.CipherStorage
import com.margelo.nitro.keychain.exceptions.KeyStoreAccessException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.first

// Internal so the example's Android test hooks can seed and inspect raw records.
internal val Context.keychainDataStore: DataStore<Preferences> by preferencesDataStore(
  name = KEYCHAIN_DATA,
  produceMigrations = { context ->
    listOf<DataMigration<Preferences>>(SharedPreferencesMigration(context, KEYCHAIN_DATA))
  }
)

internal class DataStorePrefsStorage(
  context: Context,
  @Suppress("UNUSED_PARAMETER") coroutineScope: CoroutineScope,
) : PrefsStorageBase {

  private val prefs: DataStore<Preferences> = context.applicationContext.keychainDataStore

  override suspend fun getEncryptedEntry(service: String): ResultSet? {
    val snapshot = prefs.data.first()
    val username = snapshot[stringPreferencesKey(getKeyForUsername(service))] ?: return null
    val password = snapshot[stringPreferencesKey(getKeyForPassword(service))] ?: return null
    val key = snapshot.keyReference(service) ?: return null
    return try {
      ResultSet(
        cipherStorageName = key.cipherStorageName,
        usernameBytes = Base64.decode(username, Base64.DEFAULT),
        passwordBytes = Base64.decode(password, Base64.DEFAULT),
        authenticators = snapshot[intPreferencesKey("$service:a")],
        keyAlias = key.keyAlias,
      )
    } catch (e: IllegalArgumentException) {
      throw KeyStoreAccessException("Invalid Base64 in the stored credential", e)
    }
  }

  override suspend fun getKeyReference(service: String): KeyReference? {
    val snapshot = prefs.data.first()
    // A partial record is insufficient to establish ownership of a Keystore alias.
    if (snapshot[stringPreferencesKey(getKeyForUsername(service))] == null ||
      snapshot[stringPreferencesKey(getKeyForPassword(service))] == null
    ) {
      return null
    }
    return snapshot.keyReference(service)
  }

  /**
   * `:c` holds the cipher name, or `cipher:alias` when the credential uses a replacement key.
   * react-native-keychain uses the same encoding, and cipher names contain no colon.
   */
  private fun Preferences.keyReference(service: String): KeyReference? {
    val cipher = this[stringPreferencesKey(getKeyForCipherStorage(service))] ?: return null
    return KeyReference(
      cipherStorageName = cipher.substringBefore(':'),
      keyAlias = if (':' in cipher) cipher.substringAfter(':') else null,
    )
  }

  override suspend fun getAllServices(): Set<String> =
    CredentialMetadata.services(prefs.data.first())

  override suspend fun getInternetServers(includeLegacy: Boolean): Set<String> =
    CredentialMetadata.internetServers(prefs.data.first(), includeLegacy)

  override suspend fun removeEntry(service: String) {
    val keyForUsername = stringPreferencesKey(getKeyForUsername(service))
    val keyForPassword = stringPreferencesKey(getKeyForPassword(service))
    val keyForCipherStorage = stringPreferencesKey(getKeyForCipherStorage(service))
    prefs.edit {
      it.remove(keyForUsername)
      it.remove(keyForPassword)
      it.remove(keyForCipherStorage)
      it.remove(intPreferencesKey("$service:a"))
      it.remove(stringPreferencesKey("$service:k"))
    }
  }

  override suspend fun storeEncryptedEntry(
    service: String,
    encryptionResult: CipherStorage.EncryptionResult,
    authenticators: Int?,
    credentialKind: String?,
    keyAlias: String?,
  ) {
    val keyForUsername = stringPreferencesKey(getKeyForUsername(service))
    val keyForPassword = stringPreferencesKey(getKeyForPassword(service))
    val keyForCipherStorage = stringPreferencesKey(getKeyForCipherStorage(service))
    prefs.edit {
      it[keyForUsername] = Base64.encodeToString(encryptionResult.username, Base64.DEFAULT)
      it[keyForPassword] = Base64.encodeToString(encryptionResult.password, Base64.DEFAULT)
      // Metadata and ciphertext commit in one edit, so the record never names an unused key.
      val cipher = encryptionResult.cipherName
      it[keyForCipherStorage] = if (keyAlias == null) cipher else "$cipher:$keyAlias"
      val authKey = intPreferencesKey("$service:a")
      if (authenticators == null) it.remove(authKey) else it[authKey] = authenticators
      val kindKey = stringPreferencesKey("$service:k")
      if (credentialKind == null) it.remove(kindKey) else it[kindKey] = credentialKind
    }
  }
}
