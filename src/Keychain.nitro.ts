import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/Keychain'

export interface NativeAuthPrompt {
  title?: string
  subtitle?: string
  description?: string
  cancel?: string
}

export interface NativeBaseOptions {
  service?: string
  server?: string
  accessGroup?: string
  cloudSync?: boolean
}

export interface NativeSetOptions {
  service?: string
  server?: string
  accessGroup?: string
  cloudSync?: boolean
  accessible?: string
  accessControl?: string
  authenticationType?: string
  securityLevel?: string
  storage?: string
  authenticationPrompt?: NativeAuthPrompt
}

export interface NativeGetOptions {
  service?: string
  server?: string
  accessGroup?: string
  cloudSync?: boolean
  accessControl?: string
  authenticationType?: string
  authenticationPrompt?: NativeAuthPrompt
}

export interface NativeGetAllOptions {
  skipUIAuth?: boolean
}

export interface NativeGetAllInternetServersOptions {
  cloudSync?: boolean
  accessGroup?: string
  skipUIAuth?: boolean
  includeLegacy?: boolean
}

export interface NativeAccessControlOptions {
  accessControl?: string
}

export interface NativeAuthTypeOptions {
  authenticationType?: string
}

export interface NativeResult {
  service: string
  storage: string
}

export interface NativeUserCredentials {
  service: string
  username: string
  password: string
  storage: string
}

export interface NativeInternetCredentials {
  server?: string
  service?: string
  username: string
  password: string
  storage: string
}

@iOS({ language: 'swift', implementation: { className: 'HybridKeychain' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridKeychain' } })
export declare class Keychain extends HybridObject {
  static setGenericPassword(
    username: string,
    password: string,
    options?: NativeSetOptions
  ): Promise<NativeResult | undefined>

  static getGenericPassword(
    options?: NativeGetOptions
  ): Promise<NativeUserCredentials | undefined>

  static hasGenericPassword(options?: NativeBaseOptions): Promise<boolean>

  static resetGenericPassword(options?: NativeBaseOptions): Promise<boolean>

  static getAllGenericPasswordServices(
    options?: NativeGetAllOptions
  ): Promise<string[]>

  static setInternetCredentials(
    server: string,
    username: string,
    password: string,
    options?: NativeSetOptions
  ): Promise<NativeResult | undefined>

  static getInternetCredentials(
    server: string,
    options?: NativeGetOptions
  ): Promise<NativeInternetCredentials | undefined>

  static hasInternetCredentials(options: NativeBaseOptions): Promise<boolean>

  static resetInternetCredentials(options: NativeBaseOptions): Promise<boolean>

  static getAllInternetCredentialServers(
    options?: NativeGetAllInternetServersOptions
  ): Promise<string[]>

  static getSupportedBiometryType(): Promise<string | undefined>

  static canImplyAuthentication(
    options?: NativeAuthTypeOptions
  ): Promise<boolean>

  static getSecurityLevel(
    options?: NativeAccessControlOptions
  ): Promise<string | undefined>

  static isPasscodeAuthAvailable(): Promise<boolean>
}
