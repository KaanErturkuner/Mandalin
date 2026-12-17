import { PDFDocument, StandardFonts } from 'pdf-lib';
import { isMeaningful, nextNumber, shapeToDrawOps, type Shape } from '../src/core/annotation';
import { createZip, readZip, safeEntryPath } from '../src/core/archive';
import { CancelledError, createCancelToken, runBatch } from '../src/core/batch';
import { base64ToBytes, bytesToBase64, decodeWindows1254, utf8Decode, utf8Encode } from '../src/core/bytes';
import { ALL_TOOL_IDS, MISSING_ON_DEVICE, REASONS, capabilities, catalogStatus, routeStatus, toolStatus } from '../src/core/catalog';
import { collageCells } from '../src/core/collage';
import { centeredRect, fitWithin, scaleAroundCenter, selection, targetSize, toPixelCrop } from '../src/core/crop';
import { detectFormat, formatBytes, normalizeFormat } from '../src/core/formats';
import { parseImageMetadata, sniffImageFormat } from '../src/core/metadata';
import { sanitizeFileName, uniqueName } from '../src/core/naming';
import { openDestination, openTool } from '../src/core/openTool';
import { chunkPages, mergePdfs, pageCountOf, parsePageRanges } from '../src/core/pdfOps';
import { bookletPdf, bookletSheets } from '../src/core/booklet';
import { splitPdfBySize } from '../src/core/pdfOps';
import { convertSubtitle, parseTimestamp } from '../src/core/subtitles';
import { svgPixelSize } from '../src/core/svg';
import { convertTextFormat } from '../src/core/textConvert';
import { hitTest, labelCenter, petalPath, wheelMetrics } from '../src/core/wheel';

const shape = (partial: Partial<Shape> & Pick<Shape, 'tool' | 'points'>): Shape => ({
  id: 's',
  color: '#fff',
  width: 4,
  ...partial,
});

describe('formats and names', () => {
  test('normalizes Nashi format names', () => {
    expect(normalizeFormat('.JPEG')).toBe('jpg');
    expect(normalizeFormat('Tif')).toBe('tiff');
    expect(detectFormat('arsiv.tar.gz')).toBe('gz');
    expect(detectFormat('foto', 'image/png')).toBe('png');
    expect(formatBytes(1500, 'tr')).toBe('1,5 KB');
  });

  test('keeps output names unique and safe', () => {
    expect(sanitizeFileName('a/b:c')).toBe('a-b-c');
    expect(uniqueName('tatil', 'jpg', (name) => name === 'tatil.jpg')).toBe('tatil (2).jpg');
  });
});

describe('wheel', () => {
  test('places the first petal and hits it', () => {
    const spec = { size: 320, count: 4 };
    expect(wheelMetrics(spec).startAngle).toBe(-90);
    expect(wheelMetrics({ size: 320, count: 3 }).startAngle).toBe(180);
    expect(hitTest(spec, 160, 160).kind).toBe('center');
    const label = labelCenter(spec, 0);
    expect(hitTest(spec, label.x, label.y)).toEqual({ kind: 'petal', index: 0 });
    expect(petalPath(spec, 0).startsWith('M')).toBe(true);
  });
});

describe('crop', () => {
  test('locks aspect, clamps pixels and scales around center', () => {
    const box = selection({ x: 0, y: 0 }, { x: 100, y: 40 }, { width: 200, height: 200 }, 1);
    expect(box.width).toBeCloseTo(box.height);
    const px = toPixelCrop({ x: 0.4, y: 0.2, width: 10.2, height: 8.6 }, { width: 100, height: 80 });
    expect(px.width).toBeGreaterThan(0);
    expect(px.originX + px.width).toBeLessThanOrEqual(100);
    expect(targetSize({ width: 4000, height: 2000 }, 50, 1024)).toEqual({ width: 1024, height: 512 });
    const grown = scaleAroundCenter(centeredRect({ width: 200, height: 100 }, 1, 0.5), 3, { width: 200, height: 100 }, 1);
    expect(grown.x).toBeGreaterThanOrEqual(0);
    expect(grown.x + grown.width).toBeLessThanOrEqual(200);
    expect(fitWithin({ width: 10, height: 10 }, 50)).toEqual({ width: 10, height: 10 });
  });
});

