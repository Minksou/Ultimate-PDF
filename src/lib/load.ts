import { colorFor, readFile, uid, type LoadedPdf } from './files';
import { openPdf, renderPage } from './pdfjs';
import { tr } from './i18n';

export const THUMB_WIDTH = 220;

/**
 * Lit un fichier PDF, renvoie ses infos dès que le nombre de pages est connu,
 * puis génère les miniatures en arrière-plan via `onThumb`.
 */
export async function loadPdf(
  file: File,
  index: number,
  onThumb: (fileId: string, pageIndex: number, url: string) => void,
): Promise<LoadedPdf> {
  const bytes = await readFile(file);
  let doc;
  try {
    doc = await openPdf(bytes);
  } catch (e) {
    const msg = (e as Error)?.name === 'PasswordException'
      ? tr(`« ${file.name} » est protégé par un mot de passe.`, `"${file.name}" is password-protected.`)
      : tr(`« ${file.name} » n'est pas un PDF valide.`, `"${file.name}" is not a valid PDF.`);
    throw new Error(msg);
  }
  const loaded: LoadedPdf = {
    id: uid('file'),
    name: file.name,
    bytes,
    pageCount: doc.numPages,
    thumbs: Array(doc.numPages).fill(null),
    color: colorFor(index),
  };
  void (async () => {
    try {
      for (let i = 1; i <= doc.numPages; i++) {
        const { url } = await renderPage(doc, i, THUMB_WIDTH);
        loaded.thumbs[i - 1] = url;
        onThumb(loaded.id, i - 1, url);
      }
    } catch {
      /* miniature impossible : on garde le placeholder */
    } finally {
      await doc.loadingTask.destroy();
    }
  })();
  return loaded;
}
