/**
 * Minimal, read-only image metadata parser: dimensions for JPEG/PNG/GIF/WebP/BMP
 * and the common EXIF/GPS tags of JPEG files (TIFF IFD structure), plus PNG text chunks.
 */

export interface MetadataEntry {
  key: string;
  value: string;
  group: 'file' | 'camera' | 'capture' | 'gps' | 'other';
  /** True for values that can identify a person/place (shown with a warning). */
  sensitive?: boolean;
}

export interface ImageMetadata {
  format: string | null;
  width?: number;
  height?: number;
  entries: MetadataEntry[];
  hasGps: boolean;
}

const TAGS: Record<number, [string, MetadataEntry['group'], boolean?]> = {
  0x010f: ['Make', 'camera'],
  0x0110: ['Model', 'camera'],
  0x0112: ['Orientation', 'file'],
  0x011a: ['XResolution', 'file'],
  0x011b: ['YResolution', 'file'],
  0x0131: ['Software', 'other'],
  0x0132: ['DateTime', 'capture'],
  0x013b: ['Artist', 'other', true],
  0x8298: ['Copyright', 'other'],
  0x010e: ['ImageDescription', 'other'],
  0x829a: ['ExposureTime', 'capture'],
  0x829d: ['FNumber', 'capture'],
  0x8822: ['ExposureProgram', 'capture'],
  0x8827: ['ISO', 'capture'],
  0x9003: ['DateTimeOriginal', 'capture'],
  0x9004: ['DateTimeDigitized', 'capture'],
  0x9010: ['OffsetTime', 'capture'],
  0x9201: ['ShutterSpeedValue', 'capture'],
  0x9202: ['ApertureValue', 'capture'],
  0x9204: ['ExposureBias', 'capture'],
  0x9207: ['MeteringMode', 'capture'],
  0x9209: ['Flash', 'capture'],
  0x920a: ['FocalLength', 'capture'],
  0xa002: ['PixelXDimension', 'file'],
  0xa003: ['PixelYDimension', 'file'],
  0xa405: ['FocalLengthIn35mm', 'capture'],
  0xa432: ['LensSpecification', 'camera'],
  0xa433: ['LensMake', 'camera'],
  0xa434: ['LensModel', 'camera'],
  0xa431: ['BodySerialNumber', 'camera', true],
  0xa420: ['ImageUniqueID', 'other', true],
  0xa001: ['ColorSpace', 'file'],
  0xa402: ['ExposureMode', 'capture'],
  0xa403: ['WhiteBalance', 'capture'],
};

const GPS_TAGS: Record<number, string> = {
  0x0001: 'GPSLatitudeRef',
  0x0002: 'GPSLatitude',
  0x0003: 'GPSLongitudeRef',
  0x0004: 'GPSLongitude',
  0x0005: 'GPSAltitudeRef',
  0x0006: 'GPSAltitude',
  0x0007: 'GPSTimeStamp',
  0x0011: 'GPSImgDirection',
  0x001d: 'GPSDateStamp',
};

type Raw = string | number | number[];

