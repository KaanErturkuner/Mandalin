import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../appContext';
import { collageCells, type CollageLayout } from '../core/collage';
import { exportCollage, imageFiles } from '../services/engine';
import { colors } from '../theme';
import { Btn, Chip, Field, Header, Row, Slider } from '../ui';

const LAYOUTS: { id: CollageLayout; label: string }[] = [
  { id: 'grid', label: 'Izgara' },
  { id: 'row', label: 'Satır' },
  { id: 'column', label: 'Sütun' },
  { id: 'featured', label: 'Öne çıkan' },
];

const SIZES = [
  { id: 'sq', label: 'Kare', width: 1080, height: 1080 },
  { id: 'big', label: 'Büyük', width: 2048, height: 2048 },
  { id: 'four', label: '4:5', width: 1080, height: 1350 },
  { id: 'wide', label: '16:9', width: 1920, height: 1080 },
  { id: 'story', label: '9:16', width: 1080, height: 1920 },
];

export function CollageScreen() {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const initial = useMemo(() => imageFiles(app.files), [app.files]);
  const [order, setOrder] = useState(initial.map((f) => f.id));
  const [layout, setLayout] = useState<CollageLayout>('grid');
  const [sizeId, setSizeId] = useState('sq');
  const [spacing, setSpacing] = useState(12);
  const [background, setBackground] = useState('#111111');
  const files = order.map((id) => initial.find((f) => f.id === id)).filter((f): f is NonNullable<typeof f> => !!f);
  const size = SIZES.find((s) => s.id === sizeId) ?? SIZES[0];

  function move(id: string, dir: -1 | 1) {
    setOrder((list) => {
      const i = list.indexOf(id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= list.length) return list;
      const next = list.slice();
      const [item] = next.splice(i, 1);
      next.splice(j, 0, item);
      return next;
    });
  }

  async function save() {
    const cells = collageCells({ layout, count: files.length, width: size.width, height: size.height, spacing, padding: 24 });
    const out = await app.run('Kolaj', (report) =>
      exportCollage(files, { width: size.width, height: size.height, cells, background }, app.composite, report),
    );
    if (out) app.showResult([out]);
  }

  return (
    <View style={{ flex: 1 }}>
      <Header title="Kolaj" onBack={app.back} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 14 }}>
        <Text style={{ color: colors.muted }}>{files.length} görsel. Sıra yukarı ve aşağı ile değişir.</Text>
        {files.map((file, i) => (
          <View key={file.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.card, borderRadius: 14, padding: 8 }}>
            <Text style={{ color: colors.gold, width: 28, fontWeight: '800' }}>{i + 1}</Text>
            <Text style={{ color: colors.text, flex: 1 }} numberOfLines={1}>{file.name}</Text>
            <Btn label="Yukarı" tone="ghost" onPress={() => move(file.id, -1)} />
            <Btn label="Aşağı" tone="ghost" onPress={() => move(file.id, 1)} />
          </View>
        ))}
        <Field label="Düzen">
          <Row>
            {LAYOUTS.map((item) => (
              <Chip key={item.id} label={item.label} selected={layout === item.id} onPress={() => setLayout(item.id)} />
            ))}
          </Row>
        </Field>
        <Field label="Tuval">
          <Row>
            {SIZES.map((item) => (
              <Chip key={item.id} label={item.label} selected={sizeId === item.id} onPress={() => setSizeId(item.id)} />
            ))}
          </Row>
        </Field>
        <Field label={`Aralık ${Math.round(spacing)}`}>
          <Slider min={0} max={48} step={2} value={spacing} onChange={setSpacing} accessibilityLabel="Kolaj aralığı" />
        </Field>
        <Field label="Zemin">
          <Row>
            {['#111111', '#FFFFFF', '#E3B859', '#1F4B3A'].map((swatch) => (
              <Chip key={swatch} label={swatch === '#111111' ? 'Koyu' : swatch === '#FFFFFF' ? 'Beyaz' : swatch === '#E3B859' ? 'Altın' : 'Yeşil'} selected={background === swatch} onPress={() => setBackground(swatch)} />
            ))}
          </Row>
        </Field>
        <Btn label="Kolajı kaydet" onPress={() => void save()} disabled={files.length < 2} />
      </ScrollView>
    </View>
  );
}
