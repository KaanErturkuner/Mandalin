import { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../appContext';
import { mediaAvailable, MandalinMedia, type VideoPreset } from '../../modules/mandalin-media';
import { kindOf } from '../core/formats';
import type { MediaOp } from '../core/openTool';
import type { BatchOutputs, PickedFile } from '../model';
import { exportMediaFiles, joinVideoFiles, makeGifFiles, type MediaJob } from '../services/media';
import { colors } from '../theme';
import { Btn, Chip, Field, Header, Row, Slider } from '../ui';

const TITLES: Record<MediaOp, string> = {
  convert: 'Biçimi değiştir',
  compress: 'Sıkıştır ve boyutlandır',
  trim: 'Kırp',
  mute: 'Sesi kaldır',
  gif: 'GIF oluştur',
  join: 'Videoları birleştir',
};

const QUALITY: { key: VideoPreset; label: string }[] = [
  { key: 'medium', label: 'Dengeli' },
  { key: 'low', label: 'Küçük dosya' },
];
const RESOLUTION: { key: VideoPreset | null; label: string }[] = [
  { key: null, label: 'Orijinal' },
  { key: '1920', label: '1080p' },
  { key: '1280', label: '720p' },
  { key: '960', label: '540p' },
];

function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Touch-only editor for on-device audio and video tools (AVFoundation). */
export function MediaScreen({ op, format }: { op: MediaOp; format?: string }) {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const media = useMemo(() => app.files.filter((f) => ['video', 'audio'].includes(kindOf(f.format))), [app.files]);
  const videos = useMemo(() => media.filter((f) => kindOf(f.format) === 'video'), [media]);
  const primary: PickedFile | undefined = op === 'join' || op === 'gif' ? videos[0] : media[0];
  const title = op === 'convert' && format ? `${format.toUpperCase()} olarak` : TITLES[op];

  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [reencode, setReencode] = useState(false);
  const [quality, setQuality] = useState<VideoPreset>('medium');
  const [resolution, setResolution] = useState<VideoPreset | null>(null);
  const [convertQuality, setConvertQuality] = useState<VideoPreset>('passthrough');
  const [gifFps, setGifFps] = useState(10);
  const [gifWidth, setGifWidth] = useState(360);
  const [gifSeconds, setGifSeconds] = useState(6);
  const [joinQuality, setJoinQuality] = useState<VideoPreset>('highest');
  const [probeError, setProbeError] = useState<string | null>(null);

  useEffect(() => {
    if (!primary || !mediaAvailable) return;
    let live = true;
    setProbeError(null);
    MandalinMedia.probe(primary.uri)
      .then((info) => {
        if (!live) return;
        setDuration(info.durationSec);
        setStart(0);
        setEnd(info.durationSec);
      })
      .catch(() => {
        if (live) setProbeError('Dosya süresi okunamadı. Bu biçim iPhone’da açılamıyor olabilir.');
      });
    return () => {
      live = false;
    };
  }, [primary]);

  if (!mediaAvailable) {
    return (
      <View style={{ flex: 1 }}>
        <Header title={title} onBack={app.back} />
        <Text style={{ color: colors.muted, padding: 16 }}>Bu işlem yalnızca iPhone ve iPad uygulamasında çalışır.</Text>
      </View>
    );
  }

  const trimStep = Math.max(0.1, Math.round((duration / 200) * 10) / 10);
  const trimValid = end - start >= 0.2;

  /** How each input file should be exported for the chosen operation. */
  function pick(file: PickedFile): MediaJob | null {
    const audio = kindOf(file.format) === 'audio';
    const ownExt: 'mp4' | 'mov' = file.format === 'mov' ? 'mov' : 'mp4';
    switch (op) {
      case 'convert': {
        if (format === 'm4a') return { ext: 'm4a', tag: 'ses', options: { preset: 'm4a', dropVideo: true } };
        if (audio || (format !== 'mp4' && format !== 'mov')) return null;
        return { ext: format, tag: 'dönüştürüldü', options: { preset: convertQuality } };
      }
      case 'compress':
        if (audio) return { ext: 'm4a', tag: 'küçültüldü', options: { preset: 'm4a', dropVideo: true } };
        return { ext: 'mp4', tag: 'küçültüldü', options: { preset: resolution ?? quality } };
      case 'trim':
        return {
          ext: audio ? 'm4a' : ownExt,
          tag: 'kırpıldı',
          options: { preset: audio ? 'm4a' : reencode ? 'highest' : 'passthrough', dropVideo: audio, startSec: start, endSec: end },
        };
      case 'mute':
        if (audio) return null;
        return { ext: ownExt, tag: 'sessiz', options: { preset: 'passthrough', dropAudio: true } };
      default:
        return null;
    }
  }

  async function apply() {
    if (op === 'gif') {
      const batch = await app.run(title, (report, token) => makeGifFiles(videos, { fps: gifFps, maxWidth: gifWidth, maxSeconds: gifSeconds }, report, token));
      return finishBatch(batch);
    }
    if (op === 'join') {
      const batch = await app.run(title, (_report, token) => joinVideoFiles(videos, joinQuality, token));
      return finishBatch(batch);
    }
    const batch = await app.run(title, (report, token) => exportMediaFiles(media, pick, report, token));
    return finishBatch(batch);
  }

  function finishBatch(batch: BatchOutputs | null) {
    if (!batch) return;
    if (batch.errors.length) Alert.alert('Bazı dosyalar atlandı', batch.errors.join('\n'));
    if (batch.outputs.length) app.showResult(batch.outputs);
    else if (batch.errors.length === 0) Alert.alert('Sonuç yok', 'Seçilen dosyalar bu işlem için uygun değil.');
  }

  const canRun =
    op === 'gif' ? videos.length > 0 : op === 'join' ? videos.length >= 2 : op === 'trim' ? media.length > 0 && trimValid && !probeError : media.length > 0;

  return (
    <View style={{ flex: 1 }}>
      <Header title={title} onBack={app.back} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 18 }}>
        {primary ? (
          <Text style={{ color: colors.text, fontWeight: '700' }}>
            {op === 'join' || op === 'gif' ? `${videos.length} video` : `${media.length} dosya`} · {primary.name}
            {duration ? ` · ${clock(duration)}` : ''}
          </Text>
        ) : (
          <Text style={{ color: colors.muted }}>Önce bir video veya ses dosyası seç.</Text>
        )}
        {probeError ? <Text style={{ color: colors.danger }}>{probeError}</Text> : null}

        {op === 'trim' && primary ? (
          <>
            <Field label={`Başlangıç ${clock(start)}`}>
              <Slider min={0} max={Math.max(0, duration)} step={trimStep} value={start} onChange={(v) => setStart(Math.min(v, end - 0.2))} accessibilityLabel="Başlangıç" />
            </Field>
            <Field label={`Bitiş ${clock(end)}`}>
              <Slider min={0} max={Math.max(0, duration)} step={trimStep} value={end} onChange={(v) => setEnd(Math.max(v, start + 0.2))} accessibilityLabel="Bitiş" />
            </Field>
            {primary && kindOf(primary.format) === 'video' ? (
              <Field label="Kalite">
                <Row>
                  <Chip label="Hızlı (kopyala)" selected={!reencode} onPress={() => setReencode(false)} />
                  <Chip label="Yeniden kodla" selected={reencode} onPress={() => setReencode(true)} />
                </Row>
                <Text style={{ color: colors.faint }}>Hızlı mod kare sınırlarına göre kırpar; yeniden kodlama daha hassas ama yavaştır.</Text>
              </Field>
            ) : null}
          </>
        ) : null}

        {op === 'convert' && format && format !== 'm4a' ? (
          <Field label="Kalite">
            <Row>
              <Chip label="Hızlı (kopyala)" selected={convertQuality === 'passthrough'} onPress={() => setConvertQuality('passthrough')} />
              <Chip label="En yüksek" selected={convertQuality === 'highest'} onPress={() => setConvertQuality('highest')} />
            </Row>
          </Field>
        ) : null}

        {op === 'compress' ? (
          <>
            <Field label="Kalite">
              <Row>
                {QUALITY.map((q) => (
                  <Chip key={q.key} label={q.label} selected={quality === q.key} onPress={() => setQuality(q.key)} />
                ))}
              </Row>
            </Field>
            <Field label="Çözünürlük">
              <Row>
                {RESOLUTION.map((r) => (
                  <Chip key={r.label} label={r.label} selected={resolution === r.key} onPress={() => setResolution(r.key)} />
                ))}
              </Row>
              <Text style={{ color: colors.faint }}>Ses dosyaları M4A olarak küçültülür.</Text>
            </Field>
          </>
        ) : null}

        {op === 'gif' ? (
          <>
            <Field label={`Kare hızı ${gifFps}/sn`}>
              <Row>
                {[5, 10, 12].map((n) => (
                  <Chip key={n} label={String(n)} selected={gifFps === n} onPress={() => setGifFps(n)} />
                ))}
              </Row>
            </Field>
            <Field label={`Genişlik ${gifWidth} piksel`}>
              <Row>
                {[240, 360, 480].map((n) => (
                  <Chip key={n} label={String(n)} selected={gifWidth === n} onPress={() => setGifWidth(n)} />
                ))}
              </Row>
            </Field>
            <Field label={`İlk ${gifSeconds} saniye`}>
              <Row>
                {[3, 6, 8].map((n) => (
                  <Chip key={n} label={`${n} sn`} selected={gifSeconds === n} onPress={() => setGifSeconds(n)} />
                ))}
              </Row>
              <Text style={{ color: colors.faint }}>GIF en fazla 8 saniye ve 12 kare/sn ile sınırlıdır.</Text>
            </Field>
          </>
        ) : null}

        {op === 'join' ? (
          <Field label="Kalite">
            <Row>
              <Chip label="En yüksek" selected={joinQuality === 'highest'} onPress={() => setJoinQuality('highest')} />
              <Chip label="Orta" selected={joinQuality === 'medium'} onPress={() => setJoinQuality('medium')} />
            </Row>
            <Text style={{ color: colors.faint }}>Videolar seçim sırasıyla birleşir.</Text>
          </Field>
        ) : null}

        {op === 'mute' ? <Text style={{ color: colors.muted }}>Görüntü olduğu gibi kalır; ses parçası çıkarılır.</Text> : null}

        <Btn label="Uygula" onPress={() => void apply()} disabled={!canRun} />
      </ScrollView>
    </View>
  );
}
