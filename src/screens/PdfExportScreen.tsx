import { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../appContext';
import { mediaAvailable } from '../../modules/mandalin-media';
import type { PdfExportFormat } from '../core/openTool';
import { rangeGroups } from '../core/pdfPlan';
import { exportPdfOffice, exportPdfPages, pdfMeta, type PdfMeta } from '../services/pdf';
import { colors } from '../theme';
import { Btn, Chip, Field, Header, Row, Stepper } from '../ui';
import type { PickedFile } from '../model';

const TITLES: Record<PdfExportFormat, string> = {
  png: 'PDF → PNG',
  jpg: 'PDF → JPG',
  pptx: 'PDF → PPTX',
  docx: 'PDF → DOCX',
};

const DPI_CHOICES: { dpi: number; label: string }[] = [
  { dpi: 150, label: '150 · Dengeli' },
  { dpi: 200, label: '200 · Keskin' },
  { dpi: 300, label: '300 · Çok keskin' },
];

/**
 * PDF to image formats, all rendered on the device by PDFKit. PNG and JPG
 * give one file per page; PPTX and DOCX give one image per slide or page.
 */
export function PdfExportScreen({ format }: { format: PdfExportFormat }) {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const pdf: PickedFile | undefined = useMemo(() => app.files.find((f) => f.format === 'pdf'), [app.files]);
  const [meta, setMeta] = useState<PdfMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dpi, setDpi] = useState(150);
  const [quality, setQuality] = useState(0.9);
  const [allPages, setAllPages] = useState(true);
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(1);

  useEffect(() => {
    if (!pdf || !mediaAvailable) return;
    let live = true;
    setError(null);
    pdfMeta(pdf)
      .then((m) => {
        if (!live) return;
        setMeta(m);
        setFrom(1);
        setTo(m.pageCount);
      })
      .catch((e: Error) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [pdf]);

  if (!mediaAvailable) {
    return (
      <View style={{ flex: 1 }}>
        <Header title={TITLES[format]} onBack={app.back} />
        <Text style={{ color: colors.muted, padding: 16 }}>PDF dönüşümü yalnızca iPhone ve iPad uygulamasında çalışır.</Text>
      </View>
    );
  }
  if (!pdf) {
    return (
      <View style={{ flex: 1 }}>
        <Header title={TITLES[format]} onBack={app.back} />
        <Text style={{ color: colors.muted, padding: 16 }}>Önce bir PDF seç.</Text>
      </View>
    );
  }

  const count = meta?.pageCount ?? 0;
  const isImageSet = format === 'png' || format === 'jpg';
  const pages = isImageSet && !allPages && count > 0 ? rangeIndices(from, to, count) : null;
  const rangeValid = !allPages ? (() => {
    try {
      rangeGroups([{ start: from, end: to }], count);
      return true;
    } catch {
      return false;
    }
  })() : true;

  async function run() {
    if (!pdf) return;
    const label = TITLES[format];
    if (format === 'pptx' || format === 'docx') {
      const out = await app.run(label, (report, token) => exportPdfOffice(pdf, format, dpi, report, token));
      if (out) app.showResult([out]);
      return;
    }
    const outputs = await app.run(label, (report, token) =>
      exportPdfPages(pdf, { format, dpi, quality, pages }, report, token),
    );
    if (outputs && outputs.length) app.showResult(outputs);
  }

  return (
    <View style={{ flex: 1 }}>
      <Header title={TITLES[format]} onBack={app.back} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 16 }}>
        <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{pdf.name}</Text>
        <Text style={{ color: colors.muted }}>{count ? `${count} sayfa` : 'Sayfalar sayılıyor…'}</Text>
        {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}

        <Field label="Çözünürlük (DPI)">
          <Row>
            {DPI_CHOICES.map((choice) => (
              <Chip key={choice.dpi} label={choice.label} selected={dpi === choice.dpi} onPress={() => setDpi(choice.dpi)} />
            ))}
          </Row>
          {dpi === 300 ? <Text style={{ color: colors.faint }}>300 DPI dosyaları büyütür ve yavaş üretilir.</Text> : null}
        </Field>

        {isImageSet ? (
          <>
            <Field label="Sayfalar">
              <Row>
                <Chip label="Tüm sayfalar" selected={allPages} onPress={() => setAllPages(true)} />
                <Chip label="Aralık" selected={!allPages} onPress={() => setAllPages(false)} />
              </Row>
            </Field>
            {!allPages && count > 0 ? (
              <>
                <Field label={`Başlangıç sayfası ${from}`}>
                  <Stepper value={from} min={1} max={Math.max(1, to)} step={1} onChange={setFrom} text={`${from}. sayfa`} />
                </Field>
                <Field label={`Bitiş sayfası ${to}`}>
                  <Stepper value={to} min={Math.min(from, count)} max={count} step={1} onChange={setTo} text={`${to}. sayfa`} />
                </Field>
                {!rangeValid ? <Text style={{ color: colors.danger }}>Aralık geçersiz.</Text> : null}
              </>
            ) : null}
            {format === 'jpg' ? (
              <Field label={`JPG kalitesi ${Math.round(quality * 100)}`}>
                <Row>
                  {[0.7, 0.85, 0.95].map((q) => (
                    <Chip key={q} label={q === 0.7 ? 'Küçük' : q === 0.85 ? 'Dengeli' : 'En iyi'} selected={quality === q} onPress={() => setQuality(q)} />
                  ))}
                </Row>
              </Field>
            ) : null}
          </>
        ) : (
          <Text style={{ color: colors.muted, lineHeight: 20 }}>
            {format === 'pptx'
              ? 'Her sayfa bir slayt olur. Slayt boyutu ilk sayfanın oranını alır; diğer sayfalar ortalanır.'
              : 'Her sayfa bir bölüm olur ve kendi sayfa boyutunu korur. Sayfa metni düzenlenemez; görsel olarak aynı kalır.'}
          </Text>
        )}

        <Btn
          label={`${format.toUpperCase()} olarak kaydet`}
          onPress={() => void run()}
          disabled={!meta || count === 0 || (isImageSet && !allPages && !rangeValid)}
        />
      </ScrollView>
    </View>
  );
}

function rangeIndices(from: number, to: number, count: number): number[] {
  const start = Math.max(1, Math.min(from, count));
  const end = Math.max(start, Math.min(to, count));
  return Array.from({ length: end - start + 1 }, (_, k) => start - 1 + k);
}
