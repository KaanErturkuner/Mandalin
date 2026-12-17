/**
 * Image-space crop geometry, ported from Nashi's CropSelectionGeometry.swift
 * (MIT, Orkun Işıtmak and Nashi contributors).
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Size {
  width: number;
  height: number;
}
export interface Point {
  x: number;
  y: number;
}

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const HANDLES: readonly Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const HX: Record<Handle, number> = { nw: 0, n: 0.5, ne: 1, e: 1, se: 1, s: 0.5, sw: 0, w: 0 };
const HY: Record<Handle, number> = { nw: 0, n: 0, ne: 0, e: 0.5, se: 1, s: 1, sw: 1, w: 0.5 };
export const handleAnchor = (h: Handle) => ({ x: HX[h], y: HY[h] });

export interface AspectPreset {
  id: string;
  label: string;
  /** width / height; null = free, 'original' = source ratio */
  ratio: number | null | 'original';
}

export const ASPECT_PRESETS: readonly AspectPreset[] = [
  { id: 'free', label: 'Serbest', ratio: null },
  { id: 'original', label: 'Orijinal', ratio: 'original' },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '2:3', label: '2:3', ratio: 2 / 3 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '21:9', label: '21:9', ratio: 21 / 9 },
];

export function resolveRatio(preset: AspectPreset, image: Size): number | null {
  if (preset.ratio === 'original') return image.width / image.height;
  return preset.ratio;
}

function validRatio(r: number | null | undefined): number | null {
  return r != null && isFinite(r) && r > 0 ? r : null;
}

export function selection(anchor: Point, pointer: Point, bounds: Size, aspectRatio?: number | null): Rect {
  const start = {
    x: Math.min(bounds.width, Math.max(0, anchor.x)),
    y: Math.min(bounds.height, Math.max(0, anchor.y)),
  };
  const dx = pointer.x - start.x;
  const dy = pointer.y - start.y;
  const maxWidth = dx < 0 ? start.x : bounds.width - start.x;
  const maxHeight = dy < 0 ? start.y : bounds.height - start.y;
  let width = Math.min(Math.abs(dx), maxWidth);
  let height = Math.min(Math.abs(dy), maxHeight);
  const ratio = validRatio(aspectRatio);
  if (ratio) {
    width = Math.max(Math.abs(dx), Math.abs(dy) * ratio);
    width = Math.min(width, maxWidth, maxHeight * ratio);
    height = width / ratio;
  }
  return { x: dx < 0 ? start.x - width : start.x, y: dy < 0 ? start.y - height : start.y, width, height };
}

export function resize(rect: Rect, handle: Handle, pointer: Point, bounds: Size, aspectRatio?: number | null): Rect {
  const hx = HX[handle];
  const hy = HY[handle];
  const minX = rect.x, minY = rect.y, maxX = rect.x + rect.width, maxY = rect.y + rect.height;
  const midX = rect.x + rect.width / 2, midY = rect.y + rect.height / 2;
  const ratio = validRatio(aspectRatio);
  if (!ratio) {
    let left = minX, right = maxX, top = minY, bottom = maxY;
    if (hx === 0) left = Math.max(0, Math.min(right - 1, pointer.x));
    if (hx === 1) right = Math.min(bounds.width, Math.max(left + 1, pointer.x));
    if (hy === 0) top = Math.max(0, Math.min(bottom - 1, pointer.y));
    if (hy === 1) bottom = Math.min(bounds.height, Math.max(top + 1, pointer.y));
    return { x: left, y: top, width: right - left, height: bottom - top };
  }
  if (hx !== 0.5 && hy !== 0.5) {
    const anchor = { x: hx === 0 ? maxX : minX, y: hy === 0 ? maxY : minY };
    const target = {
      x: hx === 0 ? Math.min(anchor.x - 1, pointer.x) : Math.max(anchor.x + 1, pointer.x),
      y: hy === 0 ? Math.min(anchor.y - 1, pointer.y) : Math.max(anchor.y + 1, pointer.y),
    };
    return selection(anchor, target, bounds, ratio);
  }
  // Side handles keep the opposite side and the perpendicular center fixed.
  if (hx !== 0.5) {
    const anchor = hx === 0 ? maxX : minX;
    const available = hx === 0 ? anchor : bounds.width - anchor;
    const maxHeight = 2 * Math.min(midY, bounds.height - midY);
    const width = Math.min(
      Math.max(Math.max(1, ratio), hx === 0 ? anchor - pointer.x : pointer.x - anchor),
      available,
      maxHeight * ratio,
    );
    return { x: hx === 0 ? anchor - width : anchor, y: midY - width / ratio / 2, width, height: width / ratio };
  }
  const anchor = hy === 0 ? maxY : minY;
  const available = hy === 0 ? anchor : bounds.height - anchor;
  const maxWidth = 2 * Math.min(midX, bounds.width - midX);
  const height = Math.min(
    Math.max(Math.max(1, 1 / ratio), hy === 0 ? anchor - pointer.y : pointer.y - anchor),
    available,
    maxWidth / ratio,
  );
  return { x: midX - (height * ratio) / 2, y: hy === 0 ? anchor - height : anchor, width: height * ratio, height };
}

