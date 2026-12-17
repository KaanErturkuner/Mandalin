/**
 * File-format helpers. Format names follow Nashi's FeatureCatalog
 * (lowercase canonical extensions such as "jpg", "tiff", "md").
 */

export type FormatKind =
  | 'image'
  | 'audio'
  | 'video'
  | 'pdf'
  | 'document'
  | 'spreadsheet'
  | 'subtitle'
  | 'archive'
  | 'other';

const ALIASES: Record<string, string> = {
  jpeg: 'jpg',
  jpe: 'jpg',
  jfif: 'jpg',
  tif: 'tiff',
  heif: 'heic',
  htm: 'html',
  markdown: 'md',
  text: 'txt',
  aif: 'aiff',
  tgz: 'gz',
  gzip: 'gz',
  m4v: 'mp4',
  qt: 'mov',
};

const KIND: Record<string, FormatKind> = {
  jpg: 'image', png: 'image', webp: 'image', heic: 'image', tiff: 'image', svg: 'image', avif: 'image', bmp: 'image', gif: 'image',
  mp3: 'audio', m4a: 'audio', wav: 'audio', flac: 'audio', ogg: 'audio', opus: 'audio', aiff: 'audio', wma: 'audio',
  mp4: 'video', mov: 'video', mkv: 'video', webm: 'video', avi: 'video', wmv: 'video',
  pdf: 'pdf',
  ppt: 'document', pptx: 'document', docx: 'document', pages: 'document', md: 'document', rtf: 'document', rtfd: 'document',
  textclipping: 'document', html: 'document', epub: 'document', txt: 'document',
  xlsx: 'spreadsheet', xls: 'spreadsheet', ods: 'spreadsheet', csv: 'spreadsheet', tsv: 'spreadsheet',
  srt: 'subtitle', vtt: 'subtitle',
  zip: 'archive', tar: 'archive', gz: 'archive', rar: 'archive',
};

const MIME_TO_FORMAT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heic',
  'image/tiff': 'tiff',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/markdown': 'md',
  'text/html': 'html',
  'text/csv': 'csv',
  'text/tab-separated-values': 'tsv',
  'application/zip': 'zip',
  'application/x-tar': 'tar',
  'application/gzip': 'gz',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/wav': 'wav',
  'text/vtt': 'vtt',
  'application/x-subrip': 'srt',
};

export const FORMAT_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  html: 'text/html',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  srt: 'application/x-subrip',
  vtt: 'text/vtt',
  zip: 'application/zip',
  tar: 'application/x-tar',
  gz: 'application/gzip',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
};

/** Normalizes "JPEG", ".jpeg", "Tif" to the catalog name ("jpg", "tiff"). */
export function normalizeFormat(input: string | null | undefined): string {
  if (!input) return '';
  const raw = input.trim().toLowerCase().replace(/^\.+/, '');
  return ALIASES[raw] ?? raw;
}

/** Returns the extension (without dot) of a file name or URI, ignoring query strings. */
export function extensionOf(nameOrUri: string): string {
  const clean = nameOrUri.split(/[?#]/)[0];
  const base = clean.substring(clean.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.substring(dot + 1).toLowerCase();
}

/** Base file name without directory and without the last extension. */
export function stemOf(nameOrUri: string): string {
  const clean = decodeSafe(nameOrUri.split(/[?#]/)[0]);
  const base = clean.substring(clean.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.substring(0, dot) : base;
}

function decodeSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Detects the catalog format from a file name and optional MIME type. ".tar.gz" counts as gz. */
export function detectFormat(name: string, mimeType?: string | null): string {
  const ext = normalizeFormat(extensionOf(name));
  if (ext && KIND[ext]) return ext;
  if (mimeType) {
    const m = MIME_TO_FORMAT[mimeType.toLowerCase()];
    if (m) return m;
  }
  return ext;
}

export function kindOf(format: string): FormatKind {
  return KIND[normalizeFormat(format)] ?? 'other';
}

export function mimeFor(format: string): string {
  return FORMAT_MIME[normalizeFormat(format)] ?? 'application/octet-stream';
}

/** Human readable byte count, using decimal units like iOS Files. */
export function formatBytes(bytes: number | null | undefined, locale: 'tr' | 'en' = 'tr'): string {
  if (bytes == null || !isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1000) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = bytes;
  let i = -1;
  do {
    v /= 1000;
    i++;
  } while (v >= 1000 && i < units.length - 1);
  const digits = v >= 100 ? 0 : 1;
  const s = v.toFixed(digits);
  return `${locale === 'tr' ? s.replace('.', ',') : s} ${units[i]}`;
}
