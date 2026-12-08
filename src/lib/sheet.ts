import JSZip from 'jszip';

/**
 * Lit un tableau Excel (.xlsx) ou CSV et renvoie ses lignes (première feuille).
 * Lecture locale, sans bibliothèque externe.
 */
export async function readSheet(file: File): Promise<string[][]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(bytes);
  return readCsv(new TextDecoder(isUtf8(bytes) ? 'utf-8' : 'windows-1252').decode(bytes));
}

function isUtf8(b: Uint8Array) {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(b);
    return true;
  } catch {
    return false;
  }
}

function readCsv(text: string): string[][] {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/)[0] ?? '';
  const sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}

async function readXlsx(bytes: Uint8Array): Promise<string[][]> {
  const zip = await JSZip.loadAsync(bytes);
  const xml = async (path: string) => {
    const f = zip.file(path);
    return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null;
  };
  // Première feuille du classeur
  const wb = await xml('xl/workbook.xml');
  const rels = await xml('xl/_rels/workbook.xml.rels');
  const firstSheet = wb?.getElementsByTagName('sheet')[0];
  const rid = firstSheet?.getAttribute('r:id') ?? firstSheet?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  let target = 'worksheets/sheet1.xml';
  for (const r of Array.from(rels?.getElementsByTagName('Relationship') ?? [])) {
    if (r.getAttribute('Id') === rid) target = r.getAttribute('Target') ?? target;
  }
  const sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  const shared = Array.from((await xml('xl/sharedStrings.xml'))?.getElementsByTagName('si') ?? []).map((si) =>
    Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''),
  );
  const sheet = await xml(sheetPath);
  if (!sheet) throw new Error('feuille introuvable');
  const rows: string[][] = [];
  for (const r of Array.from(sheet.getElementsByTagName('row'))) {
    const row: string[] = [];
    for (const c of Array.from(r.getElementsByTagName('c'))) {
      const ref = c.getAttribute('r') ?? '';
      const col = colIndex(ref.replace(/\d+/g, '')) ;
      const t = c.getAttribute('t');
      let v = '';
      if (t === 's') v = shared[parseInt(c.getElementsByTagName('v')[0]?.textContent ?? '0', 10)] ?? '';
      else if (t === 'inlineStr') v = Array.from(c.getElementsByTagName('t')).map((x) => x.textContent ?? '').join('');
      else v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      row[col >= 0 ? col : row.length] = v.trim();
    }
    rows.push(Array.from(row, (x) => x ?? ''));
  }
  return rows.filter((r) => r.some(Boolean));
}

function colIndex(letters: string) {
  if (!letters) return -1;
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/**
 * Repère les colonnes « nom », « prénom » et « mot de passe » d'après
 * l'en-tête ; sans en-tête reconnu : 1re colonne = nom, 2e = mot de passe.
 */
export function passwordTable(rows: string[][]) {
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const head = (rows[0] ?? []).map(norm);
  let pw = head.findIndex((h) => /mot de passe|password|mdp|code|pass/.test(h));
  let first = head.findIndex((h) => /prenom|first/.test(h));
  let last = head.findIndex((h, i) => i !== first && /(^|\s)nom|name|salari|employ/.test(h) && !/prenom|first/.test(h));
  let body = rows.slice(1);
  if (pw < 0 || (last < 0 && first < 0)) {
    pw = 1;
    last = 0;
    first = -1;
    body = rows;
  }
  return body
    .map((r) => ({ name: [last >= 0 ? r[last] : '', first >= 0 ? r[first] : ''].filter(Boolean).join(' '), password: r[pw] ?? '' }))
    .filter((e) => e.name && e.password);
}
