/**
 * Minimal OOXML packages (PPTX and DOCX) that hold one rendered PDF page per
 * slide or per page. Pure functions: callers read the page images and write
 * the returned zip bytes. Parts follow ECMA-376 with the smallest set that
 * PowerPoint and Word open without repair.
 */
import { strToU8, zipSync, type Zippable } from 'fflate';

export interface PageImage {
  bytes: Uint8Array;
  /** Image encoding of `bytes`. */
  ext: 'jpeg' | 'png';
  /** Page size in PDF points; decides the slide or section size and aspect. */
  widthPt: number;
  heightPt: number;
}

const EMU_PER_PT = 12700;
const TWIPS_PER_PT = 20;

const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const REL_PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

function emu(pt: number): number {
  return Math.max(1, Math.round(pt * EMU_PER_PT));
}

function rels(items: { id: string; type: string; target: string }[]): string {
  const body = items
    .map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${r.target}"/>`)
    .join('');
  return `${XML_HEAD}<Relationships xmlns="${REL_PKG}">${body}</Relationships>`;
}

function contentTypes(defaults: Record<string, string>, overrides: Record<string, string>): string {
  const d = Object.entries(defaults)
    .map(([ext, type]) => `<Default Extension="${ext}" ContentType="${type}"/>`)
    .join('');
  const o = Object.entries(overrides)
    .map(([part, type]) => `<Override PartName="${part}" ContentType="${type}"/>`)
    .join('');
  return `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${d}${o}</Types>`;
}

const IMAGE_TYPES: Record<PageImage['ext'], string> = { jpeg: 'image/jpeg', png: 'image/png' };

/** Largest rectangle with the page's aspect ratio that fits the slide, centered. */
export function fitContain(
  pageW: number,
  pageH: number,
  frameW: number,
  frameH: number,
): { x: number; y: number; w: number; h: number } {
  const scale = Math.min(frameW / pageW, frameH / pageH);
  const w = pageW * scale;
  const h = pageH * scale;
  return { x: (frameW - w) / 2, y: (frameH - h) / 2, w, h };
}

/**
 * One slide per page. The slide size follows the first page; other pages are
 * fitted inside it and centered, so a mixed-size PDF still opens cleanly.
 */
