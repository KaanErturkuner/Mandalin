/** HTML builders used for expo-print PDF output and text conversions. */

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const BASE_CSS = `
  @page { margin: 18mm 16mm; }
  body { font-family: -apple-system, 'Helvetica Neue', Helvetica, Arial, sans-serif; font-size: 12pt; line-height: 1.5; color: #1b1b1b; }
  pre, code { font-family: Menlo, Courier, monospace; font-size: 10.5pt; }
  pre { white-space: pre-wrap; word-wrap: break-word; background: #f4f2ec; padding: 10px; border-radius: 6px; }
  table { border-collapse: collapse; width: 100%; font-size: 10pt; }
  th, td { border: 1px solid #c9c4b5; padding: 4px 6px; text-align: left; vertical-align: top; }
  th { background: #efe8d4; }
  blockquote { border-left: 3px solid #e3b859; margin: 0; padding-left: 12px; color: #555; }
  img { max-width: 100%; }
`;

export function htmlDocument(title: string, body: string, extraCss = ''): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${BASE_CSS}${extraCss}</style></head><body>${body}</body></html>`;
}

/** Plain text → HTML, preserving whitespace and line breaks. */
export function textToHtml(text: string, title = 'Document'): string {
  return htmlDocument(title, `<pre style="background:none;padding:0;font-family:inherit;font-size:12pt">${escapeHtml(text.replace(/^﻿/, ''))}</pre>`);
}

export function tableToHtml(rows: string[][], title = 'Table'): string {
  if (rows.length === 0) return htmlDocument(title, '<p></p>');
  const [head, ...rest] = rows;
  const th = head.map((c) => `<th>${escapeHtml(c)}</th>`).join('');
  const body = rest.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('');
  return htmlDocument(title, `<table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table>`);
}

export type PageSize = 'a4' | 'letter' | 'fit';
export type PageOrientation = 'portrait' | 'landscape';

export const PAGE_POINTS: Record<Exclude<PageSize, 'fit'>, { width: number; height: number }> = {
  a4: { width: 595, height: 842 },
  letter: { width: 612, height: 792 },
};

export interface ImagePdfPage {
  /** data: URI or file:// URI of the image */
  src: string;
  width: number;
  height: number;
}

export function pageDimensions(size: Exclude<PageSize, 'fit'>, orientation: PageOrientation): { width: number; height: number } {
  const p = PAGE_POINTS[size];
  return orientation === 'portrait' ? p : { width: p.height, height: p.width };
}

/**
 * One image per page, centered and scaled to fit with a margin.
 * Uses absolute page sizes so expo-print does not add its own scaling.
 */
export function imagesToPdfHtml(pages: ImagePdfPage[], size: Exclude<PageSize, 'fit'>, orientation: PageOrientation, marginPt = 24): string {
  const { width, height } = pageDimensions(size, orientation);
  const css = `
    @page { size: ${width}pt ${height}pt; margin: 0; }
    html, body { margin: 0; padding: 0; }
    .page { width: ${width}pt; height: ${height}pt; display: flex; align-items: center; justify-content: center; page-break-after: always; break-after: page; overflow: hidden; }
    .page:last-child { page-break-after: auto; break-after: auto; }
    .page img { max-width: ${width - marginPt * 2}pt; max-height: ${height - marginPt * 2}pt; object-fit: contain; }
  `;
  const body = pages.map((p) => `<div class="page"><img src="${p.src}" /></div>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`;
}

/** Strips tags from HTML to obtain readable text (used for md → txt). */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote|pre)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
