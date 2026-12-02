import { useCallback, useEffect, useMemo, useState } from 'react'
import Keychain, {
  ACCESS_CONTROL,
  ACCESSIBLE,
  AUTHENTICATION_TYPE,
  ERROR_CODE,
  KeychainError,
  normalizeAuthPrompt,
  type SetOptions,
} from 'nitro-keychain'
import { Platform } from 'nitro-ui-core'
import {
  ScrollView,
  ScrollViewContent,
  TapGestureRecognizer,
  Text,
  useColorScheme,
  useSafeAreaInsets,
  View,
} from 'nitro-ui-renderer'

interface TestResult {
  name: string
  passed: boolean
  detail: string
}

const PERSIST_SERVICE = 'com.nitrokeychain.example.persist'
const PERSIST_USER = 'persist-user'
const PERSIST_PASS = 'persist-secret-42'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message)
  }
}

async function runSuite(): Promise<{
  results: TestResult[]
  caps: string
}> {
  const results: TestResult[] = []
  const runTest = async (name: string, fn: () => Promise<string | void>) => {
    try {
      const detail = (await fn()) ?? 'OK'
      results.push({ name, passed: true, detail })
    } catch (error) {
      const msg =
        error instanceof KeychainError
          ? `[${error.code}] ${error.message}`
          : error instanceof Error
            ? error.message
            : String(error)
      results.push({ name, passed: false, detail: msg })
    }
  }

  const svcA = 'com.nitrokeychain.test.serviceA'
  const svcB = 'com.nitrokeychain.test.serviceB'
  const svcSync = 'com.nitrokeychain.test.cloudSync'
  const serverUrl = 'https://auth.nitrokeychain.test'

  // Clean slate before running suite
  await Keychain.resetGenericPassword({ service: svcA })
  await Keychain.resetGenericPassword({ service: svcB })
  await Keychain.resetGenericPassword({ service: svcSync, cloudSync: false })
  await Keychain.resetGenericPassword({ service: svcSync, cloudSync: true })
  await Keychain.resetInternetCredentials({ server: serverUrl })

  // 1. Non-mutating normalizeAuthPrompt
  await runTest('normalizeAuthPrompt non-mutating', async () => {
    const input: SetOptions = {
      service: svcA,
      authenticationPrompt: { subtitle: 'Sub' },
    }
    const normalized = normalizeAuthPrompt(input)
    assert(input.authenticationPrompt?.title === undefined, 'Input was mutated')
    assert(
      normalized.authenticationPrompt.title === 'Authenticate to retrieve secret',
      'Default title missing'
    )
    assert(normalized.authenticationPrompt.cancel === 'Cancel', 'Default cancel missing')
    assert(normalized.authenticationPrompt.subtitle === 'Sub', 'Subtitle lost')
  })

  // 2. Missing generic item returns false (not null / error)
  await runTest('Missing generic item -> false', async () => {
    const has = await Keychain.hasGenericPassword({ service: svcA })
    assert(has === false, `Expected has=false, got ${String(has)}`)
    const creds = await Keychain.getGenericPassword({ service: svcA })
    assert(creds === false, `Expected get=false, got ${JSON.stringify(creds)}`)
  })

  // 3. Set, has, get generic password
  await runTest('Generic set -> has -> get', async () => {
    const setRes = await Keychain.setGenericPassword('alice', 's3cr3t-1', {
      service: svcA,
      accessible: ACCESSIBLE.AFTER_FIRST_UNLOCK,
    })
    assert(setRes !== false, 'setGenericPassword returned false')
    assert(setRes.service === svcA, `Unexpected service: ${setRes.service}`)
    const has = await Keychain.hasGenericPassword({ service: svcA })
    assert(has === true, 'Expected has=true after set')
    const creds = await Keychain.getGenericPassword({ service: svcA })
    assert(creds !== false, 'getGenericPassword returned false')
    assert(creds.username === 'alice', `Expected alice, got ${creds.username}`)
    assert(creds.password === 's3cr3t-1', 'Password mismatch')
    return `storage=${creds.storage}`
  })

  // 4. Overwrite generic password
  await runTest('Generic overwrite', async () => {
    await Keychain.setGenericPassword('alice-v2', 's3cr3t-2', { service: svcA })
    const creds = await Keychain.getGenericPassword({ service: svcA })
    assert(creds !== false, 'Expected overwritten creds')
    assert(creds.username === 'alice-v2', `Expected alice-v2, got ${creds.username}`)
    assert(creds.password === 's3cr3t-2', 'Overwritten password mismatch')
  })

  // 5. Service isolation & getAllGenericPasswordServices
  await runTest('Service isolation & list services', async () => {
    await Keychain.setGenericPassword('bob', 'bob-pass', { service: svcB })
    const services = await Keychain.getAllGenericPasswordServices({ skipUIAuth: true })
    assert(services.includes(svcA), `svcA missing from ${JSON.stringify(services)}`)
    assert(services.includes(svcB), `svcB missing from ${JSON.stringify(services)}`)
    const credsA = await Keychain.getGenericPassword({ service: svcA })
    const credsB = await Keychain.getGenericPassword({ service: svcB })
    assert(credsA !== false && credsA.username === 'alice-v2', 'svcA corrupted')
    assert(credsB !== false && credsB.username === 'bob', 'svcB corrupted')
    return `${services.length} services`
  })

  // 6. Reset generic password leaves other service intact
  await runTest('Generic reset & isolation', async () => {
    const ok = await Keychain.resetGenericPassword({ service: svcA })
    assert(ok === true, 'Expected reset=true')
    const hasA = await Keychain.hasGenericPassword({ service: svcA })
    const getA = await Keychain.getGenericPassword({ service: svcA })
    const getB = await Keychain.getGenericPassword({ service: svcB })
    assert(hasA === false && getA === false, 'svcA still present after reset')
    assert(getB !== false && getB.username === 'bob', 'svcB affected by svcA reset')
    await Keychain.resetGenericPassword({ service: svcB })
  })

  // 7. iOS cloudSync isolation (local vs synchronizable strictly separate)
  if (Platform.OS === 'ios') {
    await runTest('iOS cloudSync isolation', async () => {
      await Keychain.setGenericPassword('local-user', 'local-pass', {
        service: svcSync,
      })
      await Keychain.setGenericPassword('sync-user', 'sync-pass', {
        service: svcSync,
        cloudSync: true,
      })
      const local = await Keychain.getGenericPassword({ service: svcSync })
      const localFalse = await Keychain.getGenericPassword({
        service: svcSync,
        cloudSync: false,
      })
      const synced = await Keychain.getGenericPassword({
        service: svcSync,
        cloudSync: true,
      })
      assert(local !== false && local.username === 'local-user', 'Omitted cloudSync mismatch')
      assert(localFalse !== false && localFalse.username === 'local-user', 'cloudSync:false mismatch')
      assert(synced !== false && synced.username === 'sync-user', 'cloudSync:true mismatch')

      await Keychain.resetGenericPassword({ service: svcSync, cloudSync: true })
      const syncedAfter = await Keychain.getGenericPassword({
        service: svcSync,
        cloudSync: true,
      })
      const localAfter = await Keychain.getGenericPassword({ service: svcSync })
      assert(syncedAfter === false, 'Synced item not deleted')
      assert(localAfter !== false && localAfter.username === 'local-user', 'Local item affected')
      await Keychain.resetGenericPassword({ service: svcSync })
    })
  }

  // 8. Internet credentials lifecycle
  await runTest('Internet set -> has -> get -> list -> reset', async () => {
    const hasBefore = await Keychain.hasInternetCredentials({ server: serverUrl })
    assert(hasBefore === false, 'Expected hasInternet=false initially')
    const getBefore = await Keychain.getInternetCredentials(serverUrl)
    assert(getBefore === false, 'Expected getInternet=false initially')

    const setRes = await Keychain.setInternetCredentials(serverUrl, 'net-user', 'net-pass')
    assert(setRes !== false, 'setInternetCredentials returned false')

    const hasAfter = await Keychain.hasInternetCredentials({ server: serverUrl })
    assert(hasAfter === true, 'Expected hasInternet=true')

    const creds = await Keychain.getInternetCredentials(serverUrl)
    assert(creds !== false, 'getInternetCredentials returned false')
    assert(creds.username === 'net-user', `Expected net-user, got ${creds.username}`)
    assert(creds.password === 'net-pass', 'Internet password mismatch')

    const servers = await Keychain.getAllInternetCredentialServers()
    assert(servers.includes(serverUrl), `Server missing from ${JSON.stringify(servers)}`)

    const resetOk = await Keychain.resetInternetCredentials({ server: serverUrl })
    assert(resetOk === true, 'resetInternetCredentials failed')
    const hasFinal = await Keychain.hasInternetCredentials({ server: serverUrl })
    assert(hasFinal === false, 'Internet credentials remained after reset')
  })

  // 9. Capabilities & platform contracts
  const biometry = await Keychain.getSupportedBiometryType()
  const canAuth = await Keychain.canImplyAuthentication({
    authenticationType: AUTHENTICATION_TYPE.DEVICE_PASSCODE_OR_BIOMETRICS,
  })
  const secLevel = await Keychain.getSecurityLevel()
  const passcode = await Keychain.isPasscodeAuthAvailable()

  await runTest('Capabilities contract (null vs bool)', async () => {
    if (Platform.OS === 'ios') {
      assert(secLevel === null, `Expected null securityLevel on iOS, got ${String(secLevel)}`)
    } else {
      assert(secLevel !== null, 'Expected non-null securityLevel on Android')
      assert(canAuth === false, `Expected canImplyAuthentication=false on Android`)
    }
    return `bio=${biometry ?? 'null'} sec=${secLevel ?? 'null'} canAuth=${canAuth} pass=${passcode}`
  })

  // 10. Invalid accessControl / empty parameter rejection with ERROR_CODE
  await runTest('Empty credential / strict policy error code', async () => {
    if (Platform.OS === 'android') {
      try {
        await Keychain.setGenericPassword('', '', { service: svcA })
        throw new Error('Expected empty credentials to reject')
      } catch (err) {
        assert(err instanceof KeychainError, 'Expected KeychainError')
        assert(
          err.code === ERROR_CODE.INVALID_PARAMETERS,
          `Expected E_INVALID_PARAMETERS, got ${err.code}`
        )
        return `code=${err.code}`
      }
    } else {
      try {
        await Keychain.setGenericPassword('u', 'p', {
          service: svcA,
          accessControl: 'InvalidAccessControl' as ACCESS_CONTROL,
        })
        throw new Error('Expected invalid accessControl to reject')
      } catch (err) {
        assert(err instanceof KeychainError, 'Expected KeychainError')
        assert(
          err.code === ERROR_CODE.INVALID_PARAMETERS,
          `Expected E_INVALID_PARAMETERS, got ${err.code}`
        )
        return `code=${err.code}`
      }
    }
  })

  const caps = `OS=${Platform.OS} | Biometry=${biometry ?? 'none'} | Security=${secLevel ?? 'n/a'} | Passcode=${passcode}`
  return { results, caps }
}

