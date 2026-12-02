package com.margelo.nitro.keychain

import android.content.Context
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.margelo.nitroui.runtime.NitroActivity
import com.margelo.nitroui.runtime.NitroActivityInitializer
import java.lang.ref.WeakReference

/**
 * NitroUI Activity initializer that captures the application context and safely tracks
 * the active [FragmentActivity] across Activity recreation for [androidx.biometric.BiometricPrompt].
 */
object KeychainActivityInitializer : NitroActivityInitializer {
  @Volatile
  private var appContext: Context? = null

  @Volatile
  private var activityRef: WeakReference<FragmentActivity>? = null

  override fun onCreate(activity: NitroActivity) {
    initialize(activity)
    attachActivity(activity)
  }

  /** Initializes application context for hosts that start JavaScript outside NitroActivity. */
  @Synchronized
  fun initialize(context: Context) {
    if (appContext == null) {
      appContext = context.applicationContext
    }
  }

  @Synchronized
  fun attachActivity(activity: FragmentActivity) {
    if (appContext == null) {
      appContext = activity.applicationContext
    }
    activityRef = WeakReference(activity)
    activity.lifecycle.addObserver(
      LifecycleEventObserver { _, event ->
        if (event == Lifecycle.Event.ON_DESTROY) {
          detachActivity(activity)
        }
      }
    )
  }

  @Synchronized
  private fun detachActivity(activity: FragmentActivity) {
    if (activityRef?.get() === activity) {
      activityRef = null
    }
  }

  fun requireAppContext(): Context {
    return appContext
      ?: throw IllegalStateException(
        KeychainErrors.format(
          KeychainErrors.E_INTERNAL_ERROR,
          "nitro-keychain is not initialized. Ensure KeychainActivityInitializer is registered via NitroUI."
        )
      )
  }

  fun currentActivity(): FragmentActivity? {
    val activity = activityRef?.get() ?: return null
    if (activity.isFinishing || activity.isDestroyed) {
      return null
    }
    return activity
  }
}
