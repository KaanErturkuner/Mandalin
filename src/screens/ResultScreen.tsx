import { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../appContext';
import type { OutputFile } from '../model';
import { zipOutputs } from '../services/engine';
import { failText, isPhotoMime, saveToPhotos, shareFile } from '../services/files';
import { colors } from '../theme';
import { Btn, Header } from '../ui';

export function ResultScreen({ files }: { files: OutputFile[] }) {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);

  async function act(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      Alert.alert('Kaydedilemedi', failText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <Header title="Sonuç" onBack={app.back} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 12 }}>
        {files.map((file) => (
          <View key={file.uri} style={{ padding: 12, borderRadius: 16, backgroundColor: colors.card, gap: 8 }}>
            <Text style={{ color: colors.text, fontWeight: '800' }} numberOfLines={2}>{file.name}</Text>
            <Text style={{ color: colors.muted }}>{file.mime}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Btn label="Paylaş" onPress={() => void act(() => shareFile(file.uri, file.mime, 'Paylaş', file.name))} disabled={busy} />
              <Btn label="Dosyalara kaydet" tone="ghost" onPress={() => void act(() => shareFile(file.uri, file.mime, 'Dosyalara kaydet', file.name))} disabled={busy} />
              {isPhotoMime(file.mime) ? (
                <Btn label="Fotoğraflara kaydet" tone="ghost" onPress={() => void act(() => saveToPhotos(file.uri, file.mime))} disabled={busy} />
              ) : null}
            </View>
          </View>
        ))}
        {files.length > 1 ? (
          <Btn
            label="Tümünü ZIP olarak paylaş"
            tone="ghost"
            disabled={busy}
            onPress={() =>
              void act(async () => {
                const zip = await zipOutputs(files, 'Mandalin çıktı');
                await shareFile(zip.uri, zip.mime, 'Dosyalara kaydet', zip.name);
              })
            }
          />
        ) : null}
        <Btn label="Bunlarla devam et" onPress={() => app.replaceWithOutputs(files)} disabled={busy} />
      </ScrollView>
    </View>
  );
}
