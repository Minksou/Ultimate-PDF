import { pdfjs, type PdfDoc } from './pdfjs';

/** Un morceau de texte de la page, en points, origine en haut à gauche. */
export interface TextBox {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Morceaux de texte horizontaux d'une page, avec leur position. */
export async function pageText(doc: PdfDoc, n: number): Promise<{ boxes: TextBox[]; width: number; height: number }> {
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const boxes: TextBox[] = [];
  for (const it of content.items) {
    if (!('str' in it) || !it.str.trim()) continue;
    const m = pdfjs.Util.transform(vp.transform, it.transform);
    const h = Math.hypot(m[2], m[3]) || 8;
    if (Math.abs(m[1]) > Math.abs(m[0]) * 0.05) continue;
    boxes.push({ str: it.str, x: m[4], y: m[5] - h, w: it.width, h });
  }
  page.cleanup();
  return { boxes, width: vp.width, height: vp.height };
}

/** Texte sans accents ni majuscules, pour chercher « emilie » dans « Émilie ». */
export function fold(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

let ctx: OffscreenCanvasRenderingContext2D | null = null;
function measure(text: string) {
  ctx ??= new OffscreenCanvas(1, 1).getContext('2d');
  if (!ctx) return text.length;
  ctx.font = '100px Arial, Helvetica, sans-serif';
  return ctx.measureText(text).width;
}

/**
 * Cherche un texte (sans tenir compte des accents ni des majuscules) ou un
 * motif (expression régulière) dans les morceaux de texte, et renvoie la zone
 * de chaque occurrence (largeur estimée au prorata des caractères).
 */
export function findInBoxes(boxes: TextBox[], query: string | RegExp): TextBox[] {
  const out: TextBox[] = [];
  const q = typeof query === 'string' ? fold(query.trim()) : null;
  if (q === '') return out;
  for (const b of boxes) {
    const s = q !== null ? fold(b.str) : b.str;
    if (s.length !== b.str.length) continue;
    // Largeurs mesurées avec une police proche, ramenées à la largeur réelle du morceau
    const full = measure(b.str) || 1;
    const ratio = b.w / full;
    const pad = b.h * 0.12;
    const push = (i: number, len: number) => {
      const x0 = b.x + measure(b.str.slice(0, i)) * ratio;
      const x1 = b.x + measure(b.str.slice(0, i + len)) * ratio;
      out.push({ str: b.str.slice(i, i + len), x: x0 - pad, y: b.y, w: x1 - x0 + 2 * pad, h: b.h });
    };
    if (q !== null) {
      for (let i = s.indexOf(q); i >= 0; i = s.indexOf(q, i + q.length)) push(i, q.length);
    } else {
      const re = new RegExp((query as RegExp).source, (query as RegExp).flags.includes('g') ? (query as RegExp).flags : (query as RegExp).flags + 'g');
      for (const m of s.matchAll(re)) if (m[0]) push(m.index ?? 0, m[0].length);
    }
  }
  return out;
}

/** Motifs prêts à l'emploi pour les données personnelles courantes. */
export const PATTERNS = {
  secu: /\b[12]\s?\d{2}\s?(0[1-9]|1[0-2]|[2-9]\d)\s?(\d{2}|2A|2B)\s?\d{3}\s?\d{3}(\s?\d{2})?\b/gi,
  email: /[\w.+-]+@[\w-]+(\.[\w-]+)+/g,
  phone: /(?:\+33\s?|\b0)[1-9](?:[\s.-]?\d{2}){4}\b/g,
  iban: /\b[A-Z]{2}\d{2}(?:\s?[\dA-Z]{4}){3,7}(?:\s?[\dA-Z]{1,3})?\b/g,
};
