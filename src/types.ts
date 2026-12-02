import type {
  ACCESS_CONTROL,
  ACCESSIBLE,
  AUTHENTICATION_TYPE,
  SECURITY_LEVEL,
  STORAGE_TYPE,
} from './enums'

export interface AuthenticationPrompt {
  title?: string
  subtitle?: string
  description?: string
  cancel?: string
}

export interface BaseOptions {
  service?: string
  accessGroup?: string
  cloudSync?: boolean
}

export interface SetOptions extends BaseOptions {
  accessible?: ACCESSIBLE
  accessControl?: ACCESS_CONTROL
  authenticationType?: AUTHENTICATION_TYPE
  securityLevel?: SECURITY_LEVEL
  storage?: STORAGE_TYPE
  authenticationPrompt?: AuthenticationPrompt
}

export interface GetOptions extends BaseOptions {
  authenticationType?: AUTHENTICATION_TYPE
  authenticationPrompt?: AuthenticationPrompt
}

export interface Result {
  service: string
  storage: string
}

export interface UserCredentials extends Result {
  username: string
  password: string
}
