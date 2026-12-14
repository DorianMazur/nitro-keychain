import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/KeychainTestHooks'

/** Raw `RN_KEYCHAIN` fields of one service: Base64 `:u` and `:p`, and the `:c` cipher reference. */
export interface RawKeychainRecord {
  username?: string
  password?: string
  cipher?: string
}

/**
 * Test controls for the native harness. They change Android Keystore keys and stored records
 * directly to reproduce damaged or legacy state. iOS has no equivalent and throws.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridKeychainTestHooks' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridKeychainTestHooks' } })
export declare class KeychainTestHooks extends HybridObject {
  public constructor()
  keystoreAliases(): string[]
  deleteKeystoreAlias(alias: string): void
  /** Generates a 256-bit AES key without user authentication. `blockMode` is `CBC` or `GCM`. */
  generateAesKey(alias: string, blockMode: string): void
  /**
   * Generates an authentication-bound RSA/ECB/PKCS1 key pair like nitro-keychain's RSA storage.
   * Without `canDecrypt`, the public key still encrypts but the private key rejects decryption.
   */
  generateRsaKey(alias: string, canDecrypt: boolean): void
  /** Stores a non-key trusted certificate entry under `alias` (`containsAlias` is true, `getKey` is null). */
  storeCertificateEntry(alias: string): void
  readRecord(service: string): Promise<RawKeychainRecord>
  /** Replaces the `:u`, `:p` and `:c` fields. An omitted field is removed. */
  writeRecord(service: string, record: RawKeychainRecord): Promise<void>
}
