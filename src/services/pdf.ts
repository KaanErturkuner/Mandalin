import { MandalinMedia, mediaAvailable, type RenderedPage } from '../../modules/mandalin-media';
import type { CancelToken, Progress } from '../core/batch';
import { stemOf } from '../core/formats';
import { buildDocxEntries, buildPptxEntries, zipPackage, type PageImage } from '../core/officeOutput';
import { outputStem, uniqueName } from '../core/naming';
import { pageCountOf, splitPdf, splitPdfBySize } from '../core/pdfOps';
import { rangeGroups, rangeLabel, type PageRange } from '../core/pdfPlan';
import type { BatchOutputs, OutputFile, PickedFile } from '../model';
import { copyToOut, readBytes, scratchDirectory, writeBytes } from './files';

/**
 * PDF rendering runs in the native module (PDFKit + ImageIO). Nothing here
 * uses a WebView or a worker: every page is drawn on the device.
 */

export interface PdfMeta {
  pageCount: number;
  /** Points, after /Rotate. */
  pages: { width: number; height: number }[];
}

function requireNative(): void {
  if (!mediaAvailable) throw new Error('PDF işlemleri yalnızca iPhone ve iPad uygulamasında çalışır.');
}

export async function pdfMeta(file: PickedFile): Promise<PdfMeta> {
  requireNative();
  const info = await MandalinMedia.pdfInfo(file.uri);
  return { pageCount: info.pageCount, pages: info.pages };
}

const THUMB_LIMIT = 300;

/** Small previews for the organize and split screens, ordered by page index. */
export async function pageThumbnails(file: PickedFile, pageCount: number): Promise<string[]> {
  requireNative();
  const count = Math.min(pageCount, THUMB_LIMIT);
  const dir = scratchDirectory('mandalin-thumbs');
  const pages = Array.from({ length: count }, (_, i) => i);
  const rendered = await MandalinMedia.renderPdfPages(file.uri, {
    dir: dir.uri,
    stem: 'thumb',
    pages,
    dpi: 36,
    format: 'jpg',
    quality: 0.7,
    maxSide: 600,
  });
  return sortedByIndex(rendered).map((r) => r.uri);
}

function sortedByIndex(rendered: RenderedPage[]): RenderedPage[] {
  return [...rendered].sort((a, b) => a.index - b.index);
}

export interface PageExportOptions {
  format: 'png' | 'jpg';
  dpi: number;
  quality: number;
  /** 0-based indices; null exports every page. */
  pages: number[] | null;
}

/** One PNG or JPG per page, copied into the output folder. */
export async function exportPdfPages(
  file: PickedFile,
  options: PageExportOptions,
  report: (p: Progress) => void,
  token: CancelToken,
): Promise<OutputFile[]> {
  requireNative();
  const dir = scratchDirectory('mandalin-pages');
  report({ done: 0, total: 1, fraction: 0, label: file.name });
  const rendered = sortedByIndex(
    await MandalinMedia.renderPdfPages(file.uri, {
      dir: dir.uri,
      stem: 'sayfa',
      pages: options.pages ?? [],
      dpi: options.dpi,
      format: options.format,
      quality: options.quality,
    }),
  );
  token.throwIfCancelled();
  const stem = outputStem(stemOf(file.name));
  const outputs: OutputFile[] = [];
  for (let i = 0; i < rendered.length; i++) {
    token.throwIfCancelled();
    const page = rendered[i];
    outputs.push(await copyToOut(page.uri, uniqueName(`${stem}-sayfa-${page.index + 1}`, options.format, () => false)));
    report({ done: i + 1, total: rendered.length, fraction: (i + 1) / rendered.length, label: file.name });
  }
  return outputs;
}

/**
 * PPTX or DOCX with one JPEG per page. Pages are rendered at `dpi`, read back
 * and packed with the pure packaging code in core/officeOutput.
 */
export async function exportPdfOffice(
  file: PickedFile,
  format: 'pptx' | 'docx',
  dpi: number,
  report: (p: Progress) => void,
  token: CancelToken,
): Promise<OutputFile> {
  requireNative();
  const info = await MandalinMedia.pdfInfo(file.uri);
  const dir = scratchDirectory('mandalin-office');
  report({ done: 0, total: 1, fraction: 0, label: file.name });
  const rendered = sortedByIndex(
    await MandalinMedia.renderPdfPages(file.uri, { dir: dir.uri, stem: 'sayfa', pages: [], dpi, format: 'jpg', quality: 0.85 }),
  );
  token.throwIfCancelled();
  const pages: PageImage[] = [];
  for (let i = 0; i < rendered.length; i++) {
    token.throwIfCancelled();
    const size = info.pages[rendered[i].index];
    pages.push({ bytes: await readBytes(rendered[i].uri), ext: 'jpeg', widthPt: size.width, heightPt: size.height });
    report({ done: i + 1, total: rendered.length, fraction: (i + 1) / rendered.length, label: file.name });
  }
  const entries = format === 'pptx' ? buildPptxEntries(pages) : buildDocxEntries(pages);
  return writeBytes(`${outputStem(stemOf(file.name))}.${format}`, zipPackage(entries));
}

/** Splits a PDF into parts of at most `maxMb` megabytes each, on page boundaries. */
export async function splitPdfBySizeFile(file: PickedFile, maxMb: number, report: (p: Progress) => void): Promise<BatchOutputs> {
  const bytes = await readBytes(file.uri);
  const parts = await splitPdfBySize(bytes, maxMb * 1024 * 1024, (done, total) => report({ done, total, fraction: done / total, label: file.name }));
  const outputs: OutputFile[] = [];
  const errors: string[] = [];
  const stem = outputStem(stemOf(file.name));
  for (const part of parts) {
    const range: PageRange = { start: part.start + 1, end: part.end };
    outputs.push(await writeBytes(`${stem}-sayfa-${rangeLabel(range)}.pdf`, part.bytes));
    if (part.oversize) errors.push(`Sayfa ${rangeLabel(range)} tek başına ${maxMb} MB’ı aşıyor, ayrılamadı.`);
  }
  return { outputs, errors };
}

/** Splits a PDF into one document per page range, e.g. 3–7 and 10–12. */
export async function splitPdfByRanges(file: PickedFile, ranges: PageRange[], report: (p: Progress) => void): Promise<BatchOutputs> {
  const bytes = await readBytes(file.uri);
  const count = await pageCountOf(bytes);
  const groups = rangeGroups(ranges, count);
  const parts = await splitPdf(bytes, groups, (done, total) => report({ done, total, fraction: done / total, label: file.name }));
  const outputs: OutputFile[] = [];
  const stem = outputStem(stemOf(file.name));
  for (let i = 0; i < parts.length; i++) {
    outputs.push(await writeBytes(`${stem}-sayfa-${rangeLabel(ranges[i])}.pdf`, parts[i]));
  }
  return { outputs, errors: [] };
}
