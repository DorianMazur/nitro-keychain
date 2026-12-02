import { afterEach, beforeEach, describe, expect, it } from 'nitro-ui-harness'
import Keychain, {
  ACCESS_CONTROL,
  ACCESSIBLE,
  AUTHENTICATION_TYPE,
  ERROR_CODE,
  KeychainError,
  normalizeAuthPrompt,
  STORAGE_TYPE,
  type SetOptions,
} from 'nitro-keychain'
import { Platform } from 'nitro-ui-core'

const SERVICE_A = 'com.nitrokeychain.harness.serviceA'
const SERVICE_B = 'com.nitrokeychain.harness.serviceB'
const SERVICE_SYNC = 'com.nitrokeychain.harness.cloudSync'
const SERVICE_UNICODE = 'com.nitrokeychain.harness.unicode'
const SERVER_A = 'https://api-a.nitrokeychain.test'
const SERVER_B = 'https://api-b.nitrokeychain.test'

async function cleanupAll() {
  await Keychain.resetGenericPassword({ service: SERVICE_A })
  await Keychain.resetGenericPassword({ service: SERVICE_B })
  await Keychain.resetGenericPassword({ service: SERVICE_SYNC, cloudSync: false })
  await Keychain.resetGenericPassword({ service: SERVICE_SYNC, cloudSync: true })
  await Keychain.resetGenericPassword({ service: SERVICE_UNICODE })
  await Keychain.resetInternetCredentials({ server: SERVER_A })
  await Keychain.resetInternetCredentials({ server: SERVER_B })
}

