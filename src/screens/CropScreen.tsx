import { useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../appContext';
import {
  ASPECT_PRESETS,
  centeredRect,
  contains,
  fitInside,
  handleAt,
  HANDLES,
  handleAnchor,
  move,
  resize,
  resolveRatio,
  scaleAroundCenter,
  scaleRect,
  selection,
  toPixelCrop,
  type AspectPreset,
  type Rect as Box,
  type Size,
} from '../core/crop';
import { exportCrops, imageFiles, measureImage } from '../services/engine';
import { colors, MIN_TAP } from '../theme';
import { Btn, Chip, Header, Row, Slider } from '../ui';

export function CropScreen() {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const files = useMemo(() => imageFiles(app.files).filter((f) => f.format !== 'svg'), [app.files]);
  const [index, setIndex] = useState(0);
  const file = files[Math.min(index, Math.max(0, files.length - 1))];
  const [image, setImage] = useState<Size | null>(null);
  const [box, setBox] = useState<Size>({ width: 1, height: 1 });
  const [preset, setPreset] = useState<AspectPreset>(ASPECT_PRESETS[0]);
  const [sel, setSel] = useState<Box | null>(null);
  const [format, setFormat] = useState<'jpg' | 'png' | 'webp'>('jpg');
  const [quality, setQuality] = useState(0.9);
  const origin = useRef<Box | null>(null);
  const anchor = useRef<{ x: number; y: number } | null>(null);
  const mode = useRef<'new' | 'move' | 'resize' | null>(null);
  const handle = useRef<(typeof HANDLES)[number] | null>(null);
  const imageRef = useRef<Size | null>(null);
  const selRef = useRef<Box | null>(null);
  const scaleRef = useRef(1);
  const ratioRef = useRef<number | null>(null);

  useEffect(() => {
    if (!file) return;
    let live = true;
    setImage(null);
    const nextFormat = file.format === 'png' || file.format === 'webp' ? file.format : 'jpg';
    setFormat(nextFormat);
    void measureImage(file.uri)
      .then((size) => {
        if (!live) return;
        setImage(size);
        setSel(centeredRect(size, null, 0.86));
      })
      .catch(() => {
        if (live) setImage(null);
      });
    return () => {
      live = false;
    };
  }, [file]);

  const fitted = image ? fitInside(image, box) : null;
  const ratio = image ? resolveRatio(preset, image) : null;
  imageRef.current = image;
  selRef.current = sel;
  scaleRef.current = fitted?.scale ?? 1;
  ratioRef.current = ratio;

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .runOnJS(true)
      .maxPointers(1)
      .onBegin((e) => {
        const currentImage = imageRef.current;
        const current = selRef.current;
        const scale = scaleRef.current;
        if (!currentImage || !current || scale <= 0) return;
        const display = scaleRect(current, scale);
        const local = { x: e.x, y: e.y };
        const hit = handleAt(display, local, 28);
        origin.current = current;
        if (hit) {
          mode.current = 'resize';
          handle.current = hit;
        } else if (contains(display, local)) {
          mode.current = 'move';
          anchor.current = { x: e.x / scale, y: e.y / scale };
        } else {
          mode.current = 'new';
          anchor.current = { x: e.x / scale, y: e.y / scale };
        }
      })
      .onUpdate((e) => {
        const currentImage = imageRef.current;
        const scale = scaleRef.current;
        if (!currentImage || !origin.current || scale <= 0) return;
        const pointer = { x: e.x / scale, y: e.y / scale };
        const aspect = ratioRef.current;
        if (mode.current === 'new' && anchor.current) setSel(selection(anchor.current, pointer, currentImage, aspect));
        else if (mode.current === 'move' && anchor.current) setSel(move(origin.current, anchor.current, pointer, currentImage));
        else if (mode.current === 'resize' && handle.current) setSel(resize(origin.current, handle.current, pointer, currentImage, aspect));
      })
      .onFinalize(() => {
        mode.current = null;
      });
    const pinch = Gesture.Pinch()
      .runOnJS(true)
      .onBegin(() => {
        origin.current = selRef.current;
      })
      .onUpdate((e) => {
        const currentImage = imageRef.current;
        if (!currentImage || !origin.current) return;
        setSel(scaleAroundCenter(origin.current, e.scale, currentImage, ratioRef.current));
      });
    return Gesture.Race(pinch, pan);
  }, []);

  async function save() {
    if (!file || !image || !sel) return;
    const pixel = toPixelCrop(sel, image);
    const out = await app.run('Kırpılıyor', async () => exportCrops(file, file.uri, pixel, format, quality));
    if (out) app.showResult([out]);
  }

  const displaySel = sel && fitted ? scaleRect(sel, fitted.scale) : null;

  return (
    <View style={{ flex: 1 }}>
      <Header title="Görseli kırp" onBack={app.back} />
      <View style={{ flex: 1, padding: 12, paddingBottom: insets.bottom + 12, gap: 10 }}>
        {files.length > 1 ? (
          <Row>
            {files.map((item, i) => (
              <Chip key={item.id} label={String(i + 1)} selected={i === index} onPress={() => setIndex(i)} />
            ))}
          </Row>
        ) : null}
        <View
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
          onLayout={(e) => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
        >
          {file && fitted ? (
            <GestureDetector gesture={gesture}>
              <View style={{ width: fitted.width, height: fitted.height }}>
                <Image source={{ uri: file.uri }} style={{ width: fitted.width, height: fitted.height }} contentFit="fill" />
                {displaySel ? (
                  <Svg style={{ position: 'absolute', left: 0, top: 0 }} width={fitted.width} height={fitted.height} pointerEvents="none">
                    <Rect x={0} y={0} width={fitted.width} height={Math.max(0, displaySel.y)} fill="rgba(0,0,0,0.45)" />
                    <Rect x={0} y={displaySel.y + displaySel.height} width={fitted.width} height={Math.max(0, fitted.height - displaySel.y - displaySel.height)} fill="rgba(0,0,0,0.45)" />
                    <Rect x={0} y={displaySel.y} width={Math.max(0, displaySel.x)} height={displaySel.height} fill="rgba(0,0,0,0.45)" />
                    <Rect x={displaySel.x + displaySel.width} y={displaySel.y} width={Math.max(0, fitted.width - displaySel.x - displaySel.width)} height={displaySel.height} fill="rgba(0,0,0,0.45)" />
                    <Rect x={displaySel.x} y={displaySel.y} width={displaySel.width} height={displaySel.height} fill="transparent" stroke={colors.gold} strokeWidth={2} />
                    {HANDLES.map((h) => {
                      const a = handleAnchor(h);
                      return <Rect key={h} x={displaySel.x + a.x * displaySel.width - 11} y={displaySel.y + a.y * displaySel.height - 11} width={22} height={22} rx={4} fill={colors.gold} />;
                    })}
                  </Svg>
                ) : null}
              </View>
            </GestureDetector>
          ) : (
            <Text style={{ color: colors.muted }}>{file ? 'Ölçülüyor…' : 'Kırpılacak görsel yok.'}</Text>
          )}
        </View>
        <Row>
          {ASPECT_PRESETS.map((item) => (
            <Chip
              key={item.id}
              label={item.label}
              selected={preset.id === item.id}
              onPress={() => {
                setPreset(item);
                if (image) setSel(centeredRect(image, resolveRatio(item, image), item.ratio == null ? 0.86 : 0.92));
              }}
            />
          ))}
        </Row>
        <Row>
          {(['jpg', 'png', 'webp'] as const).map((f) => (
            <Chip key={f} label={f.toUpperCase()} selected={format === f} onPress={() => setFormat(f)} />
          ))}
        </Row>
        {format !== 'png' ? <Slider min={0.4} max={1} step={0.05} value={quality} onChange={setQuality} accessibilityLabel="Kalite" /> : null}
        <View style={{ minHeight: MIN_TAP }}>
          <Btn label="Kırpmayı kaydet" onPress={() => void save()} disabled={!sel} />
        </View>
      </View>
    </View>
  );
}
