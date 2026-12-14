package com.margelo.nitro.keychain

import android.content.Context
import android.os.Build
import android.util.Log
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import com.margelo.nitro.keychain.cipherStorage.CipherStorage
import com.margelo.nitro.keychain.cipherStorage.CipherStorage.DecryptionResult
import com.margelo.nitro.keychain.cipherStorage.CipherStorage.EncryptionResult
import com.margelo.nitro.keychain.cipherStorage.CipherStorage.KeyForWrite
import com.margelo.nitro.keychain.cipherStorage.CipherStorageKeystoreAesCbc
import com.margelo.nitro.keychain.cipherStorage.CipherStorageKeystoreAesGcm
import com.margelo.nitro.keychain.cipherStorage.CipherStorageKeystoreRsaEcb
import com.margelo.nitro.keychain.exceptions.EmptyParameterException
import com.margelo.nitro.keychain.exceptions.KeyStoreAccessException
import com.margelo.nitro.keychain.exceptions.KeychainException
import com.margelo.nitro.keychain.exceptions.hasUnusableKey
import com.margelo.nitro.keychain.resultHandler.ResultHandlerProvider
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.IOException

internal class KeychainService(private val appContext: Context) {

  val coroutineScope: CoroutineScope = CoroutineScope(Dispatchers.Default + SupervisorJob())
  private val mutex = Mutex()

  private val prefsStorage: PrefsStorageBase = DataStorePrefsStorage(appContext, coroutineScope)
  private val cipherStorageMap: MutableMap<String, CipherStorage> = LinkedHashMap()

  init {
    addCipherStorage(CipherStorageKeystoreAesCbc(appContext))
    addCipherStorage(CipherStorageKeystoreAesGcm(appContext, requiresAuth = false))
    addCipherStorage(CipherStorageKeystoreAesGcm(appContext, requiresAuth = true))
    addCipherStorage(CipherStorageKeystoreRsaEcb(appContext))
  }

  private fun addCipherStorage(storage: CipherStorage) {
    cipherStorageMap[storage.getCipherStorageName()] = storage
  }

  suspend fun setGenericPassword(
    username: String,
    password: String,
    options: NativeSetOptions?
  ): NativeResult = setCredential(
    alias = getAliasOrDefault(options?.service),
    username = username,
    password = password,
    options = options,
    credentialKind = CredentialMetadata.GENERIC
  )

  suspend fun setInternetCredentials(
    server: String,
    username: String,
    password: String,
    options: NativeSetOptions?
  ): NativeResult = setCredential(
    alias = server,
    username = username,
    password = password,
    options = options,
    credentialKind = CredentialMetadata.INTERNET
  )

  private suspend fun setCredential(
    alias: String,
    username: String,
    password: String,
    options: NativeSetOptions?,
    credentialKind: String
  ): NativeResult = mutex.withLock {
    try {
      if (username.isEmpty() || password.isEmpty()) {
        throw EmptyParameterException("Username and password must not be empty.")
      }
      val level = parseSecurityLevel(options?.securityLevel)
      val accessControl = options?.accessControl ?: KeychainAccessControl.NONE
      val storage = selectStorageForWrite(accessControl, options?.storage)
      throwIfInsufficientLevel(storage, level)

      val authenticators = AuthenticationPolicy.forWrite(
        accessControl,
        storage.isAuthSupported(),
        Build.VERSION.SDK_INT
      )
      val promptInfo = buildPromptInfo(options?.authenticationPrompt, authenticators)
      storeCredentials(
        alias,
        storage,
        username,
        password,
        level,
        promptInfo,
        authenticators,
        credentialKind
      )
      NativeResult(service = alias, storage = storage.getCipherStorageName())
    } catch (e: CancellationException) {
      throw e
    } catch (e: EmptyParameterException) {
      throw formattedException(KeychainErrors.E_INVALID_PARAMETERS, e.message, e)
    } catch (e: KeyStoreAccessException) {
      throw formattedException(KeychainErrors.E_STORAGE_ACCESS_ERROR, e.message, e)
    } catch (e: KeychainException) {
      throw formattedException(e.errorCode, e.message, e)
    } catch (e: Throwable) {
      throw formattedException(KeychainErrors.E_INTERNAL_ERROR, e.message, e)
    }
  }

