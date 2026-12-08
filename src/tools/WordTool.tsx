import { useState } from 'react';
import { Dropzone } from '../components/Dropzone';
import { baseName, downloadBlob, formatSize } from '../lib/files';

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
          ? 'Ce PDF est protégé par un mot de passe.'
          : 'La conversion a échoué : ' + (err?.message || 'erreur inconnue'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="tool">
      <h1>PDF en Word</h1>
      <p className="lead">Convertissez un PDF en document Word (.docx) modifiable, avec la même mise en page.</p>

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
              Changer
            </button>
          </div>

          <div className="choice" role="radiogroup" aria-label="Type de conversion">
            <label className={mode === 'layout' ? 'active' : ''}>
              <input type="radio" name="mode" checked={mode === 'layout'} onChange={() => setMode('layout')} />
              <span>
                <strong>Mise en page identique</strong> (recommandé)
                <small>Chaque page de Word ressemble exactement au PDF : couleurs, images, tableaux et position du texte. Le texte reste modifiable.</small>
              </span>
            </label>
            <label className={mode === 'flow' ? 'active' : ''}>
              <input type="radio" name="mode" checked={mode === 'flow'} onChange={() => setMode('flow')} />
              <span>
                <strong>Texte continu</strong>
                <small>Paragraphes et titres qui se réorganisent quand vous écrivez, mais sans la mise en page d'origine.</small>
              </span>
            </label>
          </div>

          {mode === 'flow' && (<>
          <label className="check">
            <input type="checkbox" checked={pageBreaks} onChange={(e) => setPageBreaks(e.target.checked)} />
            Garder un saut de page entre chaque page du PDF
          </label>
          <label className="check">
            <input type="checkbox" checked={scannedAsImages} onChange={(e) => setScannedAsImages(e.target.checked)} />
            Insérer les pages scannées (sans texte) comme images
          </label>
          </>)}

          {busy && progress && (
            <div className="progress">
              <div className="bar" style={{ width: progress.total ? `${(progress.done / progress.total) * 100}%` : '5%' }} />
              <span>{progress.total ? `Page ${progress.done} / ${progress.total}` : 'Préparation…'}</span>
            </div>
          )}
          {error && <p className="error">{error}</p>}

          {result ? (
            <div className="success">
              <p>✅ Conversion terminée.</p>
              <button className="btn btn-primary btn-big" type="button" onClick={() => downloadBlob(result.blob, result.name)}>
                Télécharger {result.name}
              </button>
            </div>
          ) : (
            <button className="btn btn-primary btn-big btn-block" type="button" disabled={busy} onClick={convert}>
              {busy ? 'Conversion en cours…' : 'Convertir en Word'}
            </button>
          )}
        </div>
      )}

      <p className="privacy">🔒 La conversion se fait dans votre navigateur : votre PDF n'est envoyé nulle part.</p>
      <details className="note">
        <summary>Bon à savoir</summary>
        <p>
          En mode « Mise en page identique », les formes, couleurs et images de chaque page sont placées en fond de page,
          et chaque ligne de texte est posée par-dessus à sa position exacte, dans sa police et sa couleur. Le texte se
          modifie ligne par ligne. Si une police du PDF n'est pas installée sur votre ordinateur, Word la remplace par une
          police proche. Les PDF scannés (photos de pages) restent des images, sans reconnaissance de texte.
        </p>
      </details>
    </section>
  );
}
