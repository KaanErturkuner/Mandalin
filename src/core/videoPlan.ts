/** Timeline, speed and redaction geometry for the touch video editor. Pure functions. */

export const SPEED_PRESETS = [0.25, 0.5, 1, 1.5, 2, 4] as const;

export interface Segment {
  start: number;
  end: number;
}

/** Smallest trim window and split gap the editor allows, in seconds. */
export const MIN_SEGMENT_SEC = 0.2;

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/** Keeps a trim window inside the clip and at least MIN_SEGMENT_SEC long. */
export function clampTrim(start: number, end: number, duration: number): Segment {
  const safeEnd = clamp(end, 0, duration);
  const safeStart = clamp(start, 0, Math.max(0, safeEnd - MIN_SEGMENT_SEC));
  return { start: safeStart, end: Math.max(safeEnd, Math.min(duration, safeStart + MIN_SEGMENT_SEC)) };
}

/**
 * Cut points become consecutive segments covering the whole clip. Points too
 * close to the edges or to each other are dropped, so no segment is shorter
 * than MIN_SEGMENT_SEC.
 */
export function splitSegments(points: number[], duration: number): Segment[] {
  const sorted = [...points]
    .filter((p) => p > MIN_SEGMENT_SEC && p < duration - MIN_SEGMENT_SEC)
    .sort((a, b) => a - b);
  const cuts: number[] = [];
  for (const p of sorted) {
    const last = cuts.length ? cuts[cuts.length - 1] : 0;
    if (p - last >= MIN_SEGMENT_SEC) cuts.push(p);
  }
  const bounds = [0, ...cuts, duration];
  const segments: Segment[] = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    if (bounds[i + 1] - bounds[i] >= MIN_SEGMENT_SEC / 2) segments.push({ start: bounds[i], end: bounds[i + 1] });
  }
  return segments;
}

/** Output length after a speed change (speed 2 halves the duration). */
export function retimedDuration(duration: number, speed: number): number {
  return duration / clamp(speed, 0.25, 4);
}

/** Frame time in milliseconds for expo-video-thumbnails. */
export function frameTimeMs(seconds: number, duration: number): number {
  return Math.round(clamp(seconds, 0, Math.max(0, duration - 0.05)) * 1000);
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export interface NormalRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Normalized rectangle (0…1, top-left origin) from two finger points in a
 * frame of `frame` pixels. Points outside the frame are clamped to its edge.
 */
export function rectFromDrag(
  a: { x: number; y: number },
  b: { x: number; y: number },
  frame: { width: number; height: number },
): NormalRect {
  const x0 = clamp(Math.min(a.x, b.x), 0, frame.width);
  const x1 = clamp(Math.max(a.x, b.x), 0, frame.width);
  const y0 = clamp(Math.min(a.y, b.y), 0, frame.height);
  const y1 = clamp(Math.max(a.y, b.y), 0, frame.height);
  return {
    x: x0 / frame.width,
    y: y0 / frame.height,
    width: (x1 - x0) / frame.width,
    height: (y1 - y0) / frame.height,
  };
}

/** True when the rectangle covers at least 1% of each side; smaller drags are taps. */
export function isUsableRect(rect: NormalRect): boolean {
  return rect.width >= 0.01 && rect.height >= 0.01;
}

/**
 * Where a frame of aspect `content` sits inside a `container` when shown with
 * resizeMode "contain". Drawing a redact box needs this to map finger
 * positions onto the picture instead of the letterboxed container.
 */
export function containRect(
  container: { width: number; height: number },
  content: { width: number; height: number },
): { x: number; y: number; width: number; height: number } {
  if (container.width <= 0 || container.height <= 0 || content.width <= 0 || content.height <= 0) {
    return { x: 0, y: 0, width: container.width, height: container.height };
  }
  const scale = Math.min(container.width / content.width, container.height / content.height);
  const width = content.width * scale;
  const height = content.height * scale;
  return { x: (container.width - width) / 2, y: (container.height - height) / 2, width, height };
}
