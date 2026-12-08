import {
  Document,
  FrameAnchorType,
  FrameWrap,
  HorizontalPositionRelativeFrom,
  ImageRun,
  LineRuleType,
  Packer,
  Paragraph,
  TextRun,
  VerticalPositionRelativeFrom,
  type ISectionOptions,
} from 'docx';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { openPdf, pdfjs } from './pdfjs';
import { fontInfo, type FontInfo } from './toWord';

/*
 * Conversion PDF → Word « mise en page fidèle ».
 *
 * Pour chaque page :
 *  1. on dessine la page SANS son texte (formes, couleurs, images, tableaux)
 *     et on la place en arrière-plan de la page Word ;
 *  2. on dessine la page complète et on compare les deux rendus pour
 *     retrouver la couleur exacte de chaque morceau de texte ;
 *  3. chaque ligne (ou cellule) de texte devient un cadre Word positionné
 *     au point près, avec sa police, sa taille, son gras / italique et sa
 *     couleur. Un espacement de caractères compense les différences de
 *     largeur entre polices, pour que chaque ligne garde sa longueur.
 *
 * Résultat : visuellement identique au PDF, et le texte reste modifiable.
 */

const TWIP = 20; // 1 pt = 20 twips
const PX = 96 / 72; // 1 pt en pixels Word
const BG_SCALE = 2; // résolution de l'arrière-plan (144 dpi)

const TEXT_OPS = new Set([
  pdfjs.OPS.showText,
  pdfjs.OPS.showSpacedText,
  pdfjs.OPS.nextLineShowText,
  pdfjs.OPS.nextLineSetSpacingShowText,
]);

interface Item {
  str: string;
  x: number; // gauche, en pt depuis le bord gauche
  base: number; // ligne de base, en pt depuis le haut
  w: number;
  size: number;
  info: FontInfo;
  color: string | null; // null = texte invisible (ex. couche OCR d'un scan)
}

interface Segment {
  items: Item[];
  xMin: number;
  xMax: number;
  base: number;
  size: number;
}

export interface LayoutOptions {
  onProgress?: (done: number, total: number) => void;
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  return { c, ctx };
}

const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

/** Couleur moyenne des pixels qui changent entre le rendu sans texte et le rendu complet. */
function sampleColor(full: ImageData, bg: ImageData, x0: number, y0: number, x1: number, y1: number): string | null {
  const W = full.width;
  const H = full.height;
  x0 = Math.max(0, Math.floor(x0));
  y0 = Math.max(0, Math.floor(y0));
  x1 = Math.min(W - 1, Math.ceil(x1));
  y1 = Math.min(H - 1, Math.ceil(y1));
  // On garde les pixels les plus différents (cœur des lettres), pas l'anticrénelage qui éclaircit la couleur
  const diffs: { d: number; i: number }[] = [];
  let maxD = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * W + x) * 4;
      const d = Math.abs(full.data[i] - bg.data[i]) + Math.abs(full.data[i + 1] - bg.data[i + 1]) + Math.abs(full.data[i + 2] - bg.data[i + 2]);
      if (d < 60) continue;
      diffs.push({ d, i });
      if (d > maxD) maxD = d;
    }
  }
  if (!diffs.length) return null;
  let r = 0, g = 0, b = 0, n = 0;
  for (const { d, i } of diffs) {
    if (d < maxD * 0.9) continue;
    r += full.data[i];
    g += full.data[i + 1];
    b += full.data[i + 2];
    n++;
  }
  [r, g, b] = [r / n, g / n, b / n];
  // Noir et blanc « presque purs » : on arrondit (évite des 040404 dus au lissage)
  if (Math.max(r, g, b) < 24) return '000000';
  if (Math.min(r, g, b) > 236) return 'FFFFFF';
  return hex(r) + hex(g) + hex(b);
}

function isBlank(img: ImageData) {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4 * 7) if (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250) return false;
  return true;
}

