/** Color math for the touch color picker: hue/saturation/value ⇄ hex. */

export interface Hsv {
  /** 0…360 */
  h: number;
  /** 0…1 */
  s: number;
  /** 0…1 */
  v: number;
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp01(s);
  const val = clamp01(v);
  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgbToHex(Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255));
}

export function hexToHsv(hex: string): Hsv {
  const { r, g, b } = hexToRgb(hex);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const part = (n: number) => clampInt(n).toString(16).padStart(2, '0').toUpperCase();
  return `#${part(r)}${part(g)}${part(b)}`;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new RangeError(`Invalid color: ${hex}`);
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** Curated swatches: neutrals, then twelve hues at two brightness levels. */
export function paletteSwatches(): string[] {
  const neutrals = ['#FFFFFF', '#F6F1E6', '#A89B86', '#6F6556', '#111111'];
  const colors: string[] = [...neutrals];
  for (let i = 0; i < 12; i++) {
    const h = i * 30;
    colors.push(hsvToHex({ h, s: 0.7, v: 1 }));
    colors.push(hsvToHex({ h, s: 0.85, v: 0.5 }));
  }
  return colors;
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

function clampInt(n: number): number {
  return Math.min(255, Math.max(0, Math.round(n)));
}
