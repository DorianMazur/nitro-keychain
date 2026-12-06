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
- On Android, reads never create, replace or delete Keystore keys. When a stored credential's key is missing or unreadable, does not match the recorded cipher, or the stored data is malformed, the read rejects instead of resolving to `false`, so a later read can succeed after a temporary Keystore failure clears. For `E_AUTH_INVALIDATED`, ask the user to sign in again and save the fresh credential under the same service or server.

## React Native → NitroUI migration compatibility

- **iOS:** Uses the same Keychain classes (`kSecClassGenericPassword`, `kSecClassInternetPassword`), attributes (`kSecAttrService`, `kSecAttrServer`, `kSecAttrAccount`, `kSecValueData` UTF-8, `kSecAttrSynchronizable`, `kSecAttrAccessGroup`, `kSecUseDataProtectionKeychain`), and strict `cloudSync` scoping (`false`/omitted vs `true`) as `react-native-keychain`.
- **Android:** Preserves the `RN_KEYCHAIN` DataStore name, `SharedPreferencesMigration`, `:u`/`:p`/`:c`/`:a`/`:k` keys, and Android Keystore cipher formats (`KeystoreAESGCM`, `KeystoreAESGCM_NoAuth`, `KeystoreRSAECB`, plus read support for legacy `KeystoreAESCBC`).

### Android key replacement

A new credential uses a key named after its service or server, as in `react-native-keychain`. Later saves keep using the credential's key while it is healthy and matches the requested storage and security level. Otherwise, such as when the key is missing, unreadable, permanently invalidated or uses a different cipher, the save encrypts the credential with a new key that has the requested protection. It records the new key's alias in `:c` as `<cipher>:<alias>` in the same write as the ciphertext. Only then does it remove the previous key, unless another stored credential still uses it. A failed or canceled save leaves the stored credential and its key unchanged.

nitro-keychain 0.1.0 looks up keys only by service or server, so it cannot read credentials stored under a replacement key. If an app downgrades to it and saves those credentials again, they remain readable after upgrading.

## Tests

Each branch push and pull request runs **iOS E2E** and **Android E2E** in [GitHub Actions](https://github.com/DorianMazur/nitro-keychain/actions/workflows/device-tests.yml). Each job runs the NitroUI native integration suite on a fresh simulator or emulator. Maestro then drives the example app to save a credential, restart the process, verify the stored value, and clear it.

The Android suite includes `example/__tests__/keystoreRecovery.android.harness.ts`, which uses the example's `KeychainTestHooks` module to delete and replace Keystore keys and to rewrite stored records.

To replay the UI test locally, install the release build of the example on a simulator or emulator and run the following from the repository root with the device's UDID or adb serial.

```sh
maestro --device <device-id> test example/.maestro/persistence.yaml
```

## License

MIT
