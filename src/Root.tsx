import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppContext, useApp, type AppApi } from './appContext';
import { Compositor, type CompositorHandle } from './components/Compositor';
import { CancelledError, createCancelToken, type CancelToken, type Progress } from './core/batch';
import type { EditorRoute, OpenResult } from './core/openTool';
import type { OutputFile, PickedFile } from './model';
import { AboutScreen } from './screens/AboutScreen';
import { AnnotateScreen } from './screens/AnnotateScreen';
import { ArchiveScreen } from './screens/ArchiveScreen';
import { CatalogScreen } from './screens/CatalogScreen';
import { CollageScreen } from './screens/CollageScreen';
import { CropScreen } from './screens/CropScreen';
import { FrameScreen } from './screens/FrameScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ImageEditScreen } from './screens/ImageEditScreen';
import { MediaScreen } from './screens/MediaScreen';
import { MetaScreen } from './screens/MetaScreen';
import { PdfExportScreen } from './screens/PdfExportScreen';
import { PdfScreen } from './screens/PdfScreen';
import { QrScreen } from './screens/QrScreen';
import { ResultScreen } from './screens/ResultScreen';
import { SnapshotScreen } from './screens/SnapshotScreen';
import { VideoEditScreen } from './screens/VideoEditScreen';
import { bookletPdfFile, convertArchives, convertTexts } from './services/engine';
import { failText, outputToPicked } from './services/files';
import { colors, MIN_TAP } from './theme';

type TabName = 'home' | 'catalog' | 'qr' | 'about';
type Screen =
  | { name: 'tabs' }
  | { name: 'editor'; route: EditorRoute }
  | { name: 'result'; files: OutputFile[] };

const TABS: { id: TabName; label: string }[] = [
  { id: 'home', label: 'Ana sayfa' },
  { id: 'catalog', label: 'Araçlar' },
  { id: 'qr', label: 'QR' },
  { id: 'about', label: 'Hakkında' },
];

export function Root() {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [tab, setTab] = useState<TabName>('home');
  const [stack, setStack] = useState<Screen[]>([{ name: 'tabs' }]);
  const [progress, setProgress] = useState<{ fraction: number; label: string; cancel: () => void } | null>(null);
  const filesRef = useRef(files);
  filesRef.current = files;
  const compositor = useRef<CompositorHandle>(null);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tablet = width >= 768;
  const top = stack[stack.length - 1] ?? { name: 'tabs' as const };

  const run = useCallback(<T,>(label: string, task: (report: (p: Progress) => void, token: CancelToken) => Promise<T>): Promise<T | null> => {
    const token = createCancelToken();
    setProgress({ fraction: 0, label, cancel: () => token.cancel() });
    return task(
      (p) => setProgress({ fraction: p.fraction, label: p.label || label, cancel: () => token.cancel() }),
      token,
    )
      .catch((error: unknown) => {
        if (!(error instanceof CancelledError)) Alert.alert('İşlem başarısız', failText(error));
        return null;
      })
      .finally(() => setProgress(null));
  }, []);

  const showResult = useCallback((outputs: OutputFile[]) => {
    setStack((current) => [...current, { name: 'result', files: outputs }]);
  }, []);

  const dispatch = useCallback((result: OpenResult) => {
    if (result.type === 'blocked') {
      Alert.alert(result.title, result.message);
      return;
    }
    if (result.type === 'tab') {
      setTab(result.tab);
      setStack([{ name: 'tabs' }]);
      return;
    }
    if (result.type === 'booklet') {
      const pdf = filesRef.current.find((file) => file.format === 'pdf');
      if (pdf) void run('Kitapçık hazırlanıyor', () => bookletPdfFile(pdf)).then((output) => output && showResult([output]));
      return;
    }
    if (result.type === 'route') {
      setStack((current) => [...current, { name: 'editor', route: result.route }]);
      return;
    }
    const selected = filesRef.current;
    void run(result.job.kind === 'text' ? 'Dönüştürülüyor' : 'Arşiv dönüşüyor', (report, token) =>
      result.job.kind === 'text'
        ? convertTexts(selected, result.job.to, report, token)
        : convertArchives(selected, result.job.to, report, token),
    ).then((batch) => {
      if (!batch) return;
      if (batch.errors.length) Alert.alert('Bazı dosyalar atlandı', batch.errors.join('\n'));
      if (batch.outputs.length) showResult(batch.outputs);
      else if (batch.errors.length === 0) Alert.alert('Sonuç yok', 'Bu dosyalar o biçime çevrilemedi.');
    });
  }, [run, showResult]);

  const api: AppApi = {
    files,
    addFiles: (next) => setFiles((current) => [...current, ...next]),
    removeFile: (id) => setFiles((current) => current.filter((file) => file.id !== id)),
    clearFiles: () => setFiles([]),
    back: () => setStack((current) => (current.length > 1 ? current.slice(0, -1) : [{ name: 'tabs' }])),
    dispatch,
    showResult,
    run,
    composite: (job) => {
      if (!compositor.current) return Promise.reject(new Error('Birleştirici hazır değil'));
      return compositor.current.run(job);
    },
    replaceWithOutputs: (outputs) => {
      setFiles(outputs.map(outputToPicked));
      setTab('home');
      setStack([{ name: 'tabs' }]);
    },
  };

  function goTab(next: TabName) {
    setTab(next);
    setStack([{ name: 'tabs' }]);
  }

  return (
    <AppContext.Provider value={api}>
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top, flexDirection: tablet ? 'row' : 'column' }}>
        {tablet ? <SideNav tab={tab} onTab={goTab} /> : null}
        <View style={{ flex: 1 }}>
          {top.name === 'tabs' && tab === 'home' ? <HomeScreen /> : null}
          {top.name === 'tabs' && tab === 'catalog' ? <CatalogScreen /> : null}
          {top.name === 'tabs' && tab === 'qr' ? <QrScreen embedded /> : null}
          {top.name === 'tabs' && tab === 'about' ? <AboutScreen /> : null}
          {top.name === 'editor' ? <Editor route={top.route} /> : null}
          {top.name === 'result' ? <ResultScreen files={top.files} /> : null}
        </View>
        {!tablet && top.name === 'tabs' ? (
          <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: colors.line, paddingBottom: insets.bottom, backgroundColor: colors.bgElev }}>
            {TABS.map((item) => (
              <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.label} onPress={() => goTab(item.id)} style={{ flex: 1, minHeight: MIN_TAP + 8, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: tab === item.id ? colors.gold : colors.muted, fontWeight: '800' }}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {progress ? <ProgressCard fraction={progress.fraction} label={progress.label} onCancel={progress.cancel} /> : null}
        <Compositor ref={compositor} />
      </View>
    </AppContext.Provider>
  );
}

