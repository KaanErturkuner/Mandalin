/** Annotation/redaction shapes, drawn with react-native-svg and flattened with view-shot. */

export type AnnotationTool = 'pen' | 'highlight' | 'arrow' | 'line' | 'rect' | 'ellipse' | 'text' | 'number' | 'redact';

export interface Pt {
  x: number;
  y: number;
}

export interface Shape {
  id: string;
  tool: AnnotationTool;
  color: string;
  width: number;
  points: Pt[];
  text?: string;
  number?: number;
}

export const PALETTE = ['#FF5200', '#E3B859', '#FFFFFF', '#111111', '#2F80ED', '#27AE60', '#EB5757', '#BB6BD9'];

/** Builds an SVG path through the points; quadratic smoothing for freehand. */
export function freehandPath(points: Pt[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y} l 0.01 0`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const mx = (points[i].x + points[i + 1].x) / 2;
    const my = (points[i].y + points[i + 1].y) / 2;
    d += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

/** Arrow shaft + filled head, head size proportional to stroke width. */
export function arrowPaths(from: Pt, to: Pt, width: number): { shaft: string; head: string } {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const len = Math.hypot(to.x - from.x, to.y - from.y);
  const headLen = Math.min(len * 0.6, Math.max(12, width * 4));
  const spread = Math.PI / 7;
  const base = { x: to.x - Math.cos(angle) * headLen * 0.8, y: to.y - Math.sin(angle) * headLen * 0.8 };
  const l = { x: to.x - Math.cos(angle - spread) * headLen, y: to.y - Math.sin(angle - spread) * headLen };
  const r = { x: to.x - Math.cos(angle + spread) * headLen, y: to.y - Math.sin(angle + spread) * headLen };
  const f = (p: Pt) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  return { shaft: `M ${f(from)} L ${f(base)}`, head: `M ${f(to)} L ${f(l)} L ${f(r)} Z` };
}

/** Normalized rect from two drag points. */
export function rectFrom(a: Pt, b: Pt): { x: number; y: number; width: number; height: number } {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) };
}

/** Thins points closer than `minDist` to keep paths light. */
export function addPoint(points: Pt[], p: Pt, minDist = 1.5): Pt[] {
  const last = points[points.length - 1];
  if (last && Math.hypot(last.x - p.x, last.y - p.y) < minDist) return points;
  return [...points, p];
}

/** Next counter value for numbered markers. */
export function nextNumber(shapes: Shape[]): number {
  return shapes.filter((s) => s.tool === 'number').reduce((m, s) => Math.max(m, s.number ?? 0), 0) + 1;
}

/** A shape is too small to keep (accidental tap) unless it is a point-like tool. */
export function isMeaningful(shape: Shape): boolean {
  if (shape.tool === 'text') return !!shape.text && shape.text.trim().length > 0;
  if (shape.tool === 'number') return shape.points.length > 0;
  if (shape.tool === 'pen' || shape.tool === 'highlight') return shape.points.length > 1;
  const [a, b] = [shape.points[0], shape.points[shape.points.length - 1]];
  return !!a && !!b && Math.hypot(b.x - a.x, b.y - a.y) > 4;
}

/** Uniform scale used when a drawing is flattened onto a smaller bitmap. */
export function scaleShape(shape: Shape, scale: number): Shape {
  return {
    ...shape,
    width: Math.max(1, shape.width * scale),
    points: shape.points.map((p) => ({ x: p.x * scale, y: p.y * scale })),
  };
}

export type DrawOp =
  | { op: 'path'; d: string; color: string; width: number; alpha: number; fill: boolean }
  | { op: 'rect'; x: number; y: number; w: number; h: number; color: string; width: number; fill: boolean }
  | { op: 'ellipse'; x: number; y: number; w: number; h: number; color: string; width: number }
  | { op: 'text'; x: number; y: number; text: string; color: string; size: number; badge: boolean };

/** Turns a shape into canvas operations so the same geometry can be flattened off-screen. */
export function shapeToDrawOps(shape: Shape): DrawOp[] {
  const a = shape.points[0];
  const b = shape.points[shape.points.length - 1];
  switch (shape.tool) {
    case 'pen':
    case 'highlight':
      if (shape.points.length === 0) return [];
      return [
        {
          op: 'path',
          d: freehandPath(shape.points),
          color: shape.color,
          width: shape.tool === 'highlight' ? shape.width * 3 : shape.width,
          alpha: shape.tool === 'highlight' ? 0.45 : 1,
          fill: false,
        },
      ];
    case 'line':
      if (!a || !b) return [];
      return [
        {
          op: 'path',
          d: `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
          color: shape.color,
          width: shape.width,
          alpha: 1,
          fill: false,
        },
      ];
    case 'arrow': {
      if (!a || !b) return [];
      const { shaft, head } = arrowPaths(a, b, shape.width);
      return [
        { op: 'path', d: shaft, color: shape.color, width: shape.width, alpha: 1, fill: false },
        { op: 'path', d: head, color: shape.color, width: 1, alpha: 1, fill: true },
      ];
    }
    case 'rect':
    case 'redact': {
      if (!a || !b) return [];
      const r = rectFrom(a, b);
      const redact = shape.tool === 'redact';
      return [
        {
          op: 'rect',
          x: r.x,
          y: r.y,
          w: r.width,
          h: r.height,
          color: redact ? '#000000' : shape.color,
          width: shape.width,
          fill: redact,
        },
      ];
    }
    case 'ellipse': {
      if (!a || !b) return [];
      const r = rectFrom(a, b);
      return [{ op: 'ellipse', x: r.x, y: r.y, w: r.width, h: r.height, color: shape.color, width: shape.width }];
    }
    case 'text':
      if (!a || !shape.text?.trim()) return [];
      return [{ op: 'text', x: a.x, y: a.y, text: shape.text, color: shape.color, size: Math.max(18, shape.width * 6), badge: false }];
    case 'number':
      if (!a) return [];
      return [
        {
          op: 'text',
          x: a.x,
          y: a.y,
          text: String(shape.number ?? 1),
          color: shape.color,
          size: Math.max(16, shape.width * 5),
          badge: true,
        },
      ];
    default:
      return [];
  }
}