  /**
   * Encrypts and commits a credential. The committed credential and its key stay intact until the
   * replacement record is stored. A key that cannot serve the write is replaced by a new alias,
   * which is committed together with the ciphertext before the previous key is removed.
   */
  private suspend fun storeCredentials(
    service: String,
    storage: CipherStorage,
    username: String,
    password: String,
    level: SecurityLevel,
    promptInfo: BiometricPrompt.PromptInfo,
    authenticators: Int?,
    credentialKind: String
  ) {
    val previous = prefsStorage.getKeyReference(service)
    val existingAlias = previous?.keyAlias ?: service
    var key = storage.selectKeyForWrite(existingAlias, previous?.cipherStorageName, level)

    fun encrypt(selected: KeyForWrite): EncryptionResult {
      try {
        return encryptToResult(selected, storage, username, password, level, promptInfo)
      } catch (e: Throwable) {
        if (selected.generated) storage.discardKey(selected.alias)
        throw e
      }
    }

    val result = try {
      encrypt(key)
    } catch (e: KeychainException) {
      // Some providers report permanent invalidation only when the cipher first uses the key, and
      // an RSA public key can still encrypt after its private key stops working. Retry once under
      // a new key with the same protection. The previous key stays until the new record commits.
      val unusable = e.errorCode == KeychainErrors.E_AUTH_INVALIDATED || e.hasUnusableKey()
      if (key.existing == null || !unusable) throw e
      key = KeyForWrite.replacement()
      encrypt(key)
    }

    val replacing = key.alias != existingAlias
    val keyAlias = if (replacing) key.alias else previous?.keyAlias
    try {
      prefsStorage.storeEncryptedEntry(service, result, authenticators, credentialKind, keyAlias)
    } catch (e: IOException) {
      // DataStore aborts the edit on an I/O failure. Cancellation can race with the commit.
      if (key.generated) storage.discardKey(key.alias)
      throw e
    }
    if (replacing && previous != null) {
      try {
        removeCredentialKey(service, previous)
      } catch (e: Exception) {
        Log.w(LOG_TAG, "Could not remove the previous Keystore key after replacement", e)
      }
    }
  }

  private fun CipherStorage.discardKey(alias: String) {
    try {
      removeKey(alias)
    } catch (e: Exception) {
      // Cleanup must not mask a failed write or report failure after a successful commit.
      Log.w(LOG_TAG, "Could not remove an unused Keystore key", e)
    }
  }

  private fun keyAlias(service: String, entry: PrefsStorageBase.KeyReference): String? =
    entry.keyAlias
      ?: service.ifEmpty { cipherStorageMap[entry.cipherStorageName]?.getDefaultAliasServiceName() }

  /** Removes the key of a credential unless another stored credential still uses it. */
  private suspend fun removeCredentialKey(service: String, entry: PrefsStorageBase.KeyReference) {
    val alias = keyAlias(service, entry) ?: return
    // The empty service and a service named after a cipher's default alias can share a legacy key.
    if (entry.keyAlias == null &&
      cipherStorageMap.values.any { it.getDefaultAliasServiceName() == alias }
    ) {
      val otherService = if (service.isEmpty()) alias else ""
      val other = prefsStorage.getKeyReference(otherService)
      if (other != null && keyAlias(otherService, other) == alias) return
    }
    cipherStorageMap[entry.cipherStorageName]?.removeKey(alias)
  }

  suspend fun getGenericPassword(options: NativeGetOptions?): NativeUserCredentials? {
    val alias = getAliasOrDefault(options?.service)
    val decrypted = getCredential(alias, options) ?: return null
    return NativeUserCredentials(
      service = alias,
      username = decrypted.first.username,
      password = decrypted.first.password,
      storage = decrypted.second
    )
  }

  suspend fun getInternetCredentials(
    server: String,
    options: NativeGetOptions?
  ): NativeInternetCredentials? {
    val decrypted = getCredential(server, options) ?: return null
    return NativeInternetCredentials(
      server = null,
      service = server,
      username = decrypted.first.username,
      password = decrypted.first.password,
      storage = decrypted.second
    )
  }

