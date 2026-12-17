import { detectFormat, kindOf, normalizeFormat } from './formats';
import {
  ALL_TOOL_IDS,
  NASHI_CONVERSION_MATRIX,
  NASHI_MULTIPLETOOLS,
  NASHI_SINGLETOOLS,
  type ToolId,
} from './nashiCatalog';

export type { ToolId } from './nashiCatalog';
export { ALL_TOOL_IDS } from './nashiCatalog';

export type Lang = 'tr' | 'en';
export type Localized = { tr: string; en: string };

/** How a tool / route behaves on iPhone/iPad (native iOS build). */
export type Availability = 'ready' | 'partial' | 'missing';

/** Exact label for tools and routes the iOS build cannot run yet. */
export const MISSING_ON_DEVICE = 'Bu cihazda henüz yok';

export interface ToolInfo {
  id: ToolId;
  /** Short glyph shown on the wheel and catalog cards. */
  glyph: string;
  name: Localized;
  group: 'image' | 'pdf' | 'video' | 'audio' | 'archive' | 'qr';
}

// Turkish names are Nashi's own tr.lproj strings.
export const TOOLS: Record<ToolId, ToolInfo> = {
  compress: { id: 'compress', glyph: '⇲', group: 'image', name: { tr: 'Sıkıştır', en: 'Compress' } },
  removeMetadata: { id: 'removeMetadata', glyph: '🏷', group: 'image', name: { tr: 'Meta Veriler', en: 'Metadata' } },
  editImage: { id: 'editImage', glyph: '🎚', group: 'image', name: { tr: 'Fotoğrafı Düzenle', en: 'Edit Photo' } },
  annotateImage: { id: 'annotateImage', glyph: '✎', group: 'image', name: { tr: 'Fotoğrafı İşaretle', en: 'Annotate Photo' } },
  frameImage: { id: 'frameImage', glyph: '🖼', group: 'image', name: { tr: 'Arka Plan Ekle', en: 'Add BG' } },
  cropImage: { id: 'cropImage', glyph: '⌗', group: 'image', name: { tr: 'Görseli Kırp', en: 'Crop Image' } },
  normalizeAudio: { id: 'normalizeAudio', glyph: '〰', group: 'audio', name: { tr: 'Ses Düzeyini Eşitle', en: 'Normalize Volume' } },
  muteVideo: { id: 'muteVideo', glyph: '🔇', group: 'video', name: { tr: 'Sesi Kaldır', en: 'Remove Audio' } },
  trimVideo: { id: 'trimVideo', glyph: '✂', group: 'video', name: { tr: 'Videoyu Kısalt', en: 'Trim Video' } },
  splitPDF: { id: 'splitPDF', glyph: '⫼', group: 'pdf', name: { tr: "PDF'yi Böl", en: 'Split PDF' } },
  organizePDF: { id: 'organizePDF', glyph: '▦', group: 'pdf', name: { tr: "PDF'yi Düzenle", en: 'Organize PDF' } },
  extractArchive: { id: 'extractArchive', glyph: '🗃', group: 'archive', name: { tr: 'Arşivi Aç', en: 'Extract Archive' } },
  createPDF: { id: 'createPDF', glyph: '📄', group: 'pdf', name: { tr: 'PDF Oluştur', en: 'Create PDF' } },
  mergePDF: { id: 'mergePDF', glyph: '⧉', group: 'pdf', name: { tr: "PDF'leri Birleştir", en: 'Merge PDFs' } },
  cropVideo: { id: 'cropVideo', glyph: '⌗', group: 'video', name: { tr: 'Videoyu Kırp', en: 'Crop Video' } },
  changeVideoSpeed: { id: 'changeVideoSpeed', glyph: '⏩', group: 'video', name: { tr: 'Video Hızını Değiştir', en: 'Change Video Speed' } },
  joinVideos: { id: 'joinVideos', glyph: '🎞', group: 'video', name: { tr: 'Videoları Birleştir', en: 'Join Videos' } },
  videoSnapshots: { id: 'videoSnapshots', glyph: '📷', group: 'video', name: { tr: 'Videodan Kare Al', en: 'Video Snapshots' } },
  splitVideo: { id: 'splitVideo', glyph: '🎬', group: 'video', name: { tr: 'Videoyu Böl', en: 'Split Video' } },
  audioToVideo: { id: 'audioToVideo', glyph: '📊', group: 'audio', name: { tr: 'Sesi Görselleştir', en: 'Audio Visualizer' } },
  trimAudio: { id: 'trimAudio', glyph: '✂', group: 'audio', name: { tr: 'Sesi Kırp', en: 'Trim Audio' } },
  audioChannels: { id: 'audioChannels', glyph: '🎧', group: 'audio', name: { tr: 'Ses Kanallarını Dönüştür', en: 'Convert Audio Channels' } },
  createCollage: { id: 'createCollage', glyph: '▤', group: 'image', name: { tr: 'Kolaj Oluştur', en: 'Create Collage' } },
  redactImage: { id: 'redactImage', glyph: '▮', group: 'image', name: { tr: 'Fotoğrafı Sansürle', en: 'Redact Photo' } },
  redactVideo: { id: 'redactVideo', glyph: '▮', group: 'video', name: { tr: 'Videoyu Sansürle', en: 'Redact Video' } },
  redactAudio: { id: 'redactAudio', glyph: '📢', group: 'audio', name: { tr: 'Sese Bip Ekle', en: 'Bleep Audio' } },
  readQRCode: { id: 'readQRCode', glyph: '▣', group: 'qr', name: { tr: 'QR Kodlarını Oku', en: 'Read QR Codes' } },
  bookletPDF: { id: 'bookletPDF', glyph: '📖', group: 'pdf', name: { tr: 'Kitapçığa Dönüştür', en: 'Make Booklet' } },
};

