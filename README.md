# nitro-keychain

Secure credential storage (**iOS Keychain** & **Android Keystore**) built for [NitroUI](https://github.com/margelo/nitro-ui) using Nitro `HybridObject` bindings.

> **Status:** Early work in progress (`0.0.1`). Initial TypeScript types and Nitro module metadata are included; Swift (iOS) and Kotlin (Android) native implementations are under active development.

## Planned features

- Generic and internet credential storage (`setGenericPassword`, `getGenericPassword`, `resetGenericPassword`, `hasGenericPassword`)
- iOS Keychain (`Security.framework` + `LocalAuthentication`) via SwiftPM
- Android Keystore + DataStore + `BiometricPrompt` via Kotlin & `NitroActivityInitializer`
- Biometry & security-level inspection (`getSupportedBiometryType`, `getSecurityLevel`)

## License

MIT