  private suspend fun getCredential(
    alias: String,
    options: NativeGetOptions?
  ): Pair<DecryptionResult, String>? = mutex.withLock {
    try {
      val resultSet = prefsStorage.getEncryptedEntry(alias) ?: return null
      val storageName = resultSet.cipherStorageName
      val cipher = cipherStorageMap[storageName]
        ?: throw KeyStoreAccessException("Unknown cipher storage: $storageName")
      val authenticators = AuthenticationPolicy.forRead(
        options?.accessControl ?: KeychainAccessControl.NONE,
        resultSet.authenticators,
        cipher.isAuthSupported(),
        Build.VERSION.SDK_INT
      )
      val promptInfo = buildPromptInfo(options?.authenticationPrompt, authenticators)
      val decrypted = decryptToResult(resultSet.keyAlias ?: alias, cipher, resultSet, promptInfo)
      Pair(decrypted, cipher.getCipherStorageName())
    } catch (e: CancellationException) {
      throw e
    } catch (e: KeyStoreAccessException) {
      throw formattedException(KeychainErrors.E_STORAGE_ACCESS_ERROR, e.message, e)
    } catch (e: KeychainException) {
      throw formattedException(e.errorCode, e.message, e)
    } catch (e: Throwable) {
      throw formattedException(KeychainErrors.E_INTERNAL_ERROR, e.message, e)
    }
  }

  suspend fun hasGenericPassword(options: NativeBaseOptions?): Boolean =
    hasCredential(getAliasOrDefault(options?.service))

  suspend fun hasInternetCredentials(options: NativeBaseOptions): Boolean =
    hasCredential(getAliasOrDefault(options.server))

  // Reports a stored record without decoding or decrypting it.
  private suspend fun hasCredential(alias: String): Boolean = mutex.withLock {
    try {
      prefsStorage.hasEntry(alias)
    } catch (e: CancellationException) {
      throw e
    } catch (e: Throwable) {
      throw formattedException(KeychainErrors.E_STORAGE_ACCESS_ERROR, e.message, e)
    }
  }

  suspend fun resetGenericPassword(options: NativeBaseOptions?): Boolean =
    resetCredential(getAliasOrDefault(options?.service))

  suspend fun resetInternetCredentials(options: NativeBaseOptions): Boolean =
    resetCredential(getAliasOrDefault(options.server))

  private suspend fun resetCredential(alias: String): Boolean = mutex.withLock {
    try {
      // Reads only the key reference, so malformed ciphertext cannot block a reset.
      val entry = prefsStorage.getKeyReference(alias)
      if (entry != null) removeCredentialKey(alias, entry)
      prefsStorage.removeEntry(alias)
      true
    } catch (e: CancellationException) {
      throw e
    } catch (e: KeyStoreAccessException) {
      throw formattedException(KeychainErrors.E_STORAGE_ACCESS_ERROR, e.message, e)
    } catch (e: Throwable) {
      throw formattedException(KeychainErrors.E_INTERNAL_ERROR, e.message, e)
    }
  }

  suspend fun getAllGenericPasswordServices(): Array<String> = mutex.withLock {
    try {
      prefsStorage.getAllServices().toTypedArray()
    } catch (e: CancellationException) {
      throw e
    } catch (e: Throwable) {
      throw formattedException(KeychainErrors.E_STORAGE_ACCESS_ERROR, e.message, e)
    }
  }

  suspend fun getAllInternetCredentialServers(
    options: NativeGetAllInternetServersOptions?
  ): Array<String> = mutex.withLock {
    try {
      val includeLegacy = options?.includeLegacy == true
      prefsStorage.getInternetServers(includeLegacy).toTypedArray()
    } catch (e: CancellationException) {
      throw e
    } catch (e: Throwable) {
      throw formattedException(KeychainErrors.E_STORAGE_ACCESS_ERROR, e.message, e)
    }
  }

  fun getSupportedBiometryType(): String? {
    if (!DeviceAvailability.isStrongBiometricAuthAvailable(appContext)) {
      return null
    }
    return when {
      DeviceAvailability.isFingerprintAuthAvailable(appContext) -> "Fingerprint"
      DeviceAvailability.isFaceAuthAvailable(appContext) -> "Face"
      DeviceAvailability.isIrisAuthAvailable(appContext) -> "Iris"
      else -> null
    }
  }

  fun isPasscodeAuthAvailable(): Boolean {
    return DeviceAvailability.isDevicePasscodeAvailable(appContext)
  }

