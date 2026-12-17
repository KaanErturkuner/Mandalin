import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { base64ToBytes, decodeText } from '../core/bytes';
import { detectFormat, extensionOf, mimeFor, stemOf } from '../core/formats';
import { sanitizeFileName } from '../core/naming';
import type { OutputFile, PickedFile } from '../model';

let seq = 0;
export function makeId(): string {
  seq += 1;
  return `n${Date.now().toString(36)}${seq.toString(36)}`;
}

function bucket(name: string): Directory {
  const dir = new Directory(Paths.cache, name);
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function asOutput(file: File, fallbackSize: number | null): OutputFile {
  const info = file.info();
  const format = detectFormat(file.name);
  return { uri: file.uri, name: file.name, mime: mimeFor(format), size: info.size ?? fallbackSize };
}

export async function writeBytes(filename: string, data: Uint8Array): Promise<OutputFile> {
  // expo-file-system does nothing on web; outputs become blob URLs there.
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([new Uint8Array(data)]));
    return { uri: url, name: sanitizeFileName(filename), mime: mimeFor(detectFormat(filename)), size: data.byteLength };
  }
  const file = new File(bucket('mandalin-out'), sanitizeFileName(filename));
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  await file.write(copy);
  return asOutput(file, data.byteLength);
}

export async function writeText(filename: string, text: string): Promise<OutputFile> {
  const file = new File(bucket('mandalin-out'), sanitizeFileName(filename));
  await file.write(text);
  return asOutput(file, text.length);
}

export async function writeDataUrl(filename: string, dataUrl: string): Promise<OutputFile> {
  const comma = dataUrl.indexOf(',');
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  return writeBytes(filename, base64ToBytes(b64));
}

/**
 * Output written by a native encoder. `write` receives the destination URI;
 * the file is replaced if it already exists.
 */
export async function nativeOutputFile(filename: string, write: (uri: string) => Promise<unknown>): Promise<OutputFile> {
  const file = new File(bucket('mandalin-out'), sanitizeFileName(filename));
  if (file.exists) file.delete();
  await write(file.uri);
  return asOutput(file, null);
}

/** A fresh folder in the cache for intermediate files (page renders, thumbnails). */
export function scratchDirectory(prefix: string): Directory {
  const dir = new Directory(Paths.cache, `${prefix}-${makeId()}`);
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export async function copyToOut(uri: string, filename: string): Promise<OutputFile> {
  const dest = new File(bucket('mandalin-out'), sanitizeFileName(filename));
  if (dest.exists) dest.delete();
  await new File(uri).copy(dest);
  return asOutput(dest, null);
}

export async function readBytes(uri: string): Promise<Uint8Array> {
  if (Platform.OS === 'web') return new Uint8Array(await (await fetch(uri)).arrayBuffer());
  return new File(uri).bytes();
}

export async function readTextFile(uri: string): Promise<string> {
  return decodeText(await readBytes(uri));
}

export async function dataUrlFor(uri: string, mime: string): Promise<string> {
  const b64 = await new File(uri).base64();
  return `data:${mime};base64,${b64}`;
}

export function failText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Bilinmeyen hata';
}

async function importExternal(
  uri: string,
  displayName: string,
  mimeType: string | null,
  extra: Partial<PickedFile> = {},
): Promise<PickedFile> {
  const format = detectFormat(displayName, mimeType);
  const ext = format || extensionOf(displayName) || 'bin';
  // On web the picker's blob URL is already usable; nothing to copy.
  let dest: File | null = null;
  if (Platform.OS !== 'web') {
    dest = new File(bucket('mandalin-in'), `${sanitizeFileName(stemOf(displayName) || 'dosya')}-${makeId()}.${ext}`);
    try {
      await new File(uri).copy(dest);
    } catch {
      const bytes = await new File(uri).bytes();
      await dest.write(new Uint8Array(bytes));
    }
  }
  return {
    id: makeId(),
    name: displayName,
    uri: dest ? dest.uri : uri,
    mimeType,
    size: dest?.info().size ?? extra.size ?? null,
    format,
    width: extra.width,
    height: extra.height,
    exif: extra.exif ?? null,
  };
}

export async function pickDocuments(): Promise<PickedFile[]> {
  const res = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true, type: '*/*' });
  if (res.canceled) return [];
  const out: PickedFile[] = [];
  for (const asset of res.assets) {
    out.push(await importExternal(asset.uri, asset.name, asset.mimeType ?? null, { size: asset.size ?? null }));
  }
  return out;
}

export async function pickMedia(): Promise<PickedFile[]> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error('Fotoğraflar izni verilmedi.');
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    allowsMultipleSelection: true,
    quality: 1,
    exif: true,
  });
  if (res.canceled) return [];
  const out: PickedFile[] = [];
  for (const asset of res.assets) {
    const video = asset.type === 'video';
    const name = asset.fileName || (video ? `video-${makeId()}.mp4` : `foto-${makeId()}.jpg`);
    out.push(
      await importExternal(asset.uri, name, asset.mimeType ?? null, {
        size: asset.fileSize ?? null,
        width: asset.width,
        height: asset.height,
        exif: (asset.exif as Record<string, unknown> | null) ?? null,
      }),
    );
  }
  return out;
}

export async function pickCamera(): Promise<PickedFile[]> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new Error('Kamera izni verilmedi.');
  const res = await ImagePicker.launchCameraAsync({ quality: 1, exif: true });
  if (res.canceled || !res.assets?.length) return [];
  const asset = res.assets[0];
  const name = asset.fileName || `kamera-${makeId()}.jpg`;
  return [
    await importExternal(asset.uri, name, asset.mimeType ?? 'image/jpeg', {
      size: asset.fileSize ?? null,
      width: asset.width,
      height: asset.height,
      exif: (asset.exif as Record<string, unknown> | null) ?? null,
    }),
  ];
}

const UTI: Record<string, string> = {
  'image/jpeg': 'public.jpeg',
  'image/png': 'public.png',
  'image/webp': 'org.webmproject.webp',
  'application/pdf': 'com.adobe.pdf',
  'text/plain': 'public.plain-text',
  'application/zip': 'public.zip-archive',
  'image/gif': 'com.compuserve.gif',
};

export async function shareFile(uri: string, mime: string, dialogTitle: string, name = 'Mandalin'): Promise<void> {
  // Web has no share sheet; the blob URL is downloaded directly.
  if (Platform.OS === 'web') {
    const a = document.createElement('a');
    a.href = uri;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('Paylaşım bu cihazda kullanılamıyor.');
  await Sharing.shareAsync(uri, { mimeType: mime, UTI: UTI[mime], dialogTitle });
}

export function isPhotoMime(mime: string): boolean {
  return mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp' || mime === 'image/gif';
}

export async function saveToPhotos(uri: string, mime: string): Promise<void> {
  if (!isPhotoMime(mime)) throw new Error('Fotoğraflar yalnızca görsel kaydeder.');
  let target = uri;
  if (mime === 'image/webp') {
    const jpeg = await manipulateAsync(uri, [], { format: SaveFormat.JPEG, compress: 0.92 });
    target = jpeg.uri;
  }
  const perm = await MediaLibrary.requestPermissionsAsync(true);
  if (!perm.granted) throw new Error('Fotoğraflar izni verilmedi.');
  await MediaLibrary.saveToLibraryAsync(target);
}

export function outputToPicked(file: OutputFile): PickedFile {
  return {
    id: makeId(),
    name: file.name,
    uri: file.uri,
    mimeType: file.mime,
    size: file.size,
    format: detectFormat(file.name, file.mime),
  };
}
