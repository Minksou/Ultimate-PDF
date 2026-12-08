import { PDFDocument, degrees } from 'pdf-lib';
import { tr } from './i18n';

export interface PageRef {
  /** Identifiant du fichier source. */
  fileId: string;
  /** Index de la page dans le fichier source (base 0). */
  pageIndex: number;
  /** Rotation supplémentaire demandée par l'utilisateur (multiple de 90). */
  rotation?: number;
}

/**
 * Construit un nouveau PDF à partir d'une liste ordonnée de pages,
 * pouvant provenir de plusieurs fichiers.
 */
export async function buildPdf(
  pages: PageRef[],
  sources: Map<string, Uint8Array>,
): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const loaded = new Map<string, PDFDocument>();

  for (const ref of pages) {
    let src = loaded.get(ref.fileId);
    if (!src) {
      const bytes = sources.get(ref.fileId);
      if (!bytes) throw new Error(tr('Fichier source introuvable', 'Source file not found'));
      src = await PDFDocument.load(bytes, { ignoreEncryption: true });
      loaded.set(ref.fileId, src);
    }
    const [copied] = await out.copyPages(src, [ref.pageIndex]);
    if (ref.rotation) {
      const current = copied.getRotation().angle;
      copied.setRotation(degrees((current + ref.rotation) % 360));
    }
    out.addPage(copied);
  }
  return out.save();
}

/**
 * Analyse une saisie du type « 1-3, 5, 8-10 » et renvoie les groupes de pages
 * (base 1). Chaque élément séparé par une virgule ou un point-virgule devient
 * un fichier distinct.
 */
export function parseRanges(input: string, pageCount: number): { groups: number[][]; error?: string } {
  const parts = input.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return { groups: [], error: tr('Indiquez au moins une plage, par exemple 1-3, 4-6.', 'Enter at least one range, for example 1-3, 4-6.') };
  const groups: number[][] = [];
  for (const part of parts) {
    const m = part.match(/^(\d+)\s*(?:-|à|a)\s*(\d+|fin|end)$/i);
    const single = part.match(/^(\d+)$/);
    let from: number;
    let to: number;
    if (m) {
      from = parseInt(m[1], 10);
      to = /^\d+$/.test(m[2]) ? parseInt(m[2], 10) : pageCount;
    } else if (single) {
      from = to = parseInt(single[1], 10);
    } else {
      return { groups, error: tr(`« ${part} » n'est pas une plage valide.`, `"${part}" is not a valid range.`) };
    }
    if (from < 1 || to < 1 || from > pageCount || to > pageCount) {
      return { groups, error: tr(`La plage « ${part} » dépasse le document (${pageCount} pages).`, `Range "${part}" goes beyond the document (${pageCount} pages).`) };
    }
    const g: number[] = [];
    if (from <= to) for (let p = from; p <= to; p++) g.push(p);
    else for (let p = from; p >= to; p--) g.push(p);
    groups.push(g);
  }
  return { groups };
}
