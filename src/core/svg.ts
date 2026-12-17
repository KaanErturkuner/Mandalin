/** Reads a pixel size from an SVG's width/height or viewBox. Falls back to a square. */
export function svgPixelSize(svg: string, fallback = 1024): { width: number; height: number } {
  const w = /width\s*=\s*["']\s*([\d.]+)/i.exec(svg);
  const h = /height\s*=\s*["']\s*([\d.]+)/i.exec(svg);
  if (w && h) {
    const width = Math.round(parseFloat(w[1]));
    const height = Math.round(parseFloat(h[1]));
    if (width > 0 && height > 0) return { width, height };
  }
  const vb = /viewBox\s*=\s*["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)/i.exec(svg);
  if (vb) {
    const width = Math.round(parseFloat(vb[1]));
    const height = Math.round(parseFloat(vb[2]));
    if (width > 0 && height > 0) return { width, height };
  }
  return { width: fallback, height: fallback };
}
