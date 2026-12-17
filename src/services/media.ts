import { Directory, File, Paths } from 'expo-file-system';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { MandalinMedia, type ExportOptions, type RedactRect, type VideoPreset } from '../../modules/mandalin-media';
import { CancelledError, runBatch, type BatchResult, type CancelToken, type Progress } from '../core/batch';
import { kindOf, mimeFor, stemOf } from '../core/formats';
import { uniqueName } from '../core/naming';
import { frameTimeMs, type Segment } from '../core/videoPlan';
import type { BatchOutputs, OutputFile, PickedFile } from '../model';
import { failText } from './files';

/** Options for one input file. `null` from a picker means "skip this file". */
export interface MediaJob {
  ext: 'mp4' | 'mov' | 'm4a';
  tag: string;
  options: Omit<ExportOptions, 'fileType'>;
}

function outputDirectory(): Directory {
  const dir = new Directory(Paths.cache, 'mandalin-out');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** A fresh file in the output folder; never overwrites an earlier result. */
function claimOutput(file: PickedFile, tag: string, ext: string): File {
  const dir = outputDirectory();
  const name = uniqueName(`${stemOf(file.name)}-${tag}`, ext, (candidate) => new File(dir, candidate).exists);
  return new File(dir, name);
}

function outputOf(target: File, ext: string): OutputFile {
  return { uri: target.uri, name: target.name, mime: mimeFor(ext), size: target.info().size ?? null };
}

function finish<R>(batch: BatchResult<R>, list: readonly PickedFile[], map: (r: R) => OutputFile): BatchOutputs {
  if (batch.cancelled) throw new CancelledError();
  return {
    outputs: batch.results.map(map),
    errors: batch.errors.map((e) => `${list[e.index]?.name ?? 'Dosya'}: ${failText(e.error)}`),
  };
}

const isVideo = (f: PickedFile) => kindOf(f.format) === 'video';
const isMedia = (f: PickedFile) => kindOf(f.format) === 'video' || kindOf(f.format) === 'audio';

/** Converts, compresses, trims or mutes each selected audio or video file. */
export async function exportMediaFiles(
  files: readonly PickedFile[],
  pick: (file: PickedFile) => MediaJob | null,
  report: (p: Progress) => void,
  token: CancelToken,
): Promise<BatchOutputs> {
  const jobs = files.filter(isMedia).flatMap((file) => {
    const job = pick(file);
    return job ? [{ file, job }] : [];
  });
  const batch = await runBatch(
    jobs,
    async ({ file, job }) => {
      token.throwIfCancelled();
      const target = claimOutput(file, job.tag, job.ext);
      await MandalinMedia.exportMedia(file.uri, target.uri, { ...job.options, fileType: job.ext });
      return { target, ext: job.ext };
    },
    { token, onProgress: report, label: ({ file }) => file.name },
  );
  return finish(batch, jobs.map((j) => j.file), ({ target, ext }) => outputOf(target, ext));
}

/** Animated GIF from the first seconds of each selected video. Each file reports its own error. */
export async function makeGifFiles(
  files: readonly PickedFile[],
  options: { fps: number; maxWidth: number; maxSeconds: number },
  report: (p: Progress) => void,
  token: CancelToken,
): Promise<BatchOutputs> {
  const list = files.filter(isVideo);
  const batch = await runBatch(
    list,
    async (file) => {
      token.throwIfCancelled();
      const target = claimOutput(file, 'gif', 'gif');
      await MandalinMedia.makeGif(file.uri, target.uri, { ...options, startSec: 0 });
      return target;
    },
    { token, onProgress: report, label: (f) => f.name },
  );
  return finish(batch, list, (target) => outputOf(target, 'gif'));
}

/** Joins the selected videos in order into one MP4. */
export async function joinVideoFiles(files: readonly PickedFile[], preset: VideoPreset, token: CancelToken): Promise<BatchOutputs> {
  const list = files.filter(isVideo);
  if (list.length < 2) return { outputs: [], errors: ['Birleştirmek için en az iki video seç.'] };
  token.throwIfCancelled();
  const target = claimOutput(list[0], 'birleşik', 'mp4');
  try {
    await MandalinMedia.joinVideos(list.map((f) => f.uri), target.uri, preset);
  } catch (error) {
    return { outputs: [], errors: [failText(error)] };
  }
  return { outputs: [outputOf(target, 'mp4')], errors: [] };
}

// MARK: - Single-clip video editor (trim, speed, split, redact)

/** Keeps the source container (MOV stays MOV, anything else becomes MP4). */
function containerOf(file: PickedFile): 'mp4' | 'mov' {
  return file.format === 'mov' ? 'mov' : 'mp4';
}

async function editClip(file: PickedFile, tag: string, options: Omit<ExportOptions, 'fileType'>): Promise<OutputFile> {
  const ext = containerOf(file);
  const target = claimOutput(file, tag, ext);
  await MandalinMedia.exportMedia(file.uri, target.uri, { ...options, fileType: ext });
  return outputOf(target, ext);
}

/**
 * Trim to [start, end]. The default copies the stream and cuts on keyframes
 * (fast); `precise` re-encodes for an exact cut.
 */
export function trimVideoFile(file: PickedFile, start: number, end: number, precise: boolean): Promise<OutputFile> {
  return editClip(file, 'kırpıldı', { preset: precise ? 'highest' : 'passthrough', startSec: start, endSec: end });
}

/** Playback speed from 0.25x to 4x; pitch is kept and video is re-encoded. */
export function speedVideoFile(file: PickedFile, speed: number): Promise<OutputFile> {
  return editClip(file, `hız-${String(speed).replace('.', ',')}x`, { preset: 'highest', speed });
}

/** One output per segment, in order. Each segment is exported separately so one failure is reported without losing the rest. */
export async function splitVideoFile(
  file: PickedFile,
  segments: readonly Segment[],
  precise: boolean,
  report: (p: Progress) => void,
  token: CancelToken,
): Promise<BatchOutputs> {
  const batch = await runBatch(
    [...segments],
    async (segment, index) => {
      token.throwIfCancelled();
      return editClip(file, `bölüm-${index + 1}`, { preset: precise ? 'highest' : 'passthrough', startSec: segment.start, endSec: segment.end });
    },
    { token, onProgress: report, label: (_s, i) => `${file.name} · ${i + 1}` },
  );
  return finish(batch, segments.map(() => file), (out) => out);
}

/** Blacks out or blurs the chosen rectangles over the whole clip. Always re-encodes. */
export function redactVideoFile(file: PickedFile, rects: RedactRect[]): Promise<OutputFile> {
  return editClip(file, 'sansürlü', { preset: 'highest', redact: rects });
}

/** A still from the video at `seconds`, for the preview. Lives in the cache and is not an output. */
export async function previewFrame(uri: string, seconds: number, duration: number): Promise<{ uri: string; width: number; height: number }> {
  const thumb = await VideoThumbnails.getThumbnailAsync(uri, { time: frameTimeMs(seconds, duration), quality: 0.8 });
  return { uri: thumb.uri, width: thumb.width, height: thumb.height };
}
