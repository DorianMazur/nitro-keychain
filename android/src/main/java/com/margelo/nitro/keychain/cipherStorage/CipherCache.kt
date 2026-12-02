package com.margelo.nitro.keychain.cipherStorage

import android.util.Log
import java.security.NoSuchAlgorithmException
import javax.crypto.Cipher
import javax.crypto.NoSuchPaddingException

internal object CipherCache {
  private val LOG_TAG = CipherCache::class.java.simpleName
  private val cipherCache = ThreadLocal<MutableMap<String, Cipher>>()

  @Throws(NoSuchAlgorithmException::class, NoSuchPaddingException::class)
  fun getCipher(transformation: String): Cipher {
    return synchronized(this) {
      (cipherCache.get() ?: mutableMapOf<String, Cipher>().also { cipherCache.set(it) })
        .getOrPut(transformation) { Cipher.getInstance(transformation) }
    }
  }

  fun clearCache() {
    try {
      cipherCache.remove()
    } catch (e: Exception) {
      Log.w(LOG_TAG, "Failed to clear cipher cache: ${e.message}")
    }
  }
}
