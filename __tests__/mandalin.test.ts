import { unzipSync, strFromU8 } from 'fflate';
import { hexToHsv, hexToRgb, hsvToHex, paletteSwatches, rgbToHex } from '../src/core/color';
import { buildDocxEntries, buildPptxEntries, fitContain, zipPackage, type PageImage } from '../src/core/officeOutput';
import { imageBoxOnPage, pageBoxFor, rangeGroups, rangeLabel } from '../src/core/pdfPlan';
import { moveItem, rowsDragged, turnedRight } from '../src/core/reorder';
import {
  clampTrim,
  containRect,
  frameTimeMs,
  isUsableRect,
  rectFromDrag,
  retimedDuration,
  splitSegments,
  SPEED_PRESETS,
} from '../src/core/videoPlan';

/** Tiny stand-in for image bytes: the packaging code never decodes them. */
const fakeJpeg = (tag: number) => new Uint8Array([0xff, 0xd8, tag, 0xff, 0xd9]);

const pages: PageImage[] = [
  { bytes: fakeJpeg(1), ext: 'jpeg', widthPt: 595.28, heightPt: 841.89 },
  { bytes: fakeJpeg(2), ext: 'jpeg', widthPt: 841.89, heightPt: 595.28 },
  { bytes: fakeJpeg(3), ext: 'jpeg', widthPt: 612, heightPt: 792 },
];

/** Every relationship target must exist in the package (relative to the rels owner folder). */
function expectRelationshipsResolve(entries: Record<string, Uint8Array>) {
  const names = new Set(Object.keys(entries));
  for (const name of names) {
    if (!name.endsWith('.rels')) continue;
    const owner = name.replace(/_rels\/(\.rels|[^/]+\.rels)$/, '');
    const xml = strFromU8(entries[name]);
    for (const m of xml.matchAll(/Target="([^"]+)"/g)) {
      const target = m[1];
      const resolved = target.startsWith('/') ? target.slice(1) : normalize(owner + target);
      expect({ rel: name, target, exists: names.has(resolved) }).toEqual({ rel: name, target, exists: true });
    }
  }
}

function normalize(path: string): string {
  const parts: string[] = [];
  for (const seg of path.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

/** Checks that every XML part is well-formed in the sense that its tags balance. */
function expectBalancedXml(entries: Record<string, Uint8Array>) {
  for (const [name, bytes] of Object.entries(entries)) {
    if (!name.endsWith('.xml') && !name.endsWith('.rels')) continue;
    const xml = strFromU8(bytes).replace(/<\?xml[^>]*\?>/, '');
    const stack: string[] = [];
    for (const m of xml.matchAll(/<(\/?)([A-Za-z][\w:.-]*)[^>]*?(\/?)>/g)) {
      const [, closing, tag, selfClosing] = m;
      if (selfClosing) continue;
      if (closing) {
        expect({ part: name, closed: tag, open: stack[stack.length - 1] }).toEqual({ part: name, closed: tag, open: tag });
        stack.pop();
      } else {
        stack.push(tag);
      }
    }
    expect({ part: name, unclosed: stack }).toEqual({ part: name, unclosed: [] });
  }
}

describe('PPTX packaging', () => {
  const entries = buildPptxEntries(pages);

  test('one slide, one image part and one relationship per page', () => {
    expect(Object.keys(entries).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))).toHaveLength(3);
    expect(Object.keys(entries).filter((n) => n.startsWith('ppt/media/'))).toHaveLength(3);
    const presentation = strFromU8(entries['ppt/presentation.xml']);
    expect(presentation.match(/<p:sldId /g)).toHaveLength(3);
  });

  test('slide size follows the first page; the image is centered and keeps its aspect', () => {
    const presentation = strFromU8(entries['ppt/presentation.xml']);
    expect(presentation).toContain(`<p:sldSz cx="${Math.round(595.28 * 12700)}" cy="${Math.round(841.89 * 12700)}"/>`);
    const slide2 = strFromU8(entries['ppt/slides/slide2.xml']);
    // Landscape page inside a portrait slide: full width, centered vertically.
    const box = fitContain(841.89, 595.28, 595.28, 841.89);
    expect(box.w).toBeCloseTo(595.28);
    expect(box.x).toBeCloseTo(0);
    expect(box.y).toBeGreaterThan(0);
    expect(slide2).toContain(`<a:ext cx="${Math.round(box.w * 12700)}"`);
  });

  test('relationships resolve and every XML part is balanced', () => {
    expectRelationshipsResolve(entries);
    expectBalancedXml(entries);
  });

  test('content types cover every part extension', () => {
    const types = strFromU8(entries['[Content_Types].xml']);
    expect(types).toContain('Extension="jpeg" ContentType="image/jpeg"');
    expect(types).toContain('PartName="/ppt/slides/slide3.xml"');
    expect(types).toContain('PartName="/ppt/presentation.xml"');
  });

  test('image bytes are stored unchanged', () => {
    expect(Array.from(entries['ppt/media/image2.jpeg'])).toEqual(Array.from(fakeJpeg(2)));
  });

  test('rejects an empty document', () => {
    expect(() => buildPptxEntries([])).toThrow(RangeError);
  });
});