function ActionButton({
  label,
  onPress,
  background,
  textColor,
}: {
  label: string
  onPress: () => void
  background: string
  textColor: string
}) {
  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer()
    tap.onTap = onPress
    return [tap]
  }, [onPress])

  return (
    <View
      style={{ background, cornerRadius: 10 }}
      layout={{
        paddingVertical: 10,
        paddingHorizontal: 14,
        marginRight: 8,
        marginBottom: 8,
      }}
      gestureRecognizers={gestures}
    >
      <Text fontSize={13} fontWeight="semibold" color={textColor}>
        {label}
      </Text>
    </View>
  )
}

export function App() {
  const colorScheme = useColorScheme()
  const insets = useSafeAreaInsets()
  const isDark = colorScheme === 'dark'

  const bg = isDark ? '#111114' : '#F4F5F7'
  const cardBg = isDark ? '#1C1C22' : '#FFFFFF'
  const textPrimary = isDark ? '#FFFFFF' : '#111114'
  const textSecondary = isDark ? '#A0A0AB' : '#5A5A66'

  const [results, setResults] = useState<TestResult[]>([])
  const [caps, setCaps] = useState<string>('Running suite...')
  const [persistStatus, setPersistStatus] = useState<string>('Checking persistence...')
  const [authStatus, setAuthStatus] = useState<string>('Not run yet')
  const [running, setRunning] = useState<boolean>(false)

  const checkPersist = useCallback(async () => {
    try {
      const has = await Keychain.hasGenericPassword({ service: PERSIST_SERVICE })
      if (!has) {
        setPersistStatus('PERSIST: ABSENT (tap Save Persist to seed)')
        return
      }
      const creds = await Keychain.getGenericPassword({ service: PERSIST_SERVICE })
      if (creds && creds.username === PERSIST_USER && creds.password === PERSIST_PASS) {
        setPersistStatus(`PERSIST: VERIFIED (${creds.username} @ ${creds.storage})`)
      } else {
        setPersistStatus('PERSIST: MISMATCH')
      }
    } catch (err) {
      setPersistStatus(`PERSIST ERROR: ${err instanceof Error ? err.message : String(err)}`)
    }
  }, [])

  const executeSuite = useCallback(async () => {
    setRunning(true)
    try {
      const { results: nextResults, caps: nextCaps } = await runSuite()
      setResults(nextResults)
      setCaps(nextCaps)
    } catch (error) {
      const msg =
        error instanceof KeychainError
          ? `[${error.code}] ${error.message}`
          : error instanceof Error
            ? error.message
            : String(error)
      setResults([{ name: 'Suite setup', passed: false, detail: msg }])
      setCaps(`OS=${Platform.OS} | Suite aborted`)
    } finally {
      setRunning(false)
    }
  }, [])

  const seedPersist = useCallback(async () => {
    try {
      await Keychain.setGenericPassword(PERSIST_USER, PERSIST_PASS, {
        service: PERSIST_SERVICE,
      })
      await checkPersist()
    } catch (err) {
      setPersistStatus(`SEED ERROR: ${err instanceof Error ? err.message : String(err)}`)
    }
  }, [checkPersist])

  const clearPersist = useCallback(async () => {
    await Keychain.resetGenericPassword({ service: PERSIST_SERVICE })
    await checkPersist()
  }, [checkPersist])

  const testBiometricPolicy = useCallback(async () => {
    const bioSvc = 'com.nitrokeychain.example.biometric'
    setAuthStatus('Running biometric test...')
    try {
      await Keychain.resetGenericPassword({ service: bioSvc })
      const res = await Keychain.setGenericPassword('bio-user', 'bio-secret', {
        service: bioSvc,
        accessControl: ACCESS_CONTROL.BIOMETRY_ANY,
        accessible: ACCESSIBLE.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
        authenticationPrompt: {
          title: 'Authenticate for NitroKeychain',
          cancel: 'Cancel',
        },
      })
      if (!res) {
        setAuthStatus('BIO: set returned false')
        return
      }
      const has = await Keychain.hasGenericPassword({ service: bioSvc })
      const creds = await Keychain.getGenericPassword({
        service: bioSvc,
        authenticationPrompt: {
          title: 'Unlock NitroKeychain secret',
          cancel: 'Cancel',
        },
      })
      await Keychain.resetGenericPassword({ service: bioSvc })
      if (creds && creds.username === 'bio-user') {
        setAuthStatus(`BIO: SUCCESS (has=${has}, storage=${creds.storage})`)
      } else {
        setAuthStatus(`BIO: UNEXPECTED RESULT (has=${has})`)
      }
    } catch (err) {
      if (err instanceof KeychainError) {
        setAuthStatus(`BIO ERROR [${err.code}]: ${err.message}`)
      } else {
        setAuthStatus(`BIO ERROR: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
  }, [])

  const testPasscodePolicy = useCallback(async () => {
    const passSvc = 'com.nitrokeychain.example.passcode'
    setAuthStatus('Running passcode test...')
    try {
      await Keychain.resetGenericPassword({ service: passSvc })
      const res = await Keychain.setGenericPassword('pin-user', 'pin-secret', {
        service: passSvc,
        accessControl: ACCESS_CONTROL.DEVICE_PASSCODE,
        accessible: ACCESSIBLE.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
        authenticationPrompt: {
          title: 'Enter device passcode',
          cancel: 'Cancel',
        },
      })
      if (!res) {
        setAuthStatus('PASSCODE: set returned false')
        return
      }
      const has = await Keychain.hasGenericPassword({ service: passSvc })
      const creds = await Keychain.getGenericPassword({
        service: passSvc,
        authenticationPrompt: {
          title: 'Unlock with passcode',
          cancel: 'Cancel',
        },
      })
      await Keychain.resetGenericPassword({ service: passSvc })
      if (creds && creds.username === 'pin-user' && creds.password === 'pin-secret') {
        setAuthStatus(`PASSCODE: SUCCESS (has=${has}, storage=${creds.storage})`)
      } else {
        setAuthStatus(`PASSCODE: UNEXPECTED RESULT (has=${has})`)
      }
    } catch (err) {
      if (err instanceof KeychainError) {
        setAuthStatus(`PASSCODE ERROR [${err.code}]: ${err.message}`)
      } else {
        setAuthStatus(`PASSCODE ERROR: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
  }, [])

  useEffect(() => {
    executeSuite()
    checkPersist()
  }, [executeSuite, checkPersist])

  const passedCount = results.filter((r) => r.passed).length
  const totalCount = results.length
  const allPassed = totalCount > 0 && passedCount === totalCount

  return (
    <View style={{ background: bg }} layout={{ flex: 1 }}>
      <ScrollView layout={{ flex: 1 }} contentInsetAdjustmentBehavior="never">
        <ScrollViewContent
          layout={{
            paddingTop: insets.top + 16,
            paddingBottom: insets.bottom + 24,
            paddingHorizontal: 16,
          }}
        >
        <Text fontSize={24} fontWeight="bold" color={textPrimary}>
          nitro-keychain
        </Text>
        <Text fontSize={12} color={textSecondary} layout={{ marginTop: 4 }}>
          {caps}
        </Text>

        <View
          style={{
            background: running ? '#3B82F6' : allPassed ? '#16A34A' : '#DC2626',
            cornerRadius: 12,
          }}
          layout={{ marginTop: 12, paddingVertical: 10, paddingHorizontal: 14 }}
        >
          <Text fontSize={15} fontWeight="bold" color="#FFFFFF">
            {running
              ? 'Running tests...'
              : allPassed
                ? `ALL TESTS PASSED (${passedCount}/${totalCount})`
                : `TESTS FAILED (${passedCount}/${totalCount})`}
          </Text>
        </View>

        <View layout={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 }}>
          <ActionButton
            label="Run Suite"
            onPress={executeSuite}
            background="#2563EB"
            textColor="#FFFFFF"
          />
          <ActionButton
            label="Save Persist"
            onPress={seedPersist}
            background="#059669"
            textColor="#FFFFFF"
          />
          <ActionButton
            label="Clear Persist"
            onPress={clearPersist}
            background="#6B7280"
            textColor="#FFFFFF"
          />
          <ActionButton
            label="Test Biometry"
            onPress={testBiometricPolicy}
            background="#7C3AED"
            textColor="#FFFFFF"
          />
          <ActionButton
            label="Test Passcode"
            onPress={testPasscodePolicy}
            background="#D97706"
            textColor="#FFFFFF"
          />
        </View>

        <View
          style={{ background: cardBg, cornerRadius: 10 }}
          layout={{ marginTop: 6, padding: 12 }}
        >
          <Text fontSize={12} fontWeight="semibold" color={textPrimary}>
            {persistStatus}
          </Text>
          <Text fontSize={12} color={textSecondary} layout={{ marginTop: 4 }}>
            {authStatus}
          </Text>
        </View>

        <View layout={{ marginTop: 12 }}>
          {results.map((r) => (
            <View
              key={r.name}
              style={{ background: cardBg, cornerRadius: 10 }}
              layout={{ padding: 10, marginBottom: 8 }}
            >
              <Text
                fontSize={13}
                fontWeight="semibold"
                color={r.passed ? '#16A34A' : '#DC2626'}
              >
                {r.passed ? 'PASS' : 'FAIL'} — {r.name}
              </Text>
              <Text fontSize={11} color={textSecondary} layout={{ marginTop: 2 }}>
                {r.detail}
              </Text>
            </View>
          ))}
        </View>
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
}
