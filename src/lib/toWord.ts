import {
  AlignmentType,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  TextRun,
} from 'docx';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { openPdf, renderPage, type PdfDoc } from './pdfjs';

/*
 * Conversion PDF → Word entièrement dans le navigateur.
 *
 * pdf.js donne la liste des morceaux de texte avec leur position, leur taille
 * et leur police. On les regroupe en lignes, puis les lignes en paragraphes,
 * en devinant les titres (police plus grande), le gras, l'italique et le
 * centrage. Les pages sans texte (scans) sont insérées comme images.
 */

interface Run {
  text: string;
  size: number;
  bold: boolean;
  italic: boolean;
  font: string;
}

interface Line {
  y: number;
  xMin: number;
  xMax: number;
  size: number;
  runs: Run[];
}

interface Para {
  lines: Line[];
  size: number;
  centered: boolean;
}

export interface WordOptions {
  /** Insère les pages sans texte (scans) sous forme d'image. */
  scannedAsImages: boolean;
  /** Ajoute un saut de page entre chaque page du PDF. */
  pageBreaks: boolean;
  onProgress?: (done: number, total: number) => void;
}

const PT_TO_TWIP = 20;
const PT_TO_PX = 96 / 72;

function cleanFontName(raw: string): string {
  let name = raw.replace(/^[A-Z]{6}\+/, '');
  name = name.split(/[-,]/)[0];
  name = name.replace(/(PSMT|PS|MT)$/, '');
  // « TimesNewRoman » → « Times New Roman »
  name = name.replace(/([a-z])([A-Z])/g, '$1 $2');
  return name.trim();
}

/*
 * Polices courantes des PDF (souvent intégrées sous un autre nom) → police
 * équivalente présente sur Windows. Sinon Word remplace par une police
 * quelconque et la mise en page change.
 */
const FONT_MAP: [RegExp, string][] = [
  [/^(times|nimbus ?rom|nimbusroman|tex ?gyre ?termes|liberation ?serif|cm(r|ti|bx|sl|csc|u)\d|lm ?roman|sfrm|sfti|sfbx|cmmi|stix|georgia)/i, 'Times New Roman'],
  [/^(helvetica|arial|nimbus ?san|nimbussans|tex ?gyre ?heros|liberation ?sans|cmss|lm ?sans|sfss|dejavu ?sans|verdana)/i, 'Arial'],
  [/^(courier|nimbus ?mon|nimbusmono|cmtt|sftt|lm ?mono|liberation ?mono|dejavu ?sans ?mono|consolas)/i, 'Courier New'],
  [/^(cmsy|cmex|msam|msbm|symbol|standard ?symbols)/i, 'Cambria Math'],
  [/^(calibri|carlito)/i, 'Calibri'],
  [/^(cambria|caladea)/i, 'Cambria'],
];

const GENERIC: Record<string, string> = { serif: 'Times New Roman', monospace: 'Courier New', 'sans-serif': 'Arial' };

/** Vrai si la police est installée sur l'ordinateur (test de largeur de texte). */
const installedCache = new Map<string, boolean>();
function isInstalled(family: string): boolean {
  if (installedCache.has(family)) return installedCache.get(family)!;
  const ctx = document.createElement('canvas').getContext('2d')!;
  const sample = 'mmmmmmmmmmlliWW@#0123';
  let found = false;
  for (const generic of ['monospace', 'serif']) {
    ctx.font = `72px ${generic}`;
    const base = ctx.measureText(sample).width;
    ctx.font = `72px "${family}", ${generic}`;
    if (Math.abs(ctx.measureText(sample).width - base) > 0.5) found = true;
  }
  installedCache.set(family, found);
  return found;
}

export interface FontInfo {
  family: string;
  bold: boolean;
  italic: boolean;
}

export function fontInfo(page: Awaited<ReturnType<PdfDoc['getPage']>>, fontId: string, fallbackFamily?: string): FontInfo {
  let raw = '';
  let bold = false;
  let italic = false;
  let generic = fallbackFamily;
  try {
    if (page.commonObjs.has(fontId)) {
      const f = page.commonObjs.get(fontId) as {
        name?: string;
        bold?: boolean;
        italic?: boolean;
        black?: boolean;
        isSerifFont?: boolean;
        isMonospace?: boolean;
        fallbackName?: string;
      };
      raw = f?.name ?? '';
      bold = !!(f?.bold || f?.black);
      italic = !!f?.italic;
      generic = f?.isMonospace ? 'monospace' : f?.isSerifFont ? 'serif' : (f?.fallbackName ?? generic);
    }
  } catch {
    /* police non chargée : on se rabat sur la famille générique */
  }
  const style = raw.replace(/^[A-Z]{6}\+/, '').split(/[-,]/).slice(1).join('-') || raw;
  // « Bold », « Black », « Semibold », « Demi », et « Medi » (Nimbus, ex. NimbusRomNo9L-Medi)
  if (/bold|black|heavy|semibold|demi|medi(?!um)|\bbd\b|cmbx/i.test(style) || /cmbx|bold/i.test(raw)) bold = true;
  if (/ital|obli|slant|cmti|cmsl/i.test(style) || /cmti|cmsl|italic/i.test(raw)) italic = true;

  let family = raw ? cleanFontName(raw) : '';
  const mapped = FONT_MAP.find(([re]) => re.test(family.replace(/\s+/g, ' ')))?.[1];
  if (mapped) family = mapped;
  else if (!family || /^(g_)?d\d|^f\d+$|^T\d/i.test(family) || !isInstalled(family)) {
    // Police inconnue de l'ordinateur : police Windows de même style
    family = GENERIC[generic ?? ''] ?? 'Arial';
  }
  return { family, bold, italic };
}