describe('catalog', () => {
  test('keeps the 27 Nashi tools plus the booklet tool and labels desktop-only routes', () => {
    expect(ALL_TOOL_IDS).toHaveLength(28);
    expect(new Set(ALL_TOOL_IDS).size).toBe(28);
    expect(MISSING_ON_DEVICE).toBe('Bu cihazda henüz yok');
    expect(routeStatus('jpg', 'png')).toEqual({ ok: true, engine: 'image' });
    expect(routeStatus('jpg', 'pdf').ok).toBe(true);
    expect(routeStatus('mp4', 'mov')).toEqual({ ok: true, engine: 'media' });
    expect(routeStatus('mp4', 'gif')).toEqual({ ok: true, engine: 'media' });
    expect(routeStatus('mkv', 'mp4').ok).toBe(false);
    expect(routeStatus('mp4', 'mp3').ok).toBe(false);
    expect(toolStatus('cropImage', 'jpg').availability).toBe('ready');
    expect(toolStatus('trimVideo', 'mp4').availability).toBe('ready');
    expect(toolStatus('trimVideo', 'mkv').reason).toBe('container');
    expect(toolStatus('normalizeAudio', 'mp3').reason).toBe('nativeLater');
    expect(catalogStatus('normalizeAudio').availability).toBe('missing');
    expect(REASONS.webDownload.tr.length).toBeGreaterThan(10);
    const caps = capabilities(['jpg']);
    expect(caps.destinations.some((d) => d.format === 'png' && d.status.ok)).toBe(true);
    // HEIC is written natively with ImageIO; AVIF is hidden from the wheel.
    expect(caps.destinations.some((d) => d.format === 'heic' && d.status.ok)).toBe(true);
    expect(caps.destinations.some((d) => d.format === 'avif')).toBe(false);
    expect(caps.tools.some((t) => t.id === 'readQRCode')).toBe(true);
  });

  test('opens on-device tools and blocks the rest', () => {
    expect(openTool('cropImage', ['jpg'])).toEqual({ type: 'route', route: { screen: 'crop' } });
    expect(openTool('readQRCode', []).type).toBe('tab');
    expect(openTool('trimVideo', ['mp4'])).toEqual({ type: 'route', route: { screen: 'videoEdit', op: 'trim' } });
    const blocked = openTool('trimVideo', ['mkv']);
    expect(blocked.type).toBe('blocked');
    if (blocked.type === 'blocked') expect(blocked.message.startsWith(MISSING_ON_DEVICE)).toBe(true);
    expect(openDestination(['mp4'], 'gif')).toEqual({ type: 'route', route: { screen: 'media', op: 'gif', format: 'gif' } });
    expect(openDestination(['jpg'], 'png')).toEqual({ type: 'route', route: { screen: 'edit', intent: 'convert', format: 'png' } });
    expect(openDestination(['mp3'], 'wav').type).toBe('blocked');
    expect(openDestination(['txt'], 'pdf')).toEqual({ type: 'run', job: { kind: 'text', to: 'pdf' } });
    expect(openTool('createCollage', ['jpg']).type).toBe('blocked');
    expect(openTool('createCollage', ['jpg', 'png']).type).toBe('route');
  });
});

describe('annotation, text, svg', () => {
  test('flattens redact and skips tiny strokes', () => {
    expect(isMeaningful(shape({ tool: 'pen', points: [{ x: 0, y: 0 }] }))).toBe(false);
    expect(isMeaningful(shape({ tool: 'text', points: [{ x: 1, y: 1 }], text: '  ' }))).toBe(false);
    expect(nextNumber([shape({ tool: 'number', points: [{ x: 0, y: 0 }], number: 4 })])).toBe(5);
    const ops = shapeToDrawOps(shape({ tool: 'redact', points: [{ x: 0, y: 0 }, { x: 12, y: 8 }] }));
    expect(ops[0]).toMatchObject({ op: 'rect', fill: true, color: '#000000' });
  });

  test('converts markdown, subtitles and svg size', () => {
    const text = convertTextFormat('md', 'txt', '# Başlık\n\nmerhaba', 'not');
    expect(text.kind).toBe('text');
    if (text.kind === 'text') expect(text.text).toContain('Başlık');
    expect(parseTimestamp('00:00:01,500')).toBe(1500);
    expect(convertSubtitle('1\n00:00:01,000 --> 00:00:02,000\nMerhaba\n', 'vtt')).toContain('WEBVTT');
    expect(svgPixelSize('<svg width="320" height="180"></svg>')).toEqual({ width: 320, height: 180 });
    expect(svgPixelSize('<svg viewBox="0 0 10 20"></svg>')).toEqual({ width: 10, height: 20 });
  });
});

