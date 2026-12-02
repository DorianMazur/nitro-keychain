package com.margelo.nitro.keychain.resultHandler

import android.content.Context
import android.os.Looper
import android.util.Log
import androidx.biometric.BiometricPrompt
import androidx.fragment.app.FragmentActivity
import com.margelo.nitro.keychain.DeviceAvailability
import com.margelo.nitro.keychain.KeychainErrors
import com.margelo.nitro.keychain.cipherStorage.CipherStorage
import com.margelo.nitro.keychain.cipherStorage.CipherStorage.DecryptionResult
import com.margelo.nitro.keychain.cipherStorage.CipherStorage.EncryptionResult
import com.margelo.nitro.keychain.cipherStorage.CipherStorageBase
import com.margelo.nitro.keychain.exceptions.KeychainException
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

internal open class ResultHandlerInteractiveBiometric(
  protected val applicationContext: Context,
  protected val activityProvider: () -> FragmentActivity?,
  storage: CipherStorage,
  protected val promptInfo: BiometricPrompt.PromptInfo
) : BiometricPrompt.AuthenticationCallback(), ResultHandler {

  override var decryptionResult: DecryptionResult? = null
  override var encryptionResult: EncryptionResult? = null
  override var error: Throwable? = null

  protected val storage: CipherStorageBase = storage as CipherStorageBase
  protected val executor: ExecutorService = Executors.newSingleThreadExecutor()
  protected var context: CryptoContext? = null

  private val lock = ReentrantLock()
  private val condition = lock.newCondition()
  private var settled = false

  protected val LOG_TAG: String = this::class.java.simpleName

  override fun askAccessPermissions(context: CryptoContext) {
    this.context = context

    if (!DeviceAvailability.isPermissionsGranted(applicationContext)) {
      val failure = KeychainException(
        "Could not start biometric authentication. Device lock screen or biometric permission is not configured.",
        KeychainErrors.E_PASSCODE_NOT_SET
      )
      settleFailure(failure)
      return
    }

    startAuthentication()
  }

  protected fun settleFailure(failure: Throwable) {
    when (context?.operation) {
      CryptoOperation.ENCRYPT -> onEncrypt(null, failure)
      CryptoOperation.DECRYPT -> onDecrypt(null, failure)
      null -> {
        lock.withLock {
          if (!settled) {
            this.error = failure
            settled = true
            condition.signalAll()
          }
        }
        executor.shutdown()
      }
    }
  }

  override fun onEncrypt(encryptionResult: EncryptionResult?, error: Throwable?) {
    lock.withLock {
      if (settled) return
      this.encryptionResult = encryptionResult
      this.error = error
      settled = true
      condition.signalAll()
    }
    executor.shutdown()
  }

  override fun onDecrypt(decryptionResult: DecryptionResult?, error: Throwable?) {
    lock.withLock {
      if (settled) return
      this.decryptionResult = decryptionResult
      this.error = error
      settled = true
      condition.signalAll()
    }
    executor.shutdown()
  }

  override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
    val mapped = mapBiometricPromptError(errorCode, errString.toString())
    settleFailure(mapped)
  }

  private fun mapBiometricPromptError(errorCode: Int, errorMessage: String): KeychainException {
    return when (errorCode) {
      BiometricPrompt.ERROR_CANCELED,
      BiometricPrompt.ERROR_USER_CANCELED,
      BiometricPrompt.ERROR_NEGATIVE_BUTTON ->
        KeychainException(errorMessage, KeychainErrors.E_AUTH_CANCELED)
      BiometricPrompt.ERROR_NO_BIOMETRICS ->
        KeychainException(errorMessage, KeychainErrors.E_BIOMETRIC_NOT_ENROLLED)
      BiometricPrompt.ERROR_TIMEOUT ->
        KeychainException(errorMessage, KeychainErrors.E_BIOMETRIC_TIMEOUT)
      BiometricPrompt.ERROR_HW_UNAVAILABLE ->
        KeychainException(errorMessage, KeychainErrors.E_BIOMETRIC_TEMPORARILY_UNAVAILABLE)
      BiometricPrompt.ERROR_LOCKOUT ->
        KeychainException(errorMessage, KeychainErrors.E_BIOMETRIC_LOCKOUT)
      BiometricPrompt.ERROR_LOCKOUT_PERMANENT ->
        KeychainException(errorMessage, KeychainErrors.E_BIOMETRIC_LOCKOUT_PERMANENT)
      BiometricPrompt.ERROR_HW_NOT_PRESENT ->
        KeychainException(errorMessage, KeychainErrors.E_BIOMETRIC_UNAVAILABLE)
      BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL ->
        KeychainException(errorMessage, KeychainErrors.E_PASSCODE_NOT_SET)
      BiometricPrompt.ERROR_VENDOR ->
        KeychainException(errorMessage, KeychainErrors.E_BIOMETRIC_VENDOR_ERROR)
      else ->
        KeychainException(errorMessage, KeychainErrors.E_AUTH_ERROR)
    }
  }

  override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
    try {
      val cryptoContext = context
        ?: throw KeychainException("Crypto context is not assigned.", KeychainErrors.E_INTERNAL_ERROR)

      when (cryptoContext.operation) {
        CryptoOperation.ENCRYPT -> {
          val encrypted = EncryptionResult(
            storage.encryptString(cryptoContext.key, String(cryptoContext.username, CipherStorageBase.UTF8)),
            storage.encryptString(cryptoContext.key, String(cryptoContext.password, CipherStorageBase.UTF8)),
            storage
          )
          onEncrypt(encrypted, null)
        }
        CryptoOperation.DECRYPT -> {
          val decrypted = DecryptionResult(
            storage.decryptBytes(cryptoContext.key, cryptoContext.username),
            storage.decryptBytes(cryptoContext.key, cryptoContext.password)
          )
          onDecrypt(decrypted, null)
        }
      }
    } catch (fail: Throwable) {
      settleFailure(fail)
    }
  }

  open fun startAuthentication() {
    val activity = getCurrentActivityOrNull()
    if (activity == null) {
      settleFailure(
        KeychainException(
          "No active FragmentActivity available to display biometric prompt.",
          KeychainErrors.E_AUTH_INTERACTION_NOT_ALLOWED
        )
      )
      return
    }

    if (Thread.currentThread() != Looper.getMainLooper().thread) {
      activity.runOnUiThread {
        try {
          startAuthentication()
        } catch (fail: Throwable) {
          settleFailure(fail)
        }
      }
      waitResult()
      return
    }

    try {
      authenticateWithPrompt(activity)
    } catch (fail: Throwable) {
      settleFailure(fail)
    }
  }

  protected fun getCurrentActivityOrNull(): FragmentActivity? {
    val activity = activityProvider() ?: return null
    if (activity.isFinishing || activity.isDestroyed) return null
    return activity
  }

  protected fun authenticateWithPrompt(activity: FragmentActivity): BiometricPrompt {
    val prompt = BiometricPrompt(activity, executor, this)
    prompt.authenticate(promptInfo)
    return prompt
  }

  override fun waitResult() {
    if (Thread.currentThread() == Looper.getMainLooper().thread) {
      throw IllegalStateException("waitResult() must not be executed on the main thread.")
    }

    try {
      lock.withLock {
        while (!settled) {
          condition.await()
        }
      }
    } catch (interrupted: InterruptedException) {
      Thread.currentThread().interrupt()
      Log.w(LOG_TAG, "Interrupted while waiting for biometric authentication result.")
      settleFailure(
        KeychainException("Authentication interrupted.", KeychainErrors.E_AUTH_CANCELED)
      )
    }
  }
}
