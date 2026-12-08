import { useState, type ReactNode } from 'react';
import { Dropzone } from './Dropzone';
import { downloadBlob, formatSize, isImage } from '../lib/files';
import { tr } from '../lib/i18n';

export interface ToolResult {
  blob: Blob;
  name: string;
  /** Texte affiché au-dessus du bouton de téléchargement. */
  summary?: ReactNode;
}

interface Props {
  title: string;
  lead: string;
  actionLabel: string;
  busyLabel: string;
  /** Réglages de l'outil, affichés une fois le fichier choisi. */
  options?: (file: File) => ReactNode;
  run: (file: File, onProgress: (done: number, total: number) => void) => Promise<ToolResult>;
  note?: ReactNode;
  /** Unité affichée dans la barre de progression. */
  unit?: string;
  /** Fichiers acceptés (PDF par défaut). */
  kind?: 'pdf' | 'both';
}

/** Cadre commun des outils qui prennent un seul PDF et rendent un fichier. */
export function ToolShell({ title, lead, actionLabel, busyLabel, options, run, note, unit, kind = 'pdf' }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ToolResult | null>(null);

  const start = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setProgress({ done: 0, total: 0 });
    try {
      const r = await run(file, (done, total) => setProgress({ done, total }));
      setResult(r);
      await downloadBlob(r.blob, r.name, r.blob.type || undefined);
    } catch (e) {
      const err = e as Error;
      setError(
        err?.name === 'PasswordException'
          ? tr('Ce PDF est protégé par un mot de passe.', 'This PDF is password-protected.')
          : err?.name === 'InvalidPDFException'
            ? tr("Ce fichier n'est pas un PDF valide.", 'This file is not a valid PDF.')
            : err?.message || tr('Erreur inconnue', 'Unknown error'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="tool">
      <h1>{title}</h1>
      <p className="lead">{lead}</p>
      {!file ? (
        <Dropzone kind={kind} onFiles={(f) => { setFile(f[0]); setResult(null); setError(null); }} />
      ) : (
        <div className="card">
          <div className="file-row">
            <span className="file-icon">{isImage(file) ? (file.name.split('.').pop() ?? 'IMG').toUpperCase().slice(0, 4) : 'PDF'}</span>
            <div className="file-info">
              <div className="file-name">{file.name}</div>
              <div className="muted small">{formatSize(file.size)}</div>
            </div>
            <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => { setFile(null); setResult(null); setProgress(null); setError(null); }}>
              {tr('Changer', 'Change')}
            </button>
          </div>
          {options?.(file)}
          {busy && progress && (
            <div className="progress">
              <div className="bar" style={{ width: progress.total ? `${(progress.done / progress.total) * 100}%` : '5%' }} />
              <span>{progress.total ? `${unit ?? 'Page'} ${progress.done} / ${progress.total}` : tr('Préparation…', 'Preparing…')}</span>
            </div>
          )}
          {error && <p className="error">{error}</p>}
          {result && !busy && (
            <div className="success">
              <p>✅ {result.summary ?? tr('Terminé.', 'Done.')}</p>
              <button className="btn btn-big" type="button" onClick={() => downloadBlob(result.blob, result.name, result.blob.type || undefined)}>
                {tr('Télécharger à nouveau', 'Download again')}
              </button>
            </div>
          )}
          <button className="btn btn-primary btn-big btn-block" type="button" disabled={busy} onClick={start}>
            {busy ? busyLabel : actionLabel}
          </button>
        </div>
      )}
      <p className="privacy">🔒 {tr("Tout se fait sur votre appareil : votre fichier n'est envoyé nulle part.", 'Everything happens on your device: your file is never sent anywhere.')}</p>
      {note && (
        <details className="note">
          <summary>{tr('Bon à savoir', 'Good to know')}</summary>
          {note}
        </details>
      )}
    </section>
  );
}