export const REASONS = {
  nativeLater: {
    tr: 'Bu araç için iOS yerel motoru henüz eklenmedi; sonraki sürümde gelecek.',
    en: 'The native iOS engine for this tool is not added yet; it is planned for a later release.',
  },
  container: {
    tr: 'iPhone ve iPad bu biçimi okuyamıyor (MKV, WebM, AVI, WMV, OGG, Opus, WMA).',
    en: 'iPhone and iPad cannot read this format with AVFoundation (MKV, WebM, AVI, WMV, OGG, Opus, WMA).',
  },
  audioWrite: {
    tr: 'iOS ses dosyasını yalnızca M4A (AAC) olarak yazabiliyor; MP3, WAV, FLAC, AIFF, OGG yazılamıyor.',
    en: 'iOS can only write audio as M4A (AAC); MP3, WAV, FLAC, AIFF and OGG cannot be written.',
  },
  office: {
    tr: 'Office/Pages/EPUB dönüşümü masaüstü belge motoru gerektirir.',
    en: 'Office/Pages/EPUB conversion needs a desktop document engine.',
  },
  pdfCompress: {
    tr: 'PDF içindeki görselleri yeniden sıkıştırmak masaüstü PDF motoru gerektirir.',
    en: 'Recompressing images inside a PDF needs a desktop PDF engine.',
  },
  imageEncoder: {
    tr: 'Bu formatta kaydetme henüz sunulmuyor (yalnızca JPG, PNG, WebP).',
    en: 'Saving in this format is not offered yet (only JPG, PNG and WebP).',
  },
  rar: {
    tr: 'RAR açmak için kapalı kaynak unrar motoru gerekir.',
    en: 'RAR needs the proprietary unrar engine.',
  },
  animatedGif: {
    tr: 'Animasyonlu GIF kareleri yeniden kodlanamıyor.',
    en: 'Animated GIF frames cannot be re-encoded.',
  },
  noRoute: {
    tr: 'Bu dönüşüm yolu mobilde henüz yok.',
    en: 'This route is not available on mobile yet.',
  },
  webDownload: {
    tr: 'Web/sosyal medya indirme bilinçli olarak mobil sürüme eklenmedi.',
    en: 'Web/social media downloading is intentionally not included.',
  },
} satisfies Record<string, Localized>;

export type ReasonKey = keyof typeof REASONS;

export interface ToolStatus {
  availability: Availability;
  reason?: ReasonKey;
  /** Extra notes for partial support. */
  note?: Localized;
}

const IMAGE_EDITABLE = new Set(['jpg', 'png', 'webp', 'heic', 'tiff', 'bmp', 'avif']);
/** Video containers AVFoundation reads and writes on iPhone and iPad. */
const VIDEO_NATIVE = new Set(['mp4', 'mov']);
/** Audio inputs AVFoundation decodes. Output is always M4A (AAC). */
const AUDIO_NATIVE = new Set(['m4a', 'mp3', 'wav', 'flac', 'aiff']);

