import { KeychainTestHooks } from 'app-keychaintesthooks'
import { afterEach, beforeEach, describe, expect, it } from 'nitro-ui-harness'
import Keychain, { ERROR_CODE, KeychainError, STORAGE_TYPE } from 'nitro-keychain'

// Android Keystore regressions. The hooks delete or replace keys and rewrite stored records the
// way a failed provider, an older library version or tampering would leave them.
const hooks = new KeychainTestHooks()

const SERVICE = 'com.nitrokeychain.harness.keystore'
const OTHER_SERVICE = 'com.nitrokeychain.harness.keystore.other'
const SERVER = 'https://keystore.nitrokeychain.test'
// The empty default service keys AES-GCM without authentication under this cipher name, so a
// service with this name shares the key in records written by earlier versions.
const DEFAULT_ALIAS = STORAGE_TYPE.AES_GCM_NO_AUTH
const REPLACEMENT = /^RNKeychain-replacement-[0-9a-f-]{36}$/
const ROTATED = /^KeystoreAESGCM_NoAuth:RNKeychain-replacement-[0-9a-f-]{36}$/

let aliasesBefore: string[] = []

const replacementAliases = () => hooks.keystoreAliases().filter((alias) => REPLACEMENT.test(alias))

async function cleanup() {
  await Keychain.resetGenericPassword()
  await Keychain.resetGenericPassword({ service: SERVICE })
  await Keychain.resetGenericPassword({ service: OTHER_SERVICE })
  await Keychain.resetGenericPassword({ service: DEFAULT_ALIAS })
  await Keychain.resetInternetCredentials({ server: SERVER })
  for (const alias of [SERVICE, OTHER_SERVICE, SERVER, DEFAULT_ALIAS]) {
    hooks.deleteKeystoreAlias(alias)
  }
}

async function rejection(promise: Promise<unknown>): Promise<KeychainError> {
  let caught: unknown
  try {
    await promise
  } catch (error) {
    caught = error
  }
  expect(caught).toBeInstanceOf(KeychainError)
  return caught as KeychainError
}

async function expectCredentials(service: string | undefined, username: string, password: string) {
  const credentials = await Keychain.getGenericPassword(service === undefined ? undefined : { service })
  expect(credentials).not.toBe(false)
  if (credentials !== false) {
    expect(credentials.username).toBe(username)
    expect(credentials.password).toBe(password)
  }
}

async function cipherOf(service: string) {
  return (await hooks.readRecord(service)).cipher
}

