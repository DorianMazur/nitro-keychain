package com.margelo.nitro.keychain.resultHandler

import android.content.Context
import android.os.Looper
import android.util.Log
import androidx.biometric.BiometricPrompt
import androidx.fragment.app.FragmentActivity
import com.margelo.nitro.keychain.KeychainErrors
import com.margelo.nitro.keychain.cipherStorage.CipherStorage
import com.margelo.nitro.keychain.exceptions.KeychainException

internal class ResultHandlerInteractiveBiometricManualRetry(
  applicationContext: Context,
  activityProvider: () -> FragmentActivity?,
  storage: CipherStorage,
  promptInfo: BiometricPrompt.PromptInfo
) : ResultHandlerInteractiveBiometric(applicationContext, activityProvider, storage, promptInfo) {

  private var presentedPrompt: BiometricPrompt? = null
  private var didFailBiometric: Boolean = false

  private fun cancelPresentedAuthentication() {
    val prompt = presentedPrompt ?: return
    try {
      prompt.cancelAuthentication()
    } catch (e: Exception) {
      Log.w(LOG_TAG, "Failed to cancel authentication: ${e.message}")
    } finally {
      presentedPrompt = null
    }
  }

  override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
    if (didFailBiometric) {
      presentedPrompt = null
      didFailBiometric = false
      retryAuthentication()
      return
    }
    super.onAuthenticationError(errorCode, errString)
  }

  override fun onAuthenticationFailed() {
    if (presentedPrompt != null) {
      didFailBiometric = true
      cancelPresentedAuthentication()
    }
  }

  override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
    presentedPrompt = null
    didFailBiometric = false
    super.onAuthenticationSucceeded(result)
  }

  override fun startAuthentication() {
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
      presentedPrompt = authenticateWithPrompt(activity)
    } catch (fail: Throwable) {
      settleFailure(fail)
    }
  }

  private fun retryAuthentication() {
    val activity = getCurrentActivityOrNull()
    if (activity == null) {
      settleFailure(
        KeychainException(
          "No active FragmentActivity available to retry biometric prompt.",
          KeychainErrors.E_AUTH_INTERACTION_NOT_ALLOWED
        )
      )
      return
    }

    if (Thread.currentThread() != Looper.getMainLooper().thread) {
      try {
        Thread.sleep(100)
      } catch (_: InterruptedException) {
        Thread.currentThread().interrupt()
        settleFailure(
          KeychainException("Authentication interrupted.", KeychainErrors.E_AUTH_CANCELED)
        )
        return
      }
      activity.runOnUiThread {
        try {
          retryAuthentication()
        } catch (fail: Throwable) {
          settleFailure(fail)
        }
      }
      return
    }

    try {
      presentedPrompt = authenticateWithPrompt(activity)
    } catch (fail: Throwable) {
      settleFailure(fail)
    }
  }
}
