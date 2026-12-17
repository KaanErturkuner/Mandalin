/** Page planning for PDF creation and page-range splitting. Pure functions. */

export type PageSize = 'fit' | 'a4' | 'letter';
export type Orientation = 'portrait' | 'landscape';

const FIXED: Record<Exclude<PageSize, 'fit'>, { width: number; height: number }> = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
};

/** Page box in points for an image. `fit` uses the image's own size (1 px = 1 pt). */
export function pageBoxFor(size: PageSize, orientation: Orientation, image: { width: number; height: number }): { width: number; height: number } {
  if (size === 'fit') return { width: image.width, height: image.height };
  const base = FIXED[size];
  return orientation === 'landscape' ? { width: base.height, height: base.width } : { width: base.width, height: base.height };
}

/** Margin around an image on fixed-size pages (points). */
export const PAGE_MARGIN_PT = 24;

/** Image box inside a page box, keeping the image's aspect ratio and centered. */
export function imageBoxOnPage(
  page: { width: number; height: number },
  image: { width: number; height: number },
  margin: number,
): { x: number; y: number; width: number; height: number } {
  const maxW = Math.max(1, page.width - margin * 2);
  const maxH = Math.max(1, page.height - margin * 2);
  const scale = Math.min(maxW / image.width, maxH / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return { x: (page.width - width) / 2, y: (page.height - height) / 2, width, height };
}

export interface PageRange {
  /** 1-based, inclusive. */
  start: number;
  end: number;
}

/**
 * Validates user-chosen ranges against the page count and returns 0-based
 * index groups for splitPdf. Throws a Turkish message when a range is empty
 * or outside the document.
 */
export function rangeGroups(ranges: PageRange[], pageCount: number): number[][] {
  if (ranges.length === 0) throw new RangeError('En az bir sayfa aralığı ekle.');
  return ranges.map((range) => {
    const start = Math.round(range.start);
    const end = Math.round(range.end);
    if (start < 1 || end > pageCount || start > end) {
      throw new RangeError(`Aralık ${start}–${end} PDF’in dışında (1–${pageCount}).`);
    }
    return Array.from({ length: end - start + 1 }, (_, k) => start - 1 + k);
  });
}

/** Label used for output names and the range list, e.g. "3-7" or "5". */
export function rangeLabel(range: PageRange): string {
  return range.start === range.end ? String(range.start) : `${range.start}-${range.end}`;
}