function segments(items: Item[]): Segment[] {
  const sorted = [...items].sort((a, b) => a.base - b.base || a.x - b.x);
  const lines: Item[][] = [];
  for (const it of sorted) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(line[0].base - it.base) < Math.min(line[0].size, it.size) * 0.4) line.push(it);
    else lines.push([it]);
  }
  const out: Segment[] = [];
  for (const line of lines) {
    line.sort((a, b) => a.x - b.x);
    let cur: Segment | null = null;
    for (const it of line) {
      const gap = cur ? it.x - cur.xMax : Infinity;
      // grand écart horizontal = autre colonne ou autre cellule de tableau
      if (!cur || gap > Math.max(it.size, cur.size) * 1.2 || gap < -it.size) {
        cur = { items: [], xMin: it.x, xMax: it.x + it.w, base: it.base, size: it.size };
        out.push(cur);
      }
      cur.items.push(it);
      cur.xMax = Math.max(cur.xMax, it.x + it.w);
      cur.size = Math.max(cur.size, it.size);
    }
  }
  return out;
}

const measureCtx = document.createElement('canvas').getContext('2d')!;
function cssFont(info: FontInfo, size: number) {
  return `${info.italic ? 'italic ' : ''}${info.bold ? 'bold ' : ''}${size}px "${info.family}", Arial, sans-serif`;
}

function segmentToParagraph(seg: Segment): Paragraph | null {
  // Reconstitue le texte avec les espaces, et regroupe les morceaux de même style
  type R = { text: string; info: FontInfo; size: number; color: string };
  const runs: R[] = [];
  let prevEnd: number | null = null;
  for (const it of seg.items) {
    let text = it.str;
    if (prevEnd !== null && it.x - prevEnd > it.size * 0.12 && !/\s$/.test(runs[runs.length - 1]?.text ?? '') && !/^\s/.test(text)) {
      text = ' ' + text;
    }
    prevEnd = it.x + it.w;
    const color = it.color ?? '000000';
    const last = runs[runs.length - 1];
    if (last && last.color === color && last.info.family === it.info.family && last.info.bold === it.info.bold && last.info.italic === it.info.italic && Math.abs(last.size - it.size) < 0.3) {
      last.text += text;
    } else {
      runs.push({ text, info: it.info, size: Math.round(it.size * 2) / 2, color });
    }
  }
  const plain = runs.map((r) => r.text).join('');
  if (!plain.trim()) return null;

  // Ajuste l'espacement des lettres pour que la ligne ait la même largeur que dans le PDF
  let measured = 0;
  for (const r of runs) {
    measureCtx.font = cssFont(r.info, r.size);
    measured += measureCtx.measureText(r.text).width;
  }
  const target = seg.xMax - seg.xMin;
  const chars = Math.max(1, Array.from(plain).length - 1);
  let spacing = (target - measured) / chars; // en pt par caractère
  spacing = Math.max(-seg.size * 0.12, Math.min(seg.size * 0.25, spacing));
  const spacingTw = Math.round(spacing * TWIP);

  const lineH = seg.size * 1.2;
  const descent = seg.size * 0.22;
  const top = seg.base - (lineH - descent);

  return new Paragraph({
    frame: {
      type: 'absolute',
      position: { x: Math.round(seg.xMin * TWIP), y: Math.round(top * TWIP) },
      width: Math.round((target + seg.size * 3) * TWIP),
      anchor: { horizontal: FrameAnchorType.PAGE, vertical: FrameAnchorType.PAGE },
      wrap: FrameWrap.NONE,
    },
    spacing: { before: 0, after: 0, line: Math.round(lineH * TWIP), lineRule: LineRuleType.EXACT },
    children: runs.map(
      (r) =>
        new TextRun({
          text: r.text,
          font: r.info.family,
          size: Math.round(r.size * 2),
          bold: r.info.bold || undefined,
          italics: r.info.italic || undefined,
          color: r.color,
          characterSpacing: spacingTw || undefined,
        }),
    ),
  });
}

function canvasToJpeg(c: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) =>
    c.toBlob(
      (b) => (b ? b.arrayBuffer().then((buf) => resolve(new Uint8Array(buf)), reject) : reject(new Error('Image impossible'))),
      'image/jpeg',
      0.88,
    ),
  );
}

