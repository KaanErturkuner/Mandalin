/**
 * Conversion-wheel geometry, ported from Nashi's WheelGeometry.swift
 * (MIT, Orkun Işıtmak and Nashi contributors) to SVG coordinates.
 *
 * SVG's y axis points down, so angles are measured clockwise from the
 * positive x axis on screen. Nashi starts the first petal at the top
 * (90° in AppKit's y-up space), i.e. -90° here; three-item wheels start
 * on the left (180°).
 */

export interface WheelSpec {
  size: number;
  count: number;
}

export interface WheelMetrics {
  center: number;
  radius: number;
  inner: number;
  scale: number;
  startAngle: number;
  sweep: number;
}

export function wheelMetrics({ size, count }: WheelSpec): WheelMetrics {
  const radius = size * 0.44;
  return {
    center: size / 2,
    radius,
    inner: radius * 0.407,
    scale: size / 320,
    startAngle: count === 3 ? 180 : -90,
    sweep: 360 / Math.max(1, count),
  };
}

const rad = (deg: number) => (deg * Math.PI) / 180;
const fmt = (n: number) => (Math.abs(n) < 1e-9 ? '0' : n.toFixed(2));

function point(m: WheelMetrics, r: number, deg: number): [number, number] {
  return [m.center + r * Math.cos(rad(deg)), m.center + r * Math.sin(rad(deg))];
}

/** Middle angle (degrees, SVG space) of petal `index`. Petals run clockwise. */
export function petalMidAngle(spec: WheelSpec, index: number): number {
  const m = wheelMetrics(spec);
  return m.startAngle + index * m.sweep;
}

/** SVG path data for an annular-sector petal with rounded corners. */
export function petalPath(spec: WheelSpec, index: number): string {
  const m = wheelMetrics(spec);
  if (spec.count <= 1) {
    // A single option is a full ring.
    const { center: c, radius: r, inner: i } = m;
    return [
      `M ${fmt(c - r)} ${fmt(c)}`,
      `A ${fmt(r)} ${fmt(r)} 0 1 1 ${fmt(c + r)} ${fmt(c)}`,
      `A ${fmt(r)} ${fmt(r)} 0 1 1 ${fmt(c - r)} ${fmt(c)}`,
      `M ${fmt(c - i)} ${fmt(c)}`,
      `A ${fmt(i)} ${fmt(i)} 0 1 0 ${fmt(c + i)} ${fmt(c)}`,
      `A ${fmt(i)} ${fmt(i)} 0 1 0 ${fmt(c - i)} ${fmt(c)}`,
      'Z',
    ].join(' ');
  }
  const gap = 0.9;
  const delta = m.sweep;
  const mid = petalMidAngle(spec, index);
  const a = mid - delta / 2 + gap;
  const b = mid + delta / 2 - gap;
  const corner = Math.min(10 * m.scale, (m.inner * rad(delta)) / 4);
  const outerInset = ((corner / m.radius) * 180) / Math.PI;
  const innerInset = ((corner / m.inner) * 180) / Math.PI;
  const large = b - a - 2 * outerInset > 180 ? 1 : 0;
  const largeInner = b - a - 2 * innerInset > 180 ? 1 : 0;
  const P = (r: number, d: number) => point(m, r, d).map(fmt).join(' ');
  return [
    `M ${P(m.radius - corner, a)}`,
    `Q ${P(m.radius, a)} ${P(m.radius, a + outerInset)}`,
    `A ${fmt(m.radius)} ${fmt(m.radius)} 0 ${large} 1 ${P(m.radius, b - outerInset)}`,
    `Q ${P(m.radius, b)} ${P(m.radius - corner, b)}`,
    `L ${P(m.inner + corner, b)}`,
    `Q ${P(m.inner, b)} ${P(m.inner, b - innerInset)}`,
    `A ${fmt(m.inner)} ${fmt(m.inner)} 0 ${largeInner} 0 ${P(m.inner, a + innerInset)}`,
    `Q ${P(m.inner, a)} ${P(m.inner + corner, a)}`,
    'Z',
  ].join(' ');
}

/**
 * Label position at the area centroid of the annular sector, as Nashi does,
 * so wide petals (3–5 items) keep their captions centered.
 */
export function labelCenter(spec: WheelSpec, index: number): { x: number; y: number } {
  const m = wheelMetrics(spec);
  const sweep = rad(m.sweep - 1.8);
  let r =
    spec.count > 1
      ? (4 * Math.sin(sweep / 2) * (m.radius ** 3 - m.inner ** 3)) / (3 * sweep * (m.radius ** 2 - m.inner ** 2))
      : (m.radius + m.inner) / 2;
  // Keep labels inside the ring, mirroring Nashi's fraction clamp.
  const min = m.inner / m.radius + 0.06;
  r = Math.min(Math.max(r / m.radius, min), 0.84) * m.radius;
  const [x, y] = point(m, r, petalMidAngle(spec, index));
  return { x, y };
}

export type WheelHit = { kind: 'petal'; index: number } | { kind: 'center' } | { kind: 'outside' };

/** Maps a touch location (relative to the wheel's top-left) to a petal. */
export function hitTest(spec: WheelSpec, x: number, y: number, slop = 24): WheelHit {
  const m = wheelMetrics(spec);
  const dx = x - m.center;
  const dy = y - m.center;
  const dist = Math.hypot(dx, dy);
  if (dist < m.inner) return { kind: 'center' };
  if (dist > m.radius + slop || spec.count <= 0) return { kind: 'outside' };
  return { kind: 'petal', index: indexForAngle(spec, (Math.atan2(dy, dx) * 180) / Math.PI) };
}

/** Index of the petal containing `angleDeg` (SVG space). */
export function indexForAngle(spec: WheelSpec, angleDeg: number): number {
  const m = wheelMetrics(spec);
  if (spec.count <= 1) return 0;
  let rel = angleDeg - (m.startAngle - m.sweep / 2);
  rel = ((rel % 360) + 360) % 360;
  return Math.min(spec.count - 1, Math.floor(rel / m.sweep));
}

/** Font size that keeps captions readable as petals get narrower. */
export function labelFontSize(spec: WheelSpec): number {
  const m = wheelMetrics(spec);
  const base = spec.count <= 4 ? 15 : spec.count <= 6 ? 13.5 : spec.count <= 9 ? 12 : 10.5;
  return base * Math.max(0.8, Math.min(1.35, m.scale));
}

/** Splits a caption into at most two lines for narrow petals. */
export function wrapLabel(label: string, maxChars: number): string[] {
  if (label.length <= maxChars) return [label];
  const words = label.split(' ');
  if (words.length === 1) return [label];
  let best: string[] = [label];
  let bestScore = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const score = Math.max(a.length, b.length);
    if (score < bestScore) {
      bestScore = score;
      best = [a, b];
    }
  }
  return best;
}
