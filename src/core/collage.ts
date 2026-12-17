/** Collage layout, following Nashi's CollageOptions (grid, row, column, featured). */

export type CollageLayout = 'grid' | 'row' | 'column' | 'featured';

export interface Cell {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CollageSpec {
  layout: CollageLayout;
  count: number;
  width: number;
  height: number;
  spacing: number;
  padding: number;
  columns?: number;
}

export function defaultColumns(count: number): number {
  return Math.max(1, Math.ceil(Math.sqrt(count)));
}

export function collageCells(spec: CollageSpec): Cell[] {
  const { layout, count, width, height, spacing, padding } = spec;
  if (count <= 0) return [];
  const innerW = width - padding * 2;
  const innerH = height - padding * 2;
  const cells: Cell[] = [];
  const grid = (cols: number, rows: number, x0: number, y0: number, w: number, h: number, n: number) => {
    const cw = (w - spacing * (cols - 1)) / cols;
    const ch = (h - spacing * (rows - 1)) / rows;
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      // Center an incomplete last row.
      const inRow = r === rows - 1 ? n - r * cols : cols;
      const offset = ((cols - inRow) * (cw + spacing)) / 2;
      cells.push({ x: x0 + offset + c * (cw + spacing), y: y0 + r * (ch + spacing), width: cw, height: ch });
    }
  };
  switch (layout) {
    case 'row':
      grid(count, 1, padding, padding, innerW, innerH, count);
      break;
    case 'column':
      grid(1, count, padding, padding, innerW, innerH, count);
      break;
    case 'featured': {
      if (count === 1) {
        cells.push({ x: padding, y: padding, width: innerW, height: innerH });
        break;
      }
      const featureH = (innerH - spacing) * 0.62;
      cells.push({ x: padding, y: padding, width: innerW, height: featureH });
      const rest = count - 1;
      const cols = Math.min(rest, 4);
      const rows = Math.ceil(rest / cols);
      grid(cols, rows, padding, padding + featureH + spacing, innerW, innerH - featureH - spacing, rest);
      break;
    }
    case 'grid':
    default: {
      const cols = Math.max(1, Math.min(count, spec.columns ?? defaultColumns(count)));
      const rows = Math.ceil(count / cols);
      grid(cols, rows, padding, padding, innerW, innerH, count);
    }
  }
  return cells;
}