export function buildPptxEntries(pages: PageImage[]): Record<string, Uint8Array> {
  if (pages.length === 0) throw new RangeError('PPTX needs at least one page');
  const slideW = pages[0].widthPt;
  const slideH = pages[0].heightPt;
  const cx = emu(slideW);
  const cy = emu(slideH);
  const count = pages.length;
  const slideRelId = (i: number) => `rId${i + 2}`; // rId1 is the master, slides follow
  const themeRelId = `rId${count + 2}`;

  const files: Record<string, string | Uint8Array> = {};
  files['[Content_Types].xml'] = contentTypes(
    { rels: 'application/vnd.openxmlformats-package.relationships+xml', xml: 'application/xml', jpeg: IMAGE_TYPES.jpeg, png: IMAGE_TYPES.png },
    {
      '/ppt/presentation.xml': 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml',
      '/ppt/slideMasters/slideMaster1.xml': 'application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml',
      '/ppt/slideLayouts/slideLayout1.xml': 'application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml',
      '/ppt/theme/theme1.xml': 'application/vnd.openxmlformats-officedocument.theme+xml',
      ...Object.fromEntries(pages.map((_, i) => [`/ppt/slides/slide${i + 1}.xml`, 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml'])),
    },
  );
  files['_rels/.rels'] = rels([{ id: 'rId1', type: `${REL}/officeDocument`, target: 'ppt/presentation.xml' }]);

  const sldIds = pages.map((_, i) => `<p:sldId id="${256 + i}" r:id="${slideRelId(i)}"/>`).join('');
  files['ppt/presentation.xml'] =
    `${XML_HEAD}<p:presentation xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}" saveSubsetFonts="1">` +
    `<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>` +
    `<p:sldIdLst>${sldIds}</p:sldIdLst>` +
    `<p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/>` +
    `</p:presentation>`;
  files['ppt/_rels/presentation.xml.rels'] = rels([
    { id: 'rId1', type: `${REL}/slideMaster`, target: 'slideMasters/slideMaster1.xml' },
    ...pages.map((_, i) => ({ id: slideRelId(i), type: `${REL}/slide`, target: `slides/slide${i + 1}.xml` })),
    { id: themeRelId, type: `${REL}/theme`, target: 'theme/theme1.xml' },
  ]);

  files['ppt/slideMasters/slideMaster1.xml'] =
    `${XML_HEAD}<p:sldMaster xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}">` +
    `<p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>${emptyTree()}</p:cSld>` +
    `<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>` +
    `<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>` +
    `</p:sldMaster>`;
  files['ppt/slideMasters/_rels/slideMaster1.xml.rels'] = rels([
    { id: 'rId1', type: `${REL}/slideLayout`, target: '../slideLayouts/slideLayout1.xml' },
    { id: 'rId2', type: `${REL}/theme`, target: '../theme/theme1.xml' },
  ]);

  files['ppt/slideLayouts/slideLayout1.xml'] =
    `${XML_HEAD}<p:sldLayout xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}" type="blank" preserve="1">` +
    `<p:cSld name="Boş">${emptyTree()}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
  files['ppt/slideLayouts/_rels/slideLayout1.xml.rels'] = rels([
    { id: 'rId1', type: `${REL}/slideMaster`, target: '../slideMasters/slideMaster1.xml' },
  ]);

  files['ppt/theme/theme1.xml'] = themeXml();

  pages.forEach((page, i) => {
    const n = i + 1;
    const box = fitContain(page.widthPt, page.heightPt, slideW, slideH);
    files[`ppt/slides/slide${n}.xml`] =
      `${XML_HEAD}<p:sld xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"><p:cSld><p:spTree>` +
      `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
      `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>` +
      `<p:pic><p:nvPicPr><p:cNvPr id="2" name="Sayfa ${n}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
      `<p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
      `<p:spPr><a:xfrm><a:off x="${emu(box.x)}" y="${emu(box.y)}"/><a:ext cx="${emu(box.w)}" cy="${emu(box.h)}"/></a:xfrm>` +
      `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>` +
      `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
    files[`ppt/slides/_rels/slide${n}.xml.rels`] = rels([
      { id: 'rId1', type: `${REL}/slideLayout`, target: '../slideLayouts/slideLayout1.xml' },
      { id: 'rId2', type: `${REL}/image`, target: `../media/image${n}.${page.ext === 'jpeg' ? 'jpeg' : 'png'}` },
    ]);
    files[`ppt/media/image${n}.${page.ext === 'jpeg' ? 'jpeg' : 'png'}`] = page.bytes;
  });

  return toBytes(files);
}

/**
 * One section per page, so every page keeps its own size and orientation.
 * The image fills the page with zero margins.
 */
export function buildDocxEntries(pages: PageImage[]): Record<string, Uint8Array> {
  if (pages.length === 0) throw new RangeError('DOCX needs at least one page');
  const files: Record<string, string | Uint8Array> = {};
  files['[Content_Types].xml'] = contentTypes(
    { rels: 'application/vnd.openxmlformats-package.relationships+xml', xml: 'application/xml', jpeg: IMAGE_TYPES.jpeg, png: IMAGE_TYPES.png },
    { '/word/document.xml': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml' },
  );
  files['_rels/.rels'] = rels([{ id: 'rId1', type: `${REL}/officeDocument`, target: 'word/document.xml' }]);
  files['word/_rels/document.xml.rels'] = rels(
    pages.map((page, i) => ({
      id: `rId${i + 1}`,
      type: `${REL}/image`,
      target: `media/image${i + 1}.${page.ext === 'jpeg' ? 'jpeg' : 'png'}`,
    })),
  );

  const paragraphs = pages.map((page, i) => {
    const last = i === pages.length - 1;
    const sect = sectionFor(page);
    const drawing = drawingFor(page, i + 1);
    // A paragraph carrying a sectPr closes its section; the final section is the body's sectPr.
    const pPr = last ? '' : `<w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>${sect}</w:pPr>`;
    return `<w:p>${pPr}<w:r>${drawing}</w:r></w:p>`;
  });
  const finalSect = sectionFor(pages[pages.length - 1]);
  files['word/document.xml'] =
    `${XML_HEAD}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ` +
    `xmlns:r="${NS_R}" ` +
    `xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ` +
    `xmlns:a="${NS_A}" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<w:body>${paragraphs.join('')}${finalSect}</w:body></w:document>`;

  pages.forEach((page, i) => {
    files[`word/media/image${i + 1}.${page.ext === 'jpeg' ? 'jpeg' : 'png'}`] = page.bytes;
  });
  return toBytes(files);
}

function sectionFor(page: PageImage): string {
  const w = Math.max(1, Math.round(page.widthPt * TWIPS_PER_PT));
  const h = Math.max(1, Math.round(page.heightPt * TWIPS_PER_PT));
  const orient = w > h ? ' w:orient="landscape"' : '';
  return (
    `<w:sectPr><w:pgSz w:w="${w}" w:h="${h}"${orient}/>` +
    `<w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`
  );
}

function drawingFor(page: PageImage, n: number): string {
  const cx = emu(page.widthPt);
  const cy = emu(page.heightPt);
  return (
    `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">` +
    `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:docPr id="${n}" name="Sayfa ${n}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="sayfa-${n}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="rId${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>` +
    `</a:graphicData></a:graphic></wp:inline></w:drawing>`
  );
}

function emptyTree(): string {
  return (
    `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
    `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree>`
  );
}

function themeXml(): string {
  const solid = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const line = (w: number) => `<a:ln w="${w}">${solid}</a:ln>`;
  const effect = '<a:effectStyle><a:effectLst/></a:effectStyle>';
  return (
    `${XML_HEAD}<a:theme xmlns:a="${NS_A}" name="Mandalin"><a:themeElements>` +
    `<a:clrScheme name="Mandalin">` +
    `<a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>` +
    `<a:dk2><a:srgbClr val="1A1408"/></a:dk2><a:lt2><a:srgbClr val="F6F1E6"/></a:lt2>` +
    `<a:accent1><a:srgbClr val="E3B859"/></a:accent1><a:accent2><a:srgbClr val="FF5A1F"/></a:accent2>` +
    `<a:accent3><a:srgbClr val="1F4B3A"/></a:accent3><a:accent4><a:srgbClr val="2F80ED"/></a:accent4>` +
    `<a:accent5><a:srgbClr val="8FCB9B"/></a:accent5><a:accent6><a:srgbClr val="A89B86"/></a:accent6>` +
    `<a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink>` +
    `</a:clrScheme>` +
    `<a:fontScheme name="Mandalin">` +
    `<a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>` +
    `<a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>` +
    `</a:fontScheme>` +
    `<a:fmtScheme name="Mandalin">` +
    `<a:fillStyleLst>${solid}${solid}${solid}</a:fillStyleLst>` +
    `<a:lnStyleLst>${line(6350)}${line(12700)}${line(19050)}</a:lnStyleLst>` +
    `<a:effectStyleLst>${effect}${effect}${effect}</a:effectStyleLst>` +
    `<a:bgFillStyleLst>${solid}${solid}${solid}</a:bgFillStyleLst>` +
    `</a:fmtScheme></a:themeElements></a:theme>`
  );
}

function toBytes(files: Record<string, string | Uint8Array>): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {};
  for (const [name, value] of Object.entries(files)) {
    out[name] = typeof value === 'string' ? strToU8(value) : value;
  }
  return out;
}

/** Zips package parts. Images are already compressed, so level 0 keeps this fast. */
export function zipPackage(entries: Record<string, Uint8Array>): Uint8Array {
  const tree: Zippable = {};
  for (const [name, bytes] of Object.entries(entries)) tree[name] = [bytes, { level: 0 }];
  return zipSync(tree);
}
