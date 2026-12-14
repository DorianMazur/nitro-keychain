internal import NitroModules

/// The hooks reproduce Android Keystore state, which has no iOS equivalent.
final class HybridKeychainTestHooks: HybridKeychainTestHooksSpec {
  private struct AndroidOnly: Error, CustomStringConvertible {
    var description: String { "KeychainTestHooks is only available on Android." }
  }

  func keystoreAliases() throws -> [String] { throw AndroidOnly() }

  func deleteKeystoreAlias(alias: String) throws { throw AndroidOnly() }

  func generateAesKey(alias: String, blockMode: String) throws { throw AndroidOnly() }

  func generateRsaKey(alias: String, canDecrypt: Bool) throws { throw AndroidOnly() }

  func storeCertificateEntry(alias: String) throws { throw AndroidOnly() }

  func readRecord(service: String) throws -> any Promise<RawKeychainRecord> { throw AndroidOnly() }

  func writeRecord(service: String, record: RawKeychainRecord) throws -> any Promise<Void> {
    throw AndroidOnly()
  }
}
