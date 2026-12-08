import { StandardFonts, degrees, rgb } from 'pdf-lib';
import { encodable, isolate, loadEditable, toPdfSpace, visualSize } from './stamp';

/** Élément posé sur une page, en points, origine en haut à gauche de la page affichée. */
export interface Placement {
  id: string;
  page: number;
  kind: 'signature' | 'text';
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
}

function dataUrlBytes(url: string) {
  const b64 = url.split(',')[1] ?? '';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Pose la signature (image PNG) et les mentions sur les pages du PDF. */
export async function signPdf(bytes: Uint8Array, signaturePng: string | null, items: Placement[], color: [number, number, number]) {
  const doc = await loadEditable(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const img = signaturePng ? await doc.embedPng(dataUrlBytes(signaturePng)) : null;
  const pages = doc.getPages();
  const touched = new Set<number>();
  for (const it of items) {
    const page = pages[it.page - 1];
    if (!page) continue;
    if (!touched.has(it.page)) {
      isolate(doc, page);
      touched.add(it.page);
    }
    const { h: H } = visualSize(page);
    if (it.kind === 'signature' && img) {
      const p = toPdfSpace(page, it.x, H - it.y - it.h);
      page.drawImage(img, { x: p.x, y: p.y, width: it.w, height: it.h, rotate: degrees(p.angle) });
    } else if (it.kind === 'text' && it.text?.trim()) {
      const size = it.h * 0.72;
      const p = toPdfSpace(page, it.x, H - it.y - it.h * 0.78);
      page.drawText(encodable(font, it.text.trim()), { x: p.x, y: p.y, size, font, color: rgb(...color), rotate: degrees(p.angle) });
    }
  }
  return doc.save();
}

/**
 * Recadre une signature sur son tracé et rend le fond transparent.
 * `whiteToAlpha` efface aussi le fond blanc d'une photo ou d'un scan.
 */
export async function cleanSignature(source: CanvasImageSource & { width: number; height: number }, whiteToAlpha: boolean) {
  const c = document.createElement('canvas');
  c.width = source.width;
  c.height = source.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const i = (y * c.width + x) * 4;
      if (whiteToAlpha) {
        const lum = (d[i] + d[i + 1] + d[i + 2]) / 3;
        // Fond clair → transparent, avec une transition douce sur les bords du trait
        const a = lum > 215 ? 0 : lum < 150 ? 255 : Math.round(((215 - lum) / 65) * 255);
        d[i + 3] = Math.min(d[i + 3], a);
      }
      if (d[i + 3] > 20) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  ctx.putImageData(img, 0, 0);
  const pad = 4;
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1 + 2 * pad;
  out.height = y1 - y0 + 1 + 2 * pad;
  out.getContext('2d')!.drawImage(c, x0 - pad, y0 - pad, out.width, out.height, 0, 0, out.width, out.height);
  return { url: out.toDataURL('image/png'), ratio: out.width / out.height };
}
