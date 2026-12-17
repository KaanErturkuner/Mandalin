import { PDFDocument, PDFDict, PDFName, degrees } from 'pdf-lib';

/** Parses page ranges like "1-3, 5, 8-" (1-based, inclusive) into 0-based indices. */
export function parsePageRanges(spec: string, pageCount: number): number[][] {
  const groups: number[][] = [];
  for (const partRaw of spec.split(/[,;]/)) {
    const part = partRaw.trim();
    if (!part) continue;
    const m = /^(\d*)\s*-\s*(\d*)$/.exec(part);
    let start: number;
    let end: number;
    if (m) {
      start = m[1] ? parseInt(m[1], 10) : 1;
      end = m[2] ? parseInt(m[2], 10) : pageCount;
    } else if (/^\d+$/.test(part)) {
      start = end = parseInt(part, 10);
    } else {
      throw new RangeError(`Invalid range: ${part}`);
    }
    if (start < 1 || end > pageCount || start > end) throw new RangeError(`Out of range: ${part}`);
    const g: number[] = [];
    for (let p = start; p <= end; p++) g.push(p - 1);
    groups.push(g);
  }
  if (groups.length === 0) throw new RangeError('Empty range');
  return groups;
}

/** Every N pages → one document. */
export function chunkPages(pageCount: number, size: number): number[][] {
  const n = Math.max(1, Math.floor(size));
  const out: number[][] = [];
  for (let i = 0; i < pageCount; i += n) out.push(Array.from({ length: Math.min(n, pageCount - i) }, (_, k) => i + k));
  return out;
}

async function load(bytes: Uint8Array): Promise<PDFDocument> {
  return PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
}

function stamp(doc: PDFDocument) {
  doc.setProducer('Mandalin');
  doc.setCreator('Mandalin');
}

export async function pageCountOf(bytes: Uint8Array): Promise<number> {
  return (await load(bytes)).getPageCount();
}

export async function mergePdfs(files: Uint8Array[], onProgress?: (done: number, total: number) => void): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (let i = 0; i < files.length; i++) {
    const src = await load(files[i]);
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
    onProgress?.(i + 1, files.length);
  }
  stamp(out);
  return out.save();
}

export async function extractPages(bytes: Uint8Array, indices: number[]): Promise<Uint8Array> {
  const src = await load(bytes);
  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, indices);
  pages.forEach((p) => out.addPage(p));
  stamp(out);
  return out.save();
}

export async function splitPdf(bytes: Uint8Array, groups: number[][], onProgress?: (done: number, total: number) => void): Promise<Uint8Array[]> {
  const src = await load(bytes);
  const results: Uint8Array[] = [];
  for (let i = 0; i < groups.length; i++) {
    const out = await PDFDocument.create();
    const pages = await out.copyPages(src, groups[i]);
    pages.forEach((p) => out.addPage(p));
    stamp(out);
    results.push(await out.save());
    onProgress?.(i + 1, groups.length);
  }
  return results;
}

export interface SizePart {
  /** 0-based, end exclusive. */
  start: number;
  end: number;
  bytes: Uint8Array;
  /** A single page that alone exceeds the limit; it cannot be split further. */
  oversize: boolean;
}

/**
 * Greedy split: each part is the longest run of pages whose PDF stays within
 * `maxBytes`. Sizes are measured by saving, so the limit holds exactly.
 */
export async function splitPdfBySize(
  bytes: Uint8Array,
  maxBytes: number,
  onProgress?: (donePages: number, total: number) => void,
): Promise<SizePart[]> {
  const src = await load(bytes);
  const n = src.getPageCount();
  const build = async (from: number, to: number): Promise<Uint8Array> => {
    const out = await PDFDocument.create();
    const pages = await out.copyPages(src, Array.from({ length: to - from }, (_, k) => from + k));
    pages.forEach((p) => out.addPage(p));
    stamp(out);
    return out.save();
  };
  const parts: SizePart[] = [];
  let start = 0;
  while (start < n) {
    // Grow by doubling until a run is too big, then binary-search the edge.
    let good = start + 1;
    let goodBytes = await build(start, good);
    let bad = n + 1;
    let step = 1;
    while (good < n) {
      const cand = Math.min(n, good + step);
      const b = await build(start, cand);
      if (b.length > maxBytes) {
        bad = cand;
        break;
      }
      good = cand;
      goodBytes = b;
      step *= 2;
    }
    while (bad - good > 1 && bad <= n) {
      const mid = (good + bad) >> 1;
      const b = await build(start, mid);
      if (b.length <= maxBytes) {
        good = mid;
        goodBytes = b;
      } else {
        bad = mid;
      }
    }
    parts.push({ start, end: good, bytes: goodBytes, oversize: goodBytes.length > maxBytes });
    start = good;
    onProgress?.(start, n);
  }
  return parts;
}

export interface PageEdit {
  /** 0-based index in the source document; the same index may repeat (duplicate). */
  source: number;
  /** Additional clockwise rotation, multiple of 90. */
  rotate: number;
}

/** Reorders, duplicates, deletes (by omission) and rotates pages. */
export async function organizePdf(bytes: Uint8Array, edits: PageEdit[]): Promise<Uint8Array> {
  if (edits.length === 0) throw new RangeError('A PDF needs at least one page');
  const src = await load(bytes);
  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, edits.map((e) => e.source));
  pages.forEach((p, i) => {
    const extra = ((edits[i].rotate % 360) + 360) % 360;
    if (extra) p.setRotation(degrees((p.getRotation().angle + extra) % 360));
    out.addPage(p);
  });
  stamp(out);
  return out.save();
}

export interface PdfInfo {
  pageCount: number;
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string;
  creator?: string;
  producer?: string;
  creationDate?: string;
  modificationDate?: string;
  pageSizes: { width: number; height: number }[];
}

export async function readPdfInfo(bytes: Uint8Array): Promise<PdfInfo> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const iso = (d?: Date) => (d && !isNaN(d.getTime()) ? d.toISOString() : undefined);
  return {
    pageCount: doc.getPageCount(),
    title: doc.getTitle() || undefined,
    author: doc.getAuthor() || undefined,
    subject: doc.getSubject() || undefined,
    keywords: doc.getKeywords() || undefined,
    creator: doc.getCreator() || undefined,
    producer: doc.getProducer() || undefined,
    creationDate: iso(doc.getCreationDate()),
    modificationDate: iso(doc.getModificationDate()),
    pageSizes: doc.getPages().slice(0, 50).map((p) => p.getSize()),
  };
}

/** Clears the Info dictionary and the XMP metadata stream. */
export async function stripPdfMetadata(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  // getInfoDict is private in pdf-lib's typings but stable since 1.x.
  const info = (doc as unknown as { getInfoDict(): PDFDict }).getInfoDict();
  for (const key of info.keys()) info.delete(key);
  doc.catalog.delete(PDFName.of('Metadata'));
  return doc.save();
}
