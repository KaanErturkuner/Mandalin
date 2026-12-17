import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ColorPicker } from '../components/ColorPicker';
import { useApp } from '../appContext';
import { exportFrame, imageFiles } from '../services/engine';
import { colors } from '../theme';
import { Btn, Field, Header, Slider } from '../ui';

export function FrameScreen() {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const file = useMemo(() => imageFiles(app.files)[0], [app.files]);
  const [pad, setPad] = useState(48);
  const [color, setColor] = useState('#FFFFFF');

  async function save() {
    if (!file) return;
    const out = await app.run('Arka plan', () => exportFrame(file, pad, color, app.composite));
    if (out) app.showResult([out]);
  }

  return (
    <View style={{ flex: 1, paddingBottom: insets.bottom }}>
      <Header title="Arka plan ekle" onBack={app.back} />
      <View style={{ flex: 1, padding: 16, gap: 14 }}>
        <View style={{ flex: 1, backgroundColor: color, borderRadius: 16, padding: pad > 80 ? 24 : pad / 4, alignItems: 'center', justifyContent: 'center' }}>
          {file ? <Image source={{ uri: file.uri }} style={{ width: '100%', height: '100%' }} contentFit="contain" /> : <Text style={{ color: colors.ink }}>Görsel yok.</Text>}
        </View>
        <Field label={`Boşluk ${Math.round(pad)} px`}>
          <Slider min={0} max={180} step={4} value={pad} onChange={setPad} accessibilityLabel="Çerçeve boşluğu" />
        </Field>
        <Field label="Arka plan rengi">
          <ColorPicker value={color} onChange={setColor} />
        </Field>
        <Btn label="Kaydet" onPress={() => void save()} disabled={!file} />
      </View>
    </View>
  );
}
