import { tr } from './i18n';
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

/**
 * Outils communs à « Numéroter les pages » et « Filigrane » : on écrit du
 * texte par-dessus chaque page, dans le sens où la page s'affiche (même si
 * elle a été pivotée), sans toucher au contenu existant.
 */

/** Taille de la page telle qu'elle s'affiche (largeur, hauteur). */
export function visualSize(page: PDFPage) {
  const { width, height } = page.getCropBox();
  const r = normRotation(page);
  return r % 180 === 0 ? { w: width, h: height } : { w: height, h: width };
}

function normRotation(page: PDFPage) {
  return (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
}

/**
 * Convertit un point exprimé dans la page affichée (origine en bas à gauche)
 * en coordonnées PDF, et donne l'angle à ajouter au texte.
 */
export function toPdfSpace(page: PDFPage, vx: number, vy: number) {
  const { x, y, width: w, height: h } = page.getCropBox();
  switch (normRotation(page)) {
    case 90:
      return { x: x + w - vy, y: y + vx, angle: 90 };
    case 180:
      return { x: x + w - vx, y: y + h - vy, angle: 180 };
    case 270:
      return { x: x + vy, y: y + h - vx, angle: 270 };
    default:
      return { x: x + vx, y: y + vy, angle: 0 };
  }
}

/**
 * Entoure le contenu existant de « q … Q » : si la page laisse un état
 * graphique modifié (échelle, couleur…), notre texte n'en hérite pas.
 */
export function isolate(doc: PDFDocument, page: PDFPage) {
  page.node.normalize();
  const start = doc.context.register(doc.context.stream('q'));
  const end = doc.context.register(doc.context.stream('Q'));
  page.node.wrapContentStreams(start, end);
}

/** Garde seulement les caractères que la police standard sait écrire. */
export function encodable(font: PDFFont, text: string) {
  const ok = new Set(font.getCharacterSet());
  return Array.from(text)
    .map((c) => (ok.has(c.codePointAt(0)!) ? c : c === '’' ? "'" : '?'))
    .join('');
}

export interface DrawOptions {
  size: number;
  color: [number, number, number];
  opacity?: number;
  /** Angle du texte dans la page affichée, en degrés (sens inverse des aiguilles). */
  rotate?: number;
}

/**
 * Écrit `text` centré sur le point (cx, cy) de la page affichée.
 */
export function drawCentered(page: PDFPage, font: PDFFont, text: string, cx: number, cy: number, o: DrawOptions) {
  const width = font.widthOfTextAtSize(text, o.size);
  const capHeight = font.heightAtSize(o.size, { descender: false });
  const a = ((o.rotate ?? 0) * Math.PI) / 180;
  // Point de départ de la ligne de base pour que le centre du texte tombe sur (cx, cy)
  const dx = width / 2;
  const dy = capHeight / 2;
  const sx = cx - (dx * Math.cos(a) - dy * Math.sin(a));
  const sy = cy - (dx * Math.sin(a) + dy * Math.cos(a));
  const p = toPdfSpace(page, sx, sy);
  page.drawText(text, {
    x: p.x,
    y: p.y,
    size: o.size,
    font,
    color: rgb(...o.color),
    opacity: o.opacity ?? 1,
    rotate: degrees(p.angle + (o.rotate ?? 0)),
  });
  return width;
}

/** Ouvre un PDF pour le modifier, avec des messages d'erreur clairs. */
export async function loadEditable(bytes: Uint8Array) {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch {
    throw new Error(tr("Ce fichier n'est pas un PDF valide.", 'This file is not a valid PDF.'));
  }
  if (doc.isEncrypted) throw new Error(tr('Ce PDF est protégé par un mot de passe.', 'This PDF is password-protected.'));
  return doc;
}

export async function openForStamp(bytes: Uint8Array, bold = false) {
  const doc = await loadEditable(bytes);
  const font = await doc.embedFont(bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica);
  return { doc, font };
}

export function hexToRgb(hex: string): [number, number, number] {
  const m = hex.replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return [0, 0, 0];
  return [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255];
}

/** Nom de fichier sans caractères interdits sous Windows. */
export function safeName(s: string) {
  return s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 120) || 'document';
}
