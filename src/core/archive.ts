import { gunzipSync, gzipSync, unzipSync, zipSync, type Zippable } from 'fflate';
import { utf8Decode, utf8Encode } from './bytes';

export interface ArchiveEntry {
  /** Safe, normalized relative path using "/" separators. */
  path: string;
  data: Uint8Array;
}

/**
 * Normalizes an archive member path and rejects anything that could escape
 * the extraction folder (absolute paths, "..", drive letters).
 * Returns null for entries that must be skipped.
 */
export function safeEntryPath(raw: string): string | null {
  const p = raw.replace(/\\/g, '/');
  if (p.startsWith('/') || /^[a-zA-Z]:/.test(p)) return null;
  const parts: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') return null;
    // Strip control characters that iOS file names cannot hold.
    // eslint-disable-next-line no-control-regex
    const clean = seg.replace(/[\u0000-\u001f]/g, '');
    if (!clean) return null;
    parts.push(clean);
  }
  if (parts.length === 0) return null;
  // macOS resource forks are noise on iOS.
  if (parts[0] === '__MACOSX' || parts[parts.length - 1] === '.DS_Store') return null;
  return parts.join('/');
}

// ---------- TAR (ustar) ----------

function writeString(buf: Uint8Array, offset: number, len: number, s: string) {
  const b = utf8Encode(s);
  buf.set(b.subarray(0, len), offset);
}

function writeOctal(buf: Uint8Array, offset: number, len: number, n: number) {
  const s = n.toString(8).padStart(len - 1, '0');
  writeString(buf, offset, len - 1, s);
  buf[offset + len - 1] = 0;
}

function splitUstarName(path: string): { name: string; prefix: string } | null {
  const bytes = utf8Encode(path).length;
  if (bytes <= 100) return { name: path, prefix: '' };
  for (let i = path.lastIndexOf('/'); i > 0; i = path.lastIndexOf('/', i - 1)) {
    const prefix = path.slice(0, i);
    const name = path.slice(i + 1);
    if (utf8Encode(prefix).length <= 155 && utf8Encode(name).length <= 100) return { name, prefix };
  }
  return null;
}

function header(name: string, size: number, type: string, mtime: number, prefix = ''): Uint8Array {
  const h = new Uint8Array(512);
  writeString(h, 0, 100, name);
  writeOctal(h, 100, 8, 0o644);
  writeOctal(h, 108, 8, 0);
  writeOctal(h, 116, 8, 0);
  writeOctal(h, 124, 12, size);
  writeOctal(h, 136, 12, mtime);
  for (let i = 148; i < 156; i++) h[i] = 0x20;
  writeString(h, 156, 1, type);
  writeString(h, 257, 6, 'ustar');
  h[262] = 0;
  writeString(h, 263, 2, '00');
  writeString(h, 345, 155, prefix);
  let sum = 0;
  for (const b of h) sum += b;
  writeOctal(h, 148, 7, sum);
  h[155] = 0x20;
  return h;
}

