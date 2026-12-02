package com.margelo.nitro.keychain.exceptions

import java.security.GeneralSecurityException

internal class KeyStoreAccessException : GeneralSecurityException {
  constructor(message: String?) : super(message)

  constructor(message: String?, t: Throwable?) : super(message, t)
}
