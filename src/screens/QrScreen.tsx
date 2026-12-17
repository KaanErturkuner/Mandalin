import { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, Text, View } from 'react-native';
import { CameraView, scanFromURLAsync, useCameraPermissions } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../appContext';
import { imageFiles } from '../services/engine';
import { failText } from '../services/files';
import type { PickedFile } from '../model';
import { colors, MIN_TAP } from '../theme';
import { Btn, Header } from '../ui';

export function QrScreen({ files, embedded }: { files?: PickedFile[]; embedded?: boolean }) {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const [perm, request] = useCameraPermissions();
  const [hits, setHits] = useState<{ name: string; data: string }[]>([]);
  const [lock, setLock] = useState(false);
  const [scanningFiles, setScanningFiles] = useState(false);

  useEffect(() => {
    if (!files?.length) return;
    let live = true;
    setScanningFiles(true);
    void (async () => {
      const found: { name: string; data: string }[] = [];
      for (const file of imageFiles(files)) {
        try {
          const codes = await scanFromURLAsync(file.uri, ['qr']);
          for (const code of codes) found.push({ name: file.name, data: code.data });
          if (codes.length === 0) found.push({ name: file.name, data: '' });
        } catch (error) {
          found.push({ name: file.name, data: `Hata: ${failText(error)}` });
        }
      }
      if (live) {
        setHits((prev) => [...found.filter((h) => h.data), ...prev]);
        setScanningFiles(false);
        if (found.every((h) => !h.data)) Alert.alert('QR bulunamadı', 'Seçilen görsellerde QR kod yok.');
      }
    })();
    return () => {
      live = false;
    };
  }, [files]);

  function add(data: string, name: string) {
    setHits((prev) => [{ name, data }, ...prev.filter((h) => h.data !== data)]);
    setLock(true);
  }

  return (
    <View style={{ flex: 1 }}>
      {embedded ? null : <Header title="QR kod" onBack={app.back} />}
      <View style={{ flex: 1, padding: embedded ? 16 : 0, paddingBottom: insets.bottom, gap: 12 }}>
        {embedded ? <Text style={{ color: colors.text, fontSize: 28, fontWeight: '800', paddingHorizontal: 0 }}>QR kod</Text> : null}
        <View style={{ flex: 1, minHeight: 240, borderRadius: embedded ? 16 : 0, overflow: 'hidden', backgroundColor: '#000' }}>
          {perm?.granted ? (
            <CameraView
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={lock ? undefined : (event) => add(event.data, 'Kamera')}
            />
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, gap: 12 }}>
              <Text style={{ color: colors.text, textAlign: 'center' }}>QR okumak için kameraya izin ver.</Text>
              <Btn label="Kameraya izin ver" onPress={() => void request()} />
            </View>
          )}
        </View>
        <View style={{ paddingHorizontal: embedded ? 0 : 16, gap: 8, maxHeight: 280 }}>
          {lock ? <Btn label="Yeniden tara" tone="ghost" onPress={() => setLock(false)} /> : null}
          {scanningFiles ? <Text style={{ color: colors.muted }}>Görseller taranıyor…</Text> : null}
          <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
            {hits.map((hit) => (
              <HitRow key={`${hit.name}:${hit.data}`} name={hit.name} data={hit.data} />
            ))}
          </ScrollView>
        </View>
      </View>
    </View>
  );
}

function HitRow({ name, data }: { name: string; data: string }) {
  const url = httpUrl(data);
  return (
    <View style={{ padding: 12, borderRadius: 14, backgroundColor: colors.card, gap: 8, minHeight: MIN_TAP }}>
      <Text style={{ color: colors.muted, fontSize: 12 }}>{name}</Text>
      <Text selectable style={{ color: colors.text, fontSize: 16 }}>{data}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Btn label="Kopyala" tone="ghost" onPress={() => void Clipboard.setStringAsync(data)} />
        {url ? <Btn label="Bağlantıyı aç" onPress={() => void Linking.openURL(url)} /> : null}
      </View>
    </View>
  );
}

function httpUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.toString();
  } catch {
    return null;
  }
  return null;
}
