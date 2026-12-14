# nitro-keychain

Store credentials in the iOS Keychain or encrypt them with Android Keystore keys through one TypeScript API for [NitroUI](https://github.com/margelo/nitro-ui). The package uses Nitro v1 bindings and follows the `react-native-keychain` storage formats.

## Installation

The example app and device tests use NitroUI 0.3.0.

```sh
bun add nitro-keychain
bun run nitro-ui prepare
```

NitroUI autolinks both platforms automatically:
- **iOS:** Links `NitroKeychain` via SwiftPM (`Security` and `LocalAuthentication` frameworks).
- **Android:** Registers `com.margelo.nitro.keychain.KeychainActivityInitializer` via `NitroActivityInitializer` and adds `androidx.biometric` + `androidx.datastore:datastore-preferences`.

> **iOS Simulator note:** Keychain operations on iOS Simulator require an ad-hoc code signature (Xcode's default `"Sign to Run Locally"`). If building via CLI with `CODE_SIGNING_ALLOWED=NO`, Keychain calls may return `E_INVALID_PARAMETERS` (`errSecMissingEntitlement`). Build in Xcode or pass `CODE_SIGN_IDENTITY="-" CODE_SIGNING_ALLOWED=YES` when running on iOS Simulator.

## Usage

```ts
import Keychain, {
  ACCESS_CONTROL,
  ACCESSIBLE,
  ERROR_CODE,
  KeychainError,
} from 'nitro-keychain'

// Save generic credentials
await Keychain.setGenericPassword('alice', 'super-secret', {
  service: 'com.myapp.auth',
  accessible: ACCESSIBLE.AFTER_FIRST_UNLOCK,
})

// Check existence without triggering authentication UI
const exists = await Keychain.hasGenericPassword({ service: 'com.myapp.auth' })

// Retrieve credentials (`false` if absent; rejects with `KeychainError` on error)
const creds = await Keychain.getGenericPassword({ service: 'com.myapp.auth' })
if (creds) {
  // Use creds.username and creds.password to sign in.
}

// Reset credentials
await Keychain.resetGenericPassword({ service: 'com.myapp.auth' })
```

### Biometric / Passcode protection

If your iOS app uses Face ID, add `NSFaceIDUsageDescription` inside the top-level `<dict>` in the app target's `Info.plist`. iOS shows this message when asking for permission. Describe why your app needs Face ID and rebuild the app. [Apple documentation](https://developer.apple.com/documentation/bundleresources/information-property-list/nsfaceidusagedescription)

```xml
<key>NSFaceIDUsageDescription</key>
<string>Use Face ID to unlock your saved credentials.</string>
```

```ts
try {
  await Keychain.setGenericPassword('alice', 'top-secret', {
    service: 'com.myapp.vault',
    accessControl: ACCESS_CONTROL.BIOMETRY_ANY_OR_DEVICE_PASSCODE,
    accessible: ACCESSIBLE.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
    authenticationPrompt: {
      title: 'Authenticate to protect your credentials',
      cancel: 'Cancel',
    },
  })
} catch (error) {
  if (error instanceof KeychainError && error.code === ERROR_CODE.AUTH_CANCELED) {
    // Handle user cancellation gracefully
  }
}
```

## API

- **Generic passwords:** `setGenericPassword`, `getGenericPassword`, `hasGenericPassword`, `resetGenericPassword`, `getAllGenericPasswordServices`
- **Internet credentials:** `setInternetCredentials`, `getInternetCredentials`, `hasInternetCredentials`, `resetInternetCredentials`, `getAllInternetCredentialServers`
- **Device capabilities:** `getSupportedBiometryType` (`BIOMETRY_TYPE | null`), `canImplyAuthentication` (`boolean`), `getSecurityLevel` (`SECURITY_LEVEL | null`), `isPasscodeAuthAvailable` (`boolean`)
- **Enums & errors:** `ACCESSIBLE`, `ACCESS_CONTROL`, `AUTHENTICATION_TYPE`, `SECURITY_LEVEL`, `BIOMETRY_TYPE`, `STORAGE_TYPE`, `ERROR_CODE`, `KeychainError`

### Return & error contracts

- Missing credentials resolve to `false` (never `null` or thrown errors).
- Unsupported capabilities (`getSupportedBiometryType`, `getSecurityLevel` on iOS) resolve to `null`.
- Authentication, policy, and storage failures reject with a `KeychainError` carrying a standardized `error.code` from `ERROR_CODE`.
- Requested `accessControl` and `securityLevel` constraints are strictly enforced and never silently weakened.
- On Android, reads never create, replace or delete Keystore keys. A read rejects instead of resolving to `false` when a stored credential's key is missing or unreadable or does not match the recorded cipher, or when the record is malformed or incomplete (only some of its `:u`, `:p` and `:c` fields are stored). Key failures and records that cannot be parsed reject with `E_STORAGE_ACCESS_ERROR`, and a later read can succeed after a temporary Keystore failure clears. Ciphertext that fails to decrypt rejects with the decryption error. `hasGenericPassword` and `hasInternetCredentials` report a record only when all three fields are stored. An explicit save or reset repairs a damaged record. For `E_AUTH_INVALIDATED`, ask the user to sign in again and save the fresh credential under the same service or server.

## React Native → NitroUI migration compatibility

- **iOS:** Uses the same Keychain classes (`kSecClassGenericPassword`, `kSecClassInternetPassword`), attributes (`kSecAttrService`, `kSecAttrServer`, `kSecAttrAccount`, `kSecValueData` UTF-8, `kSecAttrSynchronizable`, `kSecAttrAccessGroup`, `kSecUseDataProtectionKeychain`), and strict `cloudSync` scoping (`false`/omitted vs `true`) as `react-native-keychain`.
- **Android:** Preserves the `RN_KEYCHAIN` DataStore name, `SharedPreferencesMigration`, `:u`/`:p`/`:c`/`:a`/`:k` keys, and Android Keystore cipher formats (`KeystoreAESGCM`, `KeystoreAESGCM_NoAuth`, `KeystoreRSAECB`, plus read support for legacy `KeystoreAESCBC`).

### Android key replacement

A new credential uses a key named after its service or server, as in `react-native-keychain`. Later saves keep using the credential's key while it is healthy and matches the requested storage and security level. A save uses a new key instead when:

- the credential's key is missing, unreadable, incompatible or permanently invalidated, or its RSA private key fails verification;
- the save selects a different cipher, for example by adding or removing `accessControl` or by passing another `storage`;
- an entry with the service or server name exists in the Keystore, but no complete stored credential uses it.

The new key has the requested protection and an alias of the form `RNKeychain-replacement-<UUID>`. The save records it in `:c` as `<cipher>:<alias>` in the same write as the ciphertext. Only then does it remove the previous key, unless another stored credential still uses it. A Keystore entry that no complete stored credential owns stays in the Keystore. A failed or canceled save leaves the stored credential and its key unchanged. Reads reject a `:c` alias in any other form, and saves and resets never use or delete the key it names.

Released versions, nitro-keychain 0.1.0 and `react-native-keychain` up to 11.0.0, store only the cipher name in `:c` and cannot read a credential stored under a replacement key. If an app downgrades and saves that credential again, the older version stores it in the earlier format under the key named after the service or server, and leaves the replacement key unused in the Keystore. The credential remains readable after upgrading again. [oblador/react-native-keychain#837](https://github.com/oblador/react-native-keychain/pull/837), merged after 11.0.0 but not yet released, uses the same encoding and alias form.

## Example app

The example app matches `react-native-keychain`'s workbench. Switch between **Generic password** and **Internet credentials**, enter a username and password, choose platform protection options (**Access control**, **iCloud sync** on iOS, or **Security level** and **Cipher storage** on Android), and use **Save**, **Load**, **List**, and **Reset** (which clears both credential types in the current sync setting).

## Tests

Each branch push and pull request runs **iOS E2E** and **Android E2E** in [GitHub Actions](https://github.com/DorianMazur/nitro-keychain/actions/workflows/device-tests.yml). Each job runs the NitroUI native integration suite on a fresh simulator or emulator, then runs Maestro against the release example to verify the generic/internet credential workbench and cold-restart persistence.

The Android suite includes `example/__tests__/keystoreRecovery.android.harness.ts`, which uses the example's `KeychainTestHooks` module to delete and replace Keystore keys and to rewrite stored records.

To replay both flows, install the release example on a simulator or emulator and run the following from the repository root with the device's UDID or adb serial.

```sh
maestro --device <device-id> test example/.maestro/
```

## License

MIT
