import { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../appContext';
import { MandalinMedia, mediaAvailable } from '../../modules/mandalin-media';
import { RedactCanvas } from '../components/RedactCanvas';
import { Timeline } from '../components/Timeline';
import { kindOf } from '../core/formats';
import type { VideoEditOp } from '../core/openTool';
import { clock, clampTrim, retimedDuration, SPEED_PRESETS, splitSegments, type NormalRect, type Segment } from '../core/videoPlan';
import { previewFrame, redactVideoFile, speedVideoFile, splitVideoFile, trimVideoFile } from '../services/media';
import { colors } from '../theme';
import { Btn, Chip, Field, Header, Row } from '../ui';

const TITLES: Record<VideoEditOp, string> = {
  trim: 'Videoyu kırp',
  speed: 'Video hızı',
  split: 'Videoyu böl',
  redact: 'Videoyu sansürle',
};

const SPEED_LABEL: Record<number, string> = { 0.25: '0,25x', 0.5: '0,5x', 1: '1x', 1.5: '1,5x', 2: '2x', 4: '4x' };

interface Preview {
  uri: string;
  width: number;
  height: number;
}

/**
 * Touch video editor for one clip: trim with handles, speed chips, split at
 * playhead positions, and a finger-drawn redaction box. All edits run in the
 * native AVFoundation module.
 */
export function VideoEditScreen({ op }: { op: VideoEditOp }) {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const video = useMemo(() => app.files.find((f) => kindOf(f.format) === 'video'), [app.files]);

  const [info, setInfo] = useState<{ duration: number; width: number; height: number } | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [position, setPosition] = useState(0);
  const [trim, setTrim] = useState<Segment>({ start: 0, end: 0 });
  const [precise, setPrecise] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [marks, setMarks] = useState<number[]>([]);
  const [rect, setRect] = useState<NormalRect | null>(null);
  const [style, setStyle] = useState<'black' | 'blur'>('black');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [scrollLocked, setScrollLocked] = useState(false);

  useEffect(() => {
    if (!video || !mediaAvailable) return;
    let live = true;
    setProbeError(null);
    MandalinMedia.probe(video.uri)
      .then((p) => {
        if (!live) return;
        setInfo({ duration: p.durationSec, width: p.width, height: p.height });
        setTrim({ start: 0, end: p.durationSec });
        setPosition(0);
      })
      .catch(() => {
        if (live) setProbeError('Video süresi okunamadı. Bu biçim iPhone’da açılamıyor olabilir.');
      });
    return () => {
      live = false;
    };
  }, [video]);

  // Preview follows the playhead; a short delay keeps dragging smooth.
  useEffect(() => {
    if (!video || !info) return;
    let live = true;
    const timer = setTimeout(() => {
      previewFrame(video.uri, position, info.duration)
        .then((frame) => {
          if (live) setPreview(frame);
        })
        .catch(() => undefined);
    }, 180);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [video, info, position]);

  if (!mediaAvailable) {
    return (
      <View style={{ flex: 1 }}>
        <Header title={TITLES[op]} onBack={app.back} />
        <Text style={{ color: colors.muted, padding: 16 }}>Bu işlem yalnızca iPhone ve iPad uygulamasında çalışır.</Text>
      </View>
    );
  }
  if (!video) {
    return (
      <View style={{ flex: 1 }}>
        <Header title={TITLES[op]} onBack={app.back} />
        <Text style={{ color: colors.muted, padding: 16 }}>Önce bir video seç.</Text>
      </View>
    );
  }

  const duration = info?.duration ?? 0;
  const segments = splitSegments(marks, duration);
  const aspect = preview && preview.width > 0
    ? { width: preview.width, height: preview.height }
    : info && info.width > 0
      ? { width: info.width, height: info.height }
      : { width: 16, height: 9 };
  const trimLength = trim.end - trim.start;

  const canApply =
    !!info &&
    !probeError &&
    (op === 'trim' ? trimLength >= 0.2 : op === 'speed' ? speed !== 1 : op === 'split' ? segments.length > 1 : rect !== null);

  const applyLabel =
    op === 'trim' ? 'Kırp ve kaydet' : op === 'speed' ? 'Hızı uygula' : op === 'split' ? `${segments.length} parça kaydet` : 'Sansürle ve kaydet';

  async function apply() {
    if (!video || !info) return;
    if (op === 'trim') {
      const out = await app.run(TITLES.trim, () => trimVideoFile(video, trim.start, trim.end, precise));
      if (out) app.showResult([out]);
      return;
    }
    if (op === 'speed') {
      const out = await app.run(TITLES.speed, () => speedVideoFile(video, speed));
      if (out) app.showResult([out]);
      return;
    }
    if (op === 'split') {
      const batch = await app.run(TITLES.split, (report, token) => splitVideoFile(video, segments, precise, report, token));
      if (!batch) return;
      if (batch.errors.length) Alert.alert('Bazı parçalar atlandı', batch.errors.join('\n'));
      if (batch.outputs.length) app.showResult(batch.outputs);
      return;
    }
    if (rect) {
      const out = await app.run(TITLES.redact, () => redactVideoFile(video, [{ ...rect, style }]));
      if (out) app.showResult([out]);
    }
  }

  function addMark() {
    if (position <= 0.2 || position >= duration - 0.2) {
      Alert.alert('Bölme noktası', 'Bölme noktası videonun başına ya da sonuna çok yakın olamaz.');
      return;
    }
    setMarks((list) => [...list.filter((m) => Math.abs(m - position) > 0.1), position].sort((a, b) => a - b));
  }

  return (
    <View style={{ flex: 1 }}>
      <Header title={TITLES[op]} onBack={app.back} />
      <ScrollView
        scrollEnabled={!scrollLocked}
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 16 }}
      >
        <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>
          {video.name}
          {info ? ` · ${clock(info.duration)}` : ''}
        </Text>
        {probeError ? <Text style={{ color: colors.danger }}>{probeError}</Text> : null}

        <View style={{ height: 300, borderRadius: 16, backgroundColor: colors.card, overflow: 'hidden' }}>
          {!preview ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: colors.muted }}>Önizleme yükleniyor…</Text>
            </View>
          ) : op === 'redact' ? (
            <RedactCanvas
              uri={preview.uri}
              aspect={aspect}
              rect={rect}
              onRect={setRect}
              onDragging={setScrollLocked}
              tint={style === 'black' ? 'rgba(0,0,0,0.55)' : 'rgba(227,184,89,0.25)'}
            />
          ) : (
            <Image source={{ uri: preview.uri }} contentFit="contain" style={{ width: '100%', height: '100%' }} />
          )}
        </View>

        {info ? (
          <Timeline
            duration={duration}
            position={position}
            onPosition={setPosition}
            trim={op === 'trim' ? trim : undefined}
            onTrim={setTrim}
            marks={op === 'split' ? marks : []}
            onDragging={setScrollLocked}
          />
        ) : null}

        {op === 'trim' ? (
          <>
            <Row>
              <Btn label={`Başlangıç ${clock(position)}`} tone="ghost" onPress={() => setTrim((t) => clampTrim(position, t.end, duration))} />
              <Btn label={`Bitiş ${clock(position)}`} tone="ghost" onPress={() => setTrim((t) => clampTrim(t.start, position, duration))} />
            </Row>
            <Text style={{ color: colors.text }}>Seçilen bölüm: {clock(trimLength)}</Text>
            <Field label="Kesme">
              <Row>
                <Chip label="Hızlı (kopyala)" selected={!precise} onPress={() => setPrecise(false)} />
                <Chip label="Hassas (yeniden kodla)" selected={precise} onPress={() => setPrecise(true)} />
              </Row>
              <Text style={{ color: colors.faint }}>Hızlı mod anahtar karelere göre keser. Hassas mod tam saniyede keser ama yavaştır.</Text>
            </Field>
          </>
        ) : null}

        {op === 'speed' ? (
          <Field label="Hız">
            <Row>
              {SPEED_PRESETS.map((s) => (
                <Chip key={s} label={SPEED_LABEL[s]} selected={speed === s} onPress={() => setSpeed(s)} />
              ))}
            </Row>
            <Text style={{ color: colors.text }}>Yeni süre: {clock(retimedDuration(duration, speed))}</Text>
            <Text style={{ color: colors.faint }}>Ses perdesi korunur. Video yeniden kodlanır.</Text>
          </Field>
        ) : null}

        {op === 'split' ? (
          <>
            <Btn label={`Bu konumdan böl (${clock(position)})`} tone="ghost" onPress={addMark} />
            {marks.length ? (
              <Field label="Bölme noktaları (dokun: sil)">
                <Row>
                  {marks.map((m) => (
                    <Chip key={`m-${m}`} label={`${clock(m)} ×`} selected onPress={() => setMarks((list) => list.filter((x) => x !== m))} />
                  ))}
                </Row>
              </Field>
            ) : (
              <Text style={{ color: colors.muted }}>Oynatma konumunu sürükle, sonra bölme noktası ekle.</Text>
            )}
            <Text style={{ color: colors.text }}>{segments.length > 0 ? `${segments.length} parça oluşur` : 'Önce bir nokta ekle.'}</Text>
            <Field label="Kesme">
              <Row>
                <Chip label="Hızlı (kopyala)" selected={!precise} onPress={() => setPrecise(false)} />
                <Chip label="Hassas (yeniden kodla)" selected={precise} onPress={() => setPrecise(true)} />
              </Row>
            </Field>
          </>
        ) : null}

        {op === 'redact' ? (
          <>
            <Field label="Kapatma biçimi">
              <Row>
                <Chip label="Siyah kutu" selected={style === 'black'} onPress={() => setStyle('black')} />
                <Chip label="Bulanıklaştır" selected={style === 'blur'} onPress={() => setStyle('blur')} />
              </Row>
            </Field>
            <Btn label="Alanı temizle" tone="ghost" disabled={!rect} onPress={() => setRect(null)} />
            <Text style={{ color: colors.faint }}>Önizlemede parmakla bir alan çiz. Seçilen alan videonun tamamında aynı yerde kapatılır.</Text>
          </>
        ) : null}

        <Btn label={applyLabel} onPress={() => void apply()} disabled={!canApply} />
      </ScrollView>
    </View>
  );
}
