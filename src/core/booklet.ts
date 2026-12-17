/**
 * A5 booklet (saddle-stitch) layout: two A5 pages per landscape A4 sheet,
 * back sides turned 180° for long-edge duplex or manual flip-and-print.
 */
import { degrees, PDFDocument, PDFName, type PDFEmbeddedPage, type PDFPage } from 'pdf-lib';

const SHEET_W = 841.89; // landscape A4, points
const SHEET_H = 595.28;
const HALF_W = SHEET_W / 2;

export interface BookletSide {
  /** Left and right 1-based page numbers; 0 is a blank slot after the last page. */
  left: number;
  right: number;
}

export interface BookletSheet {
  front: BookletSide;
  back: BookletSide;
}

/** Sheet layout for `pageCount` pages, padded with blanks to a multiple of 4. */
export function bookletSheets(pageCount: number): BookletSheet[] {
  const total = Math.ceil(pageCount / 4) * 4;
  const page = (n: number) => (n <= pageCount ? n : 0);
  const sheets: BookletSheet[] = [];
  for (let k = 0; k < total / 4; k++) {
    sheets.push({
      front: { left: page(total - 2 * k), right: page(2 * k + 1) },
      back: { left: page(2 * k + 2), right: page(total - 2 * k - 1) },
    });
  }
  return sheets;
}

/**
 * Places one source page in the half-sheet at `x0`, fitted and centered
 * without distortion. /Rotate is applied by hand: pdf-lib draws the raw
 * content, so the rotated display box is mapped onto it here.
 */
function placeCell(sheet: PDFPage, embedded: PDFEmbeddedPage, rotation: number, x0: number) {
  const { width: w, height: h } = embedded;
  const swap = rotation === 90 || rotation === 270;
  const dw = swap ? h : w;
  const dh = swap ? w : h;
  const s = Math.min(HALF_W / dw, SHEET_H / dh);
  const tx = x0 + (HALF_W - dw * s) / 2;
  const ty = (SHEET_H - dh * s) / 2;
  // Anchor (origin of the raw content, rotated) for each /Rotate value.
  const anchor: Record<number, { x: number; y: number; angle: number }> = {
    0: { x: tx, y: ty, angle: 0 },
    90: { x: tx, y: ty + s * w, angle: 270 },
    180: { x: tx + s * w, y: ty + s * h, angle: 180 },
    270: { x: tx + s * h, y: ty, angle: 90 },
  };
  const a = anchor[rotation];
  sheet.drawPage(embedded, { x: a.x, y: a.y, xScale: s, yScale: s, rotate: degrees(a.angle) });
}

/** Booklet PDF bytes from any PDF. Pages are not cropped or stretched. */
export async function bookletPdf(bytes: Uint8Array): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
  const pages = src.getPages();
  // pdf-lib refuses to embed a page without /Contents, so give such pages an empty stream.
  for (const page of pages) {
    if (!page.node.Contents()) page.node.set(PDFName.of('Contents'), src.context.register(src.context.flateStream(new Uint8Array())));
  }
  const out = await PDFDocument.create();
  const embedded = await out.embedPages(pages);
  for (const { front, back } of bookletSheets(pages.length)) {
    for (const [side, isBack] of [[front, false], [back, true]] as const) {
      const sheet = out.addPage([SHEET_W, SHEET_H]);
      for (const [index, x0] of [[side.left, 0], [side.right, HALF_W]] as const) {
        if (index === 0) continue;
        const rotation = ((pages[index - 1].getRotation().angle % 360) + 360) % 360;
        placeCell(sheet, embedded[index - 1], rotation, x0);
      }
      if (isBack) sheet.setRotation(degrees(180));
    }
  }
  out.setProducer('Mandalin');
  out.setCreator('Mandalin');
  return out.save();
}