describe('Android Keystore key ownership', () => {
  beforeEach(async () => {
    await cleanup()
    aliasesBefore = replacementAliases()
  })

  afterEach(async () => {
    await cleanup()
    // Every test removes the keys it staged.
    expect(replacementAliases()).toEqual(aliasesBefore)
  })

  it('keeps the published record format and service alias for healthy writes', async () => {
    await Keychain.setGenericPassword('alice', 'secret-1', { service: SERVICE })
    expect(await cipherOf(SERVICE)).toBe(STORAGE_TYPE.AES_GCM_NO_AUTH)
    expect(hooks.keystoreAliases()).toContain(SERVICE)

    await Keychain.setGenericPassword('alice', 'secret-2', { service: SERVICE })
    expect(await cipherOf(SERVICE)).toBe(STORAGE_TYPE.AES_GCM_NO_AUTH)
    expect(replacementAliases()).toEqual(aliasesBefore)
    await expectCredentials(SERVICE, 'alice', 'secret-2')

    await Keychain.resetGenericPassword({ service: SERVICE })
    expect(hooks.keystoreAliases()).not.toContain(SERVICE)
  })

  it('rejects reads of a credential whose key is missing without creating a key', async () => {
    await Keychain.setGenericPassword('alice', 'secret-1', { service: SERVICE })
    const record = await hooks.readRecord(SERVICE)
    hooks.deleteKeystoreAlias(SERVICE)

    for (let attempt = 0; attempt < 2; attempt++) {
      const error = await rejection(Keychain.getGenericPassword({ service: SERVICE }))
      expect(error.code).toBe(ERROR_CODE.STORAGE_ACCESS_ERROR)
      expect(hooks.keystoreAliases()).not.toContain(SERVICE)
    }
    expect(await Keychain.hasGenericPassword({ service: SERVICE })).toBe(true)
    expect(await hooks.readRecord(SERVICE)).toEqual(record)

    // An explicit save replaces the lost key under a new alias committed with the ciphertext.
    await Keychain.setGenericPassword('alice', 'secret-2', { service: SERVICE })
    const rotated = await cipherOf(SERVICE)
    expect(rotated).toMatch(ROTATED)
    const alias = rotated!.split(':')[1]
    expect(hooks.keystoreAliases()).toContain(alias)
    expect(hooks.keystoreAliases()).not.toContain(SERVICE)
    await expectCredentials(SERVICE, 'alice', 'secret-2')

    // Later saves reuse the healthy replacement key.
    await Keychain.setGenericPassword('alice', 'secret-3', { service: SERVICE })
    expect(await cipherOf(SERVICE)).toBe(rotated)
    await expectCredentials(SERVICE, 'alice', 'secret-3')

    expect(await Keychain.resetGenericPassword({ service: SERVICE })).toBe(true)
    expect(hooks.keystoreAliases()).not.toContain(alias)
    expect(await Keychain.getGenericPassword({ service: SERVICE })).toBe(false)
  })

  it('keeps an incompatible key on read and retires it only after an overwrite commits', async () => {
    await Keychain.setGenericPassword('alice', 'secret-1', { service: SERVICE })
    hooks.deleteKeystoreAlias(SERVICE)
    hooks.generateAesKey(SERVICE, 'CBC')

    const error = await rejection(Keychain.getGenericPassword({ service: SERVICE }))
    expect(error.code).toBe(ERROR_CODE.STORAGE_ACCESS_ERROR)
    expect(hooks.keystoreAliases()).toContain(SERVICE)

    await Keychain.setGenericPassword('alice', 'secret-2', { service: SERVICE })
    expect(await cipherOf(SERVICE)).toMatch(ROTATED)
    // The previous record owned the alias, so it is removed after the commit.
    expect(hooks.keystoreAliases()).not.toContain(SERVICE)
    await expectCredentials(SERVICE, 'alice', 'secret-2')
  })

  it('rejects malformed ciphertext without blocking an overwrite or reset', async () => {
    await Keychain.setGenericPassword('alice', 'secret-1', { service: SERVICE })
    const record = await hooks.readRecord(SERVICE)

    await hooks.writeRecord(SERVICE, { ...record, username: '%%% not base64 %%%' })
    const invalid = await rejection(Keychain.getGenericPassword({ service: SERVICE }))
    expect(invalid.code).toBe(ERROR_CODE.STORAGE_ACCESS_ERROR)
    expect(await Keychain.hasGenericPassword({ service: SERVICE })).toBe(true)

    // A healthy key is reused for the overwrite, so the record keeps its published format.
    await Keychain.setGenericPassword('alice', 'secret-2', { service: SERVICE })
    expect(await cipherOf(SERVICE)).toBe(STORAGE_TYPE.AES_GCM_NO_AUTH)
    await expectCredentials(SERVICE, 'alice', 'secret-2')

    await hooks.writeRecord(SERVICE, { ...record, password: 'AAAA' })
    await rejection(Keychain.getGenericPassword({ service: SERVICE }))
    expect(hooks.keystoreAliases()).toContain(SERVICE)

    expect(await Keychain.resetGenericPassword({ service: SERVICE })).toBe(true)
    expect(await Keychain.hasGenericPassword({ service: SERVICE })).toBe(false)
    expect(hooks.keystoreAliases()).not.toContain(SERVICE)
  })

  it('rejects incomplete records and lets a save or reset repair them', async () => {
    await Keychain.setGenericPassword('alice', 'secret-1', { service: SERVICE })
    const record = await hooks.readRecord(SERVICE)

    await hooks.writeRecord(SERVICE, { username: record.username, cipher: record.cipher })
    const error = await rejection(Keychain.getGenericPassword({ service: SERVICE }))
    expect(error.code).toBe(ERROR_CODE.STORAGE_ACCESS_ERROR)

    // An incomplete record cannot show that it owns the service key, so the save keeps that key.
    await Keychain.setGenericPassword('alice', 'secret-2', { service: SERVICE })
    const rotated = await cipherOf(SERVICE)
    expect(rotated).toMatch(ROTATED)
    expect(hooks.keystoreAliases()).toContain(SERVICE)
    await expectCredentials(SERVICE, 'alice', 'secret-2')

    await hooks.writeRecord(SERVICE, { cipher: rotated })
    await rejection(Keychain.getGenericPassword({ service: SERVICE }))
    expect(await Keychain.resetGenericPassword({ service: SERVICE })).toBe(true)
    expect(await Keychain.getGenericPassword({ service: SERVICE })).toBe(false)
    // Reset removes the record without deleting a key that the record could not prove it owns.
    const replacement = rotated!.split(':')[1]
    expect(hooks.keystoreAliases()).toContain(replacement)
    hooks.deleteKeystoreAlias(replacement)
  })

  it('rejects a record that names a foreign key without using or deleting that key', async () => {
    await Keychain.setGenericPassword('bob', 'other-secret', { service: OTHER_SERVICE })
    const other = await hooks.readRecord(OTHER_SERVICE)

    // Another service's ciphertext and key: reading it would return that service's credential.
    await hooks.writeRecord(SERVICE, {
      ...other,
      cipher: `${STORAGE_TYPE.AES_GCM_NO_AUTH}:${OTHER_SERVICE}`,
    })
    const foreign = await rejection(Keychain.getGenericPassword({ service: SERVICE }))
    expect(foreign.code).toBe(ERROR_CODE.STORAGE_ACCESS_ERROR)

    await Keychain.setGenericPassword('alice', 'secret-1', { service: SERVICE })
    expect(await cipherOf(SERVICE)).toBe(STORAGE_TYPE.AES_GCM_NO_AUTH)
    expect(hooks.keystoreAliases()).toContain(OTHER_SERVICE)
    await expectCredentials(SERVICE, 'alice', 'secret-1')

    await hooks.writeRecord(SERVICE, {
      ...(await hooks.readRecord(SERVICE)),
      cipher: `${STORAGE_TYPE.AES_GCM_NO_AUTH}:`,
    })
    const empty = await rejection(Keychain.getGenericPassword({ service: SERVICE }))
    expect(empty.code).toBe(ERROR_CODE.STORAGE_ACCESS_ERROR)
    expect(await Keychain.resetGenericPassword({ service: SERVICE })).toBe(true)
    expect(await Keychain.getGenericPassword({ service: SERVICE })).toBe(false)
    // Neither the foreign key nor the key the damaged record could not prove it owns is deleted.
    expect(hooks.keystoreAliases()).toContain(OTHER_SERVICE)
    expect(hooks.keystoreAliases()).toContain(SERVICE)
    await expectCredentials(OTHER_SERVICE, 'bob', 'other-secret')
  })

  it('rejects records with an empty cipher name and repairs them cleanly', async () => {
    await Keychain.setGenericPassword('alice', 'secret-1', { service: SERVICE })
    const record = await hooks.readRecord(SERVICE)
    hooks.deleteKeystoreAlias(SERVICE)

    await hooks.writeRecord(SERVICE, { ...record, cipher: '' })
    expect(await Keychain.hasGenericPassword({ service: SERVICE })).toBe(false)
    expect(await Keychain.getAllGenericPasswordServices()).not.toContain(SERVICE)
    const emptyCipher = await rejection(Keychain.getGenericPassword({ service: SERVICE }))
    expect(emptyCipher.code).toBe(ERROR_CODE.STORAGE_ACCESS_ERROR)

    // With no key under SERVICE, saving repairs the damaged record in the published format.
    await Keychain.setGenericPassword('alice', 'secret-2', { service: SERVICE })
    expect(await cipherOf(SERVICE)).toBe(STORAGE_TYPE.AES_GCM_NO_AUTH)
    await expectCredentials(SERVICE, 'alice', 'secret-2')

    const bogusAlias = 'RNKeychain-replacement-00000000-0000-0000-0000-000000000000'
    hooks.generateAesKey(bogusAlias, 'GCM')
    try {
      await hooks.writeRecord(SERVICE, { ...record, cipher: `:${bogusAlias}` })
      const emptyPrefix = await rejection(Keychain.getGenericPassword({ service: SERVICE }))
      expect(emptyPrefix.code).toBe(ERROR_CODE.STORAGE_ACCESS_ERROR)
      expect(await Keychain.resetGenericPassword({ service: SERVICE })).toBe(true)
      expect(hooks.keystoreAliases()).toContain(bogusAlias)
    } finally {
      hooks.deleteKeystoreAlias(bogusAlias)
    }
  })

  it('does not take over or delete a key that no stored credential owns', async () => {
    hooks.generateAesKey(SERVICE, 'GCM')

    await Keychain.setGenericPassword('alice', 'secret-1', { service: SERVICE })
    expect(await cipherOf(SERVICE)).toMatch(ROTATED)
    expect(hooks.keystoreAliases()).toContain(SERVICE)
    await expectCredentials(SERVICE, 'alice', 'secret-1')

    await Keychain.resetGenericPassword({ service: SERVICE })
    expect(hooks.keystoreAliases()).toContain(SERVICE)
  })

  it('does not overwrite or delete an unowned certificate entry', async () => {
    hooks.storeCertificateEntry(SERVICE)

    await Keychain.setGenericPassword('alice', 'secret-1', { service: SERVICE })
    expect(await cipherOf(SERVICE)).toMatch(ROTATED)
    expect(hooks.keystoreAliases()).toContain(SERVICE)
    await expectCredentials(SERVICE, 'alice', 'secret-1')

    await Keychain.resetGenericPassword({ service: SERVICE })
    expect(hooks.keystoreAliases()).toContain(SERVICE)
  })

  it('preserves the committed credential when a write fails', async () => {
    await Keychain.setGenericPassword('alice', 'secret-1', { service: SERVICE })
    const record = await hooks.readRecord(SERVICE)
    const aliases = hooks.keystoreAliases()

    // RSA requires a lock screen to create keys, and 2048-bit PKCS#1 cannot encrypt this value.
    await rejection(
      Keychain.setGenericPassword('alice', 'x'.repeat(300), {
        service: SERVICE,
        storage: STORAGE_TYPE.RSA,
      })
    )
    expect(await hooks.readRecord(SERVICE)).toEqual(record)
    expect(hooks.keystoreAliases()).toEqual(aliases)
    await expectCredentials(SERVICE, 'alice', 'secret-1')
  })

  it('reads and replaces legacy AES-CBC credentials', async () => {
    await Keychain.setGenericPassword('legacy', 'cbc-secret', {
      service: SERVICE,
      storage: STORAGE_TYPE.AES_CBC,
    })
    expect(await cipherOf(SERVICE)).toBe(STORAGE_TYPE.AES_CBC)
    const legacy = await Keychain.getGenericPassword({ service: SERVICE })
    expect(legacy !== false && legacy.storage).toBe(STORAGE_TYPE.AES_CBC)
    await expectCredentials(SERVICE, 'legacy', 'cbc-secret')

    await Keychain.setGenericPassword('current', 'gcm-secret', { service: SERVICE })
    expect(await cipherOf(SERVICE)).toMatch(ROTATED)
    expect(hooks.keystoreAliases()).not.toContain(SERVICE)
    const current = await Keychain.getGenericPassword({ service: SERVICE })
    expect(current !== false && current.storage).toBe(STORAGE_TYPE.AES_GCM_NO_AUTH)
    await expectCredentials(SERVICE, 'current', 'gcm-secret')
  })

  it('keeps a legacy key that the default service shares with a service of the same name', async () => {
    await Keychain.setGenericPassword('default', 'default-secret')
    expect(hooks.keystoreAliases()).toContain(DEFAULT_ALIAS)
    // Earlier versions saved the named service under the same key.
    await hooks.writeRecord(DEFAULT_ALIAS, await hooks.readRecord(''))
    await expectCredentials(DEFAULT_ALIAS, 'default', 'default-secret')

    // Changing the default credential's cipher stages a replacement key.
    await Keychain.setGenericPassword('default', 'cbc-secret', { storage: STORAGE_TYPE.AES_CBC })
    expect(await cipherOf('')).toMatch(/^KeystoreAESCBC:RNKeychain-replacement-/)
    expect(hooks.keystoreAliases()).toContain(DEFAULT_ALIAS)
    await expectCredentials(DEFAULT_ALIAS, 'default', 'default-secret')
    await expectCredentials(undefined, 'default', 'cbc-secret')

    // Once only the named service uses the key, its reset removes it.
    await Keychain.resetGenericPassword({ service: DEFAULT_ALIAS })
    expect(hooks.keystoreAliases()).not.toContain(DEFAULT_ALIAS)
    await expectCredentials(undefined, 'default', 'cbc-secret')
  })

  it('applies the same key handling to internet credentials', async () => {
    await Keychain.setInternetCredentials(SERVER, 'net-user', 'net-secret-1')
    hooks.deleteKeystoreAlias(SERVER)

    const error = await rejection(Keychain.getInternetCredentials(SERVER))
    expect(error.code).toBe(ERROR_CODE.STORAGE_ACCESS_ERROR)
    expect(hooks.keystoreAliases()).not.toContain(SERVER)
    expect(await Keychain.hasInternetCredentials({ server: SERVER })).toBe(true)

    await Keychain.setInternetCredentials(SERVER, 'net-user', 'net-secret-2')
    expect(await cipherOf(SERVER)).toMatch(ROTATED)
    expect(await Keychain.getAllInternetCredentialServers()).toContain(SERVER)
    const credentials = await Keychain.getInternetCredentials(SERVER)
    expect(credentials !== false && credentials.password).toBe('net-secret-2')
  })

  it('reuses a healthy RSA key pair for prompt-free overwrites', async () => {
    if (!(await Keychain.isPasscodeAuthAvailable())) {
      // RSA keys require authentication, which needs a device lock screen.
      return
    }
    await Keychain.setGenericPassword('rsa', 'rsa-secret-1', {
      service: OTHER_SERVICE,
      storage: STORAGE_TYPE.RSA,
    })
    await Keychain.setGenericPassword('rsa', 'rsa-secret-2', {
      service: OTHER_SERVICE,
      storage: STORAGE_TYPE.RSA,
    })
    expect(await cipherOf(OTHER_SERVICE)).toBe(STORAGE_TYPE.RSA)
    expect(hooks.keystoreAliases()).toContain(OTHER_SERVICE)
  })

  it('replaces an RSA key pair whose private key fails verification during an overwrite', async () => {
    if (!(await Keychain.isPasscodeAuthAvailable())) {
      return
    }
    await Keychain.setGenericPassword('rsa', 'rsa-secret-1', {
      service: OTHER_SERVICE,
      storage: STORAGE_TYPE.RSA,
    })
    // The public key still encrypts, but the private key rejects decryption without a prompt.
    hooks.deleteKeystoreAlias(OTHER_SERVICE)
    hooks.generateRsaKey(OTHER_SERVICE, false)

    await Keychain.setGenericPassword('rsa', 'rsa-secret-2', {
      service: OTHER_SERVICE,
      storage: STORAGE_TYPE.RSA,
    })
    expect(await cipherOf(OTHER_SERVICE)).toMatch(/^KeystoreRSAECB:RNKeychain-replacement-[0-9a-f-]{36}$/)
    expect(hooks.keystoreAliases()).not.toContain(OTHER_SERVICE)
  })
})
