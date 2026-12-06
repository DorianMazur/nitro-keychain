import { Platform } from 'nitro-ui-core'
import { createStackNavigator, NavigationContainer } from 'nitro-ui-navigation'
import { OptionPickerSheet } from './components/OptionPicker'
import { Workbench } from './Workbench'
import { WorkbenchProvider, type PickerId } from './WorkbenchContext'

export type RootStackParamList = {
  Workbench: undefined
  Picker: { pickerId: PickerId }
}

const Stack = createStackNavigator<RootStackParamList>()

export function App() {
  return (
    <WorkbenchProvider>
      <NavigationContainer>
        <Stack.Navigator initialRouteName="Workbench">
          <Stack.Screen
            name="Workbench"
            component={Workbench}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="Picker"
            component={OptionPickerSheet}
            options={{
              headerShown: false,
              presentation: 'modal',
              sheetAllowedDetents: [0.5, 0.78],
              sheetInitialDetentIndex: 0,
              sheetGrabberVisible: true,
              sheetCornerRadius: Platform.OS === 'android' ? 20 : undefined,
            }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </WorkbenchProvider>
  )
}
