package com.margelo.nitro.keychain

/** Minimal required level of the security implementation. */
enum class SecurityLevel {
  ANY,
  SECURE_SOFTWARE,
  SECURE_HARDWARE;

  fun satisfiesSafetyThreshold(threshold: SecurityLevel): Boolean {
    return this.compareTo(threshold) >= 0
  }
}
