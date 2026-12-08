import { PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFArray, PDFDict, PDFRef } from 'pdf-lib';
import { openPdf } from './pdfjs';
import { loadEditable } from './stamp';

export type Level = 'light' | 'recommended' | 'strong';

const SETTINGS: Record<Level, { maxSide: number; quality: number }> = {
  light: { maxSide: 2400, quality: 0.85 },
  recommended: { maxSide: 1700, quality: 0.72 },
  strong: { maxSide: 1100, quality: 0.55 },
};

type Progress = (done: number, total: number) => void;

/**
 * Compresse un PDF en gardant le texte sélectionnable : les images sont
 * réduites et réenregistrées en JPEG quand cela fait gagner de la place,
 * et la structure du fichier est réécrite de façon compacte.
 */
export async function compressPdf(bytes: Uint8Array, level: Level, onProgress?: Progress): Promise<Uint8Array> {
  const { maxSide, quality } = SETTINGS[level];
  const doc = await loadEditable(bytes);
  const all = doc.context.enumerateIndirectObjects();
  const isImage = (o: unknown): o is PDFRawStream => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image');
  // Les masques de transparence doivent rester en niveaux de gris : on n'y touche pas
  const masks = new Set<string>();
  for (const [, obj] of all) {
    if (!isImage(obj)) continue;
    for (const k of ['SMask', 'Mask']) {
      const m = obj.dict.get(PDFName.of(k));
      if (m instanceof PDFRef) masks.add(m.toString());
    }
  }
  const images: [PDFRawStream, PDFDict][] = [];
  for (const [ref, obj] of all) if (isImage(obj) && !masks.has(ref.toString())) images.push([obj, obj.dict]);
  let done = 0;
  for (const [stream, dict] of images) {
    onProgress?.(++done, images.length);
    try {
      const smaller = await recompress(stream, dict, maxSide, quality);
      if (!smaller) continue;
      const { data, width, height } = smaller;
      // Le flux est remplacé par un JPEG ; le masque de transparence éventuel (SMask) est gardé
      (stream as unknown as { contents: Uint8Array }).contents = data;
      dict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
      dict.set(PDFName.of('Width'), PDFNumber.of(width));
      dict.set(PDFName.of('Height'), PDFNumber.of(height));
      dict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
      dict.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB'));
      dict.set(PDFName.of('Length'), PDFNumber.of(data.length));
      for (const k of ['DecodeParms', 'Decode', 'Intent']) dict.delete(PDFName.of(k));
    } catch {
      /* image dans un format non pris en charge : on la garde telle quelle */
    }
  }
  const out = await doc.save({ useObjectStreams: true });
  return out.length < bytes.length ? out : bytes;
}

interface Result {
  data: Uint8Array;
  width: number;
  height: number;
}

async function recompress(stream: PDFRawStream, dict: PDFDict, maxSide: number, quality: number): Promise<Result | null> {
  const width = num(dict, 'Width');
  const height = num(dict, 'Height');
  if (!width || !height || width * height < 64 * 64) return null;
  if (dict.has(PDFName.of('ImageMask')) && dict.get(PDFName.of('ImageMask'))?.toString() === 'true') return null;
  let filter = filters(dict);
  const originalSize = stream.getContents().length;
  let raw = stream.getContents();
  // Étapes d'encodage texte (ASCII85, hexadécimal) avant le vrai format de l'image
  while (filter.length > 1) {
    if (filter[0] === 'ASCII85Decode' || filter[0] === 'A85') raw = ascii85(raw);
    else if (filter[0] === 'ASCIIHexDecode' || filter[0] === 'AHx') raw = asciiHex(raw);
    else return null;
    filter = filter.slice(1);
  }
  const cs = dict.get(PDFName.of('ColorSpace'));
  const csName = cs instanceof PDFName ? cs.asString() : null;
  const parms = dict.get(PDFName.of('DecodeParms'));
  const lastParms = parms instanceof PDFArray ? parms.get(parms.size() - 1) : parms;

  let bitmap: ImageBitmap | null = null;
  if (filter[0] === 'DCTDecode' || filter[0] === 'DCT') {
    if (csName !== '/DeviceRGB' && csName !== '/DeviceGray') return null; // CMYK, ICC… : on n'y touche pas
    if (dict.has(PDFName.of('Decode'))) return null;
    bitmap = await createImageBitmap(new Blob([raw as BlobPart], { type: 'image/jpeg' }));
  } else if (filter[0] === 'FlateDecode' || filter[0] === 'Fl') {
    if (num(dict, 'BitsPerComponent') !== 8 || dict.has(PDFName.of('Decode'))) return null;
    const comps = csName === '/DeviceRGB' ? 3 : csName === '/DeviceGray' ? 1 : 0;
    if (!comps) return null;
    let pixels = await inflate(raw);
    const predictor = lastParms instanceof PDFDict ? num(lastParms, 'Predictor') : 0;
    if (predictor >= 10) pixels = unpredictPng(pixels, width, comps);
    else if (predictor > 1) return null;
    if (pixels.length < width * height * comps) return null;
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0, j = 0; i < width * height; i++, j += comps) {
      rgba[i * 4] = pixels[j];
      rgba[i * 4 + 1] = pixels[comps === 3 ? j + 1 : j];
      rgba[i * 4 + 2] = pixels[comps === 3 ? j + 2 : j];
      rgba[i * 4 + 3] = 255;
    }
    bitmap = await createImageBitmap(new ImageData(rgba, width, height));
  } else {
    return null;
  }

  const ratio = Math.min(1, maxSide / Math.max(width, height));
  const w = Math.max(1, Math.round(width * ratio));
  const h = Math.max(1, Math.round(height * ratio));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  const data = new Uint8Array(await blob.arrayBuffer());
  // On ne garde la nouvelle version que si elle est nettement plus légère
  if (data.length > originalSize * 0.9) return null;
  return { data, width: w, height: h };
}

