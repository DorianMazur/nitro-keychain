import type {
  ACCESS_CONTROL,
  ACCESSIBLE,
  AUTHENTICATION_TYPE,
  SECURITY_LEVEL,
  STORAGE_TYPE,
} from './enums'

export interface AuthenticationPrompt {
  /** The title for the authentication prompt. */
  title?: string
  /** The subtitle for the authentication prompt (Android). */
  subtitle?: string
  /** The description for the authentication prompt (Android). */
  description?: string
  /** The cancel button text for the authentication prompt (Android). */
  cancel?: string
}

export interface BaseOptions {
  /** The service name to associate with the keychain item. Defaults to app bundle ID on iOS / empty alias on Android. */
  service?: string
  /** The server name to associate with an internet credential item. */
  server?: string
  /** Whether to synchronize the keychain item to iCloud (iOS). Omitted and `false` select non-synchronizable items; `true` selects synchronizable items. */
  cloudSync?: boolean
  /** The access group to share keychain items between apps (iOS). */
  accessGroup?: string
}

export interface AccessControlOption {
  /** The access control policy to use for the keychain item. */
  accessControl?: ACCESS_CONTROL
}

export interface AuthenticationTypeOption {
  /** Authentication type for policy checks (iOS). Defaults to `AUTHENTICATION_TYPE.DEVICE_PASSCODE_OR_BIOMETRICS`. */
  authenticationType?: AUTHENTICATION_TYPE
}

export interface SetOptions extends BaseOptions, AccessControlOption {
  /** When the keychain item is accessible (iOS). Defaults to `ACCESSIBLE.AFTER_FIRST_UNLOCK`. */
  accessible?: ACCESSIBLE
  /** Authentication type (iOS). */
  authenticationType?: AUTHENTICATION_TYPE
  /** Minimum required Keystore security level (Android). */
  securityLevel?: SECURITY_LEVEL
  /** Explicit cryptographic storage implementation (Android). */
  storage?: STORAGE_TYPE
  /** Authentication prompt configuration. */
  authenticationPrompt?: AuthenticationPrompt
}

export interface GetOptions extends BaseOptions, AccessControlOption {
  /** Authentication type (iOS). */
  authenticationType?: AUTHENTICATION_TYPE
  /** Authentication prompt configuration. */
  authenticationPrompt?: AuthenticationPrompt
}

export interface GetAllOptions {
  /** Whether items requiring user authentication should be skipped (iOS). */
  skipUIAuth?: boolean
}

export interface GetAllInternetCredentialServersOptions
  extends Pick<BaseOptions, 'cloudSync' | 'accessGroup'> {
  /** Skip items that would require authentication rather than displaying UI (iOS). Defaults to `true`. */
  skipUIAuth?: boolean
  /** Include older Android records whose credential kind was not recorded. Defaults to `false`. */
  includeLegacy?: boolean
}

export interface Result {
  /** The service name associated with the keychain item. */
  service: string
  /** The storage type used for the keychain item (`'keychain'` on iOS, `STORAGE_TYPE` on Android). */
  storage: STORAGE_TYPE | 'keychain' | string
}

export interface UserCredentials extends Result {
  /** The stored username. */
  username: string
  /** The stored password. */
  password: string
}

/** Internet credentials use `server` on iOS and `service` on Android. */
export type InternetCredentials = Omit<UserCredentials, 'service'> &
  ({ server: string; service?: string } | { service: string; server?: string })