function readTiff(view: DataView, tiffStart: number, length: number): { tags: Map<string, Raw>; gps: Map<string, Raw> } {
  const tags = new Map<string, Raw>();
  const gps = new Map<string, Raw>();
  const end = tiffStart + length;
  const order = view.getUint16(tiffStart);
  const little = order === 0x4949;
  if (!little && order !== 0x4d4d) return { tags, gps };
  const u16 = (o: number) => view.getUint16(o, little);
  const u32 = (o: number) => view.getUint32(o, little);
  const i32 = (o: number) => view.getInt32(o, little);
  const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

  const readValue = (entry: number): Raw | undefined => {
    const type = u16(entry + 2);
    const count = u32(entry + 4);
    const size = (TYPE_SIZE[type] ?? 0) * count;
    if (size === 0 || count > 4096) return undefined;
    const valueOffset = size <= 4 ? entry + 8 : tiffStart + u32(entry + 8);
    if (valueOffset < tiffStart || valueOffset + size > end) return undefined;
    switch (type) {
      case 2: {
        let s = '';
        for (let k = 0; k < count; k++) {
          const c = view.getUint8(valueOffset + k);
          if (c === 0) break;
          s += String.fromCharCode(c);
        }
        return s.trim();
      }
      case 1:
      case 7: {
        const arr: number[] = [];
        for (let k = 0; k < Math.min(count, 64); k++) arr.push(view.getUint8(valueOffset + k));
        return count === 1 ? arr[0] : arr;
      }
      case 3: {
        const arr: number[] = [];
        for (let k = 0; k < count; k++) arr.push(u16(valueOffset + 2 * k));
        return count === 1 ? arr[0] : arr;
      }
      case 4:
      case 9: {
        const arr: number[] = [];
        for (let k = 0; k < count; k++) arr.push(type === 4 ? u32(valueOffset + 4 * k) : i32(valueOffset + 4 * k));
        return count === 1 ? arr[0] : arr;
      }
      case 5:
      case 10: {
        const arr: number[] = [];
        for (let k = 0; k < count; k++) {
          const num = type === 5 ? u32(valueOffset + 8 * k) : i32(valueOffset + 8 * k);
          const den = type === 5 ? u32(valueOffset + 8 * k + 4) : i32(valueOffset + 8 * k + 4);
          arr.push(den === 0 ? 0 : num / den);
        }
        return count === 1 ? arr[0] : arr;
      }
    }
    return undefined;
  };

  const visited = new Set<number>();
  const walk = (ifdOffset: number, target: Map<string, Raw>, names: Record<number, string | [string, unknown, unknown?]>) => {
    const ifd = tiffStart + ifdOffset;
    if (visited.has(ifd) || ifd + 2 > end) return;
    visited.add(ifd);
    const n = u16(ifd);
    for (let k = 0; k < n; k++) {
      const entry = ifd + 2 + k * 12;
      if (entry + 12 > end) break;
      const tag = u16(entry);
      if (tag === 0x8769 || tag === 0x8825) {
        const sub = u32(entry + 8);
        if (tag === 0x8769) walk(sub, tags, TAGS);
        else walk(sub, gps, GPS_TAGS);
        continue;
      }
      const def = names[tag];
      if (!def) continue;
      const name = typeof def === 'string' ? def : def[0];
      const v = readValue(entry);
      if (v !== undefined) target.set(name, v);
    }
  };
  walk(u32(tiffStart + 4), tags, TAGS);
  return { tags, gps };
}

function dms(v: Raw | undefined, ref: Raw | undefined): number | null {
  if (!Array.isArray(v) || v.length < 3) return null;
  const deg = v[0] + v[1] / 60 + v[2] / 3600;
  return ref === 'S' || ref === 'W' ? -deg : deg;
}

const ORIENTATION: Record<number, string> = {
  1: 'Normal', 2: 'Mirrored', 3: '180°', 4: 'Mirrored 180°', 5: 'Mirrored 90° CCW', 6: '90° CW', 7: 'Mirrored 90° CW', 8: '90° CCW',
};

function formatValue(key: string, v: Raw): string {
  if (key === 'ExposureTime' && typeof v === 'number') return v > 0 && v < 1 ? `1/${Math.round(1 / v)} s` : `${v} s`;
  if (key === 'FNumber' && typeof v === 'number') return `ƒ/${v.toFixed(1)}`;
  if (key === 'FocalLength' && typeof v === 'number') return `${v.toFixed(1)} mm`;
  if (key === 'FocalLengthIn35mm' && typeof v === 'number') return `${v} mm`;
  if (key === 'Orientation' && typeof v === 'number') return ORIENTATION[v] ?? String(v);
  if (key === 'Flash' && typeof v === 'number') return v & 1 ? 'Fired' : 'Off';
  if (Array.isArray(v)) return v.map((x) => (Number.isInteger(x) ? String(x) : x.toFixed(2))).join(', ');
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  return v;
}

