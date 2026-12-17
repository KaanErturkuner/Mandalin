/** Output naming: never overwrite, keep names readable in Files. */

const ILLEGAL = /[/\\:*?"<>|\u0000-\u001f]/g;

export function sanitizeFileName(name: string, fallback = 'Mandalin'): string {
  const cleaned = name.replace(ILLEGAL, '-').replace(/\s+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 120);
  return cleaned || fallback;
}

/** "photo" + "jpg" → "photo.jpg"; adds " (2)", " (3)"… when the name is taken. */
export function uniqueName(stem: string, ext: string, taken: (name: string) => boolean): string {
  const base = sanitizeFileName(stem);
  const suffix = ext ? `.${ext.replace(/^\./, '')}` : '';
  let candidate = `${base}${suffix}`;
  let i = 2;
  while (taken(candidate)) candidate = `${base} (${i++})${suffix}`;
  return candidate;
}

/** Descriptive stem for a tool output, e.g. "Tatil-kırpılmış". */
export function outputStem(sourceStem: string, tag?: string): string {
  const stem = sanitizeFileName(sourceStem);
  return tag ? `${stem}-${tag}` : stem;
}

/** Timestamp stem like "Mandalin 2026-12-04 14.30.05" for multi-file outputs. */
export function timestampStem(prefix: string, date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${prefix} ${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}.${p(date.getMinutes())}.${p(date.getSeconds())}`;
}