describe('DOCX packaging', () => {
  const entries = buildDocxEntries(pages);
  const doc = strFromU8(entries['word/document.xml']);

  test('one drawing and one section per page', () => {
    expect(doc.match(/<wp:inline /g)).toHaveLength(3);
    // Sections close inside paragraphs for pages 1–2; the last page uses the body sectPr.
    expect(doc.match(/<w:sectPr>/g)).toHaveLength(3);
  });

  test('each page keeps its own size and orientation', () => {
    expect(doc).toContain(`<w:pgSz w:w="${Math.round(595.28 * 20)}" w:h="${Math.round(841.89 * 20)}"/>`);
    expect(doc).toContain(`<w:pgSz w:w="${Math.round(841.89 * 20)}" w:h="${Math.round(595.28 * 20)}" w:orient="landscape"/>`);
  });

  test('image extent matches the page exactly (no margins)', () => {
    expect(doc).toContain(`<wp:extent cx="${Math.round(612 * 12700)}" cy="${Math.round(792 * 12700)}"/>`);
    expect(doc).toContain('<w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0"');
  });

  test('relationships resolve and XML is balanced', () => {
    expectRelationshipsResolve(entries);
    expectBalancedXml(entries);
  });

  test('document relationship ids are referenced by the drawings', () => {
    for (let i = 1; i <= 3; i++) expect(doc).toContain(`r:embed="rId${i}"`);
  });
});

describe('zip container', () => {
  test('round-trips every part byte for byte', () => {
    const entries = buildDocxEntries(pages);
    const zipped = zipPackage(entries);
    const back = unzipSync(zipped);
    expect(Object.keys(back).sort()).toEqual(Object.keys(entries).sort());
    for (const [name, bytes] of Object.entries(entries)) expect(Array.from(back[name])).toEqual(Array.from(bytes));
  });
});

