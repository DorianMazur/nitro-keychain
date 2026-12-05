import { useCallback, useEffect, useRef, useState } from 'react'
import Keychain, {
  ACCESS_CONTROL,
  BIOMETRY_TYPE,
  ERROR_CODE,
  KeychainError,
  SECURITY_LEVEL,
  STORAGE_TYPE,
  type AuthenticationPrompt,
  type SetOptions,
} from 'nitro-keychain'
import { Platform } from 'nitro-ui-core'
import { useNavigation } from 'nitro-ui-navigation'
import {
  Text,
  TextInput,
  useColorScheme,
  useKeyboardInset,
  View,
  type TextInputEdit,
  type TextInputRef,
} from 'nitro-ui-renderer'
import { Button, Card, colors, Page } from './ui'

// Dedicated identities keep the playground away from the persistence fixture,
// the harness services and the app's default service.
const PLAYGROUND_SERVICE = 'com.nitrokeychain.example.playground'
const PLAYGROUND_SERVER = 'https://playground.nitrokeychain.test'
const DEFAULT_USERNAME = 'demo-user'
const MASK = '••••••••'

const AUTHENTICATION_PROMPT: AuthenticationPrompt = {
  title: 'Authentication required',
  subtitle: 'nitro-keychain Playground',
  description: 'Authenticate to continue with this demo credential.',
  cancel: 'Cancel',
}

type Kind = 'generic' | 'internet'
type Operation = 'save' | 'load' | 'list' | 'reset'
type CloudSync = 'default' | 'off' | 'on'

interface Choice<T> {
  label: string
  value: T
}

interface Outcome {
  title: string
  detail: string
  error: boolean
  durationMs?: number
}

interface Loaded {
  username: string
  password: string
  storage: string
  identity: string
  matchesLastSaved: boolean | null
}

interface Presence {
  generic: boolean | null
  internet: boolean | null
}

const CLOUD_SYNC_CHOICES: Choice<CloudSync>[] = [
  { label: 'Default', value: 'default' },
  { label: 'Local only', value: 'off' },
  { label: 'iCloud', value: 'on' },
]

const SECURITY_LEVEL_CHOICES: Choice<SECURITY_LEVEL>[] = [
  { label: 'Any', value: SECURITY_LEVEL.ANY },
  { label: 'Software', value: SECURITY_LEVEL.SECURE_SOFTWARE },
  { label: 'Hardware', value: SECURITY_LEVEL.SECURE_HARDWARE },
]

// Legacy AES-CBC is read-only for migrated entries, so it is not offered for writes.
const STORAGE_CHOICES: Choice<STORAGE_TYPE | undefined>[] = [
  { label: 'Automatic', value: undefined },
  { label: 'AES-GCM', value: STORAGE_TYPE.AES_GCM },
  { label: 'AES-GCM no auth', value: STORAGE_TYPE.AES_GCM_NO_AUTH },
  { label: 'RSA', value: STORAGE_TYPE.RSA },
]

const BIOMETRY_LABELS: Record<BIOMETRY_TYPE, string> = {
  [BIOMETRY_TYPE.TOUCH_ID]: 'Touch ID',
  [BIOMETRY_TYPE.FACE_ID]: 'Face ID',
  [BIOMETRY_TYPE.OPTIC_ID]: 'Optic ID',
  [BIOMETRY_TYPE.FINGERPRINT]: 'Fingerprint',
  [BIOMETRY_TYPE.FACE]: 'Face',
  [BIOMETRY_TYPE.IRIS]: 'Iris',
}

const EXPECTED_ERROR_TITLES: Partial<Record<ERROR_CODE, string>> = {
  [ERROR_CODE.AUTH_CANCELED]: 'Authentication cancelled',
  [ERROR_CODE.PASSCODE_NOT_SET]: 'Device passcode not set',
  [ERROR_CODE.BIOMETRIC_NOT_ENROLLED]: 'No biometrics enrolled',
  [ERROR_CODE.BIOMETRIC_UNAVAILABLE]: 'Biometrics unavailable',
  [ERROR_CODE.BIOMETRIC_TEMPORARILY_UNAVAILABLE]: 'Biometrics temporarily unavailable',
  [ERROR_CODE.BIOMETRIC_LOCKOUT]: 'Biometrics locked out',
  [ERROR_CODE.BIOMETRIC_LOCKOUT_PERMANENT]: 'Biometrics locked out',
  [ERROR_CODE.BIOMETRIC_TIMEOUT]: 'Authentication timed out',
  [ERROR_CODE.AUTH_INTERACTION_NOT_ALLOWED]: 'Authentication not allowed now',
  [ERROR_CODE.AUTH_INVALIDATED]: 'Credential invalidated',
  [ERROR_CODE.INVALID_PARAMETERS]: 'Options not supported',
}

