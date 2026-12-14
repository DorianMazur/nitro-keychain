import { Platform } from 'nitro-ui-core'
import { useNavigation, useRoute, type StackNavigationProp } from 'nitro-ui-navigation'
import {
  Keyboard,
  ScrollView,
  ScrollViewContent,
  Text,
  useSafeAreaInsets,
  View,
} from 'nitro-ui-renderer'
import type { RootStackParamList } from '../App'
import { colors } from '../theme'
import { useWorkbenchState, type PickerId } from '../WorkbenchContext'
import { Pressable } from './Pressable'

export function OptionPickerRow({
  pickerId,
  disabled,
  last = false,
}: {
  pickerId: PickerId
  disabled: boolean
  last?: boolean
}) {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList, 'Workbench'>>()
  const { pickers } = useWorkbenchState()
  const picker = pickers[pickerId]

  return (
    <View>
      <Pressable
        disabled={disabled}
        onPress={() => {
          void Keyboard.dismiss()
          navigation.navigate('Picker', { pickerId })
        }}
        layout={{
          minHeight: 54,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        <Text fontSize={14} color={colors.text} layout={{ flexShrink: 1 }}>
          {picker.title}
        </Text>
        <View
          layout={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            flexShrink: 1,
          }}
        >
          <Text
            fontSize={14}
            color={colors.muted}
            textAlign="end"
            layout={{ flexShrink: 1 }}
          >
            {picker.labels[picker.selected]}
          </Text>
          <Text fontSize={22} color={colors.faint}>
            ›
          </Text>
        </View>
      </Pressable>
      {!last ? (
        <View
          layout={{ width: '100%', height: 1 }}
          style={{ background: colors.raised }}
        />
      ) : null}
    </View>
  )
}

export function OptionPickerSheet() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList, 'Picker'>>()
  const route = useRoute()
  const { bottom } = useSafeAreaInsets()
  const { pickers } = useWorkbenchState()
  const { pickerId } = route.params as { pickerId: PickerId }
  const picker = pickers[pickerId]

  return (
    <View
      style={{ background: colors.surface }}
      layout={{ flex: 1, paddingBottom: bottom }}
    >
      <View
        layout={{
          paddingLeft: 24,
          paddingRight: 12,
          paddingTop: Platform.OS === 'ios' ? 20 : 0,
          paddingBottom: 8,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <Text fontSize={20} fontWeight="semibold" color={colors.text}>
          {picker.title}
        </Text>
        <Pressable
          onPress={() => navigation.goBack()}
          layout={{
            minHeight: 44,
            minWidth: 64,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text fontSize={14} fontWeight="medium" color={colors.muted}>
            Done
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        isNestedScrollingEnabled
      >
        <ScrollViewContent layout={{ paddingHorizontal: 24, paddingBottom: 16 }}>
          {picker.values.map((value, index) => (
            <Pressable
              key={value}
              onPress={() => {
                picker.onSelect(index)
                navigation.goBack()
              }}
              layout={{
                minHeight: 64,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 16,
                paddingVertical: 14,
              }}
            >
              <View layout={{ flex: 1, gap: 4 }}>
                <Text fontSize={16} color={colors.text}>
                  {picker.labels[index]}
                </Text>
                {picker.descriptions[index] ? (
                  <Text fontSize={13} lineHeight={18} color={colors.muted}>
                    {picker.descriptions[index]}
                  </Text>
                ) : null}
              </View>
              <Text
                fontSize={20}
                color={colors.text}
                textAlign="end"
                layout={{ width: 24 }}
              >
                {index === picker.selected ? '✓' : ''}
              </Text>
            </Pressable>
          ))}
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
}
