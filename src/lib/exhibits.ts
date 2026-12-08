import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { encodable, isolate, loadEditable, toPdfSpace, visualSize } from './stamp';

export interface Piece {
  title: string;
  /** Contenu PDF de la pièce (les images sont converties avant). */
  bytes: Uint8Array;
}

export interface ExhibitOptions {
  heading: string;
  /** Lignes d'en-tête du bordereau (« Affaire : … »), vides ignorées. */
  info: [string, string][];
  /** Mot du tampon : « Pièce n° » ou « Exhibit ». */
  label: string;
  colTitle: string;
  colPages: string;
  /** Tamponner chaque page de la pièce, ou seulement la première. */
  everyPage: boolean;
  color: [number, number, number];
}

const A4: [number, number] = [595.28, 841.89];

/** Coupe un texte en lignes qui tiennent dans `width`. */
function wrap(font: PDFFont, text: string, size: number, width: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const tryLine = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(tryLine, size) <= width || !line) line = tryLine;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  // Mot plus long que la colonne : coupé au caractère
  return lines.flatMap((l) => {
    if (font.widthOfTextAtSize(l, size) <= width) return [l];
    const parts: string[] = [];
    let cur = '';
    for (const ch of l) {
      if (font.widthOfTextAtSize(cur + ch, size) > width && cur) {
        parts.push(cur);
        cur = ch;
      } else cur += ch;
    }
    return cur ? [...parts, cur] : parts;
  });
}

/** Ajoute en tête de `doc` les pages du bordereau. */
async function drawList(doc: PDFDocument, pieces: { title: string; pages: number }[], o: ExhibitOptions) {
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const [W, H] = A4;
  const M = 56;
  const colN = 60;
  const colP = 60;
  const colT = W - 2 * M - colN - colP;
  const pages: PDFPage[] = [];
  let page!: PDFPage;
  let y = 0;
  const newPage = () => {
    page = doc.insertPage(pages.length, A4);
    pages.push(page);
    y = H - M;
  };
  const header = () => {
    page.drawRectangle({ x: M, y: y - 22, width: W - 2 * M, height: 22, color: rgb(0.93, 0.94, 1) });
    page.drawText(encodable(bold, 'N°'), { x: M + 8, y: y - 15, size: 10, font: bold });
    page.drawText(encodable(bold, o.colTitle), { x: M + colN + 8, y: y - 15, size: 10, font: bold });
    page.drawText(encodable(bold, o.colPages), { x: W - M - colP + 8, y: y - 15, size: 10, font: bold });
    y -= 22;
  };

  newPage();
  const title = encodable(bold, o.heading);
  page.drawText(title, { x: (W - bold.widthOfTextAtSize(title, 15)) / 2, y: y - 15, size: 15, font: bold });
  y -= 45;
  for (const [k, v] of o.info) {
    if (!v.trim()) continue;
    const key = encodable(bold, `${k} : `);
    const lines = wrap(font, encodable(font, v.trim()), 11, W - 2 * M - bold.widthOfTextAtSize(key, 11));
    page.drawText(key, { x: M, y, size: 11, font: bold });
    lines.forEach((l, i) => page.drawText(l, { x: M + bold.widthOfTextAtSize(key, 11), y: y - i * 15, size: 11, font }));
    y -= 15 * lines.length + 4;
  }
  y -= 14;
  header();

  pieces.forEach((p, i) => {
    const lines = wrap(font, encodable(font, p.title), 10.5, colT - 16);
    const rowH = Math.max(24, lines.length * 14 + 10);
    if (y - rowH < M + 20) {
      newPage();
      header();
    }
    const top = y;
    page.drawLine({ start: { x: M, y: top - rowH }, end: { x: W - M, y: top - rowH }, thickness: 0.5, color: rgb(0.8, 0.82, 0.88) });
    page.drawText(String(i + 1), { x: M + 8, y: top - 16, size: 10.5, font: bold });
    lines.forEach((l, k) => page.drawText(l, { x: M + colN + 8, y: top - 16 - k * 14, size: 10.5, font }));
    page.drawText(String(p.pages), { x: W - M - colP + 8, y: top - 16, size: 10.5, font });
    y -= rowH;
  });
  // Pied de page du bordereau
  pages.forEach((pg, i) => {
    if (pages.length > 1) pg.drawText(`${i + 1} / ${pages.length}`, { x: W / 2 - 10, y: 30, size: 9, font, color: rgb(0.4, 0.4, 0.45) });
  });
  return pages.length;
}

/** Tampon « Pièce n° X » dans le coin supérieur droit de la page affichée. */
function stampPage(doc: PDFDocument, page: PDFPage, bold: PDFFont, text: string, color: [number, number, number]) {
  const { w, h } = visualSize(page);
  const size = Math.max(9, Math.min(13, w / 45));
  const tw = bold.widthOfTextAtSize(text, size);
  const bw = tw + size * 1.4;
  const bh = size * 2;
  const margin = Math.min(24, w / 25);
  const vx = w - margin - bw;
  const vy = h - margin - bh;
  isolate(doc, page);
  const corner = toPdfSpace(page, vx, vy);
  page.drawRectangle({
    x: corner.x,
    y: corner.y,
    width: bw,
    height: bh,
    color: rgb(1, 1, 1),
    borderColor: rgb(...color),
    borderWidth: 1.5,
    rotate: degrees(corner.angle),
  });
  const a = (corner.angle * Math.PI) / 180;
  const dx = size * 0.7;
  const dy = size * 0.68;
  page.drawText(text, {
    x: corner.x + dx * Math.cos(a) - dy * Math.sin(a),
    y: corner.y + dx * Math.sin(a) + dy * Math.cos(a),
    size,
    font: bold,
    color: rgb(...color),
    rotate: degrees(corner.angle),
  });
}

/**
 * Tamponne chaque pièce et construit le dossier : bordereau puis pièces dans
 * l'ordre. Renvoie aussi chaque pièce tamponnée séparément.
 */
export async function buildExhibits(pieces: Piece[], o: ExhibitOptions, onProgress?: (d: number, t: number) => void) {
  const stamped: { title: string; bytes: Uint8Array; pages: number }[] = [];
  let i = 0;
  for (const p of pieces) {
    onProgress?.(++i, pieces.length);
    const doc = await loadEditable(p.bytes);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const text = encodable(bold, `${o.label} ${i}`);
    doc.getPages().forEach((page, k) => {
      if (o.everyPage || k === 0) stampPage(doc, page, bold, text, o.color);
    });
    stamped.push({ title: p.title, bytes: await doc.save(), pages: doc.getPageCount() });
  }

  const list = await PDFDocument.create();
  await drawList(list, stamped, o);
  const listBytes = await list.save();

  const all = await PDFDocument.load(listBytes);
  for (const s of stamped) {
    const src = await PDFDocument.load(s.bytes);
    const copied = await all.copyPages(src, src.getPageIndices());
    copied.forEach((pg) => all.addPage(pg));
  }
  return { single: await all.save(), list: listBytes, pieces: stamped };
}
