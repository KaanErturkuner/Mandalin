import { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { clamp, clock, MIN_SEGMENT_SEC, type Segment } from '../core/videoPlan';
import { colors, MIN_TAP } from '../theme';

const HANDLE = 28;

/**
 * Touch timeline. Drag anywhere on the track to move the playhead. With `trim`
 * set, two handles (44 pt touch targets) choose the start and end. `marks` are
 * split points.
 */
export function Timeline({
  duration,
  position,
  onPosition,
  trim,
  onTrim,
  marks = [],
  onDragging,
}: {
  duration: number;
  position: number;
  onPosition: (seconds: number) => void;
  trim?: Segment;
  onTrim?: (segment: Segment) => void;
  marks?: number[];
  /** Tells the parent when a finger is on the timeline, so a scroll view can pause. */
  onDragging?: (active: boolean) => void;
}) {
  const [width, setWidth] = useState(1);
  const widthRef = useRef(1);
  // Gesture callbacks read the latest props through this ref, so they never go stale.
  const latest = useRef({ duration, position, onPosition, trim, onTrim, onDragging });
  latest.current = { duration, position, onPosition, trim, onTrim, onDragging };
  const startAtDrag = useRef(0);
  const endAtDrag = useRef(0);

  const xOf = (seconds: number) => (duration > 0 ? (clamp(seconds, 0, duration) / duration) * width : 0);
  const toSeconds = (x: number) => clamp(x / Math.max(1, widthRef.current), 0, 1) * latest.current.duration;

  const seek = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .onBegin((e) => {
          latest.current.onDragging?.(true);
          latest.current.onPosition(toSeconds(e.x));
        })
        .onUpdate((e) => latest.current.onPosition(toSeconds(e.x)))
        .onEnd(() => latest.current.onDragging?.(false))
        .onFinalize(() => latest.current.onDragging?.(false)),
    [],
  );

  const startHandle = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .onBegin(() => {
          latest.current.onDragging?.(true);
          startAtDrag.current = latest.current.trim?.start ?? 0;
        })
        .onUpdate((e) => {
          const t = latest.current.trim;
          if (!t || !latest.current.onTrim) return;
          const secondsMoved = (e.translationX / Math.max(1, widthRef.current)) * latest.current.duration;
          const start = clamp(startAtDrag.current + secondsMoved, 0, t.end - MIN_SEGMENT_SEC);
          latest.current.onTrim({ start, end: t.end });
        })
        .onFinalize(() => latest.current.onDragging?.(false)),
    [],
  );

  const endHandle = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .onBegin(() => {
          latest.current.onDragging?.(true);
          endAtDrag.current = latest.current.trim?.end ?? 0;
        })
        .onUpdate((e) => {
          const t = latest.current.trim;
          if (!t || !latest.current.onTrim) return;
          const secondsMoved = (e.translationX / Math.max(1, widthRef.current)) * latest.current.duration;
          const end = clamp(endAtDrag.current + secondsMoved, t.start + MIN_SEGMENT_SEC, latest.current.duration);
          latest.current.onTrim({ start: t.start, end });
        })
        .onFinalize(() => latest.current.onDragging?.(false)),
    [],
  );

  const playX = xOf(position);
  const startX = trim ? xOf(trim.start) : 0;
  const endX = trim ? xOf(trim.end) : 0;

  return (
    <View style={{ gap: 6 }}>
      <View
        onLayout={(e) => {
          const w = Math.max(1, e.nativeEvent.layout.width);
          widthRef.current = w;
          setWidth(w);
        }}
        style={{ height: MIN_TAP + 10 }}
      >
        <GestureDetector gesture={seek}>
          <View style={[StyleSheet.absoluteFill, { justifyContent: 'center' }]} accessibilityRole="adjustable" accessibilityLabel="Oynatma konumu" accessibilityValue={{ text: clock(position) }}>
            <View style={{ height: 10, borderRadius: 5, backgroundColor: colors.line, overflow: 'hidden' }}>
              {trim ? <View style={{ position: 'absolute', left: startX, width: Math.max(0, endX - startX), top: 0, bottom: 0, backgroundColor: colors.gold, opacity: 0.55 }} /> : null}
            </View>
          </View>
        </GestureDetector>

        {marks.map((mark) => (
          <View
            key={`mark-${mark}`}
            pointerEvents="none"
            style={{ position: 'absolute', left: xOf(mark) - 1, top: 0, bottom: 0, width: 3, backgroundColor: colors.orange, borderRadius: 2 }}
          />
        ))}

        <View pointerEvents="none" style={{ position: 'absolute', left: playX - 1, top: 0, bottom: 0, width: 2, backgroundColor: colors.text }} />

        {trim ? (
          <>
            <GestureDetector gesture={startHandle}>
              <View accessibilityRole="adjustable" accessibilityLabel="Başlangıç" accessibilityValue={{ text: clock(trim.start) }} style={handleStyle(startX)}>
                <View style={handleKnob} />
              </View>
            </GestureDetector>
            <GestureDetector gesture={endHandle}>
              <View accessibilityRole="adjustable" accessibilityLabel="Bitiş" accessibilityValue={{ text: clock(trim.end) }} style={handleStyle(endX)}>
                <View style={handleKnob} />
              </View>
            </GestureDetector>
          </>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: colors.muted, fontVariant: ['tabular-nums'] }}>{clock(position)}</Text>
        <Text style={{ color: colors.faint, fontVariant: ['tabular-nums'] }}>{clock(duration)}</Text>
      </View>
    </View>
  );
}

function handleStyle(x: number) {
  return {
    position: 'absolute' as const,
    left: x - MIN_TAP / 2,
    top: 0,
    width: MIN_TAP,
    height: MIN_TAP + 10,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  };
}

const handleKnob = {
  width: HANDLE / 2,
  height: MIN_TAP,
  borderRadius: HANDLE / 4,
  backgroundColor: colors.gold,
  borderWidth: 2,
  borderColor: colors.ink,
};