  fun getSecurityLevel(options: NativeAccessControlOptions?): String {
    val accessControl = options?.accessControl ?: KeychainAccessControl.NONE
    return try {
      val storage = selectStorageForWrite(accessControl, null)
      if (!storage.securityLevel().satisfiesSafetyThreshold(SecurityLevel.SECURE_SOFTWARE)) {
        SecurityLevel.ANY.name
      } else if (DeviceAvailability.isStrongboxAvailable(appContext)) {
        SecurityLevel.SECURE_HARDWARE.name
      } else {
        SecurityLevel.SECURE_SOFTWARE.name
      }
    } catch (_: Throwable) {
      SecurityLevel.ANY.name
    }
  }

  // MARK: - Cipher Selection & Policy Enforcement

  @Throws(KeychainException::class)
  private fun selectStorageForWrite(
    accessControl: String,
    requestedStorageName: String?
  ): CipherStorage {
    val useBiometry = wantsBiometry(accessControl)
    val usePasscode = wantsPasscode(accessControl)
    val requiresAuth = useBiometry || usePasscode

    if (requestedStorageName != null) {
      val requested = cipherStorageMap[requestedStorageName]
        ?: throw KeychainException(
          "Unknown storage type: $requestedStorageName",
          KeychainErrors.E_INVALID_PARAMETERS
        )
      if (requiresAuth && !requested.isAuthSupported()) {
        throw KeychainException(
          "Requested storage '$requestedStorageName' does not support accessControl '$accessControl'.",
          KeychainErrors.E_INVALID_PARAMETERS
        )
      }
      if (requested.isAuthSupported()) {
        verifyAuthPrerequisites(useBiometry, usePasscode)
      }
      return requested
    }

    if (requiresAuth) {
      // Never silently downgrade to unauthenticated storage when accessControl requires auth.
      verifyAuthPrerequisites(useBiometry, usePasscode)
      return cipherStorageMap[KnownCiphers.AES_GCM]
        ?: throw KeychainException(
          "Authenticated AES-GCM storage unavailable.",
          KeychainErrors.E_STORAGE_ACCESS_ERROR
        )
    }

    return cipherStorageMap[KnownCiphers.AES_GCM_NO_AUTH]
      ?: throw KeychainException(
        "AES-GCM storage unavailable.",
        KeychainErrors.E_STORAGE_ACCESS_ERROR
      )
  }

