import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { moveItem, rowsDragged } from '../core/reorder';
import { colors, MIN_TAP } from '../theme';
import { Btn } from '../ui';

/** Distance between two rows: row height (72) plus the list gap (8). */
export const ROW_PITCH = 80;

/**
 * Vertical list you can reorder by dragging the handle (≡) or with ▲ ▼.
 * Dragging is for touch; the arrow buttons work with VoiceOver too.
 */
export function ReorderList<T>({
  items,
  keyOf,
  onChange,
  renderContent,
  renderExtra,
  onRemove,
}: {
  items: T[];
  /** Stable identity for each item, so React keeps the row while it moves. */
  keyOf: (item: T) => string;
  onChange: (next: T[]) => void;
  renderContent: (item: T, index: number) => ReactNode;
  renderExtra?: (item: T, index: number) => ReactNode;
  onRemove?: (item: T, index: number) => void;
}) {
  function move(from: number, to: number) {
    const next = moveItem(items, from, to);
    if (next.some((item, i) => item !== items[i])) onChange(next);
  }
  return (
    <View style={{ gap: 8 }}>
      {items.map((item, index) => (
        <Row
          key={keyOf(item)}
          index={index}
          count={items.length}
          onMove={move}
          onRemove={onRemove ? () => onRemove(item, index) : undefined}
          extra={renderExtra?.(item, index)}
        >
          {renderContent(item, index)}
        </Row>
      ))}
    </View>
  );
}

function Row({
  index,
  count,
  onMove,
  onRemove,
  extra,
  children,
}: {
  index: number;
  count: number;
  onMove: (from: number, to: number) => void;
  onRemove?: () => void;
  extra?: ReactNode;
  children: ReactNode;
}) {
  const dy = useSharedValue(0);
  const drag = Gesture.Pan()
    .activeOffsetY([-4, 4])
    .onUpdate((e) => {
      dy.value = e.translationY;
    })
    .onEnd((e) => {
      const rows = rowsDragged(e.translationY, ROW_PITCH);
      dy.value = withTiming(0, { duration: 160 });
      if (rows !== 0) runOnJS(onMove)(index, index + rows);
    });
  const lift = useAnimatedStyle(() => ({
    transform: [{ translateY: dy.value }],
    opacity: dy.value === 0 ? 1 : 0.9,
  }));

  return (
    <Animated.View
      style={[
        {
          minHeight: 72,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingHorizontal: 8,
          paddingVertical: 4,
          borderRadius: 14,
          backgroundColor: colors.card,
          borderWidth: 1,
          borderColor: colors.line,
        },
        lift,
      ]}
    >
      <GestureDetector gesture={drag}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Sıra ${index + 1}, sürükleyerek taşı`}
          accessibilityValue={{ now: index + 1, min: 1, max: count }}
          style={{ width: MIN_TAP, height: MIN_TAP, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ color: colors.muted, fontSize: 24 }}>≡</Text>
        </View>
      </GestureDetector>
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      {extra}
      <Btn label="▲" tone="ghost" disabled={index === 0} onPress={() => onMove(index, index - 1)} style={{ minWidth: MIN_TAP }} />
      <Btn label="▼" tone="ghost" disabled={index === count - 1} onPress={() => onMove(index, index + 1)} style={{ minWidth: MIN_TAP }} />
      {onRemove ? <Btn label="×" tone="danger" onPress={onRemove} style={{ minWidth: MIN_TAP }} /> : null}
    </Animated.View>
  );
}
