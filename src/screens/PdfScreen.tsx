import { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../appContext';
import { mediaAvailable } from '../../modules/mandalin-media';
import { ReorderList } from '../components/ReorderList';
import type { PageEdit } from '../core/pdfOps';
import { imageBoxOnPage, pageBoxFor, PAGE_MARGIN_PT, rangeGroups, rangeLabel, type Orientation, type PageRange, type PageSize } from '../core/pdfPlan';
import { turnedRight } from '../core/reorder';
import type { PickedFile } from '../model';
import { imageFiles, imagesToPdf, mergePdfFiles, organizePdfFile, pdfPageCount, splitPdfFile } from '../services/engine';
import { pageThumbnails, splitPdfByRanges, splitPdfBySizeFile } from '../services/pdf';
import { makeId } from '../services/files';
import { colors } from '../theme';
import { Btn, Chip, Field, Header, Row, Stepper } from '../ui';

type Mode = 'create' | 'merge' | 'split' | 'organize';

interface PageRowItem {
  key: string;
  source: number;
  rotate: number;
}

interface RangeRow {
  key: string;
  start: number;
  end: number;
}

const PREVIEW_WIDTH = 240;

export function PdfScreen({ mode }: { mode: Mode }) {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const images = useMemo(() => imageFiles(app.files), [app.files]);
  const pdfs = useMemo(() => app.files.filter((f) => f.format === 'pdf'), [app.files]);
  const file = pdfs[0];

  return (
    <View style={{ flex: 1 }}>
      <Header title={TITLES[mode]} onBack={app.back} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 16 }}>
        {mode === 'create' ? <CreatePdf images={images} /> : null}
        {mode === 'merge' ? <MergePdf pdfs={pdfs} /> : null}
        {mode === 'split' && file ? <SplitPdf file={file} /> : null}
        {mode === 'organize' && file ? <OrganizePdf file={file} /> : null}
        {(mode === 'split' || mode === 'organize') && !file ? <Text style={{ color: colors.muted }}>Önce bir PDF seç.</Text> : null}
      </ScrollView>
    </View>
  );
}

const TITLES: Record<Mode, string> = {
  create: 'PDF oluştur',
  merge: "PDF'leri birleştir",
  split: "PDF'yi böl",
  organize: "PDF'yi düzenle",
};

// MARK: - Images to PDF

function CreatePdf({ images }: { images: PickedFile[] }) {
  const app = useApp();
  const [list, setList] = useState<PickedFile[]>(images);
  const [size, setSize] = useState<PageSize>('a4');
  const [orientation, setOrientation] = useState<Orientation>('portrait');

  // Keep the list in step with the selection: new images append, removed ones drop out.
  useEffect(() => {
    setList((current) => [
      ...current.filter((item) => images.some((image) => image.id === item.id)),
      ...images.filter((image) => !current.some((item) => item.id === image.id)),
    ]);
  }, [images]);

  const first = list[0];
  const imageSize = first?.width && first?.height ? { width: first.width, height: first.height } : { width: 3, height: 4 };
  const page = pageBoxFor(size, orientation, imageSize);
  const scale = PREVIEW_WIDTH / page.width;
  const box = imageBoxOnPage(page, imageSize, size === 'fit' ? 0 : PAGE_MARGIN_PT);

  async function save() {
    const out = await app.run('PDF oluşturuluyor', (report, token) => imagesToPdf(list, { size, orientation }, app.composite, report, token));
    if (out) app.showResult([out]);
  }

  if (images.length === 0) return <Text style={{ color: colors.muted }}>PDF için önce bir görsel seç.</Text>;

  return (
    <>
      <Field label="Sayfa boyutu">
        <Row>
          <Chip label="A4" selected={size === 'a4'} onPress={() => setSize('a4')} />
          <Chip label="Letter" selected={size === 'letter'} onPress={() => setSize('letter')} />
          <Chip label="Görsel boyutu" selected={size === 'fit'} onPress={() => setSize('fit')} />
        </Row>
      </Field>
      {size !== 'fit' ? (
        <Field label="Yön">
          <Row>
            <Chip label="Dikey" selected={orientation === 'portrait'} onPress={() => setOrientation('portrait')} />
            <Chip label="Yatay" selected={orientation === 'landscape'} onPress={() => setOrientation('landscape')} />
          </Row>
        </Field>
      ) : null}

      <Field label="Canlı önizleme (ilk sayfa)">
        <View style={{ alignSelf: 'center', width: PREVIEW_WIDTH, height: page.height * scale, backgroundColor: '#FFFFFF', borderRadius: 6, overflow: 'hidden' }}>
          {first ? (
            <Image
              source={{ uri: first.uri }}
              contentFit="fill"
              style={{ position: 'absolute', left: box.x * scale, top: box.y * scale, width: box.width * scale, height: box.height * scale }}
            />
          ) : null}
        </View>
        <Text style={{ color: colors.faint, textAlign: 'center' }}>{list.length} sayfa · sürükleyerek sırala, × ile çıkar</Text>
      </Field>

      <ReorderList
        items={list}
        keyOf={(item) => item.id}
        onChange={setList}
        onRemove={(item) => setList((current) => current.filter((x) => x.id !== item.id))}
        renderContent={(item, index) => (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Image source={{ uri: item.uri }} contentFit="cover" style={{ width: 56, height: 56, borderRadius: 8, backgroundColor: colors.line }} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{index + 1}. {item.name}</Text>
            </View>
          </View>
        )}
      />
      <Btn label="PDF oluştur" onPress={() => void save()} disabled={list.length === 0} />
    </>
  );
}

