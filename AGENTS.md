# Working on nitro-keychain

`nitro-keychain` is a bare NitroUI module for iOS Keychain and Android
Keystore-backed credential storage. The library ships TypeScript sources,
Swift and Kotlin implementations, and generated Nitro bindings. The example is
a consumer of the library. Read [the example instructions](example/AGENTS.md)
when changing it or upgrading its NitroUI SDK.

## Where to work

| Concern | Source |
| --- | --- |
| Public API, option defaults and errors | `src/index.ts`, `src/types.ts`, `src/enums.ts`, `src/normalizeOptions.ts`, `src/errors.ts` |
| Native contract and bindings | `src/Keychain.nitro.ts`, `nitro.json`. Run `bun run specs` after a spec change and commit the resulting `nitrogen/generated/` changes. |
| Apple storage, authentication and linking | `ios/HybridKeychain.swift`, `ios/KeychainOptions.swift`, `ios/KeychainErrors.swift`, `Package.swift` |
| Android storage, authentication and linking | Under `android/src/main/java/com/margelo/nitro/keychain/`, start with `KeychainService.kt`, `DataStorePrefsStorage.kt`, `cipherStorage/`, `resultHandler/` and `KeychainActivityInitializer.kt`. Registration is in `package.json`, dependencies in `android/build.gradle`. |
| Consumer setup and native test commands | [README](README.md), [device workflow](.github/workflows/device-tests.yml) |

Keep the module in Nitro's bare environment and free of React Native runtime
dependencies. When updating the example SDK, check the installed
`nitro-ui-cli` manifest for its matching `nitro-core` and `nitrogen` versions.

## Contracts to preserve

- Keep the public functions, Nitro spec and native implementations aligned. A
  missing credential resolves to `false`. Nullable capability queries return
  `null` when unsupported. Authentication and storage failures reject with a
  `KeychainError`. Preserve prompt defaults and caller overrides without
  mutating the caller's options or nested prompt.
- Keep plaintext credentials and cryptographic keys out of logs and errors.
  Honor the requested access control and security level, including on overwrite
  or migration.
- On iOS, preserve the Keychain item class, service or server, access group and
  synchronization scope for reads, replacements and deletes. Omitted
  `cloudSync` and `false` select local items, while `true` selects synchronizable
  items. Existence checks must avoid prompting for protected items.
- On Android, preserve the `RN_KEYCHAIN` DataStore, SharedPreferences migration,
  service aliases, cipher names, ciphertext format and `:u`, `:p`, `:c`, `:a`, `:k`
  keys. Use the entry's recorded cipher for reads, including legacy AES-CBC.
  Serialize cipher operations with the existing mutex. Launch biometric prompts
  on the main thread with the current Activity and settle each operation once,
  including cancellation.
- For a storage format change, test reading data **written by the previous
  implementation**. For React Native migration claims, seed credentials with
  `react-native-keychain` and read them after an in-place app upgrade with the
  same application identity and signing configuration.

## Running checks

Install dependencies separately in the root and `example/` with
`bun install --frozen-lockfile`. The example's postinstall runs NitroUI
preparation. After changing a local dependency, verify the example resolves the
updated library before rebuilding.

| Change | Verification |
| --- | --- |
| TypeScript API or normalization | From the root, run `bun run typecheck` and `bun test`. Run `bun run typecheck` in `example/` for consumer code. |
| Spec, native behavior or SDK | Rebuild the affected platform and run `example/__tests__/keychain.harness.ts`. From `example/`, use `bun run test:android` with a connected emulator. For iOS, use the signed Debug simulator build in the device workflow, then `bun run test:ios --skip-build --device <UDID>`. |
| Restart persistence | Install the rebuilt release example. From `example/`, run `maestro --device <device-id> test .maestro/persistence.yaml`. The flow saves, relaunches, verifies and clears its test credential. |
| Docs or packaging | Verify referenced paths and commands. Use `npm pack --dry-run` to check the published file list. |

Use test-specific services and clear them explicitly. Simulator tests can verify
Keychain query isolation. Use physical devices for hardware security or biometric
enforcement claims.

## Releases

Keep upstream MIT notices with adapted code. Update the README when setup or
public behavior changes. Publish to npm only when the user explicitly requests
the release.
