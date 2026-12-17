import { useEffect, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../appContext';
import { formatBytes, kindOf } from '../core/formats';
import type { ArchiveEntry } from '../core/archive';
import { loadArchive, shareableEntry, zipEntries } from '../services/engine';
import { shareFile } from '../services/files';
import { colors, MIN_TAP } from '../theme';
import { Btn, Header } from '../ui';

export function ArchiveScreen() {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const file = app.files.find((item) => kindOf(item.format) === 'archive');
  const [entries, setEntries] = useState<ArchiveEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return;
    let live = true;
    void loadArchive(file)
      .then((list) => {
        if (live) setEntries(list);
      })
      .catch((err: Error) => {
        if (live) setError(err.message);
      });
    return () => {
      live = false;
    };
  }, [file]);

  async function shareOne(entry: ArchiveEntry) {
    try {
      const out = await shareableEntry(entry);
      await shareFile(out.uri, out.mime, 'Dosyalara kaydet', out.name);
    } catch (err) {
      Alert.alert('Paylaşılamadı', err instanceof Error ? err.message : 'Hata');
    }
  }

  async function shareAll() {
    if (!file || !entries) return;
    const out = await app.run('Paketleniyor', () => zipEntries(entries, file.name.replace(/\.[^.]+$/, '') || 'arsiv'));
    if (out) await shareFile(out.uri, out.mime, 'Dosyalara kaydet', out.name);
  }

  return (
    <View style={{ flex: 1 }}>
      <Header title="Arşivi aç" onBack={app.back} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 8 }}>
        <Text style={{ color: colors.muted }}>{file ? file.name : 'Arşiv seçilmedi.'}</Text>
        {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
        {entries?.length === 0 ? <Text style={{ color: colors.muted }}>Arşiv boş.</Text> : null}
        {entries?.map((entry) => (
          <View key={entry.path} style={{ minHeight: MIN_TAP, padding: 10, borderRadius: 12, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text }} numberOfLines={2}>{entry.path}</Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>{formatBytes(entry.data.length)}</Text>
            </View>
            <Btn label="Paylaş" tone="ghost" onPress={() => void shareOne(entry)} />
          </View>
        ))}
        {entries && entries.length > 0 ? <Btn label="Tümünü ZIP olarak paylaş" onPress={() => void shareAll()} /> : null}
      </ScrollView>
    </View>
  );
}
