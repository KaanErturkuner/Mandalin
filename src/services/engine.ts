import { Image as RNImage } from 'react-native';
import { FlipType, manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as Print from 'expo-print';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { PDFDocument } from 'pdf-lib';
import { MandalinMedia } from '../../modules/mandalin-media';
import { shapeToDrawOps, scaleShape, type Shape } from '../core/annotation';
import { archiveOutputExtension, convertArchive, createZip, gzInnerName, readArchive, type ArchiveEntry } from '../core/archive';
import { bookletPdf } from '../core/booklet';
import { CancelledError, runBatch, type CancelToken, type Progress } from '../core/batch';
import { utf8Encode } from '../core/bytes';
import { routeStatus } from '../core/catalog';
import { fitWithin, rotatedSize, targetSize, type Size } from '../core/crop';
import { kindOf, stemOf } from '../core/formats';
import { entriesFromPickerExif, parseImageMetadata, type MetadataEntry } from '../core/metadata';
import { outputStem, timestampStem, uniqueName } from '../core/naming';
import { chunkPages, mergePdfs, organizePdf, pageCountOf, readPdfInfo, splitPdf, stripPdfMetadata, type PageEdit } from '../core/pdfOps';
import { imageBoxOnPage, pageBoxFor, PAGE_MARGIN_PT, type Orientation, type PageSize } from '../core/pdfPlan';
import { svgPixelSize } from '../core/svg';
import { convertTextFormat } from '../core/textConvert';
import type { BatchOutputs, OutputFile, PickedFile } from '../model';
import type { CompositeFn } from './composite';
import { copyToOut, dataUrlFor, failText, nativeOutputFile, readBytes, readTextFile, writeBytes, writeDataUrl, writeText } from './files';

type ManipAction = NonNullable<Parameters<typeof manipulateAsync>[1]>[number];

/** Formats written by the native ImageIO encoder (BMP is written by hand). */
export type NativeImageFormat = 'heic' | 'tiff' | 'bmp';
export type ManipulatedFormat = 'jpg' | 'png' | 'webp';

export interface ImageAdjust {
  rotate: number;
  flipH: boolean;
  flipV: boolean;
  percent: number;
  maxSide: number | null;
  format: ManipulatedFormat | NativeImageFormat;
  quality: number;
}

export function isNativeImageFormat(format: ImageAdjust['format']): format is NativeImageFormat {
  return format === 'heic' || format === 'tiff' || format === 'bmp';
}

export function measureImage(uri: string): Promise<Size> {
  return new Promise((resolve, reject) => {
    RNImage.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      () => reject(new Error('Görsel boyutu okunamadı')),
    );
  });
}

function saveFormat(format: ManipulatedFormat): SaveFormat {
  if (format === 'png') return SaveFormat.PNG;
  if (format === 'webp') return SaveFormat.WEBP;
  return SaveFormat.JPEG;
}

/**
 * Rotates, flips and resizes. For native formats the result is a PNG
 * intermediate; callers then encode it with {@link encodeNativeImage}.
 */
export async function renderImage(uri: string, adjust: ImageAdjust, known?: Size): Promise<{ uri: string; width: number; height: number }> {
  const actions: ManipAction[] = [];
  const turns = ((adjust.rotate % 360) + 360) % 360;
  if (turns) actions.push({ rotate: turns });
  if (adjust.flipH) actions.push({ flip: FlipType.Horizontal });
  if (adjust.flipV) actions.push({ flip: FlipType.Vertical });
  if (adjust.percent !== 100 || adjust.maxSide) {
    const size = known ?? (await measureImage(uri));
    const oriented = turns ? rotatedSize(size, turns) : size;
    const target = targetSize(oriented, adjust.percent, adjust.maxSide);
    if (target.width !== oriented.width || target.height !== oriented.height) {
      actions.push({ resize: { width: target.width, height: target.height } });
    }
  }
  const intermediate: ManipulatedFormat = isNativeImageFormat(adjust.format) ? 'png' : adjust.format;
  const result = await manipulateAsync(uri, actions, {
    compress: intermediate === 'png' ? 1 : adjust.quality,
    format: saveFormat(intermediate),
  });
  return { uri: result.uri, width: result.width, height: result.height };
}

/** Encodes a PNG with ImageIO (HEIC, TIFF) or the hand-written BMP writer. */
export async function encodeNativeImage(pngUri: string, filename: string, format: NativeImageFormat, quality: number): Promise<OutputFile> {
  return nativeOutputFile(filename, (dest) => MandalinMedia.convertImage(pngUri, dest, { format, quality, maxSide: 0 }));
}

