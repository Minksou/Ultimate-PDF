import JSZip from 'jszip';
import { tr } from './i18n';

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

export function isImage(file: File) {
  return /^image\/(jpeg|png|webp|gif|bmp)$/.test(file.type) || /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name);
}

export function baseName(name: string) {
  return name.replace(/\.(pdf|jpe?g|png|webp|gif|bmp)$/i, '');
}

type DownloadsApi = { save(req: { filename: string; data: Blob }): Promise<unknown> };
type ClaudeHost = { use(name: string): Promise<unknown> };

/**
 * Quand le site tourne dans une page Claude (artifact), le téléchargement
 * direct est bloqué : on passe par la capacité « downloads » de l'hôte.
 */
let hostDownloads: Promise<DownloadsApi | null> | null = null;
function getHostDownloads() {
  const host = (window as unknown as { claude?: ClaudeHost }).claude;
  if (!host?.use) return Promise.resolve(null);
  hostDownloads ??= host.use('downloads').then((d) => (d as DownloadsApi) ?? null, () => null);
  return hostDownloads;
}

/** Vrai dans l'application de bureau (Tauri). */
export const isDesktopApp = () => '__TAURI_INTERNALS__' in window;

/** Application de bureau : boîte « Enregistrer sous » de Windows puis écriture du fichier. */
async function saveInDesktopApp(blob: Blob, filename: string) {
  const { invoke } = await import('@tauri-apps/api/core');
  const ext = filename.split('.').pop() ?? '';
  const names: Record<string, string> = { pdf: tr('Document PDF', 'PDF document'), docx: tr('Document Word', 'Word document'), zip: tr('Archive ZIP', 'ZIP archive'), jpg: tr('Image JPEG', 'JPEG image'), png: tr('Image PNG', 'PNG image') };
  const bytes = new Uint8Array(await blob.arrayBuffer());
  // L'application ouvre elle-même « Enregistrer sous » et écrit le fichier à l'endroit choisi
  const path = await invoke<string | null>('save_file', bytes, {
    headers: { name: encodeURIComponent(filename), label: encodeURIComponent(names[ext] ?? ext.toUpperCase()) },
  });
  if (!path) return; // annulé
  // Prévient l'interface pour afficher « Fichier enregistré » avec Ouvrir / Afficher dans le dossier
  window.dispatchEvent(new CustomEvent<SavedFile>('file-saved', { detail: { path, name: path.split(/[\\/]/).pop() ?? filename } }));
}

export interface SavedFile {
  path: string;
  name: string;
}

export async function openSaved(path: string) {
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('open_saved', { path });
}

export async function revealSaved(path: string) {
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('reveal_saved', { path });
}

export async function downloadBlob(data: Blob | Uint8Array, filename: string, mime = 'application/pdf') {
  const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type: mime });
  if (isDesktopApp()) return saveInDesktopApp(blob, filename);
  const host = await getHostDownloads();
  if (host) {
    try {
      await host.save({ filename, data: blob });
    } catch {
      /* refusé par l'utilisateur : rien à faire */
    }
    return;
  }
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
  await downloadBlob(blob, zipName, 'application/zip');
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} ${tr('o', 'B')}`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} ${tr('Ko', 'KB')}`;
  return `${(bytes / 1024 / 1024).toFixed(1)} ${tr('Mo', 'MB')}`;
}
