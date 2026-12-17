import { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../appContext';
import { formatBytes, kindOf } from '../core/formats';
import { loadMetadata, stripMetadata, type MetaView } from '../services/engine';
import { colors } from '../theme';
import { Btn, Chip, Header } from '../ui';

export function MetaScreen() {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const files = useMemo(
    () => app.files.filter((f) => kindOf(f.format) === 'image' || f.format === 'pdf'),
    [app.files],
  );
  const [index, setIndex] = useState(0);
  const file = files[Math.min(index, Math.max(0, files.length - 1))];
  const [view, setView] = useState<MetaView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return;
    let live = true;
    setView(null);
    setError(null);
    void loadMetadata(file)
      .then((next) => {
        if (live) setView(next);
      })
      .catch((err: Error) => {
        if (live) setError(err.message);
      });
    return () => {
      live = false;
    };
  }, [file]);

  async function strip() {
    if (!file) return;
    const out = await app.run('Meta veri siliniyor', () => stripMetadata(file));
    if (out) app.showResult([out]);
  }

  return (
    <View style={{ flex: 1 }}>
      <Header title="Meta veriler" onBack={app.back} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 10 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {files.map((item, i) => (
            <Chip key={item.id} label={item.format.toUpperCase()} selected={item.id === file?.id} onPress={() => setIndex(i)} />
          ))}
        </View>
        {file ? <Text style={{ color: colors.text, fontWeight: '800' }}>{file.name}</Text> : <Text style={{ color: colors.muted }}>Görsel veya PDF seç.</Text>}
        {view?.warn ? <Text style={{ color: colors.gold }}>{view.warn}</Text> : null}
        {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
        {(view?.rows ?? []).map((row) => (
          <View key={`${row.key}:${row.value}`} style={{ paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.line }}>
            <Text style={{ color: row.sensitive ? colors.gold : colors.muted, fontSize: 12 }}>{row.key}</Text>
            <Text selectable style={{ color: colors.text, fontSize: 16 }}>{row.key === 'Boyut' && file?.size != null && row.value === String(file.size) ? formatBytes(file.size) : row.value}</Text>
          </View>
        ))}
        {view?.canStrip ? <Btn label="Meta veriyi sil ve kaydet" onPress={() => void strip()} /> : null}
      </ScrollView>
    </View>
  );
}
