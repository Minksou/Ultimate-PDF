import JSZip from 'jszip';

export interface LoadedPdf {
  id: string;
  name: string;
  bytes: Uint8Array;
  pageCount: number;
  /** Miniatures, remplies au fur et à mesure du rendu. */
  thumbs: (string | null)[];
  color: string;
}

const PALETTE = ['#e5322d', '#2d7be5', '#20a35a', '#e5932d', '#8e44d6', '#13a3a3', '#d6447f', '#6b7a8f'];
export const colorFor = (i: number) => PALETTE[i % PALETTE.length];

let counter = 0;
export const uid = (prefix = 'id') => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

export async function readFile(file: File): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer());
}

export function isPdf(file: File) {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

export function baseName(name: string) {
  return name.replace(/\.pdf$/i, '');
}

export function downloadBlob(data: Blob | Uint8Array, filename: string, mime = 'application/pdf') {
  const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadZip(files: { name: string; bytes: Uint8Array }[], zipName: string) {
  const zip = new JSZip();
  for (const f of files) zip.file(f.name, f.bytes);
  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, zipName, 'application/zip');
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}
