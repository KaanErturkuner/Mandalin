import { Pressable, Text, View } from 'react-native';
import { hexToHsv, hsvToHex, paletteSwatches } from '../core/color';
import { colors, MIN_TAP } from '../theme';
import { Field, Slider } from '../ui';

const SWATCHES = paletteSwatches();

/**
 * Touch color picker with no typing: a palette grid, then hue, saturation and
 * brightness sliders for any other color.
 */
export function ColorPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const hsv = hexToHsv(value);
  const hue = Math.round(hsv.h);
  const sat = Math.round(hsv.s * 100);
  const bright = Math.round(hsv.v * 100);

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {SWATCHES.map((hex) => {
          const selected = hex.toUpperCase() === value.toUpperCase();
          return (
            <Pressable
              key={hex}
              accessibilityRole="button"
              accessibilityLabel={`Renk ${hex}`}
              accessibilityState={{ selected }}
              onPress={() => onChange(hex)}
              style={({ pressed }) => ({
                width: MIN_TAP,
                height: MIN_TAP,
                borderRadius: MIN_TAP / 2,
                backgroundColor: hex,
                borderWidth: selected ? 3 : 1,
                borderColor: selected ? colors.gold : colors.line,
                opacity: pressed ? 0.75 : 1,
              })}
            />
          );
        })}
      </View>
      <Field label={`Ton ${hue}°`}>
        <Slider
          min={0}
          max={359}
          step={1}
          value={hue}
          onChange={(h) => onChange(hsvToHex({ h, s: hsv.s, v: hsv.v }))}
          accessibilityLabel="Ton"
        />
      </Field>
      <Field label={`Doygunluk %${sat}`}>
        <Slider
          min={0}
          max={100}
          step={1}
          value={sat}
          onChange={(s) => onChange(hsvToHex({ h: hsv.h, s: s / 100, v: hsv.v }))}
          accessibilityLabel="Doygunluk"
        />
      </Field>
      <Field label={`Parlaklık %${bright}`}>
        <Slider
          min={0}
          max={100}
          step={1}
          value={bright}
          onChange={(v) => onChange(hsvToHex({ h: hsv.h, s: hsv.s, v: v / 100 }))}
          accessibilityLabel="Parlaklık"
        />
      </Field>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: MIN_TAP, height: MIN_TAP, borderRadius: 10, backgroundColor: value, borderWidth: 1, borderColor: colors.line }} />
        <Text style={{ color: colors.muted }}>Seçili renk</Text>
      </View>
    </View>
  );
}