describe('nitro-keychain native integration', () => {
  beforeEach(async () => {
    await cleanupAll()
  })

  afterEach(async () => {
    await cleanupAll()
  })

  describe('Generic Passwords', () => {
    it('returns false when credentials do not exist', async () => {
      expect(await Keychain.hasGenericPassword({ service: SERVICE_A })).toBe(false)
      expect(await Keychain.getGenericPassword({ service: SERVICE_A })).toBe(false)
    })

    it('stores, checks existence, retrieves, overwrites, and resets credentials', async () => {
      const setRes = await Keychain.setGenericPassword('alice', 'secret-1', {
        service: SERVICE_A,
        accessible: ACCESSIBLE.AFTER_FIRST_UNLOCK,
      })
      expect(setRes).not.toBe(false)
      if (setRes !== false) {
        expect(setRes.service).toBe(SERVICE_A)
        expect(setRes.storage).toBe(
          Platform.OS === 'ios' ? 'keychain' : STORAGE_TYPE.AES_GCM_NO_AUTH
        )
      }

      expect(await Keychain.hasGenericPassword({ service: SERVICE_A })).toBe(true)

      const creds = await Keychain.getGenericPassword({ service: SERVICE_A })
      expect(creds).not.toBe(false)
      if (creds !== false) {
        expect(creds.service).toBe(SERVICE_A)
        expect(creds.username).toBe('alice')
        expect(creds.password).toBe('secret-1')
      }

      // Overwrite existing entry
      await Keychain.setGenericPassword('alice-v2', 'secret-2', { service: SERVICE_A })
      const updated = await Keychain.getGenericPassword({ service: SERVICE_A })
      expect(updated).not.toBe(false)
      if (updated !== false) {
        expect(updated.username).toBe('alice-v2')
        expect(updated.password).toBe('secret-2')
      }

      // Reset removes the entry cleanly
      expect(await Keychain.resetGenericPassword({ service: SERVICE_A })).toBe(true)
      expect(await Keychain.hasGenericPassword({ service: SERVICE_A })).toBe(false)
      expect(await Keychain.getGenericPassword({ service: SERVICE_A })).toBe(false)
    })

    it('isolates multiple services and lists all services', async () => {
      await Keychain.setGenericPassword('userA', 'passA', { service: SERVICE_A })
      await Keychain.setGenericPassword('userB', 'passB', { service: SERVICE_B })

      const services = await Keychain.getAllGenericPasswordServices({ skipUIAuth: true })
      expect(services).toContain(SERVICE_A)
      expect(services).toContain(SERVICE_B)

      await Keychain.resetGenericPassword({ service: SERVICE_A })

      expect(await Keychain.getGenericPassword({ service: SERVICE_A })).toBe(false)
      const credsB = await Keychain.getGenericPassword({ service: SERVICE_B })
      expect(credsB).not.toBe(false)
      if (credsB !== false) {
        expect(credsB.username).toBe('userB')
        expect(credsB.password).toBe('passB')
      }
    })

    it('handles Unicode usernames and passwords accurately', async () => {
      const unicodeUser = '用户-🔐-ñ'
      const unicodePass = 'p@ssw0rd-🚀-مرحبا-こんにちは'

      await Keychain.setGenericPassword(unicodeUser, unicodePass, {
        service: SERVICE_UNICODE,
      })

      const creds = await Keychain.getGenericPassword({ service: SERVICE_UNICODE })
      expect(creds).not.toBe(false)
      if (creds !== false) {
        expect(creds.username).toBe(unicodeUser)
        expect(creds.password).toBe(unicodePass)
      }
    })

    it('handles concurrent set and get calls safely', async () => {
      await Promise.all([
        Keychain.setGenericPassword('u1', 'p1', { service: SERVICE_A }),
        Keychain.setGenericPassword('u2', 'p2', { service: SERVICE_B }),
      ])

      const [resA, resB] = await Promise.all([
        Keychain.getGenericPassword({ service: SERVICE_A }),
        Keychain.getGenericPassword({ service: SERVICE_B }),
      ])

      expect(resA).not.toBe(false)
      expect(resB).not.toBe(false)
      if (resA !== false && resB !== false) {
        expect(resA.username).toBe('u1')
        expect(resA.password).toBe('p1')
        expect(resB.username).toBe('u2')
        expect(resB.password).toBe('p2')
      }
    })

    if (Platform.OS === 'ios') {
      it('keeps iOS cloudSync false/omitted strictly separate from cloudSync true', async () => {
        await Keychain.setGenericPassword('local-user', 'local-pass', {
          service: SERVICE_SYNC,
        })
        await Keychain.setGenericPassword('sync-user', 'sync-pass', {
          service: SERVICE_SYNC,
          cloudSync: true,
        })

        const omitted = await Keychain.getGenericPassword({ service: SERVICE_SYNC })
        const explicitFalse = await Keychain.getGenericPassword({
          service: SERVICE_SYNC,
          cloudSync: false,
        })
        const synced = await Keychain.getGenericPassword({
          service: SERVICE_SYNC,
          cloudSync: true,
        })

        expect(omitted !== false && omitted.username).toBe('local-user')
        expect(explicitFalse !== false && explicitFalse.username).toBe('local-user')
        expect(synced !== false && synced.username).toBe('sync-user')

        await Keychain.resetGenericPassword({ service: SERVICE_SYNC, cloudSync: true })

        expect(await Keychain.hasGenericPassword({ service: SERVICE_SYNC, cloudSync: true })).toBe(false)
        expect(await Keychain.hasGenericPassword({ service: SERVICE_SYNC, cloudSync: false })).toBe(true)
      })
    }
  })

  describe('Internet Credentials', () => {
    it('supports full lifecycle and server listing', async () => {
      expect(await Keychain.hasInternetCredentials({ server: SERVER_A })).toBe(false)
      expect(await Keychain.getInternetCredentials(SERVER_A)).toBe(false)

      await Keychain.setInternetCredentials(SERVER_A, 'net-alice', 'net-pass-a')
      await Keychain.setInternetCredentials(SERVER_B, 'net-bob', 'net-pass-b')

      expect(await Keychain.hasInternetCredentials({ server: SERVER_A })).toBe(true)

      const credsA = await Keychain.getInternetCredentials(SERVER_A)
      expect(credsA).not.toBe(false)
      if (credsA !== false) {
        expect(credsA.username).toBe('net-alice')
        expect(credsA.password).toBe('net-pass-a')
      }

      const servers = await Keychain.getAllInternetCredentialServers()
      expect(servers).toContain(SERVER_A)
      expect(servers).toContain(SERVER_B)

      await Keychain.resetInternetCredentials({ server: SERVER_A })
      expect(await Keychain.hasInternetCredentials({ server: SERVER_A })).toBe(false)
      expect(await Keychain.hasInternetCredentials({ server: SERVER_B })).toBe(true)
    })
  })

  describe('Capabilities, Option Normalization, and Error Contracts', () => {
    it('normalizes authenticationPrompt without mutating caller options', () => {
      const options: SetOptions = {
        service: SERVICE_A,
        authenticationPrompt: { description: 'Desc' },
      }
      const normalized = normalizeAuthPrompt(options)
      expect(options.authenticationPrompt?.title).toBeUndefined()
      expect(normalized.authenticationPrompt.title).toBe('Authenticate to retrieve secret')
      expect(normalized.authenticationPrompt.cancel).toBe('Cancel')
      expect(normalized.authenticationPrompt.description).toBe('Desc')
    })

    it('reports platform capabilities with null for unsupported values', async () => {
      const biometry = await Keychain.getSupportedBiometryType()
      const canAuth = await Keychain.canImplyAuthentication({
        authenticationType: AUTHENTICATION_TYPE.DEVICE_PASSCODE_OR_BIOMETRICS,
      })
      const securityLevel = await Keychain.getSecurityLevel()
      const passcode = await Keychain.isPasscodeAuthAvailable()

      expect(biometry === null || typeof biometry === 'string').toBe(true)
      expect(typeof passcode).toBe('boolean')

      if (Platform.OS === 'ios') {
        expect(securityLevel).toBeNull()
        expect(typeof canAuth).toBe('boolean')
      } else {
        expect(securityLevel).not.toBeNull()
        expect(canAuth).toBe(false)
      }
    })

    it('rejects invalid operations with structured KeychainError codes', async () => {
      let caught: unknown
      try {
        if (Platform.OS === 'android') {
          await Keychain.setGenericPassword('', '', { service: SERVICE_A })
        } else {
          await Keychain.setGenericPassword('u', 'p', {
            service: SERVICE_A,
            accessControl: 'InvalidAccessControl' as ACCESS_CONTROL,
          })
        }
      } catch (err) {
        caught = err
      }

      expect(caught).toBeInstanceOf(KeychainError)
      if (caught instanceof KeychainError) {
        expect(caught.code).toBe(ERROR_CODE.INVALID_PARAMETERS)
      }
    })
  })
})
