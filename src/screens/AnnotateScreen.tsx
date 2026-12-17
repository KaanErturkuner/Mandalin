import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Circle, Ellipse, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../appContext';
import {
  addPoint,
  isMeaningful,
  nextNumber,
  PALETTE,
  scaleShape,
  shapeToDrawOps,
  type AnnotationTool,
  type Shape,
} from '../core/annotation';
import { fitInside, type Size } from '../core/crop';
import { flattenDrawing, imageFiles, measureImage } from '../services/engine';
import { makeId } from '../services/files';
import { colors, MIN_TAP } from '../theme';
import { Btn, Chip, Header, Row } from '../ui';

const TOOLS: { id: AnnotationTool; label: string }[] = [
  { id: 'pen', label: 'Kalem' },
  { id: 'highlight', label: 'Fosfor' },
  { id: 'arrow', label: 'Ok' },
  { id: 'line', label: 'Çizgi' },
  { id: 'rect', label: 'Dikdörtgen' },
  { id: 'ellipse', label: 'Elips' },
  { id: 'text', label: 'Yazı' },
  { id: 'number', label: 'Numara' },
  { id: 'redact', label: 'Sansür' },
];

export function AnnotateScreen({ redact }: { redact: boolean }) {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const files = useMemo(() => imageFiles(app.files).filter((f) => f.format !== 'svg'), [app.files]);
  const file = files[0];
  const [image, setImage] = useState<Size | null>(null);
  const [box, setBox] = useState<Size>({ width: 1, height: 1 });
  const [tool, setTool] = useState<AnnotationTool>(redact ? 'redact' : 'pen');
  const [color, setColor] = useState(redact ? '#111111' : PALETTE[0]);
  const [width, setWidth] = useState(redact ? 8 : 4);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [draft, setDraft] = useState<Shape | null>(null);
  const [textAt, setTextAt] = useState<{ x: number; y: number } | null>(null);
  const [textValue, setTextValue] = useState('');
  const [format, setFormat] = useState<'jpg' | 'png'>(file?.format === 'png' ? 'png' : 'jpg');
  const draftRef = useRef<Shape | null>(null);
  const toolRef = useRef(tool);
  const colorRef = useRef(color);
  const widthRef = useRef(width);
  const shapesRef = useRef(shapes);
  const scaleRef = useRef(1);
  toolRef.current = tool;
  colorRef.current = color;
  widthRef.current = width;
  shapesRef.current = shapes;

  useEffect(() => {
    if (!file) return;
    let live = true;
    void measureImage(file.uri).then((size) => {
      if (live) setImage(size);
    }).catch(() => {
      if (live) setImage(null);
    });
    return () => {
      live = false;
    };
  }, [file]);

  const fitted = image ? fitInside(image, box) : null;
  scaleRef.current = fitted?.scale ?? 1;

  const gesture = useMemo(() => {
    return Gesture.Pan()
      .runOnJS(true)
      .maxPointers(1)
      .minDistance(0)
      .onBegin((e) => {
        const scale = scaleRef.current;
        if (scale <= 0) return;
        const p = { x: e.x / scale, y: e.y / scale };
        const current = toolRef.current;
        if (current === 'text') {
          setTextAt(p);
          return;
        }
        if (current === 'number') {
          const shape: Shape = {
            id: makeId(),
            tool: 'number',
            color: colorRef.current,
            width: widthRef.current,
            points: [p],
            number: nextNumber(shapesRef.current),
          };
          setShapes((list) => [...list, shape]);
          return;
        }
        const next: Shape = { id: 'draft', tool: current, color: colorRef.current, width: widthRef.current, points: [p] };
        draftRef.current = next;
        setDraft(next);
      })
      .onUpdate((e) => {
        const scale = scaleRef.current;
        const current = draftRef.current;
        if (!current || scale <= 0) return;
        const p = { x: e.x / scale, y: e.y / scale };
        const next: Shape =
          current.tool === 'pen' || current.tool === 'highlight'
            ? { ...current, points: addPoint(current.points, p) }
            : { ...current, points: [current.points[0], p] };
        draftRef.current = next;
        setDraft(next);
      })
      .onFinalize(() => {
        const current = draftRef.current;
        draftRef.current = null;
        setDraft(null);
        if (current && isMeaningful(current)) setShapes((list) => [...list, { ...current, id: makeId() }]);
      });
  }, []);

  function commitText() {
    if (!textAt) return;
    const shape: Shape = { id: makeId(), tool: 'text', color, width, points: [textAt], text: textValue };
    if (isMeaningful(shape)) setShapes((list) => [...list, shape]);
    setTextAt(null);
    setTextValue('');
    Keyboard.dismiss();
  }

  async function save() {
    if (!file || !image) return;
    const out = await app.run(redact ? 'Sansürleniyor' : 'Kaydediliyor', () =>
      flattenDrawing(file, file.uri, image, shapes, format, 0.92, app.composite, redact),
    );
    if (out) app.showResult([out]);
  }

  const shown = draft ? [...shapes, draft] : shapes;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Header title={redact ? 'Fotoğrafı sansürle' : 'Fotoğrafı işaretle'} onBack={app.back} right={<Btn label="Geri al" tone="ghost" onPress={() => setShapes((list) => list.slice(0, -1))} disabled={shapes.length === 0} />} />
      <View style={{ flex: 1, paddingHorizontal: 12, gap: 8 }}>
        <Text style={{ color: colors.muted }}>Parmakla çiz. Çıktının uzun kenarı en fazla 2048 piksel.</Text>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={(e) => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
          {file && fitted ? (
            <GestureDetector gesture={gesture}>
              <View style={{ width: fitted.width, height: fitted.height }}>
                <Image source={{ uri: file.uri }} style={{ width: fitted.width, height: fitted.height }} contentFit="fill" />
                <Svg style={{ position: 'absolute', left: 0, top: 0 }} width={fitted.width} height={fitted.height} pointerEvents="none">
                  {shown.map((shape) => (
                    <Draw key={shape.id} shape={scaleShape(shape, fitted.scale)} />
                  ))}
                </Svg>
              </View>
            </GestureDetector>
          ) : (
            <Text style={{ color: colors.muted }}>{file ? 'Ölçülüyor…' : 'Görsel yok.'}</Text>
          )}
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingVertical: 8 }} style={{ flexGrow: 0 }}>
        {(redact ? TOOLS : TOOLS.filter((item) => item.id !== 'redact')).map((item) => (
          <Chip key={item.id} label={item.label} selected={tool === item.id} onPress={() => setTool(item.id)} />
        ))}
      </ScrollView>
      <View style={{ paddingHorizontal: 12, paddingBottom: insets.bottom + 8, gap: 8 }}>
        <Row>
          {PALETTE.map((swatch) => (
            <View key={swatch} style={{ minWidth: MIN_TAP, minHeight: MIN_TAP }}>
              <Btn label=" " tone="ghost" onPress={() => setColor(swatch)} style={{ backgroundColor: swatch, borderWidth: color === swatch ? 3 : 0, borderColor: colors.text }} />
            </View>
          ))}
          {[3, 6, 12, 20].map((n) => (
            <Chip key={n} label={String(n)} selected={width === n} onPress={() => setWidth(n)} />
          ))}
        </Row>
        <Row>
          <Chip label="JPG" selected={format === 'jpg'} onPress={() => setFormat('jpg')} />
          <Chip label="PNG" selected={format === 'png'} onPress={() => setFormat('png')} />
          <Btn label="Temizle" tone="danger" onPress={() => setShapes([])} />
          <Btn label="Kaydet" onPress={() => void save()} disabled={!file || shapes.length === 0} />
        </Row>
        {textAt ? (
          <View style={{ gap: 8, backgroundColor: colors.card, borderRadius: 16, padding: 12 }}>
            <TextInput
              value={textValue}
              onChangeText={setTextValue}
              placeholder="Yazı"
              placeholderTextColor={colors.faint}
              autoFocus
              style={{ minHeight: MIN_TAP, color: colors.text, fontSize: 18, borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 12 }}
            />
            <Row>
              <Btn label="Bitti" onPress={commitText} />
              <Btn label="Kapat" tone="ghost" onPress={() => { setTextAt(null); setTextValue(''); Keyboard.dismiss(); }} />
            </Row>
          </View>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

function Draw({ shape }: { shape: Shape }) {
  return (
    <G>
      {shapeToDrawOps(shape).map((op, index) => {
        if (op.op === 'path') {
          return <Path key={index} d={op.d} stroke={op.fill ? 'none' : op.color} fill={op.fill ? op.color : 'none'} strokeWidth={op.width} strokeLinecap="round" strokeLinejoin="round" opacity={op.alpha} />;
        }
        if (op.op === 'rect') {
          return <Rect key={index} x={op.x} y={op.y} width={Math.max(1, op.w)} height={Math.max(1, op.h)} stroke={op.fill ? 'none' : op.color} fill={op.fill ? op.color : 'none'} strokeWidth={op.width} />;
        }
        if (op.op === 'ellipse') {
          return <Ellipse key={index} cx={op.x + op.w / 2} cy={op.y + op.h / 2} rx={Math.max(1, Math.abs(op.w) / 2)} ry={Math.max(1, Math.abs(op.h) / 2)} stroke={op.color} fill="none" strokeWidth={op.width} />;
        }
        if (op.badge) {
          return (
            <G key={index}>
              <Circle cx={op.x} cy={op.y} r={op.size * 0.9} fill={op.color} />
              <SvgText x={op.x} y={op.y + op.size * 0.35} fill="#111" fontSize={op.size} fontWeight="700" textAnchor="middle">{op.text}</SvgText>
            </G>
          );
        }
        return <SvgText key={index} x={op.x} y={op.y} fill={op.color} fontSize={op.size} fontWeight="700">{op.text}</SvgText>;
      })}
    </G>
  );
}
