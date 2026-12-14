import { useEffect, useMemo, useRef, type PropsWithChildren } from 'react'
import {
  GestureRecognizerState,
  LongPressGestureRecognizer,
  TapGestureRecognizer,
  View,
  type ViewProps,
  type ViewSpec,
} from 'nitro-ui-renderer'

function setPressedVisual(view: ViewSpec, pressed: boolean, restingOpacity: number) {
  view
    .animateSpring(0.18, 0.9, () => {
      view.opacity = pressed ? 0.65 * restingOpacity : restingOpacity
    })
    .startAnimation()
}

export function Pressable({
  onPress,
  disabled = false,
  layout,
  style,
  children,
}: PropsWithChildren<{
  onPress: () => void
  disabled?: boolean
  layout?: ViewProps['layout']
  style?: ViewProps['style']
}>) {
  const onPressRef = useRef(onPress)
  const disabledRef = useRef(disabled)
  const restingOpacityRef = useRef(style?.opacity ?? 1)
  onPressRef.current = onPress
  disabledRef.current = disabled
  restingOpacityRef.current = style?.opacity ?? 1

  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer()
    tap.onTap = (_recognizer, view) => {
      if (disabledRef.current) return
      view.opacity = 0.65 * restingOpacityRef.current
      setPressedVisual(view, false, restingOpacityRef.current)
      onPressRef.current()
    }

    const hold = new LongPressGestureRecognizer()
    hold.minimumPressDuration = 0.14
    hold.allowableMovement = 12
    hold.onLongPress = (recognizer, view) => {
      if (disabledRef.current) return
      if (recognizer.state === GestureRecognizerState.Began) {
        setPressedVisual(view, true, restingOpacityRef.current)
      } else if (recognizer.state === GestureRecognizerState.Ended) {
        setPressedVisual(view, false, restingOpacityRef.current)
        onPressRef.current()
      } else if (
        recognizer.state === GestureRecognizerState.Cancelled ||
        recognizer.state === GestureRecognizerState.Failed
      ) {
        setPressedVisual(view, false, restingOpacityRef.current)
      }
    }

    return [tap, hold]
  }, [])

  useEffect(() => {
    return () => {
      for (const gesture of gestures) {
        gesture.dispose()
      }
    }
  }, [gestures])

  return (
    <View
      layout={layout}
      style={style}
      gestureRecognizers={gestures}
      isUserInteractionEnabled={!disabled}
    >
      {children}
    </View>
  )
}