function num(dict: PDFDict, key: string) {
  const v = dict.get(PDFName.of(key));
  return v instanceof PDFNumber ? v.asNumber() : 0;
}

function filters(dict: PDFDict): string[] {
  const f = dict.get(PDFName.of('Filter'));
  if (f instanceof PDFName) return [f.asString().slice(1)];
  if (f instanceof PDFArray) return f.asArray().map((x) => (x instanceof PDFName ? x.asString().slice(1) : '?'));
  return [];
}

function ascii85(src: Uint8Array) {
  const out: number[] = [];
  let tuple = 0;
  let count = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === 0x7e) break; // « ~> » : fin
    if (c <= 0x20) continue;
    if (c === 0x7a && count === 0) { out.push(0, 0, 0, 0); continue; } // « z »
    tuple = tuple * 85 + (c - 33);
    if (++count === 5) {
      out.push((tuple >>> 24) & 255, (tuple >>> 16) & 255, (tuple >>> 8) & 255, tuple & 255);
      tuple = 0;
      count = 0;
    }
  }
  if (count > 0) {
    for (let k = count; k < 5; k++) tuple = tuple * 85 + 84;
    const bytes = [(tuple >>> 24) & 255, (tuple >>> 16) & 255, (tuple >>> 8) & 255, tuple & 255];
    out.push(...bytes.slice(0, count - 1));
  }
  return new Uint8Array(out);
}

function asciiHex(src: Uint8Array) {
  const hex = new TextDecoder().decode(src).replace(/[^0-9a-f]/gi, '');
  const out = new Uint8Array(Math.ceil(hex.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2).padEnd(2, '0'), 16);
  return out;
}

/** Annule les prédicteurs PNG (filtres de ligne) utilisés par de nombreux PDF. */
function unpredictPng(data: Uint8Array, width: number, bpp: number) {
  const row = width * bpp;
  const rows = Math.floor(data.length / (row + 1));
  const out = new Uint8Array(rows * row);
  for (let r = 0; r < rows; r++) {
    const type = data[r * (row + 1)];
    const src = r * (row + 1) + 1;
    const dst = r * row;
    for (let i = 0; i < row; i++) {
      const x = data[src + i];
      const a = i >= bpp ? out[dst + i - bpp] : 0;
      const b = r > 0 ? out[dst - row + i] : 0;
      const c = r > 0 && i >= bpp ? out[dst - row + i - bpp] : 0;
      let v = x;
      if (type === 1) v = x + a;
      else if (type === 2) v = x + b;
      else if (type === 3) v = x + ((a + b) >> 1);
      else if (type === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      }
      out[dst + i] = v & 255;
    }
  }
  return out;
}

async function inflate(data: Uint8Array) {
  const ds = new DecompressionStream('deflate');
  const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

/**
 * Compression maximale : chaque page devient une image JPEG. Le fichier est
 * beaucoup plus léger mais le texte n'est plus sélectionnable.
 */
export async function compressAsImages(bytes: Uint8Array, onProgress?: Progress): Promise<Uint8Array> {
  const src = await openPdf(bytes);
  const out = await PDFDocument.create();
  try {
    for (let i = 1; i <= src.numPages; i++) {
      onProgress?.(i, src.numPages);
      const page = await src.getPage(i);
      const vp1 = page.getViewport({ scale: 1 });
      const scale = 110 / 72;
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
      const blob = await new Promise<Blob>((res) => canvas.toBlob((b) => res(b!), 'image/jpeg', 0.6));
      const jpg = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
      const p = out.addPage([vp1.width, vp1.height]);
      p.drawImage(jpg, { x: 0, y: 0, width: vp1.width, height: vp1.height });
      page.cleanup();
    }
  } finally {
    await src.loadingTask.destroy();
  }
  return out.save({ useObjectStreams: true });
}