/** Availability of a tool for a specific input format on iPhone/iPad. */
export function toolStatus(tool: ToolId, format?: string): ToolStatus {
  const f = format ? normalizeFormat(format) : '';
  const isVideo = VIDEO_NATIVE.has(f);
  const isAudio = AUDIO_NATIVE.has(f);
  switch (tool) {
    case 'compress':
      if (!f || IMAGE_EDITABLE.has(f)) return { availability: 'ready' };
      if (f === 'pdf') return { availability: 'missing', reason: 'pdfCompress' };
      if (isVideo) {
        return {
          availability: 'ready',
          note: { tr: 'Kalite ve çözünürlük seçilir. Çıktı MP4 veya MOV olur.', en: 'Pick quality and resolution. Output is MP4 or MOV.' },
        };
      }
      if (isAudio) {
        return {
          availability: 'ready',
          note: { tr: 'Ses M4A (AAC) olarak yeniden kaydedilir.', en: 'Audio is re-saved as M4A (AAC).' },
        };
      }
      if (f === 'gif') return { availability: 'missing', reason: 'animatedGif' };
      return { availability: 'missing', reason: 'container' };
    case 'removeMetadata':
      if (!f || IMAGE_EDITABLE.has(f) || f === 'pdf') return { availability: 'ready' };
      if (f === 'gif') return { availability: 'missing', reason: 'animatedGif' };
      return { availability: 'missing', reason: 'nativeLater' };
    case 'editImage':
      return {
        availability: 'partial',
        note: {
          tr: 'Döndür, çevir, yeniden boyutlandır ve format değiştir. Renk ayarları henüz yok.',
          en: 'Rotate, flip, resize and change format. Color adjustments are not available yet.',
        },
      };
    case 'annotateImage':
    case 'redactImage':
      return {
        availability: 'ready',
        note: {
          tr: 'Parmakla çizilir. Çıktı uzun kenarı en fazla 2048 piksel olacak şekilde kaydedilir.',
          en: 'Drawn with a finger. Output long side is capped at 2048 pixels.',
        },
      };
    case 'frameImage':
    case 'cropImage':
    case 'createCollage':
    case 'createPDF':
    case 'splitPDF':
    case 'organizePDF':
    case 'mergePDF':
    case 'videoSnapshots':
    case 'readQRCode':
      return { availability: 'ready' };
    case 'extractArchive':
      if (f === 'rar') return { availability: 'missing', reason: 'rar' };
      return { availability: 'ready' };
    case 'muteVideo':
    case 'trimVideo':
    case 'joinVideos':
      if (!f || isVideo) return { availability: 'ready', note: videoNote(tool) };
      return { availability: 'missing', reason: 'container' };
    case 'trimAudio':
      if (!f || isAudio) {
        return { availability: 'ready', note: { tr: 'Kırpılan ses M4A (AAC) olarak kaydedilir.', en: 'Trimmed audio is saved as M4A (AAC).' } };
      }
      return { availability: 'missing', reason: 'container' };
    case 'changeVideoSpeed':
    case 'splitVideo':
    case 'redactVideo':
      if (!f || isVideo) return { availability: 'ready', note: videoEditNote(tool) };
      return { availability: 'missing', reason: 'container' };
    case 'bookletPDF':
      if (!f || f === 'pdf') {
        return { availability: 'ready', note: { tr: 'A4 yatay sayfaya iki A5 yan yana. Arka yüzler çevrilip basılır, ortadan katlanır.', en: 'Two A5 pages side by side on landscape A4. Print the back sides flipped, then fold in half.' } };
      }
      return { availability: 'missing', reason: 'noRoute' };
    case 'normalizeAudio':
    case 'cropVideo':
    case 'audioToVideo':
    case 'audioChannels':
    case 'redactAudio':
      return { availability: 'missing', reason: 'nativeLater' };
    default: {
      const never: never = tool;
      return never;
    }
  }
}

function videoEditNote(tool: ToolId): Localized {
  if (tool === 'changeVideoSpeed') {
    return { tr: '0,25x ile 4x arası. Ses perdesi korunur. Çıktı yeniden kodlanır.', en: '0.25x to 4x. Pitch is kept. Output is re-encoded.' };
  }
  if (tool === 'splitVideo') {
    return { tr: 'Bölme noktaları seçilir; her parça ayrı bir video olur.', en: 'Pick cut points; each part becomes its own video.' };
  }
  return {
    tr: 'Parmakla bir alan seçilir; alan tüm videoda siyaha boyanır veya bulanıklaştırılır.',
    en: 'Draw a box with your finger; it is blacked out or blurred for the whole clip.',
  };
}