export function move(rect: Rect, start: Point, pointer: Point, bounds: Size): Rect {
  return {
    x: Math.max(0, Math.min(bounds.width - rect.width, rect.x + pointer.x - start.x)),
    y: Math.max(0, Math.min(bounds.height - rect.height, rect.y + pointer.y - start.y)),
    width: rect.width,
    height: rect.height,
  };
}

/** Largest centered rect with the given ratio (or the whole image when free). */
export function centeredRect(bounds: Size, ratio: number | null, fill = 1): Rect {
  const r = validRatio(ratio);
  let width = bounds.width * fill;
  let height = bounds.height * fill;
  if (r) {
    if (width / height > r) width = height * r;
    else height = width / r;
  }
  return { x: (bounds.width - width) / 2, y: (bounds.height - height) / 2, width, height };
}

/** Rounds to whole pixels and clamps inside the image (for ImageManipulator.crop). */
export function toPixelCrop(rect: Rect, bounds: Size): { originX: number; originY: number; width: number; height: number } {
  const originX = Math.max(0, Math.min(bounds.width - 1, Math.round(rect.x)));
  const originY = Math.max(0, Math.min(bounds.height - 1, Math.round(rect.y)));
  const width = Math.max(1, Math.min(bounds.width - originX, Math.round(rect.width)));
  const height = Math.max(1, Math.min(bounds.height - originY, Math.round(rect.height)));
  return { originX, originY, width, height };
}

/** Converts a rect between display and image coordinates. */
export function scaleRect(rect: Rect, factor: number): Rect {
  return { x: rect.x * factor, y: rect.y * factor, width: rect.width * factor, height: rect.height * factor };
}

/** Fits an image inside a box, returning the displayed size and scale (display px per image px). */
export function fitInside(image: Size, box: Size): Size & { scale: number } {
  const scale = Math.min(box.width / image.width, box.height / image.height);
  return { width: image.width * scale, height: image.height * scale, scale };
}

/** Which handle (if any) is under a display-space point. */
export function handleAt(rect: Rect, p: Point, tolerance: number): Handle | null {
  let best: Handle | null = null;
  let bestDist = tolerance;
  for (const h of HANDLES) {
    const hx = rect.x + HX[h] * rect.width;
    const hy = rect.y + HY[h] * rect.height;
    const d = Math.hypot(p.x - hx, p.y - hy);
    if (d <= bestDist) {
      best = h;
      bestDist = d;
    }
  }
  return best;
}

export function contains(rect: Rect, p: Point): boolean {
  return p.x >= rect.x && p.x <= rect.x + rect.width && p.y >= rect.y && p.y <= rect.y + rect.height;
}

/** Target size for "resize to fit within max side", never upscaling. */
export function fitWithin(size: Size, maxSide: number): Size {
  const longest = Math.max(size.width, size.height);
  if (!maxSide || longest <= maxSide) return { width: size.width, height: size.height };
  const s = maxSide / longest;
  return { width: Math.max(1, Math.round(size.width * s)), height: Math.max(1, Math.round(size.height * s)) };
}

/** Size after rotating by a multiple of 90°. */
export function rotatedSize(size: Size, degrees: number): Size {
  const q = ((Math.round(degrees / 90) % 4) + 4) % 4;
  return q % 2 === 1 ? { width: size.height, height: size.width } : { ...size };
}

/** Scales a rect around its center and keeps it inside the image. */
export function scaleAroundCenter(rect: Rect, factor: number, bounds: Size, aspectRatio?: number | null): Rect {
  const ratio = validRatio(aspectRatio);
  let width = Math.max(24, rect.width * factor);
  let height = ratio ? width / ratio : Math.max(24, rect.height * factor);
  if (ratio) {
    if (width > bounds.width) {
      width = bounds.width;
      height = width / ratio;
    }
    if (height > bounds.height) {
      height = bounds.height;
      width = height * ratio;
    }
  } else {
    width = Math.min(width, bounds.width);
    height = Math.min(height, bounds.height);
  }
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  return {
    x: Math.max(0, Math.min(bounds.width - width, cx - width / 2)),
    y: Math.max(0, Math.min(bounds.height - height, cy - height / 2)),
    width,
    height,
  };
}

/**
 * Output size for a percent slider (1–100) and an optional longest-side cap.
 * Never upscales past the source.
 */
export function targetSize(size: Size, percent: number, maxSide?: number | null): Size {
  const p = Math.min(100, Math.max(1, Math.round(percent))) / 100;
  const scaled: Size = {
    width: Math.max(1, Math.round(size.width * p)),
    height: Math.max(1, Math.round(size.height * p)),
  };
  if (maxSide == null || maxSide <= 0) return scaled;
  return fitWithin(scaled, maxSide);
}