describe('bytes, archive, pdf, collage, batch', () => {
  test('roundtrips Turkish text and zip paths', () => {
    const text = 'Şeker çiğ köfte';
    expect(utf8Decode(base64ToBytes(bytesToBase64(utf8Encode(text))))).toBe(text);
    expect(decodeWindows1254(Uint8Array.from([0xfd, 0xfe, 0xf0, 0xd0]))).toBe('ışğĞ');
    expect(safeEntryPath('../etc/passwd')).toBeNull();
    expect(safeEntryPath('a/b.txt')).toBe('a/b.txt');
    const zip = createZip([{ path: 'merhaba.txt', data: utf8Encode(text) }]);
    expect(utf8Decode(readZip(zip)[0].data)).toBe(text);
    expect(sniffImageFormat(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]))).toBe('jpg');
    const png = new Uint8Array(33);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    png[16] = 0;
    png[17] = 0;
    png[18] = 0;
    png[19] = 8;
    png[20] = 0;
    png[21] = 0;
    png[22] = 0;
    png[23] = 4;
    expect(parseImageMetadata(png).width).toBe(8);
    expect(parseImageMetadata(png).height).toBe(4);
  });

  test('merges pdf pages and chunks ranges', async () => {
    expect(parsePageRanges('1-2, 4', 5)).toEqual([[0, 1], [3]]);
    expect(chunkPages(5, 2)).toEqual([[0, 1], [2, 3], [4]]);
    const a = await PDFDocument.create();
    a.addPage([100, 100]);
    const b = await PDFDocument.create();
    b.addPage([80, 80]);
    const merged = await mergePdfs([await a.save(), await b.save()]);
    expect(await pageCountOf(merged)).toBe(2);
    expect(collageCells({ layout: 'grid', count: 4, width: 100, height: 100, spacing: 0, padding: 0 })).toHaveLength(4);
  });

  test('continues after an item error and stops when cancelled', async () => {
    const token = createCancelToken();
    const batch = await runBatch(
      [1, 2, 3],
      async (item) => {
        if (item === 1) throw new Error('bozuk');
        if (item === 2) token.cancel();
        return item;
      },
      { token },
    );
    expect(batch.cancelled).toBe(true);
    expect(batch.results).toEqual([2]);
    expect(batch.errors).toHaveLength(1);
    await expect(runBatch([1], async () => { throw new CancelledError(); })).resolves.toMatchObject({ cancelled: true });
  });
});

describe('booklet', () => {
  test('sheet order matches saddle-stitch for 10 pages (12 slots)', () => {
    expect(bookletSheets(10)).toEqual([
      { front: { left: 0, right: 1 }, back: { left: 2, right: 0 } },
      { front: { left: 10, right: 3 }, back: { left: 4, right: 9 } },
      { front: { left: 8, right: 5 }, back: { left: 6, right: 7 } },
    ]);
  });

  test('pages without contents still embed', async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < 3; i++) doc.addPage([420, 595]);
    const out = await PDFDocument.load(await bookletPdf(await doc.save()));
    expect(out.getPageCount()).toBe(2);
  });

  test('builds A4 landscape sheets with back sides rotated 180°', async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < 10; i++) doc.addPage([595.28, 841.89]).drawRectangle({ x: 10, y: 10, width: 50, height: 50 });
    const out = await PDFDocument.load(await bookletPdf(await doc.save()));
    expect(out.getPageCount()).toBe(6);
    expect(out.getPage(0).getRotation().angle).toBe(0);
    expect(out.getPage(1).getRotation().angle).toBe(180);
    expect(out.getPage(0).getWidth()).toBeCloseTo(841.89, 1);
    expect(out.getPage(0).getHeight()).toBeCloseTo(595.28, 1);
  });
});

describe('split by size', () => {
  test('parts cover every page in order and stay under the limit', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (let i = 0; i < 12; i++) {
      const page = doc.addPage([300, 300]);
      page.drawText('x'.repeat(200 + i * 40), { x: 5, y: 150, size: 8, font });
    }
    const bytes = await doc.save();
    const limit = Math.ceil(bytes.length / 3);
    const parts = await splitPdfBySize(bytes, limit);
    expect(parts[0].start).toBe(0);
    expect(parts[parts.length - 1].end).toBe(12);
    for (let i = 1; i < parts.length; i++) expect(parts[i].start).toBe(parts[i - 1].end);
    for (const part of parts) {
      expect(part.oversize || part.bytes.length <= limit).toBe(true);
    }
    expect(parts.length).toBeGreaterThan(1);
  });
});
