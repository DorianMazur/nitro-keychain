import { useMemo, type PropsWithChildren } from 'react'
import {
  ScrollView,
  ScrollViewContent,
  TapGestureRecognizer,
  Text,
  View,
} from 'nitro-ui-renderer'

export const colors = {
  ground: '#000000',
  surface: '#111111',
  raised: '#2a2a2a',
  control: '#444444',
  text: '#ffffff',
  muted: '#b4b4b4',
  faint: '#949494',
  accent: '#e5bd78',
  negative: '#f18b94',
}

export function Button({ label, onPress, selected = false, disabled = false, expand = false }: {
  label: string
  onPress: () => void
  selected?: boolean
  disabled?: boolean
  expand?: boolean
}) {
  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer()
    tap.onTap = onPress
    return [tap]
  }, [onPress])
  return (
    <View
      layout={{
        minHeight: 44,
        paddingHorizontal: 13,
        paddingVertical: 8,
        alignItems: 'center',
        justifyContent: 'center',
        flex: expand ? 1 : undefined,
      }}
      style={{
        background: selected ? colors.accent : colors.raised,
        cornerRadius: 10,
        opacity: disabled ? 0.55 : 1,
      }}
      gestureRecognizers={gestures}
      isUserInteractionEnabled={!disabled}
    >
      <Text fontSize={14} fontWeight="semibold" color={selected ? colors.ground : colors.text}>
        {label}
      </Text>
    </View>
  )
}

export function Card({ title, children }: PropsWithChildren<{ title?: string }>) {
  return (
    <View style={{ background: colors.surface, cornerRadius: 16 }} layout={{ padding: 16, gap: 12 }}>
      {title && <Text color={colors.text} fontSize={18} fontWeight="semibold">{title}</Text>}
      {children}
    </View>
  )
}

export function Page({ children }: PropsWithChildren) {
  return (
    <ScrollView contentInsetAdjustmentBehavior="never">
      <ScrollViewContent layout={{ paddingTop: 16, paddingBottom: 24 }}>
        <View layout={{ width: '100%', maxWidth: 604, alignSelf: 'center', paddingHorizontal: 20, gap: 14 }}>
          {children}
        </View>
      </ScrollViewContent>
    </ScrollView>
  )
}