  @Throws(KeychainException::class)
  private fun verifyAuthPrerequisites(useBiometry: Boolean, usePasscode: Boolean) {
    val bioStatus = DeviceAvailability.strongBiometricStatus(appContext)
    val bioReady = bioStatus == BiometricManager.BIOMETRIC_SUCCESS
    val passcodeReady = DeviceAvailability.isDevicePasscodeAvailable(appContext)

    if (useBiometry && usePasscode) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        if (!bioReady && !passcodeReady) {
          throw KeychainException(
            "Neither biometrics nor device passcode is configured.",
            KeychainErrors.E_PASSCODE_NOT_SET
          )
        }
      } else if (!bioReady) {
        throw biometricUnavailableException(bioStatus)
      }
    } else if (useBiometry) {
      if (!bioReady) {
        throw biometricUnavailableException(bioStatus)
      }
    } else if (usePasscode) {
      if (!passcodeReady) {
        throw KeychainException(
          "Device passcode is not set.",
          KeychainErrors.E_PASSCODE_NOT_SET
        )
      }
    }
  }

  private fun biometricUnavailableException(status: Int): KeychainException {
    return when (status) {
      BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED ->
        KeychainException("No biometrics enrolled on device.", KeychainErrors.E_BIOMETRIC_NOT_ENROLLED)
      BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE ->
        KeychainException("Biometric hardware not present.", KeychainErrors.E_BIOMETRIC_UNAVAILABLE)
      BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE ->
        KeychainException(
          "Biometric hardware temporarily unavailable.",
          KeychainErrors.E_BIOMETRIC_TEMPORARILY_UNAVAILABLE
        )
      else ->
        KeychainException("Biometric authentication unavailable.", KeychainErrors.E_BIOMETRIC_UNAVAILABLE)
    }
  }

  private fun encryptToResult(
    key: KeyForWrite,
    storage: CipherStorage,
    username: String,
    password: String,
    securityLevel: SecurityLevel,
    promptInfo: BiometricPrompt.PromptInfo
  ): EncryptionResult {
    val handler = ResultHandlerProvider.getHandler(
      appContext,
      KeychainActivityInitializer::currentActivity,
      storage,
      promptInfo
    )
    storage.encrypt(handler, key, username, password, securityLevel)
    handler.error?.let { err ->
      if (err is KeychainException) throw err
      throw KeychainException(err.message, err)
    }
    return handler.encryptionResult
      ?: throw KeychainException("Encryption produced no result.", KeychainErrors.E_INTERNAL_ERROR)
  }

  private fun decryptToResult(
    alias: String,
    storage: CipherStorage,
    resultSet: PrefsStorageBase.ResultSet,
    promptInfo: BiometricPrompt.PromptInfo
  ): DecryptionResult {
    val handler = ResultHandlerProvider.getHandler(
      appContext,
      KeychainActivityInitializer::currentActivity,
      storage,
      promptInfo
    )
    storage.decrypt(
      handler,
      alias,
      resultSet.username!!,
      resultSet.password!!,
      SecurityLevel.ANY
    )
    handler.error?.let { err ->
      if (err is KeychainException) throw err
      throw KeychainException(err.message, err)
    }
    return handler.decryptionResult
      ?: throw KeychainException("Decryption produced no result.", KeychainErrors.E_INTERNAL_ERROR)
  }

  private fun buildPromptInfo(
    prompt: NativeAuthPrompt?,
    authenticators: Int?
  ): BiometricPrompt.PromptInfo {
    val builder = BiometricPrompt.PromptInfo.Builder()
      .setTitle(prompt?.title ?: "Authenticate to retrieve secret")
    prompt?.subtitle?.let { builder.setSubtitle(it) }
    prompt?.description?.let { builder.setDescription(it) }

    if (authenticators != null) {
      builder.setAllowedAuthenticators(authenticators)
    }
    val allowsPasscode = authenticators != null &&
      (authenticators and BiometricManager.Authenticators.DEVICE_CREDENTIAL) != 0
    if (!allowsPasscode) {
      builder.setNegativeButtonText(prompt?.cancel ?: "Cancel")
    }
    builder.setConfirmationRequired(false)
    return builder.build()
  }

  private fun parseSecurityLevel(raw: String?): SecurityLevel {
    if (raw.isNullOrEmpty()) return SecurityLevel.ANY
    return try {
      SecurityLevel.valueOf(raw)
    } catch (e: IllegalArgumentException) {
      throw KeychainException(
        "Invalid securityLevel: $raw",
        KeychainErrors.E_INVALID_PARAMETERS
      )
    }
  }

  private fun throwIfInsufficientLevel(storage: CipherStorage, level: SecurityLevel) {
    if (!storage.securityLevel().satisfiesSafetyThreshold(level)) {
      throw KeychainException(
        "Cipher storage '${storage.getCipherStorageName()}' does not satisfy required security level $level.",
        KeychainErrors.E_INVALID_PARAMETERS
      )
    }
  }

  private fun formattedException(code: String, message: String?, cause: Throwable): RuntimeException {
    return RuntimeException(KeychainErrors.format(code, message), cause)
  }

  companion object {
    private const val LOG_TAG = "KeychainService"

    @Volatile
    private var instance: KeychainService? = null

    fun shared(): KeychainService {
      return instance ?: synchronized(this) {
        instance ?: KeychainService(KeychainActivityInitializer.requireAppContext()).also {
          instance = it
        }
      }
    }

    fun getAliasOrDefault(service: String?): String = service ?: ""

    fun wantsBiometry(accessControl: String?): Boolean = accessControl in setOf(
      KeychainAccessControl.USER_PRESENCE,
      KeychainAccessControl.BIOMETRY_ANY,
      KeychainAccessControl.BIOMETRY_CURRENT_SET,
      KeychainAccessControl.BIOMETRY_ANY_OR_DEVICE_PASSCODE,
      KeychainAccessControl.BIOMETRY_CURRENT_SET_OR_DEVICE_PASSCODE
    )

    fun wantsPasscode(accessControl: String?): Boolean = accessControl in setOf(
      KeychainAccessControl.USER_PRESENCE,
      KeychainAccessControl.DEVICE_PASSCODE,
      KeychainAccessControl.BIOMETRY_ANY_OR_DEVICE_PASSCODE,
      KeychainAccessControl.BIOMETRY_CURRENT_SET_OR_DEVICE_PASSCODE
    )
  }
}
