package com.margelo.nitro.keychain

import com.margelo.nitro.core.Promise

class HybridKeychain : HybridKeychainSpec() {
  companion object : HybridKeychainSpec.Companion {

    override fun setGenericPassword(
      username: String,
      password: String,
      options: NativeSetOptions?
    ): Promise<NativeResult?> {
      val service = KeychainService.shared()
      return Promise.async(service.coroutineScope) {
        service.setGenericPassword(username, password, options)
      }
    }

    override fun getGenericPassword(
      options: NativeGetOptions?
    ): Promise<NativeUserCredentials?> {
      val service = KeychainService.shared()
      return Promise.async(service.coroutineScope) {
        service.getGenericPassword(options)
      }
    }

    override fun hasGenericPassword(options: NativeBaseOptions?): Promise<Boolean> {
      val service = KeychainService.shared()
      return Promise.async(service.coroutineScope) {
        service.hasGenericPassword(options)
      }
    }

    override fun resetGenericPassword(options: NativeBaseOptions?): Promise<Boolean> {
      val service = KeychainService.shared()
      return Promise.async(service.coroutineScope) {
        service.resetGenericPassword(options)
      }
    }

    override fun getAllGenericPasswordServices(
      options: NativeGetAllOptions?
    ): Promise<Array<String>> {
      val service = KeychainService.shared()
      return Promise.async(service.coroutineScope) {
        service.getAllGenericPasswordServices()
      }
    }

    override fun setInternetCredentials(
      server: String,
      username: String,
      password: String,
      options: NativeSetOptions?
    ): Promise<NativeResult?> {
      val service = KeychainService.shared()
      return Promise.async(service.coroutineScope) {
        service.setInternetCredentials(server, username, password, options)
      }
    }

    override fun getInternetCredentials(
      server: String,
      options: NativeGetOptions?
    ): Promise<NativeInternetCredentials?> {
      val service = KeychainService.shared()
      return Promise.async(service.coroutineScope) {
        service.getInternetCredentials(server, options)
      }
    }

    override fun hasInternetCredentials(options: NativeBaseOptions): Promise<Boolean> {
      val service = KeychainService.shared()
      return Promise.async(service.coroutineScope) {
        service.hasInternetCredentials(options)
      }
    }

    override fun resetInternetCredentials(options: NativeBaseOptions): Promise<Boolean> {
      val service = KeychainService.shared()
      return Promise.async(service.coroutineScope) {
        service.resetInternetCredentials(options)
      }
    }

    override fun getAllInternetCredentialServers(
      options: NativeGetAllInternetServersOptions?
    ): Promise<Array<String>> {
      val service = KeychainService.shared()
      return Promise.async(service.coroutineScope) {
        service.getAllInternetCredentialServers(options)
      }
    }

    override fun getSupportedBiometryType(): Promise<String?> {
      val service = KeychainService.shared()
      return Promise.async(service.coroutineScope) {
        service.getSupportedBiometryType()
      }
    }

    override fun canImplyAuthentication(options: NativeAuthTypeOptions?): Promise<Boolean> {
      return Promise.resolved(false)
    }

    override fun getSecurityLevel(options: NativeAccessControlOptions?): Promise<String?> {
      val service = KeychainService.shared()
      return Promise.async(service.coroutineScope) {
        service.getSecurityLevel(options)
      }
    }

    override fun isPasscodeAuthAvailable(): Promise<Boolean> {
      val service = KeychainService.shared()
      return Promise.async(service.coroutineScope) {
        service.isPasscodeAuthAvailable()
      }
    }
  }
}
