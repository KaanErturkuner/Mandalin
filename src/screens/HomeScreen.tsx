import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { capabilities, TOOLS } from '../core/catalog';
import { formatBytes, kindOf } from '../core/formats';
import { openDestination, openTool } from '../core/openTool';
import { useApp } from '../appContext';
import { ChoiceWheel, type Choice } from '../components/Wheel';
import { failText, pickCamera, pickDocuments, pickMedia } from '../services/files';
import { colors, MIN_TAP } from '../theme';
import { Btn, Chip } from '../ui';

export function HomeScreen() {
  const app = useApp();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tablet = width >= 768;
  const [mode, setMode] = useState<'convert' | 'tools'>('convert');
  const [busy, setBusy] = useState(false);
  const caps = useMemo(() => capabilities(app.files.map((f) => f.format)), [app.files]);
  const wheelSize = Math.max(260, Math.min(tablet ? 480 : width - 32, 520));

  const choices: Choice[] = useMemo(() => {
    if (mode === 'convert') {
      return caps.destinations.map((dest) => ({
        key: dest.format,
        glyph: dest.format.toUpperCase(),
        label: dest.format.toUpperCase(),
        disabled: !dest.status.ok,
        onPress: () => app.dispatch(openDestination(app.files.map((f) => f.format), dest.format)),
      }));
    }
    return caps.tools.map((tool) => ({
      key: tool.id,
      glyph: TOOLS[tool.id].glyph,
      label: TOOLS[tool.id].name.tr,
      disabled: tool.status.availability === 'missing',
      onPress: () => app.dispatch(openTool(tool.id, app.files.map((f) => f.format))),
    }));
  }, [app, caps, mode]);

  async function pick(kind: 'files' | 'photos' | 'camera') {
    if (busy) return;
    setBusy(true);
    try {
      const picked = kind === 'files' ? await pickDocuments() : kind === 'photos' ? await pickMedia() : await pickCamera();
      if (picked.length) app.addFiles(picked);
    } catch (error) {
      Alert.alert('Seçilemedi', failText(error));
    } finally {
      setBusy(false);
    }
  }

  const picker = (
    <View style={{ gap: 12 }}>
      <LinearGradient colors={['#2C261C', '#12110E']} style={{ borderRadius: 20, padding: 16, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Image source={require('../../assets/brand/mandalin-logo.png')} style={{ width: 56, height: 56, borderRadius: 14 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontSize: 26, fontWeight: '800' }}>Mandalin</Text>
            <Text style={{ color: colors.muted }}>Dosyaların için tatlı bir kolaylık.</Text>
          </View>
        </View>
      </LinearGradient>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Btn label="Dosyalar" onPress={() => void pick('files')} disabled={busy} />
        <Btn label="Fotoğraflar" tone="ghost" onPress={() => void pick('photos')} disabled={busy} />
        <Btn label="Kamera" tone="ghost" onPress={() => void pick('camera')} disabled={busy} />
      </View>
      {app.files.length > 0 ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: colors.muted }}>{app.files.length} dosya</Text>
            <Btn label="Temizle" tone="ghost" onPress={app.clearFiles} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {app.files.map((file) => (
              <Pressable
                key={file.id}
                onLongPress={() => app.dispatch(openTool('removeMetadata', [file.format]))}
                delayLongPress={350}
                style={{ minHeight: MIN_TAP, maxWidth: 220, padding: 10, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', gap: 8 }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{file.name}</Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>{file.format.toUpperCase() || kindOf(file.format)} · {formatBytes(file.size)}</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={`${file.name} kaldır`} onPress={() => app.removeFile(file.id)} style={{ minWidth: MIN_TAP, minHeight: MIN_TAP, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: colors.gold, fontSize: 18, fontWeight: '800' }}>×</Text>
                </Pressable>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={{ color: colors.faint, fontSize: 12 }}>Uzun basış meta veriyi açar.</Text>
        </View>
      ) : (
        <Text style={{ color: colors.muted, fontSize: 16, lineHeight: 22 }}>
          Dosya seç, sonra çarktaki biçime veya araca dokun. Sürükle-bırak yok; her şey dokunmayla.
        </Text>
      )}
    </View>
  );

  const wheel = app.files.length > 0 ? (
    <View style={{ gap: 12, alignItems: tablet ? 'center' : 'stretch' }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Dönüştür" selected={mode === 'convert'} onPress={() => setMode('convert')} />
        <Chip label="Araçlar" selected={mode === 'tools'} onPress={() => setMode('tools')} />
      </View>
      <ChoiceWheel items={choices} size={wheelSize} />
      {mode === 'tools' && caps.tools.some((t) => t.status.availability === 'partial' && t.status.note) ? (
        <Text style={{ color: colors.muted }}>{caps.tools.find((t) => t.status.note)?.status.note?.tr}</Text>
      ) : null}
      {mode === 'convert' && caps.destinations.some((d) => !d.status.ok) ? (
        <Text style={{ color: colors.missing }}>Soluk dilimler bu cihazda yok. Dokununca nedeni açılır.</Text>
      ) : null}
    </View>
  ) : null;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 16 }} keyboardShouldPersistTaps="handled">
      {tablet ? (
        <View style={{ flexDirection: 'row', gap: 20, alignItems: 'flex-start' }}>
          <View style={{ width: 380 }}>{picker}</View>
          <View style={{ flex: 1 }}>{wheel}</View>
        </View>
      ) : (
        <View style={{ gap: 16 }}>
          {picker}
          {wheel}
        </View>
      )}
    </ScrollView>
  );
}