function median(values: number[]) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function buildLines(items: { str: string; x: number; y: number; w: number; size: number; info: FontInfo }[]): Line[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Line[] = [];
  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - it.y) < Math.max(2, Math.min(last.size, it.size) * 0.5)) {
      (last as Line & { items: typeof items }).items.push(it);
      last.size = Math.max(last.size, it.size);
    } else {
      const l = { y: it.y, xMin: 0, xMax: 0, size: it.size, runs: [], items: [it] } as Line & { items: typeof items };
      lines.push(l);
    }
  }
  for (const line of lines as (Line & { items: typeof items })[]) {
    line.items.sort((a, b) => a.x - b.x);
    line.xMin = line.items[0].x;
    line.xMax = Math.max(...line.items.map((i) => i.x + i.w));
    let prevEnd: number | null = null;
    for (const it of line.items) {
      let text = it.str;
      if (prevEnd !== null) {
        const gap = it.x - prevEnd;
        const prev = line.runs[line.runs.length - 1];
        const needsSpace = gap > it.size * 0.15 && !/\s$/.test(prev?.text ?? '') && !/^\s/.test(text);
        if (needsSpace) text = (gap > it.size * 3 ? '\t' : ' ') + text;
      }
      prevEnd = it.x + it.w;
      const prev = line.runs[line.runs.length - 1];
      const size = Math.round(it.size * 2) / 2;
      if (
        prev &&
        prev.bold === it.info.bold &&
        prev.italic === it.info.italic &&
        prev.font === it.info.family &&
        Math.abs(prev.size - size) < 0.6
      ) {
        prev.text += text;
      } else {
        line.runs.push({ text, size, bold: it.info.bold, italic: it.info.italic, font: it.info.family });
      }
    }
    delete (line as Partial<typeof line>).items;
  }
  return lines.filter((l) => l.runs.some((r) => r.text.trim()));
}

const BULLET = /^\s*([•·▪■◦●○‣\-–—*]|\d{1,3}[.)]|[a-zA-Z][.)])\s/;

function buildParagraphs(lines: Line[], pageWidth: number): Para[] {
  if (!lines.length) return [];
  const left = Math.min(...lines.map((l) => l.xMin));
  const right = Math.max(...lines.map((l) => l.xMax));
  const contentWidth = Math.max(1, right - left);
  const center = (left + right) / 2;

  const isCentered = (l: Line) => {
    const mid = (l.xMin + l.xMax) / 2;
    return (
      l.xMax - l.xMin < contentWidth * 0.8 &&
      l.xMin > left + l.size * 2 &&
      Math.abs(mid - center) < Math.max(l.size * 1.5, pageWidth * 0.03)
    );
  };

  const paras: Para[] = [];
  let cur: Para | null = null;
  let prev: Line | null = null;
  for (const line of lines) {
    const text = line.runs.map((r) => r.text).join('');
    let newPara = !cur || !prev;
    if (cur && prev) {
      const gap = prev.y - line.y;
      const lineHeight = Math.max(prev.size, line.size);
      if (gap < 0 || gap > lineHeight * 1.75) newPara = true; // grand espace ou changement de colonne
      else if (Math.abs(line.size - prev.size) > 1.2) newPara = true; // changement de taille (titre)
      else if (BULLET.test(text)) newPara = true; // élément de liste
      else if (prev.xMax < right - Math.max(prev.size * 5, contentWidth * 0.15)) newPara = true; // ligne précédente courte
      else if (line.xMin > prev.xMin + line.size * 1.2) newPara = true; // retrait de première ligne
      else if (isCentered(line) !== cur.centered) newPara = true;
    }
    if (newPara) {
      cur = { lines: [line], size: line.size, centered: isCentered(line) };
      paras.push(cur);
    } else {
      cur!.lines.push(line);
    }
    prev = line;
  }
  return paras;
}

