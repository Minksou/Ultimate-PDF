import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export { pdfjs };
export type PdfDoc = pdfjs.PDFDocumentProxy;

/** Ouvre un PDF avec pdf.js. Les octets sont copiés car pdf.js transfère le buffer au worker. */
export async function openPdf(bytes: Uint8Array): Promise<PdfDoc> {
  return pdfjs.getDocument({
    data: bytes.slice(),
    // Garde le vrai nom des polices (ex. « Times-Bold ») pour la conversion Word
    fontExtraProperties: true,
    // Pas de formulaires XFA (contenu dynamique) : seulement l'affichage des pages
    enableXfa: false,
  }).promise;
}

/** Dessine une page dans un canvas et renvoie une image (data URL). */
export async function renderPage(
  doc: PdfDoc,
  pageNumber: number,
  targetWidth: number,
  type: 'image/png' | 'image/jpeg' = 'image/jpeg',
): Promise<{ url: string; width: number; height: number }> {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: targetWidth / base.width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  const url = canvas.toDataURL(type, 0.85);
  page.cleanup();
  return { url, width: canvas.width, height: canvas.height };
}
