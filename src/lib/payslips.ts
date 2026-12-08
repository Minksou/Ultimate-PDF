import { PDFDocument } from 'pdf-lib';
import { openPdf, pdfjs, type PdfDoc } from './pdfjs';

/** Un morceau de texte de la page, en points, origine en haut à gauche. */
export interface TextBox {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export async function pageText(doc: PdfDoc, n: number): Promise<{ boxes: TextBox[]; width: number; height: number }> {
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const boxes: TextBox[] = [];
  for (const it of content.items) {
    if (!('str' in it) || !it.str.trim()) continue;
    const m = pdfjs.Util.transform(vp.transform, it.transform);
    const h = Math.hypot(m[2], m[3]) || 8;
    // Texte horizontal seulement : un nom est toujours écrit dans le sens de lecture
    if (Math.abs(m[1]) > Math.abs(m[0]) * 0.05) continue;
    boxes.push({ str: it.str, x: m[4], y: m[5] - h, w: it.width * (vp.scale ?? 1), h });
  }
  page.cleanup();
  return { boxes, width: vp.width, height: vp.height };
}

// Libellés souvent collés au nom (« Nom : », « Salarié : »…)
const LABEL = /^(nom\s*(et|&)?\s*pr[ée]nom|pr[ée]nom\s*(et|&)?\s*nom|nom|salari[ée]e?|employ[ée]e?|name|employee|m\.|mr|mme|mlle|madame|monsieur|mrs|ms)\s*[:\-–]?\s*/i;

/**
 * Lit le nom écrit au même endroit que la zone choisie : les morceaux de
 * texte de la même ligne, collés les uns aux autres, à partir de la zone.
 */
export function readAt(boxes: TextBox[], anchor: TextBox): string {
  const tol = Math.max(2, anchor.h * 0.45);
  let line = boxes.filter((b) => Math.abs(b.y + b.h - (anchor.y + anchor.h)) <= tol);
  if (!line.length) return '';
  line = line.sort((a, b) => a.x - b.x);
  // Premier morceau qui commence à l'endroit choisi
  let i = line.findIndex((b) => b.x + b.w >= anchor.x - 2 && b.x <= anchor.x + Math.max(anchor.w, 4) - 1);
  if (i < 0) return '';
  const parts = [line[i].str];
  let end = line[i].x + line[i].w;
  const gap = Math.max(anchor.h * 1.2, 6);
  while (++i < line.length && line[i].x - end <= gap) {
    parts.push(line[i].x - end > anchor.h * 0.15 ? ' ' + line[i].str : line[i].str);
    end = Math.max(end, line[i].x + line[i].w);
  }
  let text = parts.join('').replace(/\s+/g, ' ').trim();
  for (let k = 0; k < 3 && LABEL.test(text); k++) text = text.replace(LABEL, '').trim();
  return text;
}

export interface Employee {
  id: string;
  name: string;
  /** Pages (base 1) du bulletin. */
  pages: number[];
  password: string;
}

/**
 * Lit le nom sur chaque page et regroupe les pages qui se suivent pour un
 * même salarié (bulletins sur plusieurs pages). Une page sans nom lisible
 * est rattachée au salarié précédent.
 */
export async function groupByEmployee(doc: PdfDoc, anchor: TextBox, onProgress?: (d: number, t: number) => void) {
  const groups: Employee[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    onProgress?.(n, doc.numPages);
    const { boxes } = await pageText(doc, n);
    const name = readAt(boxes, anchor);
    const last = groups[groups.length - 1];
    if (last && (!name || sameName(name, last.name))) last.pages.push(n);
    else groups.push({ id: `emp-${n}`, name: name || `Page ${n}`, pages: [n], password: '' });
  }
  return groups;
}

/** Forme simplifiée d'un nom pour comparer « DUPONT Marie » et « Marie Dupont ». */
export function nameKey(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .sort()
    .join(' ');
}

export function sameName(a: string, b: string) {
  return nameKey(a) === nameKey(b);
}

/** Trouve le mot de passe d'un salarié dans la liste importée. */
export function findPassword(name: string, table: Map<string, string>) {
  const key = nameKey(name);
  if (table.has(key)) return table.get(key)!;
  const words = new Set(key.split(' '));
  // Tolère un deuxième prénom en plus ou en moins
  for (const [k, v] of table) {
    const kw = k.split(' ');
    if (kw.length >= 2 && words.size >= 2 && (kw.every((w) => words.has(w)) || [...words].every((w) => kw.includes(w)))) return v;
  }
  return '';
}

export function safeFileName(s: string) {
  return s
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .replace(/\s+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 120) || 'document';
}

export async function openSource(bytes: Uint8Array) {
  return openPdf(bytes);
}

/** Crée un PDF par salarié (et le chiffre si un mot de passe est donné). */
export async function buildPayslips(
  bytes: Uint8Array,
  employees: { fileName: string; pages: number[]; password: string }[],
  onProgress?: (d: number, t: number) => void,
) {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const out: { name: string; bytes: Uint8Array }[] = [];
  const protect = employees.some((e) => e.password) ? (await import('./protect')).encryptPdf : null;
  let i = 0;
  for (const e of employees) {
    onProgress?.(++i, employees.length);
    const doc = await PDFDocument.create();
    const copied = await doc.copyPages(src, e.pages.map((p) => p - 1));
    copied.forEach((p) => doc.addPage(p));
    let result = await doc.save();
    if (e.password && protect) result = await protect(result, e.password);
    out.push({ name: e.fileName, bytes: result });
  }
  return out;
}