function videoNote(tool: ToolId): Localized | undefined {
  if (tool === 'muteVideo') return { tr: 'Görüntü korunur, ses kaldırılır.', en: 'Video is kept, audio is removed.' };
  if (tool === 'joinVideos') return { tr: 'Seçilen videolar sırayla birleştirilir.', en: 'Selected videos are joined in order.' };
  return { tr: 'Başlangıç ve bitiş seçilir. Çıktı MP4 veya MOV olur.', en: 'Pick start and end. Output is MP4 or MOV.' };
}

/** Catalog-wide status (used on the tool catalog screen, independent of a file). */
export function catalogStatus(tool: ToolId): ToolStatus {
  return toolStatus(tool, TOOLS[tool].group === 'image' ? 'jpg' : TOOLS[tool].group === 'pdf' ? 'pdf' : TOOLS[tool].group === 'archive' ? 'zip' : TOOLS[tool].group === 'video' ? 'mp4' : TOOLS[tool].group === 'audio' ? 'mp3' : undefined);
}

export type Engine = 'image' | 'svg' | 'imagePdf' | 'pdfExport' | 'textPdf' | 'text' | 'table' | 'subtitle' | 'archive' | 'media';

export type RouteStatus =
  | { ok: true; engine: Engine }
  | { ok: false; reason: ReasonKey };

const RASTER_IN = new Set(['jpg', 'png', 'webp', 'heic', 'tiff', 'bmp', 'avif', 'gif']);
/** Raster outputs. heic, tiff and bmp are written natively with ImageIO (BMP by hand). */
const RASTER_OUT = new Set(['jpg', 'png', 'webp', 'heic', 'tiff', 'bmp']);
/** PDF sources: one image per page (PNG/JPG), or one image per slide/page (PPTX/DOCX). */
const PDF_EXPORT = new Set(['png', 'jpg', 'pptx', 'docx']);
const TEXT_IN = new Set(['txt', 'md', 'html']);
/** Audio outputs AVFoundation cannot write (only M4A/AAC is exported). */
const AUDIO_UNWRITABLE = new Set(['mp3', 'wav', 'flac', 'ogg', 'opus', 'aiff', 'wma']);
/** Containers iPhone and iPad cannot decode with AVFoundation. */
const UNREADABLE = new Set(['mkv', 'webm', 'avi', 'wmv', 'ogg', 'opus', 'wma']);

/** Whether Mandalin can perform a conversion route on-device. */
export function routeStatus(fromFormat: string, toFormat: string): RouteStatus {
  const from = normalizeFormat(fromFormat);
  const to = normalizeFormat(toFormat);
  const fromKind = kindOf(from);
  if (from === to) return { ok: false, reason: 'noRoute' };

  if (from === 'svg') {
    if (RASTER_OUT.has(to)) return { ok: true, engine: 'svg' };
    if (to === 'pdf') return { ok: true, engine: 'imagePdf' };
    return { ok: false, reason: 'imageEncoder' };
  }
  if (VIDEO_NATIVE.has(from)) {
    if (VIDEO_NATIVE.has(to) || to === 'm4a' || to === 'gif') return { ok: true, engine: 'media' };
    if (UNREADABLE.has(to) || to === 'mkv' || to === 'webm' || to === 'avi' || to === 'wmv') return { ok: false, reason: 'container' };
    if (AUDIO_UNWRITABLE.has(to)) return { ok: false, reason: 'audioWrite' };
    return { ok: false, reason: 'noRoute' };
  }
  if (AUDIO_NATIVE.has(from)) {
    if (to === 'm4a') return { ok: true, engine: 'media' };
    if (AUDIO_UNWRITABLE.has(to)) return { ok: false, reason: 'audioWrite' };
    return { ok: false, reason: 'noRoute' };
  }
  if (RASTER_IN.has(from)) {
    if (RASTER_OUT.has(to)) return { ok: true, engine: 'image' };
    if (to === 'pdf') return { ok: true, engine: 'imagePdf' };
    if (fromKind === 'image' && (kindOf(to) === 'video' || kindOf(to) === 'audio')) return { ok: false, reason: 'noRoute' };
    return { ok: false, reason: 'imageEncoder' };
  }
  if (fromKind === 'audio' || fromKind === 'video') return { ok: false, reason: 'container' };
  if (from === 'pdf') {
    if (PDF_EXPORT.has(to)) return { ok: true, engine: 'pdfExport' };
    return { ok: false, reason: 'noRoute' };
  }

  if (TEXT_IN.has(from)) {
    if (to === 'pdf') return { ok: true, engine: 'textPdf' };
    if (from !== 'html' && (to === 'txt' || to === 'md' || to === 'html')) return { ok: true, engine: 'text' };
    return { ok: false, reason: 'office' };
  }
  if (from === 'csv' || from === 'tsv') {
    if (to === 'csv' || to === 'tsv') return { ok: true, engine: 'table' };
    if (to === 'pdf') return { ok: true, engine: 'textPdf' };
    return { ok: false, reason: 'office' };
  }
  if (from === 'srt' || from === 'vtt') {
    if (to === 'srt' || to === 'vtt' || to === 'txt') return { ok: true, engine: 'subtitle' };
    return { ok: false, reason: 'noRoute' };
  }
  if (from === 'zip' || from === 'tar' || from === 'gz') {
    if (to === 'zip' || to === 'tar' || to === 'gz') return { ok: true, engine: 'archive' };
    return { ok: false, reason: 'noRoute' };
  }
  if (from === 'rar') return { ok: false, reason: 'rar' };
  return { ok: false, reason: 'office' };
}

