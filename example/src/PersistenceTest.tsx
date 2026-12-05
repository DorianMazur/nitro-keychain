import { useCallback, useEffect, useRef, useState } from 'react'
import Keychain, { KeychainError } from 'nitro-keychain'
import { useNavigation } from 'nitro-ui-navigation'
import { Text, View } from 'nitro-ui-renderer'
import { Button, Card, colors, Page } from './ui'

const fixture = { service: 'com.nitrokeychain.example.persist' }
const username = 'persist-user'
const password = 'persist-secret-42'

async function readFixture(): Promise<string> {
  const credential = await Keychain.getGenericPassword(fixture)
  if (!credential) return 'No test credential'
  if (credential.username === username && credential.password === password) return 'Test credential verified'
  return 'Stored credential differs from test value'
}

export function PersistenceTest() {
  const navigation = useNavigation()
  const [status, setStatus] = useState('Checking storage…')
  const [busy, setBusy] = useState(true)
  const inFlight = useRef(false)
  const run = useCallback(async (action: 'check' | 'save' | 'clear') => {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    try {
      if (action === 'save') {
        const saved = await Keychain.setGenericPassword(username, password, fixture)
        if (!saved) {
          setStatus('Could not save test credential')
          return
        }
      } else if (action === 'clear') {
        await Keychain.resetGenericPassword(fixture)
      }
      setStatus(await readFixture())
    } catch (error) {
      setStatus(error instanceof KeychainError ? `Storage error (${error.code})` : 'Storage error')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (navigation.isFocused()) void run('check')
    return navigation.addListener('focus', () => void run('check'))
  }, [navigation, run])
  return (
    <Page>
      <Card title="Cold-restart persistence">
        <Text color={colors.muted} fontSize={15}>
          Save the test credential, close the app, then reopen Tests to verify it survived.
        </Text>
        <Text color={colors.text} fontSize={16} fontWeight="semibold">{status}</Text>
        <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button label="Save test credential" disabled={busy} onPress={() => void run('save')} />
          <Button label="Clear test credential" disabled={busy} onPress={() => void run('clear')} />
        </View>
      </Card>
    </Page>
  )
}