/** A clearly synthetic, non-secret fixture with a fresh suffix for each save. */
function generateDemoPassword(): string {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  return `playground-fixture-${suffix}`
}

/** Builds a result from a rejection. Only the error code is shown, never a message that could echo inputs. */
function describeError(operation: Operation, error: unknown): Outcome {
  const fallback = `Could not ${operation} credentials`
  if (error instanceof KeychainError) {
    return {
      title: EXPECTED_ERROR_TITLES[error.code] ?? fallback,
      detail: `Error code ${error.code}.`,
      error: true,
    }
  }
  return { title: fallback, detail: 'Unexpected error.', error: true }
}

function ChoiceRow<T>({
  title,
  choices,
  selected,
  onSelect,
  disabled,
}: {
  title: string
  choices: Choice<T>[]
  selected: number
  onSelect: (index: number) => void
  disabled: boolean
}) {
  return (
    <View layout={{ gap: 6 }}>
      <Text fontSize={12} fontWeight="medium" color={colors.muted}>
        {title}
      </Text>
      <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {choices.map((choice, index) => (
          <Button
            key={choice.label}
            label={choice.label}
            selected={index === selected}
            disabled={disabled}
            onPress={() => onSelect(index)}
          />
        ))}
      </View>
    </View>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View
      layout={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: 12,
        paddingVertical: 4,
      }}
    >
      <Text fontSize={12} color={colors.faint}>
        {label}
      </Text>
      <Text fontSize={12} color={colors.text} layout={{ flexShrink: 1 }}>
        {value}
      </Text>
    </View>
  )
}