function Editor({ route }: { route: EditorRoute }) {
  switch (route.screen) {
    case 'edit':
      return <ImageEditScreen intent={route.intent} format={route.format} />;
    case 'crop':
      return <CropScreen />;
    case 'annotate':
      return <AnnotateScreen redact={route.redact} />;
    case 'frame':
      return <FrameScreen />;
    case 'collage':
      return <CollageScreen />;
    case 'metadata':
      return <MetaScreen />;
    case 'pdf':
      return <PdfScreen mode={route.mode} />;
    case 'archive':
      return <ArchiveScreen />;
    case 'snapshot':
      return <SnapshotScreen />;
    case 'media':
      return <MediaScreen op={route.op} format={route.format} />;
    case 'videoEdit':
      return <VideoEditScreen op={route.op} />;
    case 'pdfExport':
      return <PdfExportScreen format={route.format} />;
    case 'qrFiles':
      return <QrFiles />;
    default:
      return null;
  }
}

function QrFiles() {
  const app = useApp();
  const snap = useRef(app.files);
  return <QrScreen files={snap.current} />;
}

function SideNav({ tab, onTab }: { tab: TabName; onTab: (tab: TabName) => void }) {
  return (
    <View style={{ width: 200, borderRightWidth: 1, borderColor: colors.line, padding: 12, gap: 8, backgroundColor: colors.bgElev }}>
      <Text style={{ color: colors.gold, fontWeight: '800', fontSize: 22, marginBottom: 8 }}>Mandalin</Text>
      {TABS.map((item) => (
        <Pressable key={item.id} accessibilityRole="button" onPress={() => onTab(item.id)} style={{ minHeight: MIN_TAP, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12, backgroundColor: tab === item.id ? colors.card : 'transparent' }}>
          <Text style={{ color: tab === item.id ? colors.gold : colors.text, fontWeight: '700', fontSize: 16 }}>{item.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function ProgressCard({ fraction, label, onCancel }: { fraction: number; label: string; onCancel: () => void }) {
  const v = useSharedValue(0);
  useEffect(() => {
    v.value = withTiming(Math.min(1, Math.max(0, fraction)), { duration: 160 });
  }, [fraction, v]);
  const bar = useAnimatedStyle(() => ({ width: `${Math.round(v.value * 1000) / 10}%` }));
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <View style={{ width: '100%', maxWidth: 420, backgroundColor: colors.card, borderRadius: 18, padding: 18, gap: 12 }}>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>{label}</Text>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' }}>
          <Animated.View style={[{ height: 8, backgroundColor: colors.gold }, bar]} />
        </View>
        <Text style={{ color: colors.muted }}>{Math.round(fraction * 100)}%</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="İptal" onPress={onCancel} style={{ minHeight: MIN_TAP, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.line }}>
          <Text style={{ color: colors.text, fontWeight: '800' }}>İptal</Text>
        </Pressable>
      </View>
    </View>
  );
}