export function sniffImageFormat(b: Uint8Array): string | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'gif';
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
  if (b.length >= 2 && b[0] === 0x42 && b[1] === 0x4d) return 'bmp';
  if (b.length >= 12 && ascii(b, 4, 4) === 'ftyp') {
    const brand = ascii(b, 8, 4);
    if (brand.startsWith('avi')) return 'avif';
    if (/^(heic|heix|hevc|mif1|msf1)$/.test(brand)) return 'heic';
  }
  if (b.length >= 4 && ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a) || (b[0] === 0x4d && b[1] === 0x4d && b[3] === 0x2a))) return 'tiff';
  if (b.length >= 5 && ascii(b, 0, 5) === '%PDF-') return 'pdf';
  return null;
}

function ascii(b: Uint8Array, start: number, len: number): string {
  let s = '';
  for (let i = start; i < Math.min(b.length, start + len); i++) s += String.fromCharCode(b[i]);
  return s;
}

export function parseImageMetadata(bytes: Uint8Array): ImageMetadata {
  const format = sniffImageFormat(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const result: ImageMetadata = { format, entries: [], hasGps: false };
  try {
    if (format === 'jpg') parseJpeg(view, bytes, result);
    else if (format === 'png') parsePng(view, bytes, result);
    else if (format === 'gif' && bytes.length >= 10) {
      result.width = view.getUint16(6, true);
      result.height = view.getUint16(8, true);
    } else if (format === 'webp') parseWebp(view, bytes, result);
    else if (format === 'bmp' && bytes.length >= 26) {
      result.width = view.getInt32(18, true);
      result.height = Math.abs(view.getInt32(22, true));
    } else if (format === 'tiff') addTiff(view, 0, bytes.length, result);
  } catch {
    // Truncated or unusual files still return what was parsed so far.
  }
  return result;
}

function addTiff(view: DataView, start: number, length: number, result: ImageMetadata) {
  const { tags, gps } = readTiff(view, start, length);
  for (const [key, v] of tags) {
    const def = Object.values(TAGS).find((d) => d[0] === key);
    result.entries.push({ key, value: formatValue(key, v), group: def?.[1] ?? 'other', sensitive: def?.[2] });
  }
  if (gps.size > 0) {
    result.hasGps = true;
    const lat = dms(gps.get('GPSLatitude'), gps.get('GPSLatitudeRef'));
    const lon = dms(gps.get('GPSLongitude'), gps.get('GPSLongitudeRef'));
    if (lat != null && lon != null) {
      result.entries.push({ key: 'GPSPosition', value: `${lat.toFixed(6)}, ${lon.toFixed(6)}`, group: 'gps', sensitive: true });
    }
    const alt = gps.get('GPSAltitude');
    if (typeof alt === 'number') {
      result.entries.push({ key: 'GPSAltitude', value: `${gps.get('GPSAltitudeRef') === 1 ? '-' : ''}${alt.toFixed(1)} m`, group: 'gps', sensitive: true });
    }
    const date = gps.get('GPSDateStamp');
    if (typeof date === 'string') result.entries.push({ key: 'GPSDateStamp', value: date, group: 'gps', sensitive: true });
  }
}

function parseJpeg(view: DataView, bytes: Uint8Array, result: ImageMetadata) {
  let o = 2;
  while (o + 4 <= bytes.length) {
    if (bytes[o] !== 0xff) {
      o++;
      continue;
    }
    const marker = bytes[o + 1];
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01 || marker === 0xff) {
      o += marker === 0xff ? 1 : 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) break;
    const len = view.getUint16(o + 2);
    const seg = o + 4;
    if (marker === 0xe1 && ascii(bytes, seg, 4) === 'Exif') {
      addTiff(view, seg + 6, len - 8, result);
    } else if (marker === 0xe1 && ascii(bytes, seg, 28).startsWith('http://ns.adobe.com/xap/1.0/')) {
      result.entries.push({ key: 'XMP', value: `${len - 31} B`, group: 'other' });
    } else if (marker === 0xfe) {
      result.entries.push({ key: 'Comment', value: ascii(bytes, seg, Math.min(len - 2, 200)), group: 'other' });
    } else if (marker === 0xe2 && ascii(bytes, seg, 11) === 'ICC_PROFILE') {
      if (!result.entries.some((e) => e.key === 'ICCProfile')) result.entries.push({ key: 'ICCProfile', value: 'Embedded', group: 'file' });
    } else if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
      result.height = view.getUint16(seg + 1);
      result.width = view.getUint16(seg + 3);
    }
    o = seg + len - 2;
  }
}