// MARK: - Merge

function MergePdf({ pdfs }: { pdfs: PickedFile[] }) {
  const app = useApp();
  const [list, setList] = useState<PickedFile[]>(pdfs);
  useEffect(() => {
    setList((current) => [
      ...current.filter((item) => pdfs.some((p) => p.id === item.id)),
      ...pdfs.filter((p) => !current.some((item) => item.id === p.id)),
    ]);
  }, [pdfs]);

  async function save() {
    const out = await app.run("PDF'ler birleştiriliyor", (report) => mergePdfFiles(list, report));
    if (out) app.showResult([out]);
  }

  if (pdfs.length < 2) return <Text style={{ color: colors.muted }}>Birleştirmek için en az iki PDF seç.</Text>;
  return (
    <>
      <Text style={{ color: colors.muted }}>Sırayla birleşir. Tutamaçtan sürükle veya ▲ ▼ kullan.</Text>
      <ReorderList
        items={list}
        keyOf={(item) => item.id}
        onChange={setList}
        renderContent={(item, index) => (
          <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{index + 1}. {item.name}</Text>
        )}
      />
      <Btn label="Birleştir" onPress={() => void save()} disabled={list.length < 2} />
    </>
  );
}

// MARK: - Split

function SplitPdf({ file }: { file: PickedFile }) {
  const app = useApp();
  const [count, setCount] = useState(0);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [splitMode, setSplitMode] = useState<'every' | 'ranges' | 'size'>('every');
  const [per, setPer] = useState(1);
  const [maxMb, setMaxMb] = useState(10);
  const [ranges, setRanges] = useState<RangeRow[]>([]);

  useEffect(() => {
    let live = true;
    void pdfPageCount(file)
      .then(async (n) => {
        if (!live) return;
        setCount(n);
        setRanges([{ key: makeId(), start: 1, end: Math.min(n, 3) }]);
        if (mediaAvailable) {
          const uris = await pageThumbnails(file, n).catch(() => [] as string[]);
          if (live) setThumbs(uris);
        }
      })
      .catch((error: Error) => Alert.alert('PDF okunamadı', error.message));
    return () => {
      live = false;
    };
  }, [file]);

  function updateRange(key: string, patch: Partial<RangeRow>) {
    setRanges((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function addRange() {
    const last = ranges[ranges.length - 1];
    const start = Math.min(count, (last?.end ?? 0) + 1);
    setRanges((list) => [...list, { key: makeId(), start, end: Math.min(count, start + 2) }]);
  }

  let rangeError: string | null = null;
  try {
    if (splitMode === 'ranges' && count > 0) rangeGroups(ranges.map((r) => ({ start: r.start, end: r.end })), count);
  } catch (error) {
    rangeError = error instanceof Error ? error.message : 'Aralık geçersiz.';
  }

  async function save() {
    if (splitMode === 'size') {
      const batch = await app.run("PDF bölünüyor", (report) => splitPdfBySizeFile(file, maxMb, report));
      if (batch) {
        if (batch.errors.length) Alert.alert('Bazı parçalar', batch.errors.join('\n'));
        if (batch.outputs.length) app.showResult(batch.outputs);
      }
      return;
    }
    if (splitMode === 'every') {
      const batch = await app.run("PDF bölünüyor", (report) => splitPdfFile(file, per, report));
      if (batch) {
        if (batch.errors.length) Alert.alert('Bazı dosyalar atlandı', batch.errors.join('\n'));
        if (batch.outputs.length) app.showResult(batch.outputs);
      }
      return;
    }
    const plain: PageRange[] = ranges.map((r) => ({ start: r.start, end: r.end }));
    const batch = await app.run("PDF bölünüyor", (report) => splitPdfByRanges(file, plain, report));
    if (batch && batch.outputs.length) app.showResult(batch.outputs);
  }

  return (
    <>
      <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{file.name}</Text>
      <Text style={{ color: colors.muted }}>{count ? `${count} sayfa` : 'Sayfalar sayılıyor…'}</Text>
      <Row>
        <Chip label="Her N sayfa" selected={splitMode === 'every'} onPress={() => setSplitMode('every')} />
        <Chip label="Sayfa aralıkları" selected={splitMode === 'ranges'} onPress={() => setSplitMode('ranges')} />
        <Chip label="MB’a göre" selected={splitMode === 'size'} onPress={() => setSplitMode('size')} />
      </Row>

      {splitMode === 'size' ? (
        <>
          <Stepper value={maxMb} min={1} max={500} step={1} onChange={setMaxMb} text={`En fazla ${maxMb} MB`} />
          <Row>
            {[5, 10, 20, 50].map((n) => (
              <Chip key={n} label={`${n} MB`} selected={maxMb === n} onPress={() => setMaxMb(n)} />
            ))}
          </Row>
        </>
      ) : splitMode === 'every' ? (
        <>
          <Stepper value={per} min={1} max={Math.max(1, count)} step={1} onChange={setPer} text={`${per} sayfa`} />
          <Row>
            {[1, 2, 5, 10].filter((n) => !count || n <= count).map((n) => (
              <Chip key={n} label={n === 1 ? 'Her sayfa' : `${n} sayfa`} selected={per === n} onPress={() => setPer(n)} />
            ))}
          </Row>
        </>
      ) : (
        <View style={{ gap: 12 }}>
          {ranges.map((range, index) => (
            <View key={range.key} style={{ backgroundColor: colors.card, borderRadius: 14, padding: 12, gap: 10 }}>
              <Text style={{ color: colors.text, fontWeight: '800' }}>Dosya {index + 1}: sayfa {rangeLabel(range)}</Text>
              <Stepper
                value={range.start}
                min={1}
                max={Math.max(1, range.end)}
                step={1}
                onChange={(v) => updateRange(range.key, { start: v })}
                text={`Başlangıç ${range.start}`}
              />
              <Stepper
                value={range.end}
                min={Math.max(1, range.start)}
                max={Math.max(1, count)}
                step={1}
                onChange={(v) => updateRange(range.key, { end: v })}
                text={`Bitiş ${range.end}`}
              />
              <ThumbStrip thumbs={thumbs} start={range.start} end={range.end} />
              <Btn label="Bu aralığı sil" tone="danger" onPress={() => setRanges((list) => list.filter((r) => r.key !== range.key))} disabled={ranges.length === 1} />
            </View>
          ))}
          <Btn label="Aralık ekle" tone="ghost" onPress={addRange} disabled={count === 0} />
          {rangeError ? <Text style={{ color: colors.danger }}>{rangeError}</Text> : null}
        </View>
      )}

      <Btn
        label="Böl ve kaydet"
        onPress={() => void save()}
        disabled={count === 0 || (splitMode === 'ranges' && rangeError !== null)}
      />
    </>
  );
}

/** Thumbnails of the pages in a range, in order. */
function ThumbStrip({ thumbs, start, end }: { thumbs: string[]; start: number; end: number }) {
  if (thumbs.length === 0) return null;
  const pages = Array.from({ length: Math.max(0, end - start + 1) }, (_, k) => start - 1 + k).slice(0, 40);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {pages.map((index) =>
        thumbs[index] ? (
          <Image key={index} source={{ uri: thumbs[index] }} contentFit="contain" style={{ width: 72, height: 96, borderRadius: 8, backgroundColor: '#FFFFFF' }} accessibilityLabel={`Sayfa ${index + 1}`} />
        ) : (
          <View key={index} style={{ width: 72, height: 96, borderRadius: 8, backgroundColor: colors.line, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: colors.muted }}>{index + 1}</Text>
          </View>
        ),
      )}
    </ScrollView>
  );
}

// MARK: - Organize

function OrganizePdf({ file }: { file: PickedFile }) {
  const app = useApp();
  const [count, setCount] = useState(0);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [pages, setPages] = useState<PageRowItem[]>([]);

  useEffect(() => {
    let live = true;
    void pdfPageCount(file)
      .then(async (n) => {
        if (!live) return;
        setCount(n);
        setPages(Array.from({ length: n }, (_, source) => ({ key: `${source}-${makeId()}`, source, rotate: 0 })));
        if (mediaAvailable) {
          const uris = await pageThumbnails(file, n).catch(() => [] as string[]);
          if (live) setThumbs(uris);
        }
      })
      .catch((error: Error) => Alert.alert('PDF okunamadı', error.message));
    return () => {
      live = false;
    };
  }, [file]);

  function rotateAt(key: string) {
    setPages((list) => list.map((p) => (p.key === key ? { ...p, rotate: turnedRight(p.rotate) } : p)));
  }

  function duplicateAt(index: number) {
    setPages((list) => {
      const source = list[index];
      const copy: PageRowItem = { key: `${source.source}-${makeId()}`, source: source.source, rotate: source.rotate };
      return [...list.slice(0, index + 1), copy, ...list.slice(index + 1)];
    });
  }

  async function save() {
    const edits: PageEdit[] = pages.map((p) => ({ source: p.source, rotate: p.rotate }));
    const out = await app.run("PDF düzenleniyor", () => organizePdfFile(file, edits));
    if (out) app.showResult([out]);
  }

  return (
    <>
      <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{file.name}</Text>
      <Text style={{ color: colors.muted }}>
        {count ? `${pages.length} sayfa (özgün ${count})` : 'Sayfalar yükleniyor…'} · sürükle, döndür, çoğalt, sil
      </Text>
      <ReorderList
        items={pages}
        keyOf={(item) => item.key}
        onChange={setPages}
        onRemove={(item) => setPages((list) => list.filter((p) => p.key !== item.key))}
        renderContent={(item) => (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {thumbs[item.source] ? (
              <Image
                source={{ uri: thumbs[item.source] }}
                contentFit="contain"
                style={{ width: 52, height: 64, borderRadius: 6, backgroundColor: '#FFFFFF', transform: [{ rotate: `${item.rotate}deg` }] }}
              />
            ) : (
              <View style={{ width: 52, height: 64, borderRadius: 6, backgroundColor: colors.line }} />
            )}
            <Text style={{ color: colors.text, fontWeight: '700' }}>Sayfa {item.source + 1} · {item.rotate}°</Text>
          </View>
        )}
        renderExtra={(item) => (
          <View style={{ flexDirection: 'row', gap: 4 }}>
            <Btn label="⟳" tone="ghost" onPress={() => rotateAt(item.key)} style={{ minWidth: 44 }} />
            <Btn label="+" tone="ghost" onPress={() => duplicateAt(pages.findIndex((p) => p.key === item.key))} style={{ minWidth: 44 }} />
          </View>
        )}
      />
      <Btn label="Kaydet" onPress={() => void save()} disabled={pages.length === 0} />
    </>
  );
}