describe('colors', () => {
  test('hex and HSV convert both ways', () => {
    expect(hsvToHex({ h: 0, s: 1, v: 1 })).toBe('#FF0000');
    expect(hsvToHex({ h: 120, s: 1, v: 1 })).toBe('#00FF00');
    expect(hsvToHex({ h: 240, s: 1, v: 0.5 })).toBe('#000080');
    const hsv = hexToHsv('#E3B859');
    expect(hsvToHex(hsv)).toBe('#E3B859');
    expect(hexToRgb('#1a1408')).toEqual({ r: 26, g: 20, b: 8 });
    expect(rgbToHex(300, -4, 15.6)).toBe('#FF0010');
  });

  test('palette holds valid, distinct swatches', () => {
    const swatches = paletteSwatches();
    expect(swatches.length).toBe(29);
    expect(new Set(swatches).size).toBe(swatches.length);
    for (const hex of swatches) expect(hex).toMatch(/^#[0-9A-F]{6}$/);
  });
});

describe('video timeline', () => {
  test('splits cover the whole clip and drop points that are too close', () => {
    expect(splitSegments([10, 20], 30)).toEqual([
      { start: 0, end: 10 },
      { start: 10, end: 20 },
      { start: 20, end: 30 },
    ]);
    // 0.1 s from the start and 0.05 s apart are dropped.
    expect(splitSegments([0.1, 5, 5.05], 10)).toEqual([
      { start: 0, end: 5 },
      { start: 5, end: 10 },
    ]);
    expect(splitSegments([], 12)).toEqual([{ start: 0, end: 12 }]);
  });

  test('trim keeps at least 0.2 s and stays inside the clip', () => {
    const tight = clampTrim(4, 4.05, 10);
    expect(tight.end - tight.start).toBeCloseTo(0.2);
    expect(tight.end).toBeCloseTo(4.05);
    expect(clampTrim(-3, 99, 10)).toEqual({ start: 0, end: 10 });
    expect(clampTrim(9.95, 10, 10).start).toBeLessThanOrEqual(9.8);
  });

  test('speed presets span 0.25x to 4x and retime the clip', () => {
    expect(SPEED_PRESETS[0]).toBe(0.25);
    expect(SPEED_PRESETS[SPEED_PRESETS.length - 1]).toBe(4);
    expect(retimedDuration(10, 2)).toBe(5);
    expect(retimedDuration(10, 0.25)).toBe(40);
    expect(retimedDuration(10, 99)).toBe(2.5);
  });

  test('frame times are clamped to the clip', () => {
    expect(frameTimeMs(-1, 10)).toBe(0);
    expect(frameTimeMs(4.5, 10)).toBe(4500);
    expect(frameTimeMs(99, 10)).toBe(9950);
  });
});

describe('redaction geometry', () => {
  test('a drag becomes a normalized top-left rectangle, whichever way it was drawn', () => {
    const frame = { width: 200, height: 100 };
    expect(rectFromDrag({ x: 150, y: 80 }, { x: 50, y: 20 }, frame)).toEqual({ x: 0.25, y: 0.2, width: 0.5, height: 0.6 });
  });

  test('points outside the frame clamp to its edge', () => {
    const rect = rectFromDrag({ x: -50, y: -50 }, { x: 500, y: 500 }, { width: 100, height: 100 });
    expect(rect).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  test('tiny drags count as taps', () => {
    expect(isUsableRect({ x: 0, y: 0, width: 0.005, height: 0.5 })).toBe(false);
    expect(isUsableRect({ x: 0, y: 0, width: 0.2, height: 0.2 })).toBe(true);
  });

  test('a letterboxed picture maps finger positions to the picture, not the container', () => {
    // 300x200 container, 16:9 content → 300x168.75 drawn at y≈15.6.
    const box = containRect({ width: 300, height: 200 }, { width: 16, height: 9 });
    expect(box.width).toBeCloseTo(300);
    expect(box.height).toBeCloseTo(168.75);
    expect(box.x).toBeCloseTo(0);
    expect(box.y).toBeCloseTo(15.625);
  });
});

describe('PDF planning', () => {
  test('page ranges become zero-based groups', () => {
    expect(rangeGroups([{ start: 1, end: 3 }, { start: 5, end: 5 }], 6)).toEqual([[0, 1, 2], [4]]);
    expect(rangeLabel({ start: 3, end: 7 })).toBe('3-7');
    expect(rangeLabel({ start: 5, end: 5 })).toBe('5');
  });

  test('invalid ranges fail with a Turkish message', () => {
    expect(() => rangeGroups([{ start: 4, end: 2 }], 6)).toThrow(/PDF’in dışında/);
    expect(() => rangeGroups([{ start: 1, end: 9 }], 6)).toThrow(RangeError);
    expect(() => rangeGroups([], 6)).toThrow(RangeError);
  });

  test('fixed pages swap width and height in landscape; fit uses the image size', () => {
    const a4 = pageBoxFor('a4', 'portrait', { width: 100, height: 100 });
    const a4Land = pageBoxFor('a4', 'landscape', { width: 100, height: 100 });
    expect(a4Land).toEqual({ width: a4.height, height: a4.width });
    expect(pageBoxFor('fit', 'portrait', { width: 320, height: 240 })).toEqual({ width: 320, height: 240 });
  });

  test('images sit inside the margin and keep their aspect ratio', () => {
    const page = { width: 600, height: 800 };
    const box = imageBoxOnPage(page, { width: 1000, height: 1000 }, 24);
    expect(box.width).toBeCloseTo(552);
    expect(box.height).toBeCloseTo(552);
    expect(box.x).toBeCloseTo(24);
    expect(box.y).toBeCloseTo(124);
  });
});

describe('reorder helpers', () => {
  test('moveItem clamps to the list ends and never mutates the input', () => {
    const list = ['a', 'b', 'c'];
    expect(moveItem(list, 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(list, 2, -5)).toEqual(['c', 'a', 'b']);
    expect(moveItem(list, 1, 99)).toEqual(['a', 'c', 'b']);
    expect(list).toEqual(['a', 'b', 'c']);
  });

  test('rotation wraps at 360 and drags round to whole rows', () => {
    expect(turnedRight(0)).toBe(90);
    expect(turnedRight(270)).toBe(0);
    expect(rowsDragged(119, 80)).toBe(1);
    expect(rowsDragged(-41, 80)).toBe(-1);
    expect(rowsDragged(10, 0)).toBe(0);
  });
});
