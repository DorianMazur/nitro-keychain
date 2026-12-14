import { useCallback, useEffect, useRef, useState } from 'react'
import Keychain, {
  type InternetCredentials,
  type UserCredentials,
} from 'nitro-keychain'
import {
  Keyboard,
  ScrollView,
  ScrollViewContent,
  Text,
  TextInput,
  useKeyboardInset,
  useSafeAreaInsets,
  View,
  type TextInputEdit,
  type TextInputRef,
} from 'nitro-ui-renderer'
import { OptionPickerRow } from './components/OptionPicker'
import { Pressable } from './components/Pressable'
import { colors } from './theme'
import { useWorkbenchState } from './WorkbenchContext'

const TYPE_OPTIONS = ['genericPassword', 'internetCredentials'] as const
type CredentialType = (typeof TYPE_OPTIONS)[number]

const SERVER = 'https://example.com'
const AUTHENTICATION_PROMPT = {
  title: 'Authentication required',
  subtitle: 'Nitro Keychain',
  description: 'Authenticate to continue with this credential.',
  cancel: 'Cancel',
}

type Operation = 'save' | 'load' | 'list' | 'reset'
type Outcome = {
  title: string
  detail: string
  error?: boolean
  duration?: number
}

function Choices({
  values,
  labels = values,
  selected,
  onSelect,
  disabled,
}: {
  values: readonly string[]
  labels?: readonly string[]
  selected: number
  onSelect: (index: number) => void
  disabled: boolean
}) {
  return (
    <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
      {values.map((value, index) => {
        const isSelected = index === selected
        return (
          <Pressable
            key={value}
            disabled={disabled}
            onPress={() => {
              void Keyboard.dismiss()
              onSelect(index)
            }}
            layout={{
              minHeight: 44,
              flexGrow: 1,
              paddingHorizontal: 12,
              paddingVertical: 12,
              justifyContent: 'center',
              alignItems: 'center',
            }}
            style={{
              cornerRadius: 22,
              background: isSelected ? colors.raised : undefined,
            }}
          >
            <Text
              fontSize={14}
              fontWeight="medium"
              color={isSelected ? colors.text : colors.muted}
            >
              {labels[index]}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

function ResultRow({ label, value }: { label: string; value: string }) {
  return (
    <View
      layout={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: 14,
        paddingVertical: 6,
      }}
    >
      <Text fontSize={12} lineHeight={18} color={colors.faint}>
        {label}
      </Text>
      <Text
        fontSize={12}
        lineHeight={18}
        color={colors.text}
        textAlign="end"
        layout={{ flexShrink: 1 }}
      >
        {value}
      </Text>
    </View>
  )
}

function KeyMark() {
  return (
    <View layout={{ width: 28, height: 32 }} style={{ rotate: -35 }}>
      <View
        layout={{
          position: 'absolute',
          top: 0,
          left: 5,
          width: 17,
          height: 17,
          borderWidth: 2.5,
        }}
        style={{
          borderColor: colors.accent,
          cornerRadius: 9,
        }}
      />
      <View
        layout={{
          position: 'absolute',
          top: 15,
          left: 12,
          width: 3,
          height: 16,
        }}
        style={{ background: colors.accent }}
      />
      <View
        layout={{
          position: 'absolute',
          top: 24,
          left: 14,
          width: 7,
          height: 3,
        }}
        style={{ background: colors.accent }}
      />
    </View>
  )
}

export function Workbench() {
  const { top, bottom } = useSafeAreaInsets()
  const keyboard = useKeyboardInset()
  const {
    isIOS,
    accessControl,
    cloudSync,
    securityLevel,
    storage,
    cloudSyncVersion,
  } = useWorkbenchState()

  const usernameInput = useRef<TextInputRef | null>(null)
  const passwordInput = useRef<TextInputRef | null>(null)
  const operationInFlight = useRef(false)

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [type, setType] = useState<CredentialType>(TYPE_OPTIONS[0])
  const [presence, setPresence] = useState<{
    generic: boolean | null
    internet: boolean | null
  }>({ generic: null, internet: null })
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState<Operation | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [loaded, setLoaded] = useState<UserCredentials | InternetCredentials | null>(
    null
  )

  const cloudSyncOptions = cloudSync === undefined ? {} : { cloudSync }
  const disabled = busy !== null

  const clearResult = useCallback(() => {
    setOutcome(null)
    setLoaded(null)
  }, [])

  useEffect(() => {
    if (cloudSyncVersion > 0) {
      clearResult()
    }
  }, [cloudSyncVersion, clearResult])

  useEffect(() => {
    let active = true
    const options = cloudSync === undefined ? {} : { cloudSync }
    setPresence({ generic: null, internet: null })
    Promise.all([
      Keychain.hasGenericPassword(options).catch(() => null),
      Keychain.hasInternetCredentials({ ...options, server: SERVER }).catch(
        () => null
      ),
    ]).then(([generic, internet]) => {
      if (active) {
        setPresence({ generic, internet })
      }
    })
    return () => {
      active = false
    }
  }, [cloudSync, refresh])

  const dismissKeyboard = useCallback(() => {
    usernameInput.current?.blur()
    passwordInput.current?.blur()
    void Keyboard.dismiss()
  }, [])

  const clearInputs = useCallback(() => {
    setUsername('')
    setPassword('')
    usernameInput.current?.setText('')
    passwordInput.current?.setText('')
  }, [])

  const holdEdits = useCallback((edit: TextInputEdit) => edit.text, [])

  const run = async (operation: Operation) => {
    if (operationInFlight.current) {
      return
    }
    operationInFlight.current = true
    dismissKeyboard()
    setBusy(operation)
    clearResult()
    const start = Date.now()
    try {
      const options = {
        ...cloudSyncOptions,
        accessControl,
        authenticationPrompt: AUTHENTICATION_PROMPT,
      }
      if (operation === 'save') {
        const setOptions = {
          ...options,
          ...(isIOS
            ? {}
            : {
                securityLevel,
                storage,
              }),
        }
        if (type === 'internetCredentials') {
          await Keychain.setInternetCredentials(
            SERVER,
            username,
            password,
            setOptions
          )
        } else {
          await Keychain.setGenericPassword(username, password, setOptions)
        }
        clearInputs()
        setOutcome({
          title: 'Credentials saved',
          detail: 'Ready to retrieve from secure storage.',
          duration: Date.now() - start,
        })
      } else if (operation === 'load') {
        const credentials =
          type === 'internetCredentials'
            ? await Keychain.getInternetCredentials(SERVER, options)
            : await Keychain.getGenericPassword(options)
        if (credentials) {
          setLoaded(credentials)
          setOutcome({
            title: 'Credentials loaded',
            detail: 'Retrieved from secure storage.',
            duration: Date.now() - start,
          })
        } else {
          setOutcome({
            title: 'No credentials stored',
            detail: 'Save a credential to try it out.',
          })
        }
      } else if (operation === 'list') {
        const identifiers =
          type === 'internetCredentials'
            ? await Keychain.getAllInternetCredentialServers(cloudSyncOptions)
            : await Keychain.getAllGenericPasswordServices()
        setOutcome({
          title:
            type === 'internetCredentials'
              ? 'Servers listed'
              : 'Services listed',
          detail: JSON.stringify(identifiers),
          duration: Date.now() - start,
        })
      } else {
        await Keychain.resetGenericPassword(cloudSyncOptions)
        await Keychain.resetInternetCredentials({
          ...cloudSyncOptions,
          server: SERVER,
        })
        clearInputs()
        setOutcome({
          title: 'Credentials reset',
          detail: 'Both credential types cleared for this sync setting.',
        })
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setOutcome({
        title: `Could not ${operation} credentials`,
        detail: message,
        error: true,
      })
    } finally {
      operationInFlight.current = false
      setBusy(null)
      setRefresh((value) => value + 1)
    }
  }

  return (
    <View
      style={{ background: colors.ground }}
      layout={{ flex: 1, paddingTop: top, paddingBottom: bottom + keyboard }}
    >
      {/* Header */}
      <View
        layout={{
          width: '100%',
          maxWidth: 604,
          alignSelf: 'center',
          paddingHorizontal: 22,
          paddingVertical: 12,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <Pressable
          onPress={dismissKeyboard}
          layout={{
            minHeight: 44,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <KeyMark />
          <Text fontSize={20} fontWeight="semibold" color={colors.text}>
            Keychain Example
          </Text>
        </Pressable>
      </View>

      {/* Type Tabs */}
      <View
        layout={{
          width: '100%',
          maxWidth: 604,
          alignSelf: 'center',
          paddingHorizontal: 22,
        }}
      >
        <Choices
          values={TYPE_OPTIONS}
          labels={['Generic password', 'Internet credentials']}
          selected={TYPE_OPTIONS.indexOf(type)}
          disabled={disabled}
          onSelect={(index) => {
            setType(TYPE_OPTIONS[index])
            clearResult()
          }}
        />
      </View>

      {/* Scrollable Body */}
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
      >
        <ScrollViewContent
          layout={{
            width: '100%',
            maxWidth: 604,
            alignSelf: 'center',
            paddingHorizontal: 22,
            paddingBottom: 12,
          }}
        >
          <Text
            fontSize={12}
            color={colors.faint}
            layout={{ marginTop: 10, marginBottom: 20 }}
          >
            {type === 'internetCredentials' ? SERVER : 'Default app service'}
          </Text>

          {/* Credential Inputs */}
          <View layout={{ gap: 8 }}>
            <Text
              fontSize={12}
              fontWeight="medium"
              color={colors.muted}
              layout={{ marginBottom: 4 }}
            >
              Username
            </Text>
            <TextInput
              ref={usernameInput}
              defaultValue=""
              placeholder="Your username"
              onTextChanged={(change) => setUsername(change.text)}
              onBeforeTextChange={disabled ? holdEdits : undefined}
              isUserInteractionEnabled={!disabled}
              layout={{
                minHeight: 48,
                paddingHorizontal: 14,
                paddingVertical: 12,
                marginBottom: 6,
              }}
              style={{
                background: colors.surface,
                cornerRadius: 8,
              }}
            />

            <Text
              fontSize={12}
              fontWeight="medium"
              color={colors.muted}
              layout={{ marginBottom: 4 }}
            >
              Password
            </Text>
            <TextInput
              ref={passwordInput}
              defaultValue=""
              placeholder="Enter password"
              onTextChanged={(change) => setPassword(change.text)}
              onBeforeTextChange={disabled ? holdEdits : undefined}
              isUserInteractionEnabled={!disabled}
              layout={{
                minHeight: 48,
                paddingHorizontal: 14,
                paddingVertical: 12,
                marginBottom: 6,
              }}
              style={{
                background: colors.surface,
                cornerRadius: 8,
              }}
            />
          </View>

          {/* Protection Section */}
          <View
            layout={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              marginTop: 22,
              marginBottom: 12,
            }}
          >
            <Text fontSize={16} fontWeight="semibold" color={colors.text}>
              Protection
            </Text>
            <Text fontSize={12} lineHeight={18} color={colors.faint}>
              {isIOS ? 'Apple Keychain' : 'Android Keystore'}
            </Text>
          </View>

          <View
            layout={{ paddingHorizontal: 16, paddingVertical: 2 }}
            style={{ background: colors.surface, cornerRadius: 16 }}
          >
            <OptionPickerRow pickerId="access" disabled={disabled} />
            {isIOS ? (
              <OptionPickerRow pickerId="sync" disabled={disabled} last />
            ) : (
              <>
                <OptionPickerRow pickerId="security" disabled={disabled} />
                <OptionPickerRow pickerId="storage" disabled={disabled} last />
              </>
            )}
          </View>

          {/* Presence Row */}
          <View
            layout={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 20,
              paddingTop: 14,
            }}
          >
            {(['generic', 'internet'] as const).map((key) => (
              <View
                key={key}
                layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
              >
                <View
                  layout={{ width: 5, height: 5 }}
                  style={{
                    cornerRadius: 3,
                    background:
                      presence[key] === true ? colors.accent : colors.faint,
                  }}
                />
                <Text fontSize={12} lineHeight={18} color={colors.faint}>
                  {key === 'generic' ? 'Generic' : 'Internet'}
                </Text>
                <Text fontSize={12} lineHeight={18} color={colors.muted}>
                  {presence[key] === null
                    ? '—'
                    : presence[key]
                      ? 'Stored'
                      : 'Empty'}
                </Text>
              </View>
            ))}
          </View>

          {/* Result Section */}
          <View
            layout={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              marginTop: 22,
              marginBottom: 12,
            }}
          >
            <Text fontSize={16} fontWeight="semibold" color={colors.text}>
              Result
            </Text>
            {outcome?.duration !== undefined ? (
              <Text fontSize={12} color={colors.accent}>
                {`${outcome.duration} ms`}
              </Text>
            ) : null}
          </View>

          <View
            layout={{ padding: 16 }}
            style={{ background: colors.surface, cornerRadius: 20 }}
          >
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text
                fontSize={16}
                fontWeight="medium"
                color={outcome?.error ? colors.negative : colors.text}
                layout={{ flexShrink: 1 }}
              >
                {busy
                  ? 'Waiting for secure storage…'
                  : (outcome?.title ?? 'No operation yet')}
              </Text>
            </View>
            <Text
              fontSize={14}
              lineHeight={20}
              color={colors.muted}
              layout={{ marginTop: 6 }}
            >
              {outcome?.detail ??
                'Save, load, and test credentials on this device.'}
            </Text>

            {loaded ? (
              <View layout={{ marginTop: 16 }}>
                <ResultRow label="Username" value={loaded.username} />
                <ResultRow label="Password" value={loaded.password} />
                <ResultRow label="Storage" value={loaded.storage} />
                <ResultRow
                  label={type === 'internetCredentials' ? 'Server' : 'Service'}
                  value={
                    ('server' in loaded && typeof loaded.server === 'string'
                      ? loaded.server
                      : loaded.service) || 'Default app service'
                  }
                />
              </View>
            ) : null}
          </View>
        </ScrollViewContent>
      </ScrollView>

      {/* Bottom Action Bar */}
      <View
        layout={{
          width: '100%',
          maxWidth: 604,
          alignSelf: 'center',
          paddingHorizontal: 22,
          paddingTop: 12,
          paddingBottom: 8,
        }}
        style={{ background: colors.ground }}
      >
        <View layout={{ flexDirection: 'row', gap: 10 }}>
          {(['save', 'load', 'list', 'reset'] as const).map((operation) => {
            const isPrimary = operation === 'save'
            const isReset = operation === 'reset'
            return (
              <Pressable
                key={operation}
                disabled={disabled}
                onPress={() => void run(operation)}
                layout={{
                  flex: isReset ? 0.8 : 1,
                  minHeight: 48,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                style={{
                  cornerRadius: 24,
                  background: isPrimary
                    ? colors.text
                    : isReset
                      ? colors.surface
                      : colors.raised,
                }}
              >
                <Text
                  fontSize={14}
                  fontWeight="semibold"
                  color={isPrimary ? colors.ground : colors.text}
                >
                  {operation === 'save'
                    ? 'Save'
                    : operation === 'load'
                      ? 'Load'
                      : operation === 'list'
                        ? 'List'
                        : 'Reset'}
                </Text>
              </Pressable>
            )
          })}
        </View>
        <Text
          fontSize={11}
          lineHeight={16}
          color={colors.faint}
          textAlign="center"
          layout={{ marginTop: 10 }}
        >
          {busy
            ? 'Complete authentication to continue.'
            : 'Reset clears both credential types in this sync setting.'}
        </Text>
      </View>
    </View>
  )
}
