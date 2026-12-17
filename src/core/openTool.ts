import { catalogStatus, MISSING_ON_DEVICE, REASONS, routeStatus, TOOLS, toolStatus, type Engine, type ToolId } from './catalog';
import { kindOf } from './formats';

export type EditorRoute =
  | { screen: 'edit'; intent: 'edit' | 'compress' | 'convert'; format?: string }
  | { screen: 'crop' }
  | { screen: 'annotate'; redact: boolean }
  | { screen: 'frame' }
  | { screen: 'collage' }
  | { screen: 'metadata' }
  | { screen: 'pdf'; mode: 'create' | 'merge' | 'split' | 'organize' }
  | { screen: 'archive' }
  | { screen: 'snapshot' }
  | { screen: 'qrFiles' }
  | { screen: 'media'; op: MediaOp; format?: string }
  | { screen: 'videoEdit'; op: VideoEditOp }
  | { screen: 'pdfExport'; format: PdfExportFormat };

/** Timeline and frame-based video tools (trim, speed, split, redact). */
export type VideoEditOp = 'trim' | 'speed' | 'split' | 'redact';
export type PdfExportFormat = 'png' | 'jpg' | 'pptx' | 'docx';

/** On-device audio and video operations, all AVFoundation-based. */
export type MediaOp = 'convert' | 'compress' | 'trim' | 'mute' | 'gif' | 'join';

export type OpenResult =
  | { type: 'route'; route: EditorRoute }
  | { type: 'tab'; tab: 'qr' }
  | { type: 'run'; job: { kind: 'text' | 'archive'; to: string } }
  | { type: 'booklet' }
  | { type: 'blocked'; title: string; message: string };

function blocked(title: string, message: string): OpenResult {
  return { type: 'blocked', title, message };
}

function missingLine(reason?: keyof typeof REASONS): string {
  const why = reason ? REASONS[reason].tr : '';
  return why ? `${MISSING_ON_DEVICE}\n${why}` : MISSING_ON_DEVICE;
}

/** Null when at least one selected file can use the tool. */
function missingFor(tool: ToolId, formats: readonly string[]): string | null {
  if (formats.length === 0) return null;
  const statuses = formats.map((f) => toolStatus(tool, f));
  if (statuses.some((s) => s.availability !== 'missing')) return null;
  return missingLine(statuses.find((s) => s.reason)?.reason);
}

function hasKind(formats: readonly string[], kind: ReturnType<typeof kindOf>): boolean {
  return formats.some((f) => kindOf(f) === kind);
}

/**
 * Decides what a tap on a Nashi tool should do for the current selection.
 * Missing desktop-only tools stop here with {@link MISSING_ON_DEVICE}.
 */
