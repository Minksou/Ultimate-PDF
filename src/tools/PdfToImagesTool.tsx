import { useState } from 'react';
import JSZip from 'jszip';
import { ToolShell } from '../components/ToolShell';
import { baseName } from '../lib/files';
import { tr } from '../lib/i18n';
import type { ImageFormat } from '../lib/images';

export function PdfToImagesTool() {
  const [format, setFormat] = useState<ImageFormat>('jpg');
  const [dpi, setDpi] = useState(150);
  const qualities = [
    { dpi: 72, label: tr('Écran', 'Screen'), hint: '72 ppp' },
    { dpi: 150, label: tr('Normale', 'Normal'), hint: '150 ppp' },
    { dpi: 300, label: tr('Impression', 'Print'), hint: '300 ppp' },
  ];
  return (
    <ToolShell
      title={tr('PDF en images', 'PDF to images')}
      lead={tr('Transformez chaque page de votre PDF en image JPG ou PNG.', 'Turn every page of your PDF into a JPG or PNG image.')}
      actionLabel={tr('Convertir en images', 'Convert to images')}
      busyLabel={tr('Conversion en cours…', 'Converting…')}
      options={() => (
        <>
          <div className="field">
            {tr('Format', 'Format')}
            <div className="tabs">
              <button type="button" className={format === 'jpg' ? 'active' : ''} onClick={() => setFormat('jpg')}>JPG</button>
              <button type="button" className={format === 'png' ? 'active' : ''} onClick={() => setFormat('png')}>PNG</button>
            </div>
          </div>
          <div className="field">
            {tr('Qualité', 'Quality')}
            <div className="tabs">
              {qualities.map((q) => (
                <button key={q.dpi} type="button" className={dpi === q.dpi ? 'active' : ''} onClick={() => setDpi(q.dpi)}>
                  {q.label} <span className="muted small">({q.hint})</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      run={async (file, onProgress) => {
        const { pdfToImages } = await import('../lib/images');
        const bytes = new Uint8Array(await file.arrayBuffer());
        const pages = await pdfToImages(bytes, { format, dpi }, onProgress);
        const stem = baseName(file.name);
        const mime = format === 'png' ? 'image/png' : 'image/jpeg';
        if (pages.length === 1) {
          return { blob: new Blob([pages[0].bytes as BlobPart], { type: mime }), name: `${stem}.${format}`, summary: tr('1 image créée.', '1 image created.') };
        }
        const zip = new JSZip();
        const pad = String(pages.length).length;
        for (const p of pages) zip.file(`${stem}-page-${String(p.page).padStart(pad, '0')}.${format}`, p.bytes);
        const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/zip' });
        return {
          blob,
          name: `${stem}-images.zip`,
          summary: tr(`${pages.length} images créées, réunies dans un fichier ZIP.`, `${pages.length} images created, bundled in a ZIP file.`),
        };
      }}
      note={<p>{tr('JPG donne des fichiers légers, idéal pour les photos. PNG garde un texte parfaitement net, mais les fichiers sont plus lourds.', 'JPG gives small files, ideal for photos. PNG keeps text perfectly sharp, but files are larger.')}</p>}
    />
  );
}
