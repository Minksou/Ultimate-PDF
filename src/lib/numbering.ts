import { drawCentered, encodable, isolate, openForStamp, visualSize } from './stamp';

export type VPos = 'top' | 'bottom';
export type HPos = 'left' | 'center' | 'right';

export interface NumberingOptions {
  vertical: VPos;
  horizontal: HPos;
  /** Modèle du texte : {n} = numéro, {total} = nombre total de pages. */
  template: string;
  /** Numéro de la première page numérotée. */
  start: number;
  /** Première page (base 1) qui reçoit un numéro. */
  fromPage: number;
  size: number;
  margin: number;
  color: [number, number, number];
}

export async function addPageNumbers(bytes: Uint8Array, o: NumberingOptions) {
  const { doc, font } = await openForStamp(bytes);
  const pages = doc.getPages();
  const numbered = pages.length - (o.fromPage - 1);
  pages.forEach((page, i) => {
    if (i + 1 < o.fromPage) return;
    const n = o.start + (i + 1 - o.fromPage);
    const text = encodable(font, o.template.replaceAll('{n}', String(n)).replaceAll('{total}', String(o.start + numbered - 1)));
    const { w, h } = visualSize(page);
    const width = font.widthOfTextAtSize(text, o.size);
    const cx = o.horizontal === 'left' ? o.margin + width / 2 : o.horizontal === 'right' ? w - o.margin - width / 2 : w / 2;
    const cy = o.vertical === 'top' ? h - o.margin - o.size / 2 : o.margin + o.size / 2;
    isolate(doc, page);
    drawCentered(page, font, text, cx, cy, { size: o.size, color: o.color });
  });
  return doc.save();
}
