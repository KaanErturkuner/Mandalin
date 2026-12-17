import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path, Text as SvgText } from 'react-native-svg';
import { MISSING_ON_DEVICE } from '../core/catalog';
import { hitTest, labelCenter, labelFontSize, petalPath, wheelMetrics, wrapLabel, type WheelSpec } from '../core/wheel';
import { colors, MIN_TAP } from '../theme';

export interface Choice {
  key: string;
  glyph: string;
  label: string;
  disabled: boolean;
  onPress: () => void;
}

export function ChoiceWheel({ items, size }: { items: Choice[]; size: number }) {
  const scale = useSharedValue(0.97);
  useEffect(() => {
    scale.value = 0.97;
    scale.value = withTiming(1, { duration: 220 });
  }, [items, scale]);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  if (items.length === 0) {
    return <Text style={{ color: colors.muted, fontSize: 16, padding: 16 }}>Bu seçim için çarkta seçenek yok.</Text>;
  }
  if (items.length > 8) return <ChoiceGrid items={items} />;
  return (
    <Animated.View style={anim}>
      <Wheel items={items} size={size} />
    </Animated.View>
  );
}

function Wheel({ items, size }: { items: Choice[]; size: number }) {
  const spec: WheelSpec = { size, count: items.length };
  const font = labelFontSize(spec);
  return (
    <View
      style={{ width: size, height: size }}
      onStartShouldSetResponder={() => true}
      onResponderRelease={(e) => {
        const hit = hitTest(spec, e.nativeEvent.locationX, e.nativeEvent.locationY);
        if (hit.kind === 'petal') items[hit.index]?.onPress();
      }}
    >
      <Svg width={size} height={size}>
        {items.map((item, index) => (
          <Path
            key={item.key}
            d={petalPath(spec, index)}
            fill={item.disabled ? '#1A1814' : colors.card2}
            stroke={item.disabled ? colors.line : colors.gold}
            strokeWidth={1.5}
          />
        ))}
        {items.map((item, index) => {
          const center = labelCenter(spec, index);
          const lines = wrapLabel(item.label, items.length <= 4 ? 14 : items.length <= 6 ? 11 : 9);
          const start = center.y - ((lines.length - 1) * font) / 2;
          return lines.map((line, lineIndex) => (
            <SvgText
              key={`${item.key}-${lineIndex}`}
              x={center.x}
              y={start + lineIndex * (font + 1)}
              fill={item.disabled ? colors.missing : colors.text}
              fontSize={font}
              fontWeight="700"
              textAnchor="middle"
            >
              {line}
            </SvgText>
          ));
        })}
        <Path
          d={centerDisk(spec)}
          fill={colors.bg}
          stroke={colors.gold}
          strokeWidth={2}
        />
        <SvgText x={wheelMetrics(spec).center} y={wheelMetrics(spec).center - 6} fill={colors.gold} fontSize={13} fontWeight="700" textAnchor="middle">
          {items.length}
        </SvgText>
        <SvgText x={wheelMetrics(spec).center} y={wheelMetrics(spec).center + 12} fill={colors.muted} fontSize={11} fontWeight="600" textAnchor="middle">
          seçenek
        </SvgText>
      </Svg>
    </View>
  );
}

function centerDisk(spec: WheelSpec): string {
  const m = wheelMetrics(spec);
  const r = m.inner * 0.92;
  return `M ${m.center - r} ${m.center} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 ${-r * 2} 0`;
}

export function ChoiceGrid({ items }: { items: Choice[] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map((item) => (
        <Pressable
          key={item.key}
          accessibilityRole="button"
          accessibilityLabel={item.disabled ? `${item.label}. ${MISSING_ON_DEVICE}` : item.label}
          onPress={item.onPress}
          style={({ pressed }) => ({
            minHeight: MIN_TAP,
            minWidth: '47%',
            flexGrow: 1,
            paddingHorizontal: 12,
            paddingVertical: 10,
            borderRadius: 14,
            backgroundColor: item.disabled ? '#1A1814' : colors.card,
            borderWidth: 1,
            borderColor: item.disabled ? colors.line : colors.gold,
            opacity: pressed ? 0.75 : 1,
            justifyContent: 'center',
          })}
        >
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{item.label}</Text>
          {item.disabled ? <Text style={{ color: colors.missing, marginTop: 4 }}>{MISSING_ON_DEVICE}</Text> : null}
        </Pressable>
      ))}
    </View>
  );
}