export async function pdfToDocxLayout(bytes: Uint8Array, options: LayoutOptions = {}): Promise<Blob> {
  const doc = await openPdf(bytes);
  const total = doc.numPages;
  const sections: ISectionOptions[] = [];

  for (let n = 1; n <= total; n++) {
    const page = await doc.getPage(n);
    const vp1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: BG_SCALE });

    // 1. rendu complet et rendu sans texte
    const full = makeCanvas(vp.width, vp.height);
    await page.render({ canvas: full.c, canvasContext: full.ctx, viewport: vp }).promise;
    const bg = makeCanvas(vp.width, vp.height);
    await page.render({
      canvas: bg.c,
      canvasContext: bg.ctx,
      viewport: vp,
      operationsFilter: (i, list) => !TEXT_OPS.has(list.fnArray[i]),
    }).promise;
    const fullData = full.ctx.getImageData(0, 0, full.c.width, full.c.height);
    const bgData = bg.ctx.getImageData(0, 0, bg.c.width, bg.c.height);

    // 2. texte avec position, police et couleur
    const content = await page.getTextContent();
    const items: Item[] = [];
    let rotatedCopied = false;
    for (const raw of content.items) {
      if (!('str' in raw)) continue;
      const it = raw as TextItem;
      if (!it.str || !it.str.trim()) continue;
      const t = it.transform;
      const size = Math.hypot(t[2], t[3]) || it.height || 10;
      // Matrice du texte dans le repère de la page affichée (tient compte de /Rotate)
      const m = pdfjs.Util.transform(vp1.transform, t);
      const horizontal = m[0] > 0 && Math.abs(m[1]) < Math.abs(m[0]) * 0.02;
      if (!horizontal) {
        // Texte tourné (vertical, à l'envers…) : un cadre Word ne sait pas le tourner.
        // On recopie ses pixels du rendu complet vers le fond, pour qu'il reste à l'identique.
        const n = Math.hypot(m[0], m[1]) || 1;
        const u = [m[0] / n, m[1] / n];
        const nu = Math.hypot(m[2], m[3]) || 1;
        const up = [m[2] / nu, m[3] / nu];
        const pts = [
          [m[4] - up[0] * size * 0.3, m[5] - up[1] * size * 0.3],
          [m[4] + up[0] * size * 1.1, m[5] + up[1] * size * 1.1],
        ].flatMap(([x, y]) => [[x, y], [x + u[0] * it.width, y + u[1] * it.width]]);
        const xs = pts.map((q) => q[0] * BG_SCALE);
        const ys = pts.map((q) => q[1] * BG_SCALE);
        const x0 = Math.floor(Math.min(...xs)) - 2, y0 = Math.floor(Math.min(...ys)) - 2;
        const w = Math.ceil(Math.max(...xs)) + 2 - x0, h = Math.ceil(Math.max(...ys)) + 2 - y0;
        if (w > 0 && h > 0) {
          bg.ctx.drawImage(full.c, x0, y0, w, h, x0, y0, w, h);
          rotatedCopied = true;
        }
        continue;
      }
      const [x, base] = [m[4], m[5]];
      const color = sampleColor(fullData, bgData, x * BG_SCALE, (base - size * 0.8) * BG_SCALE, (x + it.width) * BG_SCALE, (base + size * 0.15) * BG_SCALE);
      items.push({ str: it.str, x, base, w: it.width, size, info: fontInfo(page, it.fontName, content.styles[it.fontName]?.fontFamily), color });
    }
    // Texte invisible (couche OCR d'un scan) : l'image de fond suffit, on ne le recopie pas
    const visible = items.filter((i) => i.color !== null);

    const children: Paragraph[] = [];
    for (const seg of segments(visible)) {
      const p = segmentToParagraph(seg);
      if (p) children.push(p);
    }
    // Image de fond ancrée dans le DERNIER paragraphe de la page (sinon LibreOffice décale le texte d'une page)
    if (rotatedCopied || !isBlank(bgData)) {
      children.push(
        new Paragraph({
          children: [
            new ImageRun({
              type: 'jpg',
              data: await canvasToJpeg(bg.c),
              transformation: { width: Math.round(vp1.width * PX), height: Math.round(vp1.height * PX) },
              floating: {
                horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 0 },
                verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 0 },
                behindDocument: true,
                allowOverlap: true,
              },
            }),
          ],
        }),
      );
    }
    if (!children.length) children.push(new Paragraph(''));

    sections.push({
      properties: {
        page: {
          size: { width: Math.round(vp1.width * TWIP), height: Math.round(vp1.height * TWIP) },
          margin: { top: 0, bottom: 0, left: 0, right: 0, header: 0, footer: 0 },
        },
      },
      children,
    });
    page.cleanup();
    options.onProgress?.(n, total);
  }
  await doc.loadingTask.destroy();

  return Packer.toBlob(
    new Document({
      creator: 'Ultimate PDF',
      styles: { default: { document: { run: { font: 'Arial' }, paragraph: { spacing: { before: 0, after: 0 } } } } },
      sections,
    }),
  );
}