export function createTar(entries: ArchiveEntry[], mtime = Math.floor(Date.now() / 1000)): Uint8Array {
  const chunks: Uint8Array[] = [];
  for (const e of entries) {
    const split = splitUstarName(e.path);
    if (!split) {
      // GNU long-name extension for very long paths.
      const nameBytes = utf8Encode(e.path + '\0');
      chunks.push(header('././@LongLink', nameBytes.length, 'L', mtime));
      chunks.push(pad512(nameBytes));
      chunks.push(header(e.path.slice(0, 100), e.data.length, '0', mtime));
    } else {
      chunks.push(header(split.name, e.data.length, '0', mtime, split.prefix));
    }
    chunks.push(pad512(e.data));
  }
  chunks.push(new Uint8Array(1024));
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

function pad512(data: Uint8Array): Uint8Array {
  const size = Math.ceil(data.length / 512) * 512;
  if (size === data.length) return data;
  const out = new Uint8Array(size);
  out.set(data);
  return out;
}

function readString(buf: Uint8Array, offset: number, len: number): string {
  let end = offset;
  while (end < offset + len && buf[end] !== 0) end++;
  return utf8Decode(buf.subarray(offset, end));
}

function readOctal(buf: Uint8Array, offset: number, len: number): number {
  // Base-256 encoding for large files.
  if (buf[offset] & 0x80) {
    let n = 0;
    for (let i = offset + 1; i < offset + len; i++) n = n * 256 + buf[i];
    return n;
  }
  const s = readString(buf, offset, len).trim();
  return s ? parseInt(s, 8) : 0;
}

export function isTar(data: Uint8Array): boolean {
  if (data.length < 512) return false;
  const magic = readString(data, 257, 5);
  if (magic === 'ustar') return true;
  // Pre-POSIX tar: validate the header checksum.
  const stored = readOctal(data, 148, 8);
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 0x20 : data[i];
  return stored === sum && sum !== 256;
}

export function readTar(data: Uint8Array): ArchiveEntry[] {
  const out: ArchiveEntry[] = [];
  let o = 0;
  let longName: string | null = null;
  let paxPath: string | null = null;
  while (o + 512 <= data.length) {
    const h = data.subarray(o, o + 512);
    if (h.every((b) => b === 0)) break;
    const size = readOctal(h, 124, 12);
    const type = String.fromCharCode(h[156] || 0x30);
    const prefix = readString(h, 345, 155);
    let name = readString(h, 0, 100);
    if (prefix && readString(h, 257, 5) === 'ustar') name = `${prefix}/${name}`;
    const body = data.subarray(o + 512, Math.min(data.length, o + 512 + size));
    o += 512 + Math.ceil(size / 512) * 512;
    if (type === 'L') {
      longName = readString(body, 0, body.length);
      continue;
    }
    if (type === 'x') {
      const m = /\d+ path=([^\n]*)\n/.exec(utf8Decode(body));
      paxPath = m ? m[1] : null;
      continue;
    }
    if (type === 'g') continue;
    const fullName = paxPath ?? longName ?? name;
    longName = null;
    paxPath = null;
    if (type !== '0' && type !== '\0' && type !== '7') continue; // directories, links, devices are skipped
    const path = safeEntryPath(fullName);
    if (path) out.push({ path, data: body.slice() });
  }
  return out;
}

// ---------- ZIP / GZ ----------

/** Upper bound for expanded archive contents held in memory on a phone. */
export const MAX_EXTRACT_BYTES = 400 * 1000 * 1000;

export class ArchiveTooLargeError extends Error {
  constructor() {
    super('Archive expands beyond the on-device limit');
    this.name = 'ArchiveTooLargeError';
  }
}

export function readZip(data: Uint8Array, limit = MAX_EXTRACT_BYTES): ArchiveEntry[] {
  let total = 0;
  const files = unzipSync(data, {
    filter: (f) => {
      if (f.name.endsWith('/')) return false;
      total += f.originalSize;
      if (total > limit) throw new ArchiveTooLargeError();
      return true;
    },
  });
  const out: ArchiveEntry[] = [];
  for (const [name, content] of Object.entries(files)) {
    if (name.endsWith('/')) continue;
    const path = safeEntryPath(name);
    if (path) out.push({ path, data: content });
  }
  return out;
}

export function createZip(entries: ArchiveEntry[]): Uint8Array {
  const z: Zippable = {};
  for (const e of entries) z[uniquePath(z, e.path)] = [e.data, { level: 6 }];
  return zipSync(z);
}

function uniquePath(existing: Record<string, unknown>, path: string): string {
  if (!(path in existing)) return path;
  const dot = path.lastIndexOf('.');
  const stem = dot > path.lastIndexOf('/') ? path.slice(0, dot) : path;
  const ext = dot > path.lastIndexOf('/') ? path.slice(dot) : '';
  let i = 2;
  while (`${stem} (${i})${ext}` in existing) i++;
  return `${stem} (${i})${ext}`;
}

/** Reads any supported archive; a gzip that does not contain a tar yields one file. */
export function readArchive(format: string, data: Uint8Array, gzInnerName = 'file'): ArchiveEntry[] {
  if (format === 'zip') return readZip(data);
  if (format === 'tar') return readTar(data);
  if (format === 'gz') {
    const inner = gunzipSync(data);
    if (isTar(inner)) return readTar(inner);
    return [{ path: safeEntryPath(gzInnerName) ?? 'file', data: inner }];
  }
  throw new Error(`Unsupported archive format: ${format}`);
}

/** zip ⇄ tar ⇄ gz (gz output is .tar.gz unless the source is a single file). */
export function convertArchive(from: string, to: string, data: Uint8Array, gzInnerName = 'file'): Uint8Array {
  const entries = readArchive(from, data, gzInnerName);
  if (to === 'zip') return createZip(entries);
  if (to === 'tar') return createTar(entries);
  if (to === 'gz') return gzipSync(createTar(entries), { level: 6 });
  throw new Error(`Unsupported archive target: ${to}`);
}

/** Output extension for archive conversion: gz output is a tarball. */
export function archiveOutputExtension(to: string): string {
  return to === 'gz' ? 'tar.gz' : to;
}

/** Name of the file inside a .gz, e.g. "notes.txt.gz" → "notes.txt". */
export function gzInnerName(fileName: string): string {
  if (/\.tgz$/i.test(fileName)) return fileName.replace(/\.tgz$/i, '.tar');
  return fileName.replace(/\.gz$/i, '') || 'file';
}
