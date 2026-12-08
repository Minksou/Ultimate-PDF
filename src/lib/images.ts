import { PDFDocument } from 'pdf-lib';
import { openPdf } from './pdfjs';

type Progress = (done: number, total: number) => void;

export type PageSize = 'fit' | 'a4' | 'letter';
export type Orientation = 'auto' | 'portrait' | 'landscape';

const SIZES = { a4: [595.28, 841.89], letter: [612, 792] } as const;

export interface ImagesToPdfOptions {
  size: PageSize;
  orientation: Orientation;
  /** Marge en points (1 cm ≈ 28 pt). */
  margin: number;
}

/** Lit l'orientation EXIF d'un JPEG (1 = normale). */
function jpegOrientation(b: Uint8Array): number {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  let i = 2;
  while (i + 4 < b.length) {
    if (b[i] !== 0xff) return 1;
    const marker = b[i + 1];
    const len = (b[i + 2] << 8) | b[i + 3];
    if (marker === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) {
      const t = i + 10;
      const le = b[t] === 0x49;
      const u16 = (o: number) => (le ? b[t + o] | (b[t + o + 1] << 8) : (b[t + o] << 8) | b[t + o + 1]);
      const u32 = (o: number) => (le ? u16(o) | (u16(o + 2) << 16) : (u16(o) << 16) | u16(o + 2));
      const ifd = u32(4);
      const n = u16(ifd);
      for (let k = 0; k < n; k++) {
        const e = ifd + 2 + k * 12;
        if (u16(e) === 0x0112) return u16(e + 8);
      }
      return 1;
    }
    if (marker === 0xda) return 1;
    i += 2 + len;
  }
  return 1;
}

/** Image redessinée dans un canvas (formats non JPEG/PNG, ou photo à redresser). */
async function viaCanvas(file: Blob, type: 'image/jpeg' | 'image/png') {
  const bmp = await createImageBitmap(file); // applique l'orientation EXIF
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext('2d')!;
  if (type === 'image/jpeg') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const out = await c.convertToBlob({ type, quality: 0.92 });
  return new Uint8Array(await out.arrayBuffer());
}

export async function imagesToPdf(files: File[], o: ImagesToPdfOptions, onProgress?: Progress) {
  const doc = await PDFDocument.create();
  let i = 0;
  for (const file of files) {
    onProgress?.(++i, files.length);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
    const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
    let img;
    if (isJpeg && jpegOrientation(bytes) === 1) img = await doc.embedJpg(bytes);
    else if (isJpeg) img = await doc.embedJpg(await viaCanvas(file, 'image/jpeg'));
    else if (isPng) img = await doc.embedPng(bytes);
    else img = await doc.embedPng(await viaCanvas(file, 'image/png'));

    // Taille d'affichage : 1 pixel = 0,75 point (96 ppp), comme à l'écran
    const iw = img.width * 0.75;
    const ih = img.height * 0.75;
    let pw: number;
    let ph: number;
    if (o.size === 'fit') {
      pw = iw + 2 * o.margin;
      ph = ih + 2 * o.margin;
    } else {
      const [a, b] = SIZES[o.size];
      const landscape = o.orientation === 'landscape' || (o.orientation === 'auto' && iw > ih);
      [pw, ph] = landscape ? [b, a] : [a, b];
    }
    const page = doc.addPage([pw, ph]);
    const scale = Math.min((pw - 2 * o.margin) / iw, (ph - 2 * o.margin) / ih, o.size === 'fit' ? 1 : Infinity);
    const w = iw * scale;
    const h = ih * scale;
    page.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
  }
  return doc.save();
}

export type ImageFormat = 'jpg' | 'png';

/** Transforme chaque page (ou les pages choisies) en image. */
export async function pdfToImages(
  bytes: Uint8Array,
  o: { format: ImageFormat; dpi: number; pages?: number[] },
  onProgress?: Progress,
) {
  const src = await openPdf(bytes);
  const out: { page: number; bytes: Uint8Array }[] = [];
  try {
    const list = o.pages?.length ? o.pages : Array.from({ length: src.numPages }, (_, k) => k + 1);
    let done = 0;
    for (const n of list) {
      onProgress?.(++done, list.length);
      const page = await src.getPage(n);
      const vp = page.getViewport({ scale: o.dpi / 72 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
      const type = o.format === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('image'))), type, 0.9));
      out.push({ page: n, bytes: new Uint8Array(await blob.arrayBuffer()) });
      canvas.width = canvas.height = 0;
      page.cleanup();
    }
  } finally {
    await src.loadingTask.destroy();
  }
  return out;
}