export async function cropToFile(
  uri: string,
  crop: { originX: number; originY: number; width: number; height: number },
  format: ImageAdjust['format'],
  quality: number,
): Promise<{ uri: string; width: number; height: number }> {
  const result = await manipulateAsync(uri, [{ crop }], {
    compress: format === 'png' ? 1 : quality,
    format: saveFormat(format === 'webp' ? 'webp' : format === 'png' ? 'png' : 'jpg'),
  });
  return { uri: result.uri, width: result.width, height: result.height };
}

const taken = () => false;

function named(stem: string, tag: string | undefined, ext: string): string {
  return uniqueName(outputStem(stem, tag), ext, taken);
}

export async function rasterizeSvg(text: string, composite: CompositeFn, maxSide: number | null): Promise<{ uri: string; width: number; height: number }> {
  const raw = svgPixelSize(text);
  const size = maxSide ? fitWithin(raw, maxSide) : raw;
  const dataUrl = await composite({
    width: Math.max(1, size.width),
    height: Math.max(1, size.height),
    background: '#ffffff',
    images: [
      {
        src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`,
        x: 0,
        y: 0,
        w: Math.max(1, size.width),
        h: Math.max(1, size.height),
        cover: false,
      },
    ],
    ops: [],
    mime: 'image/png',
    quality: 1,
  });
  const file = await writeDataUrl(named('svg', undefined, 'png'), dataUrl);
  return { uri: file.uri, width: size.width, height: size.height };
}

async function sourceBitmap(file: PickedFile, composite: CompositeFn, maxSide: number | null): Promise<{ uri: string; width: number; height: number }> {
  if (file.format === 'svg') return rasterizeSvg(await readTextFile(file.uri), composite, maxSide);
  const known = file.width && file.height ? { width: file.width, height: file.height } : undefined;
  if (!maxSide) {
    const size = known ?? (await measureImage(file.uri));
    return { uri: file.uri, width: size.width, height: size.height };
  }
  return renderImage(file.uri, { rotate: 0, flipH: false, flipV: false, percent: 100, maxSide, format: 'png', quality: 1 }, known);
}

export function imageFiles(files: readonly PickedFile[]): PickedFile[] {
  return files.filter((f) => kindOf(f.format) === 'image');
}

export async function exportAdjusted(
  files: readonly PickedFile[],
  adjust: ImageAdjust,
  tag: string,
  composite: CompositeFn,
  report: (p: Progress) => void,
  token: CancelToken,
): Promise<BatchOutputs> {
  const list = imageFiles(files);
  const batch = await runBatch(
    list,
    async (file) => {
      token.throwIfCancelled();
      const bitmap = file.format === 'svg' ? await sourceBitmap(file, composite, adjust.maxSide) : null;
      const uri = bitmap?.uri ?? file.uri;
      const known = bitmap ? { width: bitmap.width, height: bitmap.height } : file.width && file.height ? { width: file.width, height: file.height } : undefined;
      const rendered = await renderImage(uri, adjust, known);
      if (isNativeImageFormat(adjust.format)) {
        return encodeNativeImage(rendered.uri, named(stemOf(file.name), tag, adjust.format), adjust.format, adjust.quality);
      }
      return copyToOut(rendered.uri, named(stemOf(file.name), tag, adjust.format));
    },
    { token, onProgress: report, label: (f) => f.name },
  );
  return finish(batch, list);
}

export async function exportCrops(
  file: PickedFile,
  uri: string,
  crop: { originX: number; originY: number; width: number; height: number },
  format: ImageAdjust['format'],
  quality: number,
): Promise<OutputFile> {
  const rendered = await cropToFile(uri, crop, format, quality);
  return copyToOut(rendered.uri, named(stemOf(file.name), 'kırpılmış', format));
}

export async function flattenDrawing(
  file: PickedFile,
  uri: string,
  size: Size,
  shapes: Shape[],
  format: 'jpg' | 'png',
  quality: number,
  composite: CompositeFn,
  redact: boolean,
): Promise<OutputFile> {
  const cap = 2048;
  const longest = Math.max(size.width, size.height);
  const base = await renderImage(
    uri,
    { rotate: 0, flipH: false, flipV: false, percent: 100, maxSide: longest > cap ? cap : null, format: 'png', quality: 1 },
    size,
  );
  const scale = base.width / size.width;
  const ops = shapes.flatMap((shape) => shapeToDrawOps(scale === 1 ? shape : scaleShape(shape, scale)));
  const src = await dataUrlFor(base.uri, 'image/png');
  const dataUrl = await composite({
    width: base.width,
    height: base.height,
    background: '#000000',
    images: [{ src, x: 0, y: 0, w: base.width, h: base.height, cover: false }],
    ops,
    mime: format === 'png' ? 'image/png' : 'image/jpeg',
    quality,
  });
  return writeDataUrl(named(stemOf(file.name), redact ? 'sansürlü' : 'işaretli', format), dataUrl);
}

export async function exportFrame(
  file: PickedFile,
  padding: number,
  background: string,
  composite: CompositeFn,
): Promise<OutputFile> {
  const base = await sourceBitmap(file, composite, 2048);
  const pad = Math.max(0, Math.round(padding));
  const src = await dataUrlFor(base.uri, 'image/png');
  const dataUrl = await composite({
    width: base.width + pad * 2,
    height: base.height + pad * 2,
    background,
    images: [{ src, x: pad, y: pad, w: base.width, h: base.height, cover: false }],
    ops: [],
    mime: 'image/jpeg',
    quality: 0.92,
  });
  return writeDataUrl(named(stemOf(file.name), 'çerçeveli', 'jpg'), dataUrl);
}

export async function exportCollage(
  files: readonly PickedFile[],
  spec: { width: number; height: number; cells: { x: number; y: number; width: number; height: number }[]; background: string },
  composite: CompositeFn,
  report: (p: Progress) => void,
): Promise<OutputFile> {
  const images = imageFiles(files);
  const placed = [];
  for (let i = 0; i < images.length; i++) {
    report({ done: i, total: images.length + 1, fraction: i / (images.length + 1), label: images[i].name });
    const base = await sourceBitmap(images[i], composite, 1280);
    const src = await dataUrlFor(base.uri, 'image/png');
    const cell = spec.cells[i];
    placed.push({ src, x: cell.x, y: cell.y, w: cell.width, h: cell.height, cover: true });
  }
  const dataUrl = await composite({
    width: spec.width,
    height: spec.height,
    background: spec.background,
    images: placed,
    ops: [],
    mime: 'image/jpeg',
    quality: 0.9,
  });
  report({ done: images.length + 1, total: images.length + 1, fraction: 1, label: 'Kolaj' });
  return writeDataUrl(`${timestampStem('Mandalin kolaj')}.jpg`, dataUrl);
}

async function jpegBytes(file: PickedFile, composite: CompositeFn): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const rendered = file.format === 'svg'
    ? await sourceBitmap(file, composite, 2048)
    : await renderImage(
        file.uri,
        { rotate: 0, flipH: false, flipV: false, percent: 100, maxSide: 2048, format: 'jpg', quality: 0.9 },
        file.width && file.height ? { width: file.width, height: file.height } : undefined,
      );
  return { bytes: await readBytes(rendered.uri), width: rendered.width, height: rendered.height };
}

export interface PdfLayout {
  /** fit: each page is the image's size. a4 and letter: fixed pages with a margin. */
  size: PageSize;
  orientation: Orientation;
}

export async function imagesToPdf(
  files: readonly PickedFile[],
  layout: PdfLayout,
  composite: CompositeFn,
  report: (p: Progress) => void,
  token: CancelToken,
): Promise<OutputFile> {
  const list = imageFiles(files);
  if (list.length === 0) throw new Error('PDF için görsel yok.');
  const doc = await PDFDocument.create();
  for (let i = 0; i < list.length; i++) {
    token.throwIfCancelled();
    report({ done: i, total: list.length, fraction: i / list.length, label: list[i].name });
    const pageImage = await jpegBytes(list[i], composite);
    const img = await doc.embedJpg(pageImage.bytes);
    const box = pageBoxFor(layout.size, layout.orientation, img);
    const page = doc.addPage([box.width, box.height]);
    const place = layout.size === 'fit'
      ? { x: 0, y: 0, width: box.width, height: box.height }
      : imageBoxOnPage(box, img, PAGE_MARGIN_PT);
    page.drawImage(img, place);
  }
  doc.setProducer('Mandalin');
  doc.setCreator('Mandalin');
  report({ done: list.length, total: list.length, fraction: 1 });
  const stem = list.length === 1 ? outputStem(stemOf(list[0].name), 'pdf') : timestampStem('Mandalin PDF');
  return writeBytes(uniqueName(stem, 'pdf', taken), await doc.save());
}

export async function mergePdfFiles(files: readonly PickedFile[], report: (p: Progress) => void): Promise<OutputFile> {
  const pdfs = files.filter((f) => f.format === 'pdf');
  const buffers: Uint8Array[] = [];
  for (let i = 0; i < pdfs.length; i++) {
    buffers.push(await readBytes(pdfs[i].uri));
    report({ done: i, total: pdfs.length, fraction: i / pdfs.length, label: pdfs[i].name });
  }
  const merged = await mergePdfs(buffers, (done, total) => report({ done, total, fraction: done / total }));
  return writeBytes(`${timestampStem('Mandalin birleşik')}.pdf`, merged);
}

export async function splitPdfFile(file: PickedFile, perFile: number, report: (p: Progress) => void): Promise<BatchOutputs> {
  const bytes = await readBytes(file.uri);
  const count = await pageCountOf(bytes);
  const groups = chunkPages(count, perFile);
  const parts = await splitPdf(bytes, groups, (done, total) => report({ done, total, fraction: done / total, label: file.name }));
  const outputs: OutputFile[] = [];
  const entries: ArchiveEntry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const name = named(stemOf(file.name), `bölüm-${i + 1}`, 'pdf');
    const out = await writeBytes(name, parts[i]);
    outputs.push(out);
    entries.push({ path: out.name, data: parts[i] });
  }
  if (outputs.length > 1) {
    outputs.push(await writeBytes(named(stemOf(file.name), 'bölünmüş', 'zip'), createZip(entries)));
  }
  report({ done: 1, total: 1, fraction: 1 });
  return { outputs, errors: [] };
}

export async function organizePdfFile(file: PickedFile, edits: PageEdit[]): Promise<OutputFile> {
  const bytes = await readBytes(file.uri);
  const out = await organizePdf(bytes, edits);
  return writeBytes(named(stemOf(file.name), 'düzenlenmiş', 'pdf'), out);
}

export async function bookletPdfFile(file: PickedFile): Promise<OutputFile> {
  return writeBytes(`${stemOf(file.name)}_kitapcik_uzun_kenar.pdf`, await bookletPdf(await readBytes(file.uri)));
}

export async function pdfPageCount(file: PickedFile): Promise<number> {
  return pageCountOf(await readBytes(file.uri));
}

export interface MetaView {
  rows: { key: string; value: string; sensitive?: boolean }[];
  canStrip: boolean;
  warn: string | null;
}

export async function loadMetadata(file: PickedFile): Promise<MetaView> {
  const rows: MetaView['rows'] = [
    { key: 'Ad', value: file.name },
    { key: 'Biçim', value: file.format || '—' },
    { key: 'Boyut', value: file.size == null ? '—' : String(file.size) },
  ];
  if (file.format === 'pdf') {
    const info = await readPdfInfo(await readBytes(file.uri));
    const add = (key: string, value?: string) => {
      if (value) rows.push({ key, value });
    };
    add('Sayfa', String(info.pageCount));
    add('Başlık', info.title);
    add('Yazar', info.author);
    add('Konu', info.subject);
    add('Anahtar', info.keywords);
    add('Üreten', info.creator);
    add('PDF üretici', info.producer);
    add('Oluşturma', info.creationDate);
    add('Değişiklik', info.modificationDate);
    if (info.pageSizes[0]) add('İlk sayfa', `${Math.round(info.pageSizes[0].width)} × ${Math.round(info.pageSizes[0].height)} pt`);
    return { rows, canStrip: true, warn: null };
  }
  if (kindOf(file.format) === 'image' && file.format !== 'svg') {
    try {
      const parsed = parseImageMetadata(await readBytes(file.uri));
      if (parsed.width && parsed.height) rows.push({ key: 'Piksel', value: `${parsed.width} × ${parsed.height}` });
      const picker = entriesFromPickerExif(file.exif);
      const merged = dedupeEntries([...parsed.entries, ...picker]);
      for (const entry of merged) rows.push({ key: entry.key, value: entry.value, sensitive: entry.sensitive });
      const warn = parsed.hasGps || merged.some((e) => e.sensitive)
        ? 'Konum veya kimlik içerebilecek alanlar var. Kaydetmeden önce silebilirsin.'
        : null;
      return { rows, canStrip: file.format !== 'gif', warn };
    } catch (error) {
      rows.push({ key: 'Not', value: failText(error) });
    }
  }
  return { rows, canStrip: false, warn: null };
}

function dedupeEntries(entries: MetadataEntry[]): MetadataEntry[] {
  const seen = new Set<string>();
  const out: MetadataEntry[] = [];
  for (const entry of entries) {
    const id = `${entry.key}:${entry.value}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(entry);
  }
  return out;
}

export async function stripMetadata(file: PickedFile): Promise<OutputFile> {
  if (file.format === 'pdf') {
    const out = await stripPdfMetadata(await readBytes(file.uri));
    return writeBytes(named(stemOf(file.name), 'metasız', 'pdf'), out);
  }
  const format: ImageAdjust['format'] = file.format === 'png' || file.format === 'webp' ? file.format : 'jpg';
  const rendered = await renderImage(file.uri, {
    rotate: 0,
    flipH: false,
    flipV: false,
    percent: 100,
    maxSide: null,
    format,
    quality: 0.92,
  }, file.width && file.height ? { width: file.width, height: file.height } : undefined);
  return copyToOut(rendered.uri, named(stemOf(file.name), 'metasız', format));
}

export async function convertTexts(
  files: readonly PickedFile[],
  to: string,
  report: (p: Progress) => void,
  token: CancelToken,
): Promise<BatchOutputs> {
  const list = files.filter((f) => {
    const status = routeStatus(f.format, to);
    return status.ok && (status.engine === 'text' || status.engine === 'textPdf' || status.engine === 'table' || status.engine === 'subtitle');
  });
  const batch = await runBatch(
    list,
    async (file) => {
      token.throwIfCancelled();
      const text = await readTextFile(file.uri);
      const result = convertTextFormat(file.format, to, text, stemOf(file.name));
      if (result.kind === 'pdfHtml') {
        const printed = await Print.printToFileAsync({ html: result.html });
        return copyToOut(printed.uri, named(stemOf(file.name), 'pdf', 'pdf'));
      }
      const ext = to === 'txt' || to === 'md' || to === 'html' || to === 'csv' || to === 'tsv' || to === 'srt' || to === 'vtt' ? to : 'txt';
      if (ext === 'txt' || ext === 'md' || ext === 'html' || ext === 'csv' || ext === 'tsv' || ext === 'srt' || ext === 'vtt') {
        return writeText(named(stemOf(file.name), ext, ext), result.text);
      }
      return writeBytes(named(stemOf(file.name), ext, ext), utf8Encode(result.text));
    },
    { token, onProgress: report, label: (f) => f.name },
  );
  return finish(batch, list);
}

export async function convertArchives(
  files: readonly PickedFile[],
  to: string,
  report: (p: Progress) => void,
  token: CancelToken,
): Promise<BatchOutputs> {
  const list = files.filter((f) => {
    const status = routeStatus(f.format, to);
    return status.ok && status.engine === 'archive';
  });
  const batch = await runBatch(
    list,
    async (file) => {
      token.throwIfCancelled();
      const data = await readBytes(file.uri);
      const out = convertArchive(file.format, to, data, gzInnerName(file.name));
      return writeBytes(named(stemOf(file.name), to, archiveOutputExtension(to)), out);
    },
    { token, onProgress: report, label: (f) => f.name },
  );
  return finish(batch, list);
}

export async function loadArchive(file: PickedFile): Promise<ArchiveEntry[]> {
  return readArchive(file.format, await readBytes(file.uri), gzInnerName(file.name));
}

export async function shareableEntry(entry: ArchiveEntry): Promise<OutputFile> {
  const safe = entry.path.split('/').pop() || 'dosya';
  return writeBytes(safe, entry.data);
}

export async function zipEntries(entries: ArchiveEntry[], stem: string): Promise<OutputFile> {
  return writeBytes(named(stem, 'açılmış', 'zip'), createZip(entries));
}

export async function zipOutputs(files: readonly OutputFile[], stem: string): Promise<OutputFile> {
  const entries: ArchiveEntry[] = [];
  for (const file of files) entries.push({ path: file.name, data: await readBytes(file.uri) });
  return writeBytes(`${sanitizeStem(stem)}.zip`, createZip(entries));
}

function sanitizeStem(stem: string): string {
  return outputStem(stem);
}

export async function videoStill(uri: string, timeMs: number, stem: string): Promise<OutputFile> {
  const thumb = await VideoThumbnails.getThumbnailAsync(uri, { time: Math.max(0, Math.round(timeMs)), quality: 0.9 });
  return copyToOut(thumb.uri, named(stem, 'kare', 'jpg'));
}

function finish<T>(batch: { results: OutputFile[]; errors: { index: number; error: unknown }[]; cancelled: boolean }, list: readonly T[]): BatchOutputs {
  if (batch.cancelled) throw new CancelledError();
  return {
    outputs: batch.results,
    errors: batch.errors.map((e) => {
      const item = list[e.index] as { name?: string } | undefined;
      return `${item?.name ?? 'Dosya'}: ${failText(e.error)}`;
    }),
  };
}
