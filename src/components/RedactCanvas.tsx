import { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { containRect, isUsableRect, rectFromDrag, type NormalRect } from '../core/videoPlan';
import { colors } from '../theme';

/**
 * Preview frame with a finger-drawn box. Dragging anywhere on the picture
 * sets a new rectangle (the previous one is replaced). The output is
 * normalized to the frame, so it matches the video at any resolution.
 */
export function RedactCanvas({
  uri,
  aspect,
  rect,
  onRect,
  onDragging,
  tint,
}: {
  uri: string;
  /** Frame size in pixels; used only for its aspect ratio. */
  aspect: { width: number; height: number };
  rect: NormalRect | null;
  onRect: (rect: NormalRect | null) => void;
  onDragging?: (active: boolean) => void;
  tint: string;
}) {
  const [box, setBox] = useState({ width: 1, height: 1 });
  const frame = containRect(box, aspect);
  const latest = useRef({ frame, onRect, onDragging });
  latest.current = { frame, onRect, onDragging };
  const origin = useRef({ x: 0, y: 0 });

  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .onBegin((e) => {
          latest.current.onDragging?.(true);
          origin.current = { x: e.x, y: e.y };
        })
        .onUpdate((e) => {
          const f = latest.current.frame;
          if (f.width <= 0 || f.height <= 0) return;
          const next = rectFromDrag(
            { x: origin.current.x - f.x, y: origin.current.y - f.y },
            { x: e.x - f.x, y: e.y - f.y },
            { width: f.width, height: f.height },
          );
          latest.current.onRect(isUsableRect(next) ? next : null);
        })
        .onFinalize(() => latest.current.onDragging?.(false)),
    [],
  );

  return (
    <GestureDetector gesture={gesture}>
      <View
        onLayout={(e) => setBox({ width: Math.max(1, e.nativeEvent.layout.width), height: Math.max(1, e.nativeEvent.layout.height) })}
        style={{ flex: 1, backgroundColor: colors.card, borderRadius: 16, overflow: 'hidden' }}
        accessibilityLabel="Sansürlenecek alanı parmakla çiz"
      >
        <Image
          source={{ uri }}
          contentFit="fill"
          style={{ position: 'absolute', left: frame.x, top: frame.y, width: frame.width, height: frame.height }}
        />
        {rect ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: frame.x + rect.x * frame.width,
              top: frame.y + rect.y * frame.height,
              width: rect.width * frame.width,
              height: rect.height * frame.height,
              borderWidth: 2,
              borderColor: colors.gold,
              backgroundColor: tint,
            }}
          />
        ) : null}
      </View>
    </GestureDetector>
  );
}