export function openTool(tool: ToolId, formats: readonly string[]): OpenResult {
  const title = TOOLS[tool].name.tr;
  const overall = catalogStatus(tool);
  if (formats.length === 0) {
    if (overall.availability === 'missing') return blocked(title, missingLine(overall.reason));
    if (tool === 'readQRCode') return { type: 'tab', tab: 'qr' };
    return blocked(title, 'Önce Dosyalar, Fotoğraflar veya kameradan bir dosya seç.');
  }
  const denied = missingFor(tool, formats);
  if (denied && tool !== 'readQRCode') return blocked(title, denied);

  switch (tool) {
    case 'editImage':
      if (!hasKind(formats, 'image')) return blocked(title, 'Düzenlemek için bir görsel seç.');
      return { type: 'route', route: { screen: 'edit', intent: 'edit' } };
    case 'compress':
      if (hasKind(formats, 'image')) return { type: 'route', route: { screen: 'edit', intent: 'compress' } };
      if (hasKind(formats, 'video') || hasKind(formats, 'audio')) return { type: 'route', route: { screen: 'media', op: 'compress' } };
      return blocked(title, 'Sıkıştırmak için bir görsel, video veya ses seç.');
    case 'trimVideo':
      if (!hasKind(formats, 'video')) return blocked(title, 'Kırpmak için bir video seç.');
      return { type: 'route', route: { screen: 'videoEdit', op: 'trim' } };
    case 'changeVideoSpeed':
      if (!hasKind(formats, 'video')) return blocked(title, 'Hızını değiştirmek için bir video seç.');
      return { type: 'route', route: { screen: 'videoEdit', op: 'speed' } };
    case 'splitVideo':
      if (!hasKind(formats, 'video')) return blocked(title, 'Bölmek için bir video seç.');
      return { type: 'route', route: { screen: 'videoEdit', op: 'split' } };
    case 'redactVideo':
      if (!hasKind(formats, 'video')) return blocked(title, 'Sansürlemek için bir video seç.');
      return { type: 'route', route: { screen: 'videoEdit', op: 'redact' } };
    case 'trimAudio':
      if (!hasKind(formats, 'audio')) return blocked(title, 'Kırpmak için bir ses dosyası seç.');
      return { type: 'route', route: { screen: 'media', op: 'trim' } };
    case 'muteVideo':
      if (!hasKind(formats, 'video')) return blocked(title, 'Sesi kaldırmak için bir video seç.');
      return { type: 'route', route: { screen: 'media', op: 'mute' } };
    case 'joinVideos':
      if (formats.filter((f) => kindOf(f) === 'video').length < 2) return blocked(title, 'Birleştirmek için en az iki video seç.');
      return { type: 'route', route: { screen: 'media', op: 'join' } };
    case 'cropImage':
      if (!formats.some((f) => kindOf(f) === 'image' && f !== 'svg')) {
        return blocked(title, formats.includes('svg') ? 'SVG’yi önce PNG’ye çevir, sonra kırp.' : 'Kırpmak için bir görsel seç.');
      }
      return { type: 'route', route: { screen: 'crop' } };
    case 'annotateImage':
      if (!formats.some((f) => kindOf(f) === 'image' && f !== 'svg')) {
        return blocked(title, formats.includes('svg') ? 'SVG’yi önce PNG’ye çevir, sonra işaretle.' : 'İşaretlemek için bir görsel seç.');
      }
      return { type: 'route', route: { screen: 'annotate', redact: false } };
    case 'redactImage':
      if (!formats.some((f) => kindOf(f) === 'image' && f !== 'svg')) {
        return blocked(title, formats.includes('svg') ? 'SVG’yi önce PNG’ye çevir, sonra sansürle.' : 'Sansürlemek için bir görsel seç.');
      }
      return { type: 'route', route: { screen: 'annotate', redact: true } };
    case 'frameImage':
      if (!hasKind(formats, 'image')) return blocked(title, 'Arka plan için bir görsel seç.');
      return { type: 'route', route: { screen: 'frame' } };
    case 'createCollage':
      if (formats.filter((f) => kindOf(f) === 'image').length < 2) return blocked(title, 'Kolaj için en az iki görsel seç.');
      return { type: 'route', route: { screen: 'collage' } };
    case 'removeMetadata':
      if (!formats.some((f) => kindOf(f) === 'image' || f === 'pdf')) return blocked(title, denied ?? 'Bu dosyada okunacak meta veri yok.');
      return { type: 'route', route: { screen: 'metadata' } };
    case 'createPDF':
      if (!hasKind(formats, 'image')) return blocked(title, 'PDF için en az bir görsel seç.');
      return { type: 'route', route: { screen: 'pdf', mode: 'create' } };
    case 'mergePDF':
      if (formats.filter((f) => f === 'pdf').length < 2) return blocked(title, 'Birleştirmek için en az iki PDF seç.');
      return { type: 'route', route: { screen: 'pdf', mode: 'merge' } };
    case 'splitPDF':
      if (!formats.includes('pdf')) return blocked(title, 'Bölmek için bir PDF seç.');
      return { type: 'route', route: { screen: 'pdf', mode: 'split' } };
    case 'organizePDF':
      if (!formats.includes('pdf')) return blocked(title, 'Düzenlemek için bir PDF seç.');
      return { type: 'route', route: { screen: 'pdf', mode: 'organize' } };
    case 'bookletPDF':
      if (!formats.includes('pdf')) return blocked(title, 'Kitapçık için bir PDF seç.');
      return { type: 'booklet' };
    case 'extractArchive':
      if (!hasKind(formats, 'archive')) return blocked(title, 'Açmak için bir arşiv seç.');
      return { type: 'route', route: { screen: 'archive' } };
    case 'videoSnapshots':
      if (!hasKind(formats, 'video')) return blocked(title, 'Kare almak için bir video seç.');
      return { type: 'route', route: { screen: 'snapshot' } };
    case 'readQRCode':
      if (!hasKind(formats, 'image')) return { type: 'tab', tab: 'qr' };
      return { type: 'route', route: { screen: 'qrFiles' } };
    default:
      return blocked(title, denied ?? missingLine(overall.reason ?? 'nativeLater'));
  }
}

/** What a tap on a conversion-wheel format should do. */
export function openDestination(formats: readonly string[], to: string): OpenResult {
  const title = to.toUpperCase();
  if (formats.length === 0) return blocked(title, 'Önce bir dosya seç.');
  const statuses = formats.map((f) => routeStatus(f, to));
  const failed = statuses.find((s) => !s.ok);
  if (failed && !failed.ok) return blocked(title, missingLine(failed.reason));
  const engine: Engine = statuses[0] && statuses[0].ok ? statuses[0].engine : 'image';
  switch (engine) {
    case 'image':
    case 'svg':
      return { type: 'route', route: { screen: 'edit', intent: 'convert', format: to } };
    case 'imagePdf':
      return { type: 'route', route: { screen: 'pdf', mode: 'create' } };
    case 'pdfExport':
      if (to === 'png' || to === 'jpg' || to === 'pptx' || to === 'docx') {
        return { type: 'route', route: { screen: 'pdfExport', format: to } };
      }
      return blocked(title, missingLine('noRoute'));
    case 'media':
      return { type: 'route', route: { screen: 'media', op: to === 'gif' ? 'gif' : 'convert', format: to } };
    case 'text':
    case 'textPdf':
    case 'table':
    case 'subtitle':
      return { type: 'run', job: { kind: 'text', to } };
    case 'archive':
      return { type: 'run', job: { kind: 'archive', to } };
    default:
      return blocked(title, missingLine('noRoute'));
  }
}
