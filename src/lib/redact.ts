import { PDFDocument } from 'pdf-lib';
import { openPdf } from './pdfjs';
import { fold } from './pdftext';

/** Zone à noircir, en points, origine en haut à gauche de la page affichée. */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Caviarde un PDF : chaque page qui contient une zone noircie est redessinée
 * en image avec les rectangles noirs, puis remplace la page d'origine. Le
 * texte, les images et les données cachées sous les rectangles disparaissent
 * donc vraiment. Les autres pages sont recopiées telles quelles, sauf si
 * `allPages` demande de toutes les transformer.
 */
export async function redactPdf(
  bytes: Uint8Array,
  areas: Map<number, Area[]>,
  o: { dpi?: number; allPages?: boolean } = {},
  onProgress?: (d: number, t: number) => void,
) {
  const dpi = o.dpi ?? 200;
  const view = await openPdf(bytes);
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const out = await PDFDocument.create();
  try {
    for (let n = 1; n <= view.numPages; n++) {
      onProgress?.(n, view.numPages);
      const boxes = areas.get(n) ?? [];
      if (!boxes.length && !o.allPages) {
        const [p] = await out.copyPages(src, [n - 1]);
        out.addPage(p);
        continue;
      }
      const page = await view.getPage(n);
      const vp1 = page.getViewport({ scale: 1 });
      const scale = dpi / 72;
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
      ctx.fillStyle = '#000';
      for (const b of boxes) ctx.fillRect(Math.floor(b.x * scale) - 1, Math.floor(b.y * scale) - 1, Math.ceil(b.w * scale) + 2, Math.ceil(b.h * scale) + 2);
      const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('image'))), 'image/jpeg', 0.92));
      const img = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
      const p = out.addPage([vp1.width, vp1.height]);
      p.drawImage(img, { x: 0, y: 0, width: vp1.width, height: vp1.height });
      canvas.width = canvas.height = 0;
      page.cleanup();
    }
  } finally {
    await view.loadingTask.destroy();
  }
  // Aucune information d'origine dans les propriétés du fichier
  out.setTitle('');
  out.setAuthor('');
  out.setSubject('');
  out.setKeywords([]);
  out.setCreator('Ultimate PDF');
  out.setProducer('Ultimate PDF');
  return out.save();
}

/** Vérifie qu'aucun des termes recherchés n'est encore lisible dans le fichier. */
export async function stillPresent(bytes: Uint8Array, terms: string[]) {
  if (!terms.length) return [];
  const doc = await openPdf(bytes);
  let text = '';
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const c = await page.getTextContent();
      text += ' ' + c.items.map((i) => ('str' in i ? i.str : '')).join(' ');
      page.cleanup();
    }
  } finally {
    await doc.loadingTask.destroy();
  }
  const t = fold(text).replace(/\s+/g, ' ');
  return terms.filter((w) => t.includes(fold(w).replace(/\s+/g, ' ')));
}
