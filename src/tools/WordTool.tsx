import { useState } from 'react';
import { Dropzone } from '../components/Dropzone';
import { baseName, downloadBlob, formatSize } from '../lib/files';
import { tr } from '../lib/i18n';

export function WordTool() {
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);
  const [scannedAsImages, setScannedAsImages] = useState(true);
  const [pageBreaks, setPageBreaks] = useState(true);
  const [mode, setMode] = useState<'layout' | 'flow'>('layout');

  const convert = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setProgress({ done: 0, total: 0 });
    try {
      // Chargé à la demande : la librairie Word n'alourdit pas les autres outils
      const bytes = new Uint8Array(await file.arrayBuffer());
      const onProgress = (done: number, total: number) => setProgress({ done, total });
      const blob =
        mode === 'layout'
          ? await (await import('../lib/toWordLayout')).pdfToDocxLayout(bytes, { onProgress })
          : await (await import('../lib/toWord')).pdfToDocx(bytes, { scannedAsImages, pageBreaks, onProgress });
      const name = `${baseName(file.name)}.docx`;
      setResult({ blob, name });
      downloadBlob(blob, name);
    } catch (e) {
      const err = e as Error;
      setError(
        err?.name === 'PasswordException'
          ? tr('Ce PDF est protégé par un mot de passe.', 'This PDF is password-protected.')
          : tr('La conversion a échoué : ', 'Conversion failed: ') + (err?.message || tr('erreur inconnue', 'unknown error')),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="tool">
      <h1>{tr('PDF en Word', 'PDF to Word')}</h1>
      <p className="lead">{tr('Convertissez un PDF en document modifiable (.docx) avec la même mise en page. Il s’ouvre dans Word ou LibreOffice.', 'Convert a PDF into an editable document (.docx) with the same layout. It opens in Word or LibreOffice.')}</p>

      {!file ? (
        <Dropzone
          onFiles={(f) => {
            setFile(f[0]);
            setResult(null);
            setError(null);
          }}
        />
      ) : (
        <div className="card">
          <div className="file-row">
            <span className="file-icon">PDF</span>
            <div className="file-info">
              <div className="file-name">{file.name}</div>
              <div className="muted small">{formatSize(file.size)}</div>
            </div>
            <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => { setFile(null); setResult(null); setProgress(null); }}>
              {tr('Changer', 'Change')}
            </button>
          </div>

          <div className="choice" role="radiogroup" aria-label={tr('Type de conversion', 'Conversion type')}>
            <label className={mode === 'layout' ? 'active' : ''}>
              <input type="radio" name="mode" checked={mode === 'layout'} onChange={() => setMode('layout')} />
              <span>
                <strong>{tr('Mise en page identique', 'Identical layout')}</strong> {tr('(recommandé)', '(recommended)')}
                <small>{tr('Chaque page de Word ressemble exactement au PDF : couleurs, images, tableaux et position du texte. Le texte reste modifiable.', 'Each Word page looks exactly like the PDF: colors, images, tables and text position. The text stays editable.')}</small>
              </span>
            </label>
            <label className={mode === 'flow' ? 'active' : ''}>
              <input type="radio" name="mode" checked={mode === 'flow'} onChange={() => setMode('flow')} />
              <span>
                <strong>{tr('Texte continu', 'Flowing text')}</strong>
                <small>{tr("Paragraphes et titres qui se réorganisent quand vous écrivez, mais sans la mise en page d'origine.", 'Paragraphs and headings that reflow as you type, but without the original layout.')}</small>
              </span>
            </label>
          </div>

          {mode === 'flow' && (<>
          <label className="check">
            <input type="checkbox" checked={pageBreaks} onChange={(e) => setPageBreaks(e.target.checked)} />
            {tr('Garder un saut de page entre chaque page du PDF', 'Keep a page break between each PDF page')}
          </label>
          <label className="check">
            <input type="checkbox" checked={scannedAsImages} onChange={(e) => setScannedAsImages(e.target.checked)} />
            {tr('Insérer les pages scannées (sans texte) comme images', 'Insert scanned pages (without text) as images')}
          </label>
          </>)}

          {busy && progress && (
            <div className="progress">
              <div className="bar" style={{ width: progress.total ? `${(progress.done / progress.total) * 100}%` : '5%' }} />
              <span>{progress.total ? `Page ${progress.done} / ${progress.total}` : tr('Préparation…', 'Preparing…')}</span>
            </div>
          )}
          {error && <p className="error">{error}</p>}

          {result ? (
            <div className="success">
              <p>✅ {tr('Conversion terminée.', 'Conversion complete.')}</p>
              <button className="btn btn-primary btn-big" type="button" onClick={() => downloadBlob(result.blob, result.name)}>
                {tr('Télécharger', 'Download')} {result.name}
              </button>
            </div>
          ) : (
            <button className="btn btn-primary btn-big btn-block" type="button" disabled={busy} onClick={convert}>
              {busy ? tr('Conversion en cours…', 'Converting…') : tr('Convertir en Word', 'Convert to Word')}
            </button>
          )}
        </div>
      )}

      <p className="privacy">🔒 {tr("La conversion se fait sur votre appareil : votre PDF n'est envoyé nulle part.", 'The conversion happens on your device: your PDF is never sent anywhere.')}</p>
      <details className="note">
        <summary>{tr('Bon à savoir', 'Good to know')}</summary>
        <p>
          {tr(
            "En mode « Mise en page identique », les formes, couleurs et images de chaque page sont placées en fond de page, et chaque ligne de texte est posée par-dessus à sa position exacte, dans sa police et sa couleur. Le texte se modifie ligne par ligne. Si une police du PDF n'est pas installée sur votre ordinateur, Word la remplace par une police proche. Les PDF scannés (photos de pages) restent des images, sans reconnaissance de texte.",
            'In "Identical layout" mode, the shapes, colors and images of each page are placed as the page background, and each line of text is laid on top at its exact position, in its font and color. Text is edited line by line. If a PDF font is not installed on your computer, Word replaces it with a similar one. Scanned PDFs (photos of pages) stay as images, without text recognition.',
          )}
        </p>
      </details>
    </section>
  );
}
