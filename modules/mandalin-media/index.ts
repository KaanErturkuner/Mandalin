import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/**
 * Thin typed wrapper over the local iOS module in ios/MandalinMediaModule.swift.
 * Every call is Apple-framework based (AVFoundation, PDFKit, ImageIO, Core Image);
 * there is no FFmpeg and no network access.
 */

export type VideoPreset = 'passthrough' | 'highest' | 'medium' | 'low' | '640' | '960' | '1280' | '1920' | 'm4a';

export interface ProbeResult {
  durationSec: number;
  width: number;
  height: number;
  hasVideo: boolean;
  hasAudio: boolean;
}

/** Rectangle in the oriented frame; x, y, width, height are 0…1 with a top-left origin. */
export interface RedactRect {
  x: number;
  y: number;
  width: number;
  height: number;
  style: 'black' | 'blur';
}

export interface ExportOptions {
  preset: VideoPreset;
  fileType: 'mp4' | 'mov' | 'm4a';
  startSec?: number;
  endSec?: number;
  /** Removes the picture track (audio-only export with an M4A preset). */
  dropVideo?: boolean;
  /** Removes the sound track. */
  dropAudio?: boolean;
  /** 0.25 … 4. Default 1. */
  speed?: number;
  /** Regions to black out or blur over the whole clip. */
  redact?: RedactRect[];
}

export interface GifOptions {
  fps: number;
  maxWidth: number;
  maxSeconds: number;
  startSec: number;
}

export interface ExportResult {
  uri: string;
  durationSec: number;
}

export interface PdfPageSize {
  width: number;
  height: number;
}

export interface PdfInfo {
  pageCount: number;
  /** Points, after /Rotate. */
  pages: PdfPageSize[];
}

export interface RenderOptions {
  dir: string;
  stem: string;
  /** 0-based indices. Omit or pass an empty array for every page. */
  pages?: number[];
  dpi: number;
  format: 'png' | 'jpg';
  quality?: number;
  maxSide?: number;
}

export interface RenderedPage {
  uri: string;
  index: number;
  width: number;
  height: number;
}

export interface ImageConvertOptions {
  format: 'heic' | 'tiff' | 'bmp';
  quality?: number;
  maxSide?: number;
}

interface NativeMandalinMedia {
  probe(input: string): Promise<ProbeResult>;
  exportMedia(input: string, output: string, options: ExportOptions): Promise<ExportResult>;
  joinVideos(inputs: string[], output: string, preset: VideoPreset): Promise<ExportResult>;
  makeGif(input: string, output: string, options: GifOptions): Promise<ExportResult>;
  pdfInfo(input: string): Promise<PdfInfo>;
  renderPdfPages(input: string, options: RenderOptions): Promise<RenderedPage[]>;
  convertImage(input: string, output: string, options: ImageConvertOptions): Promise<ExportResult>;
}

const native = Platform.OS === 'ios' ? requireOptionalNativeModule<NativeMandalinMedia>('MandalinMedia') : null;

/** False in Expo Go, on Android and on any build without the native module. */
export const mediaAvailable = native !== null;

function module(): NativeMandalinMedia {
  if (!native) throw new Error('Bu özellik yalnızca iOS derlemesinde çalışır');
  return native;
}

export const MandalinMedia = {
  probe: (input: string) => module().probe(input),
  exportMedia: (input: string, output: string, options: ExportOptions) => module().exportMedia(input, output, options),
  joinVideos: (inputs: string[], output: string, preset: VideoPreset) => module().joinVideos(inputs, output, preset),
  makeGif: (input: string, output: string, options: GifOptions) => module().makeGif(input, output, options),
  pdfInfo: (input: string) => module().pdfInfo(input),
  renderPdfPages: (input: string, options: RenderOptions) => module().renderPdfPages(input, options),
  convertImage: (input: string, output: string, options: ImageConvertOptions) => module().convertImage(input, output, options),
};
