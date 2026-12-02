import {
  ACCESS_CONTROL,
  ACCESSIBLE,
  AUTHENTICATION_TYPE,
  BIOMETRY_TYPE,
  ERROR_CODE,
  SECURITY_LEVEL,
  STORAGE_TYPE,
} from './enums'
import { KeychainError, wrapNativeCall } from './errors'
import { Keychain } from './Keychain.nitro'
import { AUTH_PROMPT_DEFAULTS, normalizeAuthPrompt } from './normalizeOptions'
import type {
  AccessControlOption,
  AuthenticationTypeOption,
  BaseOptions,
  GetAllInternetCredentialServersOptions,
  GetAllOptions,
  GetOptions,
  InternetCredentials,
  Result,
  SetOptions,
  UserCredentials,
} from './types'

/**
 * Saves the `username` and `password` combination for the given service.
 * Resolves to `{ service, storage }` on success, or `false` if storage returned no result.
 */
export async function setGenericPassword(
  username: string,
  password: string,
  options?: SetOptions
): Promise<false | Result> {
  const result = await wrapNativeCall(
    Keychain.setGenericPassword(username, password, normalizeAuthPrompt(options))
  )
  return result ?? false
}

/**
 * Fetches the `username` and `password` combination for the given service.
 * Resolves to `UserCredentials` when found, or `false` when no credentials exist.
 * Keychain/Keystore and authentication errors reject the promise with a {@link KeychainError}.
 */
export async function getGenericPassword(
  options?: GetOptions
): Promise<false | UserCredentials> {
  const result = await wrapNativeCall(
    Keychain.getGenericPassword(normalizeAuthPrompt(options))
  )
  return result ?? false
}

/**
 * Checks whether a generic password exists for the given service without triggering authentication UI.
 */
export function hasGenericPassword(options?: BaseOptions): Promise<boolean> {
  return wrapNativeCall(Keychain.hasGenericPassword(options))
}

/**
 * Deletes generic password entries for the given service.
 */
export function resetGenericPassword(options?: BaseOptions): Promise<boolean> {
  return wrapNativeCall(Keychain.resetGenericPassword(options))
}

/**
 * Gets all service keys used in generic password entries.
 */
export function getAllGenericPasswordServices(
  options?: GetAllOptions
): Promise<string[]> {
  return wrapNativeCall(Keychain.getAllGenericPasswordServices(options))
}

/**
 * Saves internet credentials for the given server.
 */
export async function setInternetCredentials(
  server: string,
  username: string,
  password: string,
  options?: SetOptions
): Promise<false | Result> {
  const result = await wrapNativeCall(
    Keychain.setInternetCredentials(
      server,
      username,
      password,
      normalizeAuthPrompt(options)
    )
  )
  return result ?? false
}

/**
 * Fetches internet credentials for the given server.
 * Resolves to `InternetCredentials` when found, or `false` when absent.
 */
export async function getInternetCredentials(
  server: string,
  options?: GetOptions
): Promise<false | InternetCredentials> {
  const result = await wrapNativeCall(
    Keychain.getInternetCredentials(server, normalizeAuthPrompt(options))
  )
  if (!result) {
    return false
  }
  if (result.server !== undefined) {
    return {
      server: result.server,
      ...(result.service !== undefined ? { service: result.service } : {}),
      username: result.username,
      password: result.password,
      storage: result.storage,
    }
  }
  return {
    service: result.service ?? server,
    username: result.username,
    password: result.password,
    storage: result.storage,
  }
}

/**
 * Checks whether internet credentials exist for the given server without triggering authentication UI.
 */
export function hasInternetCredentials(options: BaseOptions): Promise<boolean> {
  return wrapNativeCall(Keychain.hasInternetCredentials(options))
}

/**
 * Deletes internet credential entries for the given server.
 */
export function resetInternetCredentials(
  options: BaseOptions
): Promise<boolean> {
  return wrapNativeCall(Keychain.resetInternetCredentials(options))
}

/**
 * Lists distinct internet credential servers without returning usernames or passwords.
 */
export function getAllInternetCredentialServers(
  options?: GetAllInternetCredentialServersOptions
): Promise<string[]> {
  return wrapNativeCall(Keychain.getAllInternetCredentialServers(options))
}

/**
 * Gets the type of biometric authentication supported by the device, or `null` if unavailable/unenrolled.
 */
export async function getSupportedBiometryType(): Promise<null | BIOMETRY_TYPE> {
  const biometry = await wrapNativeCall(Keychain.getSupportedBiometryType())
  return (biometry as BIOMETRY_TYPE | undefined) ?? null
}

/**
 * Checks whether the current device supports the specified authentication policy (iOS).
 * Resolves to `false` on Android.
 */
export function canImplyAuthentication(
  options?: AuthenticationTypeOption
): Promise<boolean> {
  return wrapNativeCall(Keychain.canImplyAuthentication(options))
}

/**
 * Returns the security level supported on the current device (Android), or `null` on iOS.
 */
export async function getSecurityLevel(
  options?: AccessControlOption
): Promise<null | SECURITY_LEVEL> {
  const level = await wrapNativeCall(Keychain.getSecurityLevel(options))
  return (level as SECURITY_LEVEL | undefined) ?? null
}

/**
 * Checks whether device passcode authentication is available on the current device.
 */
export function isPasscodeAuthAvailable(): Promise<boolean> {
  return wrapNativeCall(Keychain.isPasscodeAuthAvailable())
}

export * from './enums'
export * from './types'
export { KeychainError, AUTH_PROMPT_DEFAULTS, normalizeAuthPrompt }

export default {
  ACCESSIBLE,
  ACCESS_CONTROL,
  AUTHENTICATION_TYPE,
  SECURITY_LEVEL,
  BIOMETRY_TYPE,
  STORAGE_TYPE,
  ERROR_CODE,
  KeychainError,
  setGenericPassword,
  getGenericPassword,
  hasGenericPassword,
  resetGenericPassword,
  getAllGenericPasswordServices,
  setInternetCredentials,
  getInternetCredentials,
  hasInternetCredentials,
  resetInternetCredentials,
  getAllInternetCredentialServers,
  getSupportedBiometryType,
  canImplyAuthentication,
  getSecurityLevel,
  isPasscodeAuthAvailable,
}