export interface Destination {
  format: string;
  status: RouteStatus;
}

export interface ToolChoice {
  id: ToolId;
  status: ToolStatus;
}

export interface Capabilities {
  formats: string[];
  multiple: boolean;
  destinations: Destination[];
  tools: ToolChoice[];
}

function intersect<T>(lists: readonly (readonly T[])[]): T[] {
  if (lists.length === 0) return [];
  const [first, ...rest] = lists;
  return first.filter((x) => rest.every((l) => l.includes(x)));
}

/**
 * Mirrors `nashi-cli capabilities <format> [--multiple]`, extended to mixed
 * selections (intersection) and annotated with mobile availability.
 */
export function capabilities(formatsIn: readonly string[]): Capabilities {
  const formats = Array.from(new Set(formatsIn.map(normalizeFormat).filter(Boolean)));
  const multiple = formatsIn.length > 1;
  const destLists = formats.map((f) => NASHI_CONVERSION_MATRIX[f] ?? []);
  // AVIF is hidden: ImageIO write support on iOS 17+ could not be confirmed for the 16.4 target.
  const destinations = intersect(destLists).filter((to) => to !== 'avif').map((to) => {
    // A route is only available when every selected format supports it.
    const statuses = formats.map((from) => routeStatus(from, to));
    const failed = statuses.find((s) => !s.ok);
    return { format: to, status: failed ?? statuses[0] };
  });

  const table = multiple ? NASHI_MULTIPLETOOLS : NASHI_SINGLETOOLS;
  let toolIds = intersect(formats.map((f) => table[f] ?? []));
  // Nashi offers QR reading for images; mobile adds it to every raster selection.
  if (formats.length > 0 && formats.every((f) => RASTER_IN.has(f) && f !== 'gif') && !toolIds.includes('readQRCode')) {
    toolIds = [...toolIds, 'readQRCode'];
  }
  // Mobile also accepts multiple images for collage/PDF even when formats are mixed.
  if (multiple && formats.length > 1 && formats.every((f) => RASTER_IN.has(f) || f === 'svg')) {
    for (const id of ['createPDF', 'createCollage'] as const) if (!toolIds.includes(id)) toolIds.push(id);
  }
  // Two or more images of the same kind: Nashi multi tools apply.
  const tools = toolIds.map((id) => ({
    id,
    status: worstStatus(formats.map((f) => toolStatus(id, f))),
  }));
  return { formats, multiple, destinations, tools };
}

function worstStatus(list: ToolStatus[]): ToolStatus {
  const order: Availability[] = ['missing', 'partial', 'ready'];
  for (const a of order) {
    const hit = list.find((s) => s.availability === a);
    if (hit) return hit;
  }
  return { availability: 'ready' };
}

export function capabilitiesForNames(names: readonly { name: string; mimeType?: string | null }[]): Capabilities {
  return capabilities(names.map((n) => detectFormat(n.name, n.mimeType)));
}

export function isRouteReady(from: string, to: string): boolean {
  return routeStatus(from, to).ok;
}

/** Tool ids grouped for the catalog screen, preserving Nashi order. */
export function catalogGroups(): { group: ToolInfo['group']; tools: ToolId[] }[] {
  const order: ToolInfo['group'][] = ['image', 'pdf', 'qr', 'archive', 'video', 'audio'];
  return order.map((group) => ({ group, tools: ALL_TOOL_IDS.filter((id) => TOOLS[id].group === group) }));
}

export function countByAvailability(): Record<Availability, number> {
  const out: Record<Availability, number> = { ready: 0, partial: 0, missing: 0 };
  for (const id of ALL_TOOL_IDS) out[catalogStatus(id).availability]++;
  return out;
}

export { NASHI_CONVERSION_MATRIX };