export function Playground() {
  const isIOS = Platform.OS === 'ios'
  const colorScheme = useColorScheme()
  const navigation = useNavigation()
  const keyboardOpen = useKeyboardInset() > 0
  const usernameInput = useRef<TextInputRef | null>(null)
  const operationInFlight = useRef(false)
  // Last value saved per kind and scope, used to confirm a load without revealing it.
  const lastSavedPassword = useRef(new Map<string, string>())

  const [kind, setKind] = useState<Kind>('generic')
  const [username, setUsername] = useState(DEFAULT_USERNAME)
  const [demoPassword, setDemoPassword] = useState(generateDemoPassword)
  const [biometryType, setBiometryType] = useState<BIOMETRY_TYPE | null>(null)
  const [accessIndex, setAccessIndex] = useState(0)
  const [cloudSyncIndex, setCloudSyncIndex] = useState(0)
  const [securityIndex, setSecurityIndex] = useState(0)
  const [storageIndex, setStorageIndex] = useState(0)
  const [presence, setPresence] = useState<Presence>({ generic: null, internet: null })
  const [presenceVersion, setPresenceVersion] = useState(0)
  const [busy, setBusy] = useState<Operation | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [revealed, setRevealed] = useState(false)

  const accessChoices: Choice<ACCESS_CONTROL | undefined>[] = [
    { label: 'None', value: undefined },
    { label: 'Passcode', value: ACCESS_CONTROL.DEVICE_PASSCODE },
    ...(isIOS ? [{ label: 'App password', value: ACCESS_CONTROL.APPLICATION_PASSWORD }] : []),
    ...(biometryType
      ? [{ label: BIOMETRY_LABELS[biometryType] ?? biometryType, value: ACCESS_CONTROL.BIOMETRY_CURRENT_SET }]
      : []),
  ]
  const accessControl = accessChoices[Math.min(accessIndex, accessChoices.length - 1)]?.value
  const cloudSyncMode = CLOUD_SYNC_CHOICES[cloudSyncIndex].value
  // Omitted and false both select local items; only an explicit choice is sent.
  const scopeOptions =
    isIOS && cloudSyncMode !== 'default' ? { cloudSync: cloudSyncMode === 'on' } : {}
  // Default and Local only address the same local item, so they share presence and comparison keys.
  const scopeKey = !isIOS ? 'android' : cloudSyncMode === 'on' ? 'icloud' : 'local'
  const comparisonKey = `${kind}:${scopeKey}`
  const identity = kind === 'internet' ? PLAYGROUND_SERVER : PLAYGROUND_SERVICE
  const disabled = busy !== null

  useEffect(() => {
    let current = true
    Keychain.getSupportedBiometryType()
      .then((type) => {
        if (current) setBiometryType(type)
      })
      .catch(() => {
        // Unavailable biometrics leave the other access controls usable.
      })
    return () => {
      current = false
    }
  }, [])

  useEffect(() => {
    let current = true
    const options = scopeKey === 'icloud' ? { cloudSync: true } : {}
    setPresence({ generic: null, internet: null })
    // Existence checks never prompt, even for protected items.
    Promise.all([
      Keychain.hasGenericPassword({ ...options, service: PLAYGROUND_SERVICE }).catch(() => null),
      Keychain.hasInternetCredentials({ ...options, server: PLAYGROUND_SERVER }).catch(() => null),
    ]).then(([generic, internet]) => {
      if (current) setPresence({ generic, internet })
    })
    return () => {
      current = false
    }
  }, [scopeKey, presenceVersion])

  const clearResult = useCallback(() => {
    setOutcome(null)
    setLoaded(null)
    setRevealed(false)
  }, [])

  const run = async (operation: Operation) => {
    if (operationInFlight.current) {
      return
    }
    operationInFlight.current = true
    usernameInput.current?.blur()
    setBusy(operation)
    clearResult()
    const start = Date.now()
    try {
      if (operation === 'save') {
        const name = username.trim()
        if (name.length === 0) {
          setOutcome({ title: 'Username required', detail: 'Enter a demo username to save.', error: true })
          return
        }
        const options: SetOptions = {
          ...scopeOptions,
          accessControl,
          authenticationPrompt: AUTHENTICATION_PROMPT,
          ...(isIOS
            ? {}
            : {
                securityLevel: SECURITY_LEVEL_CHOICES[securityIndex].value,
                storage: STORAGE_CHOICES[storageIndex].value,
              }),
        }
        const result =
          kind === 'internet'
            ? await Keychain.setInternetCredentials(PLAYGROUND_SERVER, name, demoPassword, {
                ...options,
                server: PLAYGROUND_SERVER,
              })
            : await Keychain.setGenericPassword(name, demoPassword, {
                ...options,
                service: PLAYGROUND_SERVICE,
              })
        if (result === false) {
          setOutcome({ title: 'Not saved', detail: 'Secure storage returned no result.', error: true })
          return
        }
        lastSavedPassword.current.set(comparisonKey, demoPassword)
        // Rotate so each save stores a fresh synthetic value.
        setDemoPassword(generateDemoPassword())
        setOutcome({
          title: 'Credentials saved',
          detail: `Stored for ${identity} with ${result.storage}.`,
          error: false,
          durationMs: Date.now() - start,
        })
      } else if (operation === 'load') {
        const options = {
          ...scopeOptions,
          accessControl,
          authenticationPrompt: AUTHENTICATION_PROMPT,
        }
        const credentials =
          kind === 'internet'
            ? await Keychain.getInternetCredentials(PLAYGROUND_SERVER, {
                ...options,
                server: PLAYGROUND_SERVER,
              })
            : await Keychain.getGenericPassword({ ...options, service: PLAYGROUND_SERVICE })
        // Only a resolved native read establishes that authentication succeeded.
        if (credentials === false) {
          setOutcome({
            title: 'No credentials stored',
            detail: `Nothing saved for ${identity} in this scope.`,
            error: false,
            durationMs: Date.now() - start,
          })
          return
        }
        const expected = lastSavedPassword.current.get(comparisonKey) ?? null
        setLoaded({
          username: credentials.username,
          password: credentials.password,
          storage: credentials.storage,
          identity:
            'server' in credentials && typeof credentials.server === 'string'
              ? credentials.server
              : (credentials.service ?? identity),
          matchesLastSaved: expected === null ? null : expected === credentials.password,
        })
        setOutcome({
          title: 'Credentials loaded',
          detail: `Read from ${identity}.`,
          error: false,
          durationMs: Date.now() - start,
        })
      } else if (operation === 'list') {
        const identifiers =
          kind === 'internet'
            ? await Keychain.getAllInternetCredentialServers({ ...scopeOptions, skipUIAuth: true })
            : await Keychain.getAllGenericPasswordServices({ skipUIAuth: true })
        setOutcome({
          title: kind === 'internet' ? 'Servers listed' : 'Services listed',
          detail: identifiers.length > 0 ? identifiers.join('\n') : 'None found.',
          error: false,
          durationMs: Date.now() - start,
        })
      } else {
        // Reset only the selected kind in the selected scope; the other credential stays.
        const removed =
          kind === 'internet'
            ? await Keychain.resetInternetCredentials({ ...scopeOptions, server: PLAYGROUND_SERVER })
            : await Keychain.resetGenericPassword({ ...scopeOptions, service: PLAYGROUND_SERVICE })
        if (!removed) {
          setOutcome({
            title: 'Not reset',
            detail: `Secure storage reported nothing removed for ${identity}.`,
            error: true,
            durationMs: Date.now() - start,
          })
          return
        }
        lastSavedPassword.current.delete(comparisonKey)
        setOutcome({
          title: 'Credential reset',
          detail: `Removed the ${kind === 'internet' ? 'internet' : 'generic'} credential for ${identity}.`,
          error: false,
          durationMs: Date.now() - start,
        })
      }
    } catch (error) {
      setOutcome(describeError(operation, error))
    } finally {
      operationInFlight.current = false
      setBusy(null)
      setPresenceVersion((value) => value + 1)
    }
  }

  // Native tabs keep this screen mounted, so drafts survive tab switches.
  // Leaving the tab re-masks a revealed password and dismisses username focus.
  useEffect(
    () =>
      navigation.addListener('blur', () => {
        setRevealed(false)
        usernameInput.current?.blur()
      }),
    [navigation]
  )

  // Reject native edits while an operation runs; the username is part of its request.
  const holdEdits = useCallback((edit: TextInputEdit) => edit.text, [])

  const presenceLabel = (value: boolean | null) =>
    value === null ? '—' : value ? 'Stored' : 'Empty'

  return (
    <>
      <Page>
        <View layout={{ flexDirection: 'row', gap: 6 }}>
          <Button
            label="Generic password"
            expand
            selected={kind === 'generic'}
            disabled={disabled}
            onPress={() => {
              setKind('generic')
              clearResult()
            }}
          />
          <Button
            label="Internet credentials"
            expand
            selected={kind === 'internet'}
            disabled={disabled}
            onPress={() => {
              setKind('internet')
              clearResult()
            }}
          />
        </View>

        <Card title="Credential">
          <Row label={kind === 'internet' ? 'Server' : 'Service'} value={identity} />
          {isIOS ? (
            <Row label="Scope" value={cloudSyncMode === 'on' ? 'iCloud Keychain' : 'This device'} />
          ) : null}
          <View layout={{ gap: 6 }}>
            <Text fontSize={12} fontWeight="medium" color={colors.muted}>
              Username
            </Text>
            <TextInput
              ref={usernameInput}
              defaultValue={username}
              placeholder="Demo username"
              onTextChanged={(change) => setUsername(change.text)}
              onBeforeTextChange={disabled ? holdEdits : undefined}
              isUserInteractionEnabled={!disabled}
              // Android's native input always draws black text, and iOS follows the system
              // appearance, so only dark iOS gets the dark field.
              style={{
                background: isIOS && colorScheme === 'dark' ? colors.control : '#ffffff',
                cornerRadius: 8,
              }}
              layout={{ minHeight: 44, paddingHorizontal: 12 }}
            />
          </View>
          <View layout={{ gap: 6 }}>
            <Text fontSize={12} fontWeight="medium" color={colors.muted}>
              Password
            </Text>
            <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text fontSize={13} color={colors.text} layout={{ flexShrink: 1 }}>
                {`${MASK} generated (${demoPassword.length} chars)`}
              </Text>
              <Button
                label="New value"
                disabled={disabled}
                onPress={() => setDemoPassword(generateDemoPassword())}
              />
            </View>
            <Text fontSize={11} color={colors.faint}>
              Synthetic demo value only. Do not enter real credentials.
            </Text>
          </View>
        </Card>

        <Card title={isIOS ? 'Protection · Apple Keychain' : 'Protection · Android Keystore'}>
          <ChoiceRow
            title="Access control"
            choices={accessChoices}
            selected={Math.min(accessIndex, accessChoices.length - 1)}
            disabled={disabled}
            onSelect={setAccessIndex}
          />
          {isIOS ? (
            <ChoiceRow
              title="iCloud sync"
              choices={CLOUD_SYNC_CHOICES}
              selected={cloudSyncIndex}
              disabled={disabled}
              onSelect={(index) => {
                setCloudSyncIndex(index)
                clearResult()
              }}
            />
          ) : (
            <>
              <ChoiceRow
                title="Security level"
                choices={SECURITY_LEVEL_CHOICES}
                selected={securityIndex}
                disabled={disabled}
                onSelect={setSecurityIndex}
              />
              <ChoiceRow
                title="Cipher storage"
                choices={STORAGE_CHOICES}
                selected={storageIndex}
                disabled={disabled}
                onSelect={setStorageIndex}
              />
            </>
          )}
          <View layout={{ flexDirection: 'row', gap: 16 }}>
            <Text fontSize={12} color={colors.faint}>
              {`Generic: ${presenceLabel(presence.generic)}`}
            </Text>
            <Text fontSize={12} color={colors.faint}>
              {`Internet: ${presenceLabel(presence.internet)}`}
            </Text>
          </View>
        </Card>

        {/* Details only; the footer shows the current status title. */}
        {outcome && !busy ? (
          <Card title="Result">
            <Text fontSize={13} color={colors.muted}>
              {outcome.detail}
            </Text>
            {outcome.durationMs !== undefined ? (
              <Text fontSize={12} color={colors.accent}>
                {`${outcome.durationMs} ms`}
              </Text>
            ) : null}
            {loaded ? (
              <View>
                <Row label="Username" value={loaded.username} />
                <Row label="Password" value={revealed ? loaded.password : MASK} />
                <Row
                  label="Matches last save"
                  value={
                    loaded.matchesLastSaved === null
                      ? 'Unknown (saved before this session)'
                      : loaded.matchesLastSaved
                        ? 'Yes'
                        : 'No'
                  }
                />
                <Row label="Storage" value={loaded.storage} />
                <Row label={kind === 'internet' ? 'Server' : 'Service'} value={loaded.identity} />
                <View layout={{ flexDirection: 'row', marginTop: 6 }}>
                  <Button
                    label={revealed ? 'Hide password' : 'Reveal password'}
                    onPress={() => setRevealed((value) => !value)}
                  />
                </View>
              </View>
            ) : null}
          </Card>
        ) : null}
      </Page>
      {/* Fixed action bar above the native tab bar, like the RN reference. */}
      <View
        style={{ background: colors.ground }}
        layout={{
          width: '100%',
          maxWidth: 604,
          alignSelf: 'center',
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 8,
          gap: 8,
        }}
      >
        <View layout={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Save" expand disabled={disabled} onPress={() => run('save')} />
          <Button label="Load" expand disabled={disabled} onPress={() => run('load')} />
          <Button label="List" expand disabled={disabled} onPress={() => run('list')} />
          <Button label="Reset" expand disabled={disabled} onPress={() => run('reset')} />
        </View>
        {/* Latest status stays above the fold, right under the buttons. */}
        {busy ? (
          <Text fontSize={14} fontWeight="semibold" color={colors.text} layout={{ alignSelf: 'center' }}>
            Waiting for secure storage…
          </Text>
        ) : keyboardOpen ? (
          // The keyboard covers the native tabs; Done only dismisses it and changes no state.
          <View layout={{ flexDirection: 'row' }}>
            <Button label="Done" expand onPress={() => usernameInput.current?.blur()} />
          </View>
        ) : outcome ? (
          <Text
            fontSize={14}
            fontWeight="semibold"
            color={outcome.error ? colors.negative : colors.text}
            layout={{ alignSelf: 'center' }}
          >
            {outcome.title}
          </Text>
        ) : (
          <Text fontSize={11} color={colors.faint} layout={{ alignSelf: 'center' }}>
            Reset clears only the selected credential in this scope.
          </Text>
        )}
      </View>
    </>
  )
}
