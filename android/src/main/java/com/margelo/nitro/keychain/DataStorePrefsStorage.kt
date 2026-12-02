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
import com.margelo.nitro.keychain.PrefsStorageBase.ResultSet
import com.margelo.nitro.keychain.cipherStorage.CipherStorage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.first

private val Context.keychainDataStore: DataStore<Preferences> by preferencesDataStore(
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
    val cipher = snapshot[stringPreferencesKey(getKeyForCipherStorage(service))] ?: return null
    return ResultSet(
      cipherStorageName = cipher,
      usernameBytes = Base64.decode(username, Base64.DEFAULT),
      passwordBytes = Base64.decode(password, Base64.DEFAULT),
      authenticators = snapshot[intPreferencesKey("$service:a")],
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
  ) {
    val keyForUsername = stringPreferencesKey(getKeyForUsername(service))
    val keyForPassword = stringPreferencesKey(getKeyForPassword(service))
    val keyForCipherStorage = stringPreferencesKey(getKeyForCipherStorage(service))
    prefs.edit {
      it[keyForUsername] = Base64.encodeToString(encryptionResult.username, Base64.DEFAULT)
      it[keyForPassword] = Base64.encodeToString(encryptionResult.password, Base64.DEFAULT)
      it[keyForCipherStorage] = encryptionResult.cipherName
      val authKey = intPreferencesKey("$service:a")
      if (authenticators == null) it.remove(authKey) else it[authKey] = authenticators
      val kindKey = stringPreferencesKey("$service:k")
      if (credentialKind == null) it.remove(kindKey) else it[kindKey] = credentialKind
    }
  }
}