function paraToDocx(p: Para, bodySize: number): Paragraph {
  const merged: Run[] = [];
  p.lines.forEach((line, li) => {
    line.runs.forEach((r, ri) => {
      const run = { ...r };
      if (li > 0 && ri === 0) {
        const last = merged[merged.length - 1];
        if (last && /[a-zà-ÿ]-$/.test(last.text) && /^[a-zà-ÿ]/.test(run.text)) {
          // Mot coupé en fin de ligne : « conver- sion » → « conversion »
          last.text = last.text.slice(0, -1);
        } else if (last && !/\s$/.test(last.text) && !/^\s/.test(run.text)) {
          run.text = ' ' + run.text;
        }
      }
      merged.push(run);
    });
  });
  const runs = merged.map(
    (r) =>
      new TextRun({
        text: r.text.replace(/\t/g, '    '),
        bold: r.bold || undefined,
        italics: r.italic || undefined,
        size: Math.round(r.size * 2),
        font: r.font,
        color: '000000',
      }),
  );

  const ratio = p.size / (bodySize || p.size);
  const heading = ratio >= 1.6 ? HeadingLevel.HEADING_1 : ratio >= 1.25 ? HeadingLevel.HEADING_2 : undefined;
  return new Paragraph({
    children: runs,
    heading,
    alignment: p.centered ? AlignmentType.CENTER : undefined,
    spacing: { after: Math.round(Math.min(p.size, 14) * 0.5 * PT_TO_TWIP) },
  });
}

function dataUrlToBytes(url: string): Uint8Array {
  const b64 = url.split(',')[1];
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function pdfToDocx(bytes: Uint8Array, options: WordOptions): Promise<Blob> {
  const doc = await openPdf(bytes);
  const total = doc.numPages;
  const pagesData: { paras: Para[]; width: number; height: number; image?: { data: Uint8Array; w: number; h: number } }[] = [];
  const allSizes: number[] = [];
  let marginLeft = Infinity;

  for (let n = 1; n <= total; n++) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    // Charge les polices pour pouvoir lire leur nom (gras, italique…)
    await page.getOperatorList();
    const content = await page.getTextContent();
    const items: { str: string; x: number; y: number; w: number; size: number; info: FontInfo }[] = [];
    let chars = 0;
    for (const raw of content.items) {
      if (!('str' in raw)) continue;
      const it = raw as TextItem;
      if (!it.str) continue;
      const t = it.transform;
      // Convertit dans le repère de la page affichée (gère les pages tournées)
      const [x, y] = vp.convertToViewportPoint(t[4], t[5]);
      const size = Math.hypot(t[2], t[3]) || it.height || 10;
      items.push({
        str: it.str,
        x,
        y: vp.height - y,
        w: it.width,
        size,
        info: fontInfo(page, it.fontName, content.styles[it.fontName]?.fontFamily),
      });
      chars += it.str.trim().length;
      for (let i = 0; i < it.str.length; i++) allSizes.push(size);
    }

    const entry: (typeof pagesData)[number] = { paras: [], width: vp.width, height: vp.height };
    if (chars < 15 && options.scannedAsImages) {
      const img = await renderPage(doc, n, Math.min(1600, vp.width * 2), 'image/jpeg');
      entry.image = { data: dataUrlToBytes(img.url), w: img.width, h: img.height };
    } else {
      const lines = buildLines(items);
      if (lines.length) marginLeft = Math.min(marginLeft, ...lines.map((l) => l.xMin));
      entry.paras = buildParagraphs(lines, vp.width);
    }
    pagesData.push(entry);
    page.cleanup();
    options.onProgress?.(n, total);
  }
  await doc.loadingTask.destroy();

  const bodySize = median(allSizes) || 11;
  const first = pagesData[0] ?? { width: 595, height: 842 };
  const margin = Math.min(90, Math.max(36, Number.isFinite(marginLeft) ? marginLeft : 72));
  const contentWidthPt = first.width - margin * 2;

  const children: Paragraph[] = [];
  pagesData.forEach((p, i) => {
    if (i > 0 && options.pageBreaks) children.push(new Paragraph({ children: [new PageBreak()] }));
    if (p.image) {
      const maxW = contentWidthPt * PT_TO_PX;
      const maxH = (first.height - margin * 2) * PT_TO_PX * 0.98;
      const scale = Math.min(maxW / p.image.w, maxH / p.image.h);
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new ImageRun({
              type: 'jpg',
              data: p.image.data,
              transformation: { width: Math.round(p.image.w * scale), height: Math.round(p.image.h * scale) },
            }),
          ],
        }),
      );
    } else {
      for (const para of p.paras) children.push(paraToDocx(para, bodySize));
    }
  });
  if (!children.length) children.push(new Paragraph(''));

  const docx = new Document({
    creator: 'Ultimate PDF',
    styles: {
      default: {
        document: { run: { size: Math.round(bodySize * 2), font: 'Arial' } },
        heading1: { run: { color: '000000', bold: true } },
        heading2: { run: { color: '000000', bold: true } },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: Math.round(first.width * PT_TO_TWIP), height: Math.round(first.height * PT_TO_TWIP) },
            margin: {
              top: Math.round(margin * PT_TO_TWIP),
              bottom: Math.round(margin * PT_TO_TWIP),
              left: Math.round(margin * PT_TO_TWIP),
              right: Math.round(margin * PT_TO_TWIP),
            },
          },
        },
        children,
      },
    ],
  });
  return Packer.toBlob(docx);
}
