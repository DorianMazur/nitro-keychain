package com.margelo.nitro.keychain.resultHandler

import android.content.Context
import android.os.Build
import androidx.biometric.BiometricPrompt
import androidx.fragment.app.FragmentActivity
import com.margelo.nitro.keychain.cipherStorage.CipherStorage

internal object ResultHandlerProvider {
  private const val ONE_PLUS_BRAND = "oneplus"
  private val ONE_PLUS_MODELS_WITHOUT_BIOMETRIC_BUG = arrayOf(
    "A0001",
    "ONE A2001",
    "ONE A2003",
    "ONE A2005",
    "ONE E1001",
    "ONE E1003",
    "ONE E1005",
    "ONEPLUS A3000",
    "ONEPLUS SM-A3000",
    "ONEPLUS A3003",
    "ONEPLUS A3010",
    "ONEPLUS A5000",
    "ONEPLUS A5010",
    "ONEPLUS A6000",
    "ONEPLUS A6003"
  )

  private fun hasOnePlusBiometricBug(): Boolean {
    return Build.BRAND.equals(ONE_PLUS_BRAND, ignoreCase = true) &&
      !ONE_PLUS_MODELS_WITHOUT_BIOMETRIC_BUG.contains(Build.MODEL)
  }

  fun getHandler(
    applicationContext: Context,
    activityProvider: () -> FragmentActivity?,
    storage: CipherStorage,
    promptInfo: BiometricPrompt.PromptInfo
  ): ResultHandler {
    return if (storage.isAuthSupported()) {
      if (hasOnePlusBiometricBug()) {
        ResultHandlerInteractiveBiometricManualRetry(
          applicationContext,
          activityProvider,
          storage,
          promptInfo
        )
      } else {
        ResultHandlerInteractiveBiometric(
          applicationContext,
          activityProvider,
          storage,
          promptInfo
        )
      }
    } else {
      ResultHandlerNonInteractive()
    }
  }
}
