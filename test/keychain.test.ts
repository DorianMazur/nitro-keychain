import { describe, expect, test } from 'bun:test'
import {
  ACCESS_CONTROL,
  ACCESSIBLE,
  AUTHENTICATION_TYPE,
  BIOMETRY_TYPE,
  ERROR_CODE,
  SECURITY_LEVEL,
  STORAGE_TYPE,
} from '../src/enums'
import { KeychainError, normalizeNativeError } from '../src/errors'
import { AUTH_PROMPT_DEFAULTS, normalizeAuthPrompt } from '../src/normalizeOptions'
import type { SetOptions } from '../src/types'

describe('normalizeAuthPrompt', () => {
  test('fills defaults without mutating caller options', () => {
    const input: SetOptions = {
      service: 'com.example.service',
      authenticationPrompt: { subtitle: 'Custom subtitle' },
    }
    const snapshot = structuredClone(input)

    const result = normalizeAuthPrompt(input)

    expect(input).toEqual(snapshot)
    expect(result.service).toBe('com.example.service')
    expect(result.authenticationPrompt).toEqual({
      title: AUTH_PROMPT_DEFAULTS.title,
      cancel: AUTH_PROMPT_DEFAULTS.cancel,
      subtitle: 'Custom subtitle',
    })
  })

  test('preserves caller overrides and handles undefined options', () => {
    const empty = normalizeAuthPrompt(undefined)
    expect(empty.authenticationPrompt).toEqual({
      title: AUTH_PROMPT_DEFAULTS.title,
      cancel: AUTH_PROMPT_DEFAULTS.cancel,
    })

    const custom = normalizeAuthPrompt({
      authenticationPrompt: { title: 'Unlock', cancel: 'Dismiss' },
    })
    expect(custom.authenticationPrompt).toEqual({
      title: 'Unlock',
      cancel: 'Dismiss',
    })
  })
})

describe('normalizeNativeError', () => {
  test('extracts error code from iOS RuntimeError format', () => {
    const err = normalizeNativeError(new Error('[E_AUTH_CANCELED] User canceled the operation.'))
    expect(err).toBeInstanceOf(KeychainError)
    expect(err.code).toBe(ERROR_CODE.AUTH_CANCELED)
    expect(err.message).toBe('User canceled the operation.')
  })

  test('extracts error code and strips stack trace from Android JNI format', () => {
    const raw = new Error(
      'java.lang.RuntimeException: [E_BIOMETRIC_NOT_ENROLLED] No biometrics enrolled on device.\n\tat com.margelo.nitro.keychain.KeychainService.setCredential(KeychainService.kt:97)\nCaused by: com.margelo.nitro.keychain.exceptions.KeychainException: No biometrics enrolled on device.'
    )
    const err = normalizeNativeError(raw)
    expect(err).toBeInstanceOf(KeychainError)
    expect(err.code).toBe(ERROR_CODE.BIOMETRIC_NOT_ENROLLED)
    expect(err.message).toBe('No biometrics enrolled on device.')
    expect(err.cause).toBe(raw)
  })

  test('falls back to E_INTERNAL_ERROR for unrecognized messages', () => {
    const err = normalizeNativeError(new Error('Something unexpected happened'))
    expect(err.code).toBe(ERROR_CODE.INTERNAL_ERROR)
    expect(err.message).toBe('Something unexpected happened')
  })
})

describe('enum values match react-native-keychain persisted formats', () => {
  test('storage type names match Android DataStore persisted cipher names', () => {
    expect(STORAGE_TYPE.AES_GCM).toBe('KeystoreAESGCM')
    expect(STORAGE_TYPE.AES_GCM_NO_AUTH).toBe('KeystoreAESGCM_NoAuth')
    expect(STORAGE_TYPE.RSA).toBe('KeystoreRSAECB')
    expect(STORAGE_TYPE.AES_CBC).toBe('KeystoreAESCBC')
  })

  test('access control and accessible enums match iOS/RNKC strings', () => {
    expect(ACCESSIBLE.AFTER_FIRST_UNLOCK).toBe('AccessibleAfterFirstUnlock')
    expect(ACCESS_CONTROL.BIOMETRY_ANY).toBe('BiometryAny')
    expect(AUTHENTICATION_TYPE.BIOMETRICS).toBe('AuthenticationWithBiometrics')
    expect(SECURITY_LEVEL.SECURE_HARDWARE).toBe('SECURE_HARDWARE')
    expect(BIOMETRY_TYPE.FACE_ID).toBe('FaceID')
  })
})
