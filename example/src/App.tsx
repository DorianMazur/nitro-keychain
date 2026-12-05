import type { PropsWithChildren } from 'react'
import { Platform } from 'nitro-ui-core'
import { createBottomTabNavigator, NavigationContainer } from 'nitro-ui-navigation'
import { Text, useKeyboardInset, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import playgroundIcon from './assets/icons/playground.svg'
import testsIcon from './assets/icons/tests.svg'
import { PersistenceTest } from './PersistenceTest'
import { Playground } from './Playground'
import { colors } from './ui'

const Tabs = createBottomTabNavigator<{ Playground: undefined; Tests: undefined }>()

function ExampleScreen({ children }: PropsWithChildren) {
  const { top, bottom } = useSafeAreaInsets()
  const keyboard = useKeyboardInset()
  return (
    <View style={{ background: colors.ground }} layout={{ flex: 1, paddingTop: top, paddingBottom: bottom + keyboard }}>
      <View layout={{
        width: '100%', maxWidth: 604, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 12,
        paddingBottom: 4, flexDirection: 'row', alignItems: 'center', gap: 10,
      }}>
        <View layout={{ width: 28, height: 32 }} style={{ rotate: -35 }}>
          <View layout={{ position: 'absolute', top: 0, left: 5, width: 17, height: 17, borderWidth: 2.5 }}
            style={{ borderColor: colors.accent, cornerRadius: 9 }} />
          <View layout={{ position: 'absolute', top: 15, left: 12, width: 3, height: 16 }}
            style={{ background: colors.accent }} />
          <View layout={{ position: 'absolute', top: 24, left: 14, width: 7, height: 3 }}
            style={{ background: colors.accent }} />
        </View>
        <Text color={colors.text} fontSize={20} fontWeight="semibold">Keychain Example</Text>
      </View>
      {children}
    </View>
  )
}

function PlaygroundScreen() {
  return <ExampleScreen><Playground /></ExampleScreen>
}

function TestsScreen() {
  return <ExampleScreen><PersistenceTest /></ExampleScreen>
}

export function App() {
  return (
    <NavigationContainer>
      <Tabs.Navigator initialRouteName="Playground">
        <Tabs.Screen
          name="Playground"
          component={PlaygroundScreen}
          options={{ tabBarIcon: Platform.select({ ios: { sfSymbol: 'slider.horizontal.3' }, android: playgroundIcon }) }}
        />
        <Tabs.Screen
          name="Tests"
          component={TestsScreen}
          options={{ tabBarIcon: Platform.select({ ios: { sfSymbol: 'checklist' }, android: testsIcon }) }}
        />
      </Tabs.Navigator>
    </NavigationContainer>
  )
}
