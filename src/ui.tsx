import { useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { colors, MIN_TAP } from './theme';

type Tone = 'gold' | 'ghost' | 'danger';

export function Btn({
  label,
  onPress,
  tone = 'gold',
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  tone?: Tone;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        tone === 'gold' && { backgroundColor: colors.gold },
        tone === 'ghost' && { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
        tone === 'danger' && { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.danger },
        { opacity: disabled ? 0.4 : pressed ? 0.72 : 1 },
        style,
      ]}
    >
      <Text style={[styles.btnText, { color: tone === 'gold' ? colors.ink : colors.text }]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  disabled,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: selected ? colors.gold : colors.card, borderColor: selected ? colors.gold : colors.line, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
      ]}
    >
      <Text style={{ color: selected ? colors.ink : colors.text, fontWeight: '700', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

export function Header({ title, onBack, right }: { title: string; onBack?: () => void; right?: React.ReactNode }) {
  return (
    <View style={styles.header}>
      {onBack ? <Btn label="Geri" tone="ghost" onPress={onBack} /> : <View style={{ width: 8 }} />}
      <Text style={styles.headerTitle} numberOfLines={1}>
        {title}
      </Text>
      {right ?? <View style={{ width: 8 }} />}
    </View>
  );
}

export function Slider({
  min,
  max,
  step,
  value,
  onChange,
  accessibilityLabel,
}: {
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
  accessibilityLabel: string;
}) {
  const width = useRef(1);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const pan = useMemo(() => {
    const apply = (x: number) => {
      const span = Math.max(1, width.current);
      const t = Math.min(1, Math.max(0, x / span));
      const raw = min + t * (max - min);
      const snapped = Math.round(raw / step) * step;
      const clamped = Math.min(max, Math.max(min, Number(snapped.toFixed(4))));
      onChangeRef.current(clamped);
    };
    return Gesture.Pan()
      .runOnJS(true)
      .hitSlop(8)
      .onBegin((e) => apply(e.x))
      .onUpdate((e) => apply(e.x));
  }, [min, max, step]);
  const ratio = max === min ? 0 : (value - min) / (max - min);
  return (
    <GestureDetector gesture={pan}>
      <View
        accessibilityRole="adjustable"
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={{ min, max, now: value }}
        onLayout={(e) => {
          width.current = Math.max(1, e.nativeEvent.layout.width - 28);
        }}
        style={styles.slider}
      >
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.min(100, Math.max(0, ratio * 100))}%` }]} />
        </View>
        <View style={[styles.thumb, { left: `${Math.min(100, Math.max(0, ratio * 100))}%` }]} />
      </View>
    </GestureDetector>
  );
}

export function Stepper({
  value,
  min,
  max,
  step,
  onChange,
  text,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  text: string;
}) {
  return (
    <View style={styles.stepper}>
      <Btn label="−" tone="ghost" onPress={() => onChange(Math.max(min, round(value - step)))} disabled={value <= min} />
      <Text style={styles.stepperText}>{text}</Text>
      <Btn label="+" tone="ghost" onPress={() => onChange(Math.min(max, round(value + step)))} disabled={value >= max} />
    </View>
  );
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

export function Row({ children }: { children: React.ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

const styles = StyleSheet.create({
  btn: {
    minHeight: MIN_TAP,
    minWidth: MIN_TAP,
    paddingHorizontal: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { fontSize: 16, fontWeight: '700' },
  chip: {
    minHeight: MIN_TAP,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  headerTitle: { flex: 1, color: colors.text, fontSize: 20, fontWeight: '800' },
  slider: { height: MIN_TAP, justifyContent: 'center', paddingHorizontal: 14 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 6, backgroundColor: colors.gold },
  thumb: {
    position: 'absolute',
    width: 28,
    height: 28,
    marginLeft: 0,
    borderRadius: 14,
    backgroundColor: colors.gold,
    transform: [{ translateX: 0 }],
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepperText: { color: colors.text, fontSize: 18, fontWeight: '700', minWidth: 88, textAlign: 'center' },
  fieldLabel: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
