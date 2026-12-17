import { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../appContext';
import { kindOf } from '../core/formats';
import { exportAdjusted, imageFiles, type ImageAdjust } from '../services/engine';
import { colors } from '../theme';
import { Btn, Chip, Field, Header, Row, Slider } from '../ui';

/** jpg, png, webp use expo-image-manipulator; heic, tiff, bmp are written natively. */
const FORMATS = ['jpg', 'png', 'webp', 'heic', 'tiff', 'bmp'] as const;
type OutFormat = (typeof FORMATS)[number];

function isOutFormat(value: string | undefined): value is OutFormat {
  return !!value && (FORMATS as readonly string[]).includes(value);
}

export function ImageEditScreen({ intent, format }: { intent: 'edit' | 'compress' | 'convert'; format?: string }) {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const files = useMemo(() => imageFiles(app.files), [app.files]);
  const locked = intent === 'convert' && isOutFormat(format) ? format : null;
  const detected = files[0]?.format;
  const initial: OutFormat = locked ?? (detected === 'png' || detected === 'webp' || detected === 'jpg' ? detected : 'jpg');
  const [outFormat, setOutFormat] = useState<OutFormat>(initial);
  const [rotate, setRotate] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [percent, setPercent] = useState(100);
  const [maxSide, setMaxSide] = useState<number | null>(intent === 'compress' ? 2048 : null);
  const [quality, setQuality] = useState(intent === 'compress' ? 0.7 : 0.85);
  const [preview, setPreview] = useState<string | null>(files[0]?.uri ?? null);

  const adjust: ImageAdjust = { rotate, flipH, flipV, percent, maxSide, format: outFormat, quality };
  const title = intent === 'compress' ? 'Sıkıştır' : intent === 'convert' ? `${(locked ?? outFormat).toUpperCase()} olarak` : 'Fotoğrafı düzenle';

  useEffect(() => {
    const file = files[0];
    if (!file || file.format === 'svg') {
      setPreview(file?.uri ?? null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      void import('../services/engine').then(async ({ renderImage }) => {
        try {
          const known = file.width && file.height ? { width: file.width, height: file.height } : undefined;
          const rendered = await renderImage(file.uri, adjust, known);
          if (live) setPreview(rendered.uri);
        } catch {
          if (live) setPreview(file.uri);
        }
      });
    }, 280);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // Preview follows the sliders; adjust is rebuilt each render on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files, rotate, flipH, flipV, percent, maxSide, outFormat, quality]);

  async function apply() {
    const tag = intent === 'compress' ? 'sıkıştırılmış' : intent === 'convert' ? outFormat : 'düzenlenmiş';
    const batch = await app.run(title, (report, token) => exportAdjusted(files, adjust, tag, app.composite, report, token));
    if (!batch) return;
    if (batch.errors.length) Alert.alert('Bazı dosyalar atlandı', batch.errors.join('\n'));
    if (batch.outputs.length) app.showResult(batch.outputs);
  }

  return (
    <View style={{ flex: 1 }}>
      <Header title={title} onBack={app.back} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 16 }}>
        {intent === 'edit' ? (
          <Text style={{ color: colors.muted }}>Döndür, çevir, yeniden boyutlandır ve biçim değiştir. Renk ayarları henüz yok.</Text>
        ) : null}
        <Text style={{ color: colors.muted }}>{files.length} görsel · diğer dosya türleri atlanır</Text>
        {preview ? <Image source={{ uri: preview }} style={{ width: '100%', height: 280, borderRadius: 16, backgroundColor: colors.card }} contentFit="contain" /> : null}
        {intent !== 'compress' ? (
          <Field label="Döndür ve çevir">
            <Row>
              <Btn label="Sol" tone="ghost" onPress={() => setRotate((r) => r - 90)} />
              <Btn label="Sağ" tone="ghost" onPress={() => setRotate((r) => r + 90)} />
              <Chip label="Yatay çevir" selected={flipH} onPress={() => setFlipH((v) => !v)} />
              <Chip label="Dikey çevir" selected={flipV} onPress={() => setFlipV((v) => !v)} />
            </Row>
            <Text style={{ color: colors.faint }}>{((rotate % 360) + 360) % 360}°</Text>
          </Field>
        ) : null}
        <Field label={`Boyut %${percent}`}>
          <Slider min={10} max={100} step={5} value={percent} onChange={setPercent} accessibilityLabel="Boyut yüzdesi" />
          <Row>
            {[25, 50, 75, 100].map((n) => (
              <Chip key={n} label={`%${n}`} selected={percent === n} onPress={() => setPercent(n)} />
            ))}
          </Row>
        </Field>
        <Field label="Uzun kenar">
          <Row>
            <Chip label="Orijinal" selected={maxSide == null} onPress={() => setMaxSide(null)} />
            {[1024, 2048, 4096].map((n) => (
              <Chip key={n} label={String(n)} selected={maxSide === n} onPress={() => setMaxSide(n)} />
            ))}
          </Row>
        </Field>
        {locked ? (
          <Text style={{ color: colors.text, fontWeight: '700' }}>Çıktı: {locked.toUpperCase()}</Text>
        ) : (
          <Field label="Biçim">
            <Row>
              {FORMATS.map((f) => (
                <Chip key={f} label={f.toUpperCase()} selected={outFormat === f} onPress={() => setOutFormat(f)} />
              ))}
            </Row>
          </Field>
        )}
        {outFormat !== 'png' && outFormat !== 'tiff' && outFormat !== 'bmp' ? (
          <Field label={`Kalite ${Math.round(quality * 100)}`}>
            <Slider min={0.4} max={1} step={0.05} value={quality} onChange={setQuality} accessibilityLabel="Kalite" />
          </Field>
        ) : (
          <Text style={{ color: colors.muted }}>
            {outFormat === 'bmp' || outFormat === 'tiff' ? 'Bu biçimde kalite ayarı yok.' : 'PNG kayıpsızdır; kalite kaydıracı kullanılmaz.'}
          </Text>
        )}
        <Btn label="Uygula" onPress={() => void apply()} disabled={files.length === 0 || files.every((f) => kindOf(f.format) !== 'image')} />
      </ScrollView>
    </View>
  );
}