function parsePng(view: DataView, bytes: Uint8Array, result: ImageMetadata) {
  result.width = view.getUint32(16);
  result.height = view.getUint32(20);
  let o = 8;
  while (o + 12 <= bytes.length) {
    const len = view.getUint32(o);
    const type = ascii(bytes, o + 4, 4);
    const data = o + 8;
    if (type === 'tEXt' || type === 'iTXt') {
      const raw = bytes.subarray(data, Math.min(bytes.length, data + len));
      const zero = raw.indexOf(0);
      if (zero > 0) {
        const key = ascii(raw, 0, zero);
        let rest = raw.subarray(zero + 1);
        if (type === 'iTXt') {
          // compression flag, method, language tag \0, translated keyword \0
          rest = rest.subarray(2);
          for (let k = 0; k < 2; k++) {
            const z = rest.indexOf(0);
            rest = z >= 0 ? rest.subarray(z + 1) : rest;
          }
        }
        const value = ascii(rest, 0, Math.min(rest.length, 200));
        result.entries.push({ key, value: key === 'XML:com.adobe.xmp' ? `${rest.length} B` : value, group: 'other' });
      }
    } else if (type === 'eXIf') {
      addTiff(view, data, len, result);
    } else if (type === 'iCCP') {
      result.entries.push({ key: 'ICCProfile', value: 'Embedded', group: 'file' });
    } else if (type === 'IEND') break;
    o = data + len + 4;
  }
}

function parseWebp(view: DataView, bytes: Uint8Array, result: ImageMetadata) {
  let o = 12;
  while (o + 8 <= bytes.length) {
    const type = ascii(bytes, o, 4);
    const len = view.getUint32(o + 4, true);
    const data = o + 8;
    if (type === 'VP8X') {
      result.width = 1 + (bytes[data + 4] | (bytes[data + 5] << 8) | (bytes[data + 6] << 16));
      result.height = 1 + (bytes[data + 7] | (bytes[data + 8] << 8) | (bytes[data + 9] << 16));
    } else if (type === 'VP8 ' && result.width == null) {
      result.width = view.getUint16(data + 6, true) & 0x3fff;
      result.height = view.getUint16(data + 8, true) & 0x3fff;
    } else if (type === 'VP8L' && result.width == null) {
      const b = view.getUint32(data + 1, true);
      result.width = (b & 0x3fff) + 1;
      result.height = ((b >> 14) & 0x3fff) + 1;
    } else if (type === 'EXIF') {
      const start = ascii(bytes, data, 4) === 'Exif' ? data + 6 : data;
      addTiff(view, start, len - (start - data), result);
    } else if (type === 'XMP ') {
      result.entries.push({ key: 'XMP', value: `${len} B`, group: 'other' });
    }
    o = data + len + (len & 1);
  }
}

/** Normalizes the `exif` dictionary returned by expo-image-picker into entries. */
export function entriesFromPickerExif(exif: Record<string, unknown> | null | undefined): MetadataEntry[] {
  if (!exif) return [];
  const out: MetadataEntry[] = [];
  const visit = (obj: Record<string, unknown>, prefix: string) => {
    for (const [k, v] of Object.entries(obj)) {
      if (v == null) continue;
      const key = prefix ? `${prefix}.${k}` : k;
      if (typeof v === 'object' && !Array.isArray(v)) visit(v as Record<string, unknown>, k.replace(/[{}]/g, ''));
      else {
        const isGps = /gps/i.test(key);
        out.push({
          key,
          value: Array.isArray(v) ? v.join(', ') : String(v),
          group: isGps ? 'gps' : /make|model|lens/i.test(k) ? 'camera' : /date|exposure|iso|fnumber|focal|flash/i.test(k) ? 'capture' : 'other',
          sensitive: isGps || /serial|artist|owner/i.test(k),
        });
      }
    }
  };
  visit(exif, '');
  return out;
}
